import crypto from "crypto";
import { ConfirmationMethod } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  computePoints,
  computeTier,
  DEFAULT_TIER_THRESHOLDS,
  getActiveLoyaltyRule,
  TierThresholds,
} from "./loyalty.service";
import { logAudit } from "./audit.service";

export async function createPendingTransaction(params: {
  stationId: string;
  attendantId: string;
  fuelTypeId: string;
  litres: number;
  customerId?: string | null;
  redemptionCode?: string | null;
}) {
  if (params.litres <= 0) {
    throw new Error("Litres must be greater than zero.");
  }

  const tank = await prisma.tank.findUnique({
    where: {
      stationId_fuelTypeId: { stationId: params.stationId, fuelTypeId: params.fuelTypeId },
    },
    include: { fuelType: true },
  });

  if (!tank) {
    throw new Error("Tank not configured for this station and fuel type.");
  }
  if (Number(tank.currentLitres) < params.litres) {
    throw new Error(
      `Insufficient tank stock. Available: ${Number(tank.currentLitres).toFixed(2)} L.`
    );
  }

  let discountCents = 0;
  if (params.redemptionCode) {
    const redemption = await prisma.redemption.findUnique({
      where: { code: params.redemptionCode.trim().toUpperCase() },
    });
    if (!redemption || redemption.status !== "ISSUED") {
      throw new Error("Invalid or already used redemption code.");
    }
    if (params.customerId && redemption.customerId !== params.customerId) {
      throw new Error("Redemption code belongs to another customer.");
    }
    discountCents = redemption.valueAmountCents;
  }

  const unitPriceCents = tank.pricePerLitreCents;
  const grossAmountCents = Math.round(params.litres * unitPriceCents);
  const amountCents = Math.max(0, grossAmountCents - discountCents);

  const rule = await getActiveLoyaltyRule(params.stationId);
  const rate = rule ? Number(rule.pointsPerCurrencyUnit) : 0.1;
  // Points apply to post-discount amount
  const pointsAwarded = computePoints(amountCents, rate);

  const qrToken = crypto.randomBytes(24).toString("hex"); // 192 bits entropy
  const manualCode = crypto.randomInt(100000, 999999).toString();
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

  const txRecord = await prisma.transaction.create({
    data: {
      stationId: params.stationId,
      customerId: params.customerId ?? null,
      attendantId: params.attendantId,
      fuelTypeId: params.fuelTypeId,
      litres: params.litres,
      unitPriceCents,
      grossAmountCents,
      discountCents,
      amountCents,
      pointsAwarded,
      qrToken,
      manualCode,
      status: "PENDING",
      expiresAt,
    },
    include: {
      fuelType: true,
      station: true,
      customer: { include: { user: true } },
    },
  });

  await logAudit({
    actorId: params.attendantId,
    action: "TRANSACTION_CREATED",
    entity: "Transaction",
    entityId: txRecord.id,
    metadata: {
      litres: params.litres,
      amountCents,
      pointsAwarded,
      fuelType: tank.fuelType.code,
    },
  });

  return txRecord;
}

