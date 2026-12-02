import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export interface DailyForecastPoint {
  date: string;
  predictedLitres: number;
  lowerLitres: number;
  upperLitres: number;
}

export function computeLinearForecast(
  dailySeries: { date: string; litres: number }[],
  horizonDays = 7
): {
  points: DailyForecastPoint[];
  mae: number;
  mape: number;
  lowConfidence: boolean;
} {
  const n = dailySeries.length;
  const lowConfidence = n < 14;

  if (n === 0) {
    const today = new Date();
    const emptyPoints = Array.from({ length: horizonDays }, (_, i) => {
      const d = new Date(today);
      d.setDate(d.getDate() + i + 1);
      return {
        date: d.toISOString().slice(0, 10),
        predictedLitres: 0,
        lowerLitres: 0,
        upperLitres: 0,
      };
    });
    return { points: emptyPoints, mae: 0, mape: 0, lowConfidence: true };
  }

  // Linear regression + 7-day moving average blend
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;

  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += dailySeries[i].litres;
    sumXY += i * dailySeries[i].litres;
    sumXX += i * i;
  }

  const denom = n * sumXX - sumX * sumX;
  const slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
  const intercept = (sumY - slope * sumX) / n;

  const recentWindow = dailySeries.slice(-7);
  const movingAvg =
    recentWindow.reduce((acc, p) => acc + p.litres, 0) / recentWindow.length;

  // Backtest MAE/MAPE on in-sample points
  let absErrSum = 0;
  let pctErrSum = 0;
  let pctCount = 0;
  for (let i = 0; i < n; i++) {
    const pred = Math.max(0, slope * i + intercept);
    const err = Math.abs(dailySeries[i].litres - pred);
    absErrSum += err;
    if (dailySeries[i].litres > 0) {
      pctErrSum += err / dailySeries[i].litres;
      pctCount += 1;
    }
  }
  const mae = Number((absErrSum / n).toFixed(2));
  const mape = pctCount > 0 ? Number(((pctErrSum / pctCount) * 100).toFixed(1)) : 0;

  const lastDate = new Date(dailySeries[n - 1].date);
  const points: DailyForecastPoint[] = [];

  for (let h = 1; h <= horizonDays; h++) {
    const d = new Date(lastDate);
    d.setDate(d.getDate() + h);
    const regPred = Math.max(0, slope * (n - 1 + h) + intercept);
    const blended = Math.max(0, Math.round(regPred * 0.5 + movingAvg * 0.5));
    const margin = Math.max(50, Math.round(blended * (lowConfidence ? 0.25 : 0.15)));

    points.push({
      date: d.toISOString().slice(0, 10),
      predictedLitres: blended,
      lowerLitres: Math.max(0, blended - margin),
      upperLitres: blended + margin,
    });
  }

  return { points, mae, mape, lowConfidence };
}

export async function runStationForecast(
  stationId: string,
  fuelTypeId: string,
  horizonDays = 7
) {
  const tank = await prisma.tank.findUnique({
    where: { stationId_fuelTypeId: { stationId, fuelTypeId } },
    include: { fuelType: true },
  });
  if (!tank) throw new Error("Tank not found.");

  const txs = await prisma.transaction.findMany({
    where: { stationId, fuelTypeId, status: "CONFIRMED" },
    orderBy: { confirmedAt: "asc" },
  });

  const byDay = new Map<string, number>();
  for (const t of txs) {
    if (!t.confirmedAt) continue;
    const key = t.confirmedAt.toISOString().slice(0, 10);
    byDay.set(key, (byDay.get(key) || 0) + Number(t.litres));
  }

  const dailySeries = Array.from(byDay.entries()).map(([date, litres]) => ({ date, litres }));
  const { points, mae, mape, lowConfidence } = computeLinearForecast(dailySeries, horizonDays);

  const avgDaily =
    points.length > 0
      ? points.reduce((s, p) => s + p.predictedLitres, 0) / points.length
      : 0;
  const currentLitres = Number(tank.currentLitres);
  const threshold = Number(tank.reorderThresholdLitres);
  const daysRemaining = avgDaily > 0 ? Number((currentLitres / avgDaily).toFixed(1)) : null;

  let recommendedReorderDate: string | null = null;
  if (avgDaily > 0) {
    const daysToThreshold = Math.max(0, Math.floor((currentLitres - threshold) / avgDaily));
    const reorderDate = new Date();
    reorderDate.setDate(reorderDate.getDate() + Math.max(0, daysToThreshold - 1));
    recommendedReorderDate = reorderDate.toISOString().slice(0, 10);
  }

  const run = await prisma.forecastRun.create({
    data: {
      stationId,
      fuelTypeId,
      method: "LINEAR_MOVING_AVG_V1",
      horizonDays,
      results: {
        points,
        daysRemaining,
        recommendedReorderDate,
        recommendedOrderLitres: Math.max(0, Number(tank.capacityLitres) - currentLitres),
        lowConfidence,
        historyDays: dailySeries.length,
      } as unknown as Prisma.InputJsonValue,
      errorMetrics: { mae, mape },
    },
  });

  return run;
}
