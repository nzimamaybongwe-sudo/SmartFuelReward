import { describe, it, expect } from "vitest";
import { computePoints, computeTier } from "../src/server/services/loyalty.service";
import { computeLinearForecast } from "../src/server/services/forecast.service";
import { createPendingTransaction, confirmTransaction } from "../src/server/services/transaction.service";
import { prisma } from "../src/lib/prisma";

describe("Phase 2-6: Loyalty, Forecast & Atomic Transaction Integration", () => {
  it("computes points (1 pt per E10) and derives tier from lifetimePoints", () => {
    expect(computePoints(10000, 0.1)).toBe(10); // E100 -> 10 pts
    expect(computeTier(0)).toBe("BRONZE");
    expect(computeTier(199)).toBe("BRONZE");
    expect(computeTier(200)).toBe("SILVER");
    expect(computeTier(500)).toBe("GOLD");
  });

  it("computes 7-day linear forecast and marks <14 days as lowConfidence", () => {
    const series = [
      { date: "2026-11-20", litres: 500 },
      { date: "2026-11-21", litres: 550 },
      { date: "2026-11-22", litres: 600 },
    ];
    const res = computeLinearForecast(series, 7);
    expect(res.points).toHaveLength(7);
    expect(res.lowConfidence).toBe(true);
    expect(res.points[0].predictedLitres).toBeGreaterThan(0);
  });

  it("atomically confirms QR transaction once and prevents double-award on concurrent/repeat scans", async () => {
    const station = await prisma.station.findFirstOrThrow();
    const attendant = await prisma.user.findFirstOrThrow({ where: { role: "ATTENDANT" } });
    const customer = await prisma.customer.findFirstOrThrow();
    const tankBefore = await prisma.tank.findFirstOrThrow({
      where: { stationId: station.id },
      include: { fuelType: true },
    });

    const startLitres = Number(tankBefore.currentLitres);
    const startBalance = customer.pointsBalance;

    const pending = await createPendingTransaction({
      stationId: station.id,
      attendantId: attendant.id,
      fuelTypeId: tankBefore.fuelTypeId,
      litres: 10,
      customerId: null, // scanner attaches
    });

    // Simultaneous double-scan race test
    const [r1, r2] = await Promise.allSettled([
      confirmTransaction({
        qrToken: pending.qrToken,
        customerId: customer.id,
        method: "QR_SCAN",
        actorId: customer.userId,
      }),
      confirmTransaction({
        qrToken: pending.qrToken,
        customerId: customer.id,
        method: "QR_SCAN",
        actorId: customer.userId,
      }),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
    expect(fulfilled.length).toBeGreaterThanOrEqual(1);

    // Repeat idempotent scan
    const repeat = await confirmTransaction({
      qrToken: pending.qrToken,
      customerId: customer.id,
      method: "QR_SCAN",
      actorId: customer.userId,
    });
    expect(repeat.alreadyConfirmed).toBe(true);

    const tankAfter = await prisma.tank.findUniqueOrThrow({ where: { id: tankBefore.id } });
    const customerAfter = await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } });

    expect(Number(tankAfter.currentLitres)).toBeCloseTo(startLitres - 10, 2);
    expect(customerAfter.pointsBalance).toBe(startBalance + pending.pointsAwarded);
  });
});