export async function confirmTransaction(params: {
  qrToken?: string;
  manualCode?: string;
  customerId: string;
  method: ConfirmationMethod;
  actorId: string;
}) {
  if (!params.qrToken && !params.manualCode) {
    throw new Error("QR token or manual code is required.");
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.transaction.findFirst({
      where: params.qrToken
        ? { qrToken: params.qrToken.trim() }
        : { manualCode: params.manualCode!.trim(), status: "PENDING" },
      include: { fuelType: true, station: true },
    });

    if (!existing) {
      throw new Error("Transaction token not found.");
    }

    // Idempotent return if the same customer double-scans
    if (existing.status === "CONFIRMED") {
      if (existing.customerId === params.customerId) {
        return { alreadyConfirmed: true, transaction: existing };
      }
      throw new Error("This QR code has already been used.");
    }

    if (existing.status === "CANCELLED") {
      throw new Error("This transaction was cancelled.");
    }

    if (existing.status === "EXPIRED" || existing.expiresAt < new Date()) {
      if (existing.status === "PENDING") {
        await tx.transaction.update({
          where: { id: existing.id },
          data: { status: "EXPIRED" },
        });
      }
      throw new Error("This QR code has expired. Please ask the attendant to generate a new one.");
    }

    if (existing.customerId && existing.customerId !== params.customerId) {
      throw new Error("This transaction belongs to a different customer.");
    }

    // 1. Atomic tank decrement with stock-floor guard
    const litresNum = Number(existing.litres);
    const tankUpdated = await tx.$executeRaw`
      UPDATE Tank
      SET currentLitres = currentLitres - ${litresNum},
          updatedAt = NOW()
      WHERE stationId = ${existing.stationId}
        AND fuelTypeId = ${existing.fuelTypeId}
        AND currentLitres >= ${litresNum}
    `;
    if (tankUpdated === 0) {
      throw new Error("Insufficient tank stock to complete this transaction.");
    }

    const updatedTank = await tx.tank.findUniqueOrThrow({
      where: {
        stationId_fuelTypeId: {
          stationId: existing.stationId,
          fuelTypeId: existing.fuelTypeId,
        },
      },
    });

    // 2. Atomic conditional transaction status flip (prevents race double-confirm)
    const txUpdated = await tx.$executeRaw`
      UPDATE Transaction
      SET status = 'CONFIRMED',
          customerId = ${params.customerId},
          confirmationMethod = ${params.method},
          confirmedAt = NOW(),
          updatedAt = NOW()
      WHERE id = ${existing.id} AND status = 'PENDING'
    `;
    if (txUpdated === 0) {
      throw new Error("Transaction was already processed.");
    }

    // 3. Write InventoryLog SALE
    await tx.inventoryLog.create({
      data: {
        tankId: updatedTank.id,
        type: "SALE",
        litresDelta: -litresNum,
        levelAfter: updatedTank.currentLitres,
        transactionId: existing.id,
        performedById: params.actorId,
        note: `Verified sale (${existing.fuelType.code})`,
      },
    });

    // 4. Award Loyalty Points & Update Tier (derived from lifetimePoints)
    const customer = await tx.customer.findUniqueOrThrow({ where: { id: params.customerId } });
    const rule = await getActiveLoyaltyRule(existing.stationId);
    const thresholds =
      (rule?.tierThresholds as unknown as TierThresholds) || DEFAULT_TIER_THRESHOLDS;

    const newBalance = customer.pointsBalance + existing.pointsAwarded;
    const newLifetime = customer.lifetimePoints + existing.pointsAwarded;
    const newTier = computeTier(newLifetime, thresholds);

    await tx.customer.update({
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
        transactionId: existing.id,
        type: "EARN",
        points: existing.pointsAwarded,
        balanceAfter: newBalance,
        note: `${litresNum.toFixed(2)}L ${existing.fuelType.name} at ${existing.station.name}`,
      },
    });

    // 5. Audit log
    await logAudit(
      {
        actorId: params.actorId,
        action: "TRANSACTION_CONFIRMED",
        entity: "Transaction",
        entityId: existing.id,
        metadata: {
          method: params.method,
          litres: litresNum,
          amountCents: existing.amountCents,
          pointsAwarded: existing.pointsAwarded,
          newBalance,
          newTier,
        },
      },
      tx
    );

    const confirmed = await tx.transaction.findUniqueOrThrow({
      where: { id: existing.id },
      include: { fuelType: true, station: true, customer: { include: { user: true } } },
    });

    return { alreadyConfirmed: false, transaction: confirmed, newBalance, newTier };
  });
}

export async function cancelTransaction(transactionId: string, actorId: string) {
  const existing = await prisma.transaction.findUnique({ where: { id: transactionId } });
  if (!existing) throw new Error("Transaction not found.");
  if (existing.status !== "PENDING") {
    throw new Error("Only pending transactions can be cancelled.");
  }

  const updated = await prisma.transaction.update({
    where: { id: transactionId },
    data: { status: "CANCELLED" },
  });

  await logAudit({
    actorId,
    action: "TRANSACTION_CANCELLED",
    entity: "Transaction",
    entityId: transactionId,
  });

  return updated;
}
