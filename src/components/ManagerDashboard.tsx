"use client";

import { useEffect, useState } from "react";
import { GaugeDial } from "./GaugeDial";
import { BarChart3, Download, RefreshCw, AlertTriangle } from "lucide-react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";

interface Tank {
  id: string;
  fuelTypeId: string;
  capacityLitres: number;
  currentLitres: number;
  pricePerLitreCents: number;
  percentFull: number;
  status: string;
  isLow: boolean;
  fuelType: { id: string; name: string; code: string };
}

interface DashboardData {
  kpis: {
    totalRevenueCents: number;
    totalLitres: number;
    totalMembers: number;
    transactionsCount: number;
    todayTxCount: number;
    avgLitresPerTx: number;
    repeatRatePct: number;
    pointsIssued: number;
    pointsRedeemed: number;
  };
  tanks: Tank[];
  dailyTrend: { date: string; litres: number; revenue: number }[];
  topCustomers: { id: string; memberCode: string; lifetimePoints: number; tier: string; user: { name: string } }[];
  recentTransactions: { id: string; litres: string; amountCents: number; pointsAwarded: number; confirmedAt: string; fuelType: { name: string }; customer?: { user: { name: string } } | null }[];
}

export function ManagerDashboard({ defaultStationId }: { defaultStationId: string }) {
  const [stationId, setStationId] = useState(defaultStationId);
  const [data, setData] = useState<DashboardData | null>(null);
  const [forecast, setForecast] = useState<{ results: { points: { date: string; predictedLitres: number }[]; daysRemaining: number | null; recommendedReorderDate: string | null; lowConfidence: boolean }; errorMetrics: { mae: number; mape: number } } | null>(null);
  const [selectedFuelId, setSelectedFuelId] = useState("");
  const [restockTankId, setRestockTankId] = useState("");
  const [restockLitres, setRestockLitres] = useState("5000");
  const [msg, setMsg] = useState("");

  async function loadDashboard() {
    const res = await fetch(`/api/stations/${stationId}/dashboard`);
    if (res.ok) {
      const json = await res.json();
      setData(json);
      if (!selectedFuelId && json.tanks?.[0]) {
        setSelectedFuelId(json.tanks[0].fuelTypeId);
      }
      if (!restockTankId && json.tanks?.[0]) {
        setRestockTankId(json.tanks[0].id);
      }
    }
  }

  async function loadForecast(fuelId: string) {
    if (!fuelId) return;
    const res = await fetch(`/api/stations/${stationId}/forecast?fuelTypeId=${fuelId}&horizon=7`);
    if (res.ok) {
      const json = await res.json();
      setForecast(json.forecast);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, [stationId]);

  useEffect(() => {
    if (selectedFuelId) loadForecast(selectedFuelId);
  }, [selectedFuelId, stationId]);

  async function handleRestock(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    const res = await fetch(`/api/tanks/${restockTankId}/restock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ litres: Number(restockLitres), supplier: "Eswatini Fuel Supply" }),
    });
    const json = await res.json();
    if (res.ok) {
      setMsg(`Restocked ${restockLitres} L successfully!`);
      loadDashboard();
      if (selectedFuelId) loadForecast(selectedFuelId);
    } else {
      setMsg(json.error || "Restock failed.");
    }
  }

  if (!data) return <div className="text-sm text-[#5C6672]">Loading station analytics...</div>;

  const lowTanks = data.tanks.filter((t) => t.isLow);

  return (
    <div className="space-y-6">
      {lowTanks.length > 0 && (
        <div className="p-4 rounded-2xl bg-red-50 border border-[#C0392B]/30 text-[#C0392B] text-sm font-semibold flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          Low Stock Alert: {lowTanks.map((t) => `${t.fuelType.name} (${t.currentLitres.toLocaleString()} L)`).join(", ")}
        </div>
      )}

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-[#2E8B57]/30 text-[#2E8B57] text-sm font-semibold">
          {msg}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total Revenue" value={`E${(data.kpis.totalRevenueCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}`} />
        <KpiCard label="Litres Sold" value={`${data.kpis.totalLitres.toLocaleString()} L`} />
        <KpiCard label="Verified Sales" value={`${data.kpis.transactionsCount} (${data.kpis.todayTxCount} today)`} />
        <KpiCard label="Members / Repeat" value={`${data.kpis.totalMembers} (${data.kpis.repeatRatePct}%)`} />
      </div>

      {/* Tank Gauges + Restock */}
      <div className="grid lg:grid-cols-4 gap-4">
        {data.tanks.map((t) => (
          <GaugeDial
            key={t.id}
            label={`${t.fuelType.name} • E${(t.pricePerLitreCents / 100).toFixed(2)}/L`}
            value={t.currentLitres}
            max={t.capacityLitres}
            unit="L"
            sublabel={`${t.percentFull}% full (${t.status})`}
            colorMode="tank"
          />
        ))}
        <form onSubmit={handleRestock} className="bg-white border border-[#E4DFD1] rounded-2xl p-4 space-y-3">
          <h3 className="font-display text-xs text-[#0B2545]">Record Tank Restock</h3>
          <select
            value={restockTankId}
            onChange={(e) => setRestockTankId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[#E4DFD1] text-xs"
          >
            {data.tanks.map((t) => (
              <option key={t.id} value={t.id}>{t.fuelType.name}</option>
            ))}
          </select>
          <input
            type="number"
            min="1"
            value={restockLitres}
            onChange={(e) => setRestockLitres(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[#E4DFD1] text-xs font-mono"
          />
          <button type="submit" className="w-full py-2 rounded-xl bg-[#0B2545] text-white font-display text-xs">
            Record Delivery
          </button>
        </form>
      </div>

      {/* Demand Forecast */}
      <div className="bg-white border border-[#E4DFD1] rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-sm text-[#0B2545] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#F2A93B]" /> 7-Day Demand Forecast
            </h2>
            {forecast && (
              <p className="text-xs text-[#5C6672] mt-0.5">
                {forecast.results.lowConfidence && (
                  <span className="inline-block px-2 py-0.5 rounded bg-amber-100 text-[#C9821A] font-bold mr-2">
                    Low Confidence (&lt;14 days history)
                  </span>
                )}
                Est. stock remaining: <strong>{forecast.results.daysRemaining ?? "N/A"} days</strong> •
                MAE: {forecast.errorMetrics.mae} L • Reorder by: {forecast.results.recommendedReorderDate || "N/A"}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedFuelId}
              onChange={(e) => setSelectedFuelId(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-[#E4DFD1] text-xs"
            >
              {data.tanks.map((t) => (
                <option key={t.id} value={t.fuelTypeId}>{t.fuelType.name}</option>
              ))}
            </select>
            <button onClick={() => loadForecast(selectedFuelId)} className="p-2 rounded-xl bg-[#F7F4EC] hover:bg-[#E4DFD1]">
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={forecast?.results.points || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E4DFD1" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Line type="monotone" dataKey="predictedLitres" stroke="#0B2545" strokeWidth={2.5} name="Predicted (L)" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Exports & Recent Transactions */}
      <div className="bg-white border border-[#E4DFD1] rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="font-display text-sm text-[#0B2545]">Recent Verified Transactions</h2>
          <div className="flex gap-2">
            {(["sales", "inventory", "loyalty"] as const).map((type) => (
              <a
                key={type}
                href={`/api/reports/${type}?stationId=${stationId}`}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#F7F4EC] hover:bg-[#E4DFD1] font-display text-[11px] text-[#0B2545]"
              >
                <Download className="w-3 h-3" /> {type} CSV
              </a>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F7F4EC] font-display text-[#5C6672]">
              <tr>
                <th className="px-3 py-2">Fuel</th>
                <th className="px-3 py-2">Litres</th>
                <th className="px-3 py-2">Amount</th>
                <th className="px-3 py-2">Points</th>
                <th className="px-3 py-2">Customer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F7F4EC]">
              {data.recentTransactions.map((t) => (
                <tr key={t.id}>
                  <td className="px-3 py-2 font-semibold">{t.fuelType.name}</td>
                  <td className="px-3 py-2 font-mono">{Number(t.litres).toFixed(2)} L</td>
                  <td className="px-3 py-2 font-mono">E{(t.amountCents / 100).toFixed(2)}</td>
                  <td className="px-3 py-2 font-mono text-[#2E8B57]">+{t.pointsAwarded}</td>
                  <td className="px-3 py-2">{t.customer?.user.name || "Walk-in"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white border border-[#E4DFD1] rounded-2xl p-4">
      <span className="font-display text-[11px] text-[#5C6672]">{label}</span>
      <p className="font-mono text-lg font-bold text-[#0B2545] mt-1">{value}</p>
    </div>
  );
}
