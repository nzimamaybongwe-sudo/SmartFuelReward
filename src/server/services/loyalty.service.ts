import { Prisma, Tier } from "@prisma/client";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { logAudit } from "./audit.service";

export interface TierThresholds {
  BRONZE: number;
  SILVER: number;
  GOLD: number;
}

export const DEFAULT_TIER_THRESHOLDS: TierThresholds = {
  BRONZE: 0,
  SILVER: 200,
  GOLD: 500,
};

export function computeTier(
  lifetimePoints: number,
  thresholds: TierThresholds = DEFAULT_TIER_THRESHOLDS
): Tier {
  if (lifetimePoints >= thresholds.GOLD) return "GOLD";
  if (lifetimePoints >= thresholds.SILVER) return "SILVER";
  return "BRONZE";
}

export function computePoints(amountCents: number, pointsPerCurrencyUnit = 0.1): number {
  if (amountCents <= 0) return 0;
  return Math.round((amountCents / 100) * pointsPerCurrencyUnit);
}

export async function getActiveLoyaltyRule(stationId?: string | null) {
  if (stationId) {
    const stationRule = await prisma.loyaltyRule.findFirst({
      where: { stationId, isActive: true },
      orderBy: { createdAt: "desc" },
    });
    if (stationRule) return stationRule;
  }
  return prisma.loyaltyRule.findFirst({
    where: { stationId: null, isActive: true },
    orderBy: { createdAt: "desc" },
  });
}

export async function redeemReward(params: {
  customerId: string;
  rewardId: string;
  stationId?: string | null;
  actorId: string;
}) {
  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findUnique({ where: { id: params.customerId } });
    if (!customer) throw new Error("Customer profile not found.");

    const reward = await tx.reward.findUnique({ where: { id: params.rewardId } });
    if (!reward || !reward.isActive) throw new Error("Reward is unavailable.");

    if (customer.pointsBalance < reward.pointsCost) {
      throw new Error(
        `Insufficient points. Need ${reward.pointsCost} pts, current balance is ${customer.pointsBalance} pts.`
      );
    }

    const updatedRows = await tx.$executeRaw`
      UPDATE Customer
      SET pointsBalance = pointsBalance - ${reward.pointsCost},
          updatedAt = NOW()
      WHERE id = ${customer.id} AND pointsBalance >= ${reward.pointsCost}
    `;
    if (updatedRows === 0) {
      throw new Error("Insufficient points balance.");
    }

    const updatedCustomer = await tx.customer.findUniqueOrThrow({ where: { id: customer.id } });
    const code = `RDM-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

    const redemption = await tx.redemption.create({
      data: {
        customerId: customer.id,
        rewardId: reward.id,
        pointsSpent: reward.pointsCost,
        valueAmountCents: reward.valueAmountCents,
        code,
        status: "ISSUED",
        redeemedAtStationId: params.stationId ?? null,
      },
      include: { reward: true },
    });

    await tx.loyaltyLedger.create({
      data: {
        customerId: customer.id,
        type: "REDEEM",
        points: -reward.pointsCost,
        balanceAfter: updatedCustomer.pointsBalance,
        note: `Redeemed: ${reward.name} (${code})`,
      },
    });

    await logAudit(
      {
        actorId: params.actorId,
        action: "REWARD_REDEEMED",
        entity: "Redemption",
        entityId: redemption.id,
        metadata: { rewardId: reward.id, pointsSpent: reward.pointsCost, code },
      },
      tx
    );

    return { redemption, balanceAfter: updatedCustomer.pointsBalance };
  });
}

export async function adjustPoints(params: {
  customerId: string;
  pointsDelta: number;
  note: string;
  actorId: string;
}) {
  if (!params.note.trim()) throw new Error("A note is mandatory for manual point adjustments.");

  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findUnique({ where: { id: params.customerId } });
    if (!customer) throw new Error("Customer not found.");

    const newBalance = customer.pointsBalance + params.pointsDelta;
    if (newBalance < 0) {
      throw new Error("Adjustment cannot result in a negative points balance.");
    }

    const newLifetime =
      params.pointsDelta > 0
        ? customer.lifetimePoints + params.pointsDelta
        : customer.lifetimePoints;
    const rule = await getActiveLoyaltyRule();
    const thresholds =
      (rule?.tierThresholds as unknown as TierThresholds) || DEFAULT_TIER_THRESHOLDS;
    const newTier = computeTier(newLifetime, thresholds);

    const updated = await tx.customer.update({
      where: { id: customer.id },
      data: {
        pointsBalance: newBalance,
        lifetimePoints: newLifetime,
        tier: newTier,
      },
    });

    await tx.loyaltyLedger.create({
      data: {
        customerId: customer.id,
        type: "ADJUST",
        points: params.pointsDelta,
        balanceAfter: updated.pointsBalance,
        note: params.note.trim(),
      },
    });

    await logAudit(
      {
        actorId: params.actorId,
        action: "POINTS_ADJUSTED",
        entity: "Customer",
        entityId: customer.id,
        metadata: { pointsDelta: params.pointsDelta, note: params.note },
      },
      tx
    );

    return updated;
  });
}
