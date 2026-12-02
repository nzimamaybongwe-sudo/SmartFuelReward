import { prisma } from "@/lib/prisma";

export async function getStationDashboard(stationId?: string) {
  const whereConfirmed = {
    status: "CONFIRMED" as const,
    ...(stationId ? { stationId } : {}),
  };

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const [confirmedTxs, totalMembers, ledgerAgg] = await Promise.all([
    prisma.transaction.findMany({
      where: whereConfirmed,
      include: {
        fuelType: true,
        customer: { include: { user: true } },
        attendant: true,
      },
      orderBy: { confirmedAt: "desc" },
      take: 200,
    }),
    prisma.customer.count(),
    prisma.loyaltyLedger.groupBy({
      by: ["type"],
      _sum: { points: true },
    }),
  ]);

  let totalRevenueCents = 0;
  let totalLitres = 0;
  let todayTxCount = 0;
  const fuelMixMap = new Map<string, { name: string; litres: number; revenueCents: number }>();
  const dailyMap = new Map<string, { date: string; litres: number; revenue: number }>();
  const customerVisits = new Map<string, number>();

  for (const tx of confirmedTxs) {
    const litres = Number(tx.litres);
    totalRevenueCents += tx.amountCents;
    totalLitres += litres;
    if (tx.confirmedAt && tx.confirmedAt >= todayStart) {
      todayTxCount += 1;
    }

    const fKey = tx.fuelType.name;
    const fPrev = fuelMixMap.get(fKey) || { name: fKey, litres: 0, revenueCents: 0 };
    fPrev.litres += litres;
    fPrev.revenueCents += tx.amountCents;
    fuelMixMap.set(fKey, fPrev);

    if (tx.confirmedAt) {
      const dKey = tx.confirmedAt.toISOString().slice(0, 10);
      const dPrev = dailyMap.get(dKey) || { date: dKey, litres: 0, revenue: 0 };
      dPrev.litres += litres;
      dPrev.revenue += tx.amountCents / 100;
      dailyMap.set(dKey, dPrev);
    }

    if (tx.customerId) {
      customerVisits.set(tx.customerId, (customerVisits.get(tx.customerId) || 0) + 1);
    }
  }

  const repeatCustomers = Array.from(customerVisits.values()).filter((c) => c > 1).length;
  const repeatRatePct =
    customerVisits.size > 0 ? Math.round((repeatCustomers / customerVisits.size) * 100) : 0;

  const avgLitresPerTx =
    confirmedTxs.length > 0 ? Number((totalLitres / confirmedTxs.length).toFixed(2)) : 0;

  const pointsIssued = ledgerAgg.find((l) => l.type === "EARN")?._sum.points || 0;
  const pointsRedeemed = Math.abs(ledgerAgg.find((l) => l.type === "REDEEM")?._sum.points || 0);

  const topCustomers = await prisma.customer.findMany({
    take: 5,
    orderBy: { lifetimePoints: "desc" },
    include: { user: { select: { name: true, phone: true } } },
  });

  return {
    kpis: {
      totalRevenueCents,
      totalLitres: Number(totalLitres.toFixed(2)),
      totalMembers,
      transactionsCount: confirmedTxs.length,
      todayTxCount,
      avgLitresPerTx,
      repeatRatePct,
      pointsIssued,
      pointsRedeemed,
    },
    fuelMix: Array.from(fuelMixMap.values()),
    dailyTrend: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    topCustomers,
    recentTransactions: confirmedTxs.slice(0, 20),
  };
}

export async function exportReportCsv(stationId: string | undefined, type: "sales" | "inventory" | "loyalty") {
  if (type === "sales") {
    const txs = await prisma.transaction.findMany({
      where: { status: "CONFIRMED", ...(stationId ? { stationId } : {}) },
      include: { fuelType: true, customer: { include: { user: true } } },
      orderBy: { confirmedAt: "desc" },
      take: 500,
    });
    const header = "Date,Fuel,Litres,Amount_E,Points,Customer,Method\n";
    const rows = txs
      .map(
        (t) =>
          `${t.confirmedAt?.toISOString() || ""},${t.fuelType.name},${Number(t.litres).toFixed(2)},${(t.amountCents / 100).toFixed(2)},${t.pointsAwarded},${t.customer?.user.name || "Walk-in"},${t.confirmationMethod || ""}`
      )
      .join("\n");
    return header + rows;
  }

  if (type === "inventory") {
    const logs = await prisma.inventoryLog.findMany({
      where: stationId ? { tank: { stationId } } : undefined,
      include: { tank: { include: { fuelType: true } } },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    const header = "Date,Fuel,Type,Delta_L,LevelAfter_L,Note\n";
    const rows = logs
      .map(
        (l) =>
          `${l.createdAt.toISOString()},${l.tank.fuelType.name},${l.type},${Number(l.litresDelta).toFixed(2)},${Number(l.levelAfter).toFixed(2)},"${(l.note || "").replace(/"/g, '""')}"`
      )
      .join("\n");
    return header + rows;
  }

  const ledger = await prisma.loyaltyLedger.findMany({
    include: { customer: { include: { user: true } } },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  const header = "Date,Customer,Type,Points,BalanceAfter,Note\n";
  const rows = ledger
    .map(
      (l) =>
        `${l.createdAt.toISOString()},${l.customer.user.name},${l.type},${l.points},${l.balanceAfter},"${l.note.replace(/"/g, '""')}"`
    )
    .join("\n");
  return header + rows;
}
