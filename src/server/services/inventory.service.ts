import { prisma } from "@/lib/prisma";
import { logAudit } from "./audit.service";

export async function getStationTanks(stationId: string) {
  const tanks = await prisma.tank.findMany({
    where: { stationId },
    include: { fuelType: true, station: true },
    orderBy: { fuelType: { code: "asc" } },
  });

  return tanks.map((t) => {
    const cap = Number(t.capacityLitres);
    const cur = Number(t.currentLitres);
    const pct = cap > 0 ? Math.round((cur / cap) * 100) : 0;
    const status = pct < 20 ? "RED" : pct < 40 ? "AMBER" : "GREEN";
    const isLow = cur <= Number(t.reorderThresholdLitres) || pct < 20;

    return {
      ...t,
      capacityLitres: cap,
      currentLitres: cur,
      reorderThresholdLitres: Number(t.reorderThresholdLitres),
      percentFull: pct,
      status,
      isLow,
    };
  });
}

export async function recordRestock(params: {
  tankId: string;
  litres: number;
  supplier?: string;
  deliveryRef?: string;
  actorId: string;
}) {
  if (params.litres <= 0) throw new Error("Restock litres must be positive.");

  return prisma.$transaction(async (tx) => {
    const tank = await tx.tank.findUnique({ where: { id: params.tankId } });
    if (!tank) throw new Error("Tank not found.");

    const newLevel = Number(tank.currentLitres) + params.litres;
    if (newLevel > Number(tank.capacityLitres)) {
      throw new Error(
        `Restock exceeds tank capacity (${Number(tank.capacityLitres).toFixed(0)} L).`
      );
    }

    const updated = await tx.tank.update({
      where: { id: tank.id },
      data: { currentLitres: newLevel },
      include: { fuelType: true },
    });

    const note = [
      params.supplier ? `Supplier: ${params.supplier}` : null,
      params.deliveryRef ? `Ref: ${params.deliveryRef}` : null,
    ]
      .filter(Boolean)
      .join(" | ") || "Fuel restock";

    await tx.inventoryLog.create({
      data: {
        tankId: tank.id,
        type: "RESTOCK",
        litresDelta: params.litres,
        levelAfter: newLevel,
        performedById: params.actorId,
        note,
      },
    });

    await logAudit(
      {
        actorId: params.actorId,
        action: "TANK_RESTOCKED",
        entity: "Tank",
        entityId: tank.id,
        metadata: { litres: params.litres, levelAfter: newLevel, note },
      },
      tx
    );

    return updated;
  });
}

export async function recordAdjustment(params: {
  tankId: string;
  dipLitres: number;
  reason: string;
  actorId: string;
}) {
  if (params.dipLitres < 0) throw new Error("Dip reading cannot be negative.");
  if (!params.reason.trim()) throw new Error("Reason is required for calibration/adjustment.");

  return prisma.$transaction(async (tx) => {
    const tank = await tx.tank.findUnique({ where: { id: params.tankId } });
    if (!tank) throw new Error("Tank not found.");
    if (params.dipLitres > Number(tank.capacityLitres)) {
      throw new Error("Dip reading exceeds tank capacity.");
    }

    const delta = params.dipLitres - Number(tank.currentLitres);
    const updated = await tx.tank.update({
      where: { id: tank.id },
      data: { currentLitres: params.dipLitres },
    });

    await tx.inventoryLog.create({
      data: {
        tankId: tank.id,
        type: "CALIBRATION",
        litresDelta: delta,
        levelAfter: params.dipLitres,
        performedById: params.actorId,
        note: `Dip-stick calibration (variance: ${delta >= 0 ? "+" : ""}${delta.toFixed(2)} L): ${params.reason.trim()}`,
      },
    });

    await logAudit(
      {
        actorId: params.actorId,
        action: "TANK_CALIBRATED",
        entity: "Tank",
        entityId: tank.id,
        metadata: { previousLitres: Number(tank.currentLitres), dipLitres: params.dipLitres, delta },
      },
      tx
    );

    return { tank: updated, varianceLitres: delta };
  });
}

export async function updateTankPrice(params: {
  tankId: string;
  pricePerLitreCents: number;
  actorId: string;
}) {
  if (params.pricePerLitreCents <= 0) throw new Error("Price must be positive.");

  return prisma.$transaction(async (tx) => {
    const updated = await tx.tank.update({
      where: { id: params.tankId },
      data: { pricePerLitreCents: params.pricePerLitreCents },
    });

    await tx.priceHistory.create({
      data: {
        tankId: params.tankId,
        pricePerLitreCents: params.pricePerLitreCents,
        setById: params.actorId,
      },
    });

    await logAudit(
      {
        actorId: params.actorId,
        action: "PRICE_UPDATED",
        entity: "Tank",
        entityId: params.tankId,
        metadata: { pricePerLitreCents: params.pricePerLitreCents },
      },
      tx
    );

    return updated;
  });
}
