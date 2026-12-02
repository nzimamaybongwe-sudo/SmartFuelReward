"use client";

import { useEffect, useState } from "react";
import { QrCode, Fuel, CheckCircle2, XCircle } from "lucide-react";

interface TankItem {
  id: string;
  fuelTypeId: string;
  currentLitres: number;
  capacityLitres: number;
  pricePerLitreCents: number;
  status: string;
  fuelType: { id: string; name: string; code: string };
}

interface PendingTx {
  transaction: {
    id: string;
    litres: string;
    amountCents: number;
    pointsAwarded: number;
    qrToken: string;
    manualCode: string;
    status: string;
    fuelType: { name: string };
  };
  qrDataUrl: string;
}

export function AttendantTerminal({ stationId }: { stationId: string }) {
  const [tanks, setTanks] = useState<TankItem[]>([]);
  const [fuelTypeId, setFuelTypeId] = useState("");
  const [litres, setLitres] = useState("25");
  const [customerQuery, setCustomerQuery] = useState("");
  const [customers, setCustomers] = useState<{ id: string; memberCode: string; user: { name: string; phone: string } }[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [redemptionCode, setRedemptionCode] = useState("");

  const [pending, setPending] = useState<PendingTx | null>(null);
  const [confirmedMsg, setConfirmedMsg] = useState("");
  const [error, setError] = useState("");

  async function loadStation() {
    const res = await fetch("/api/stations");
    if (res.ok) {
      const data = await res.json();
      const st = data.stations.find((s: { id: string }) => s.id === stationId) || data.stations[0];
      if (st) {
        setTanks(st.tanks);
        if (!fuelTypeId && st.tanks[0]) setFuelTypeId(st.tanks[0].fuelTypeId);
      }
    }
  }

  useEffect(() => {
    loadStation();
  }, [stationId]);

  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(async () => {
      const res = await fetch(`/api/transactions?stationId=${stationId}`);
      if (res.ok) {
        const data = await res.json();
        const found = data.transactions.find((t: { id: string }) => t.id === pending.transaction.id);
        if (found && found.status === "CONFIRMED") {
          setConfirmedMsg(`Confirmed! ${Number(found.litres).toFixed(2)}L sold • +${found.pointsAwarded} pts awarded.`);
          setPending(null);
          loadStation();
        }
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [pending, stationId]);

  async function searchCustomers(q: string) {
    setCustomerQuery(q);
    const res = await fetch(`/api/customers?query=${encodeURIComponent(q)}`);
    if (res.ok) {
      const data = await res.json();
      setCustomers(data.customers || []);
    }
  }

  async function handleGenerateQr(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setConfirmedMsg("");
    const res = await fetch("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        stationId,
        fuelTypeId,
        litres: Number(litres),
        customerId: selectedCustomerId || null,
        redemptionCode: redemptionCode.trim() || null,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Could not create sale.");
      return;
    }
    setPending(json);
  }

  async function handleCancel() {
    if (!pending) return;
    await fetch(`/api/transactions/${pending.transaction.id}/cancel`, { method: "POST" });
    setPending(null);
  }

  const selectedTank = tanks.find((t) => t.fuelTypeId === fuelTypeId);
  const estAmount = selectedTank ? ((Number(litres) || 0) * selectedTank.pricePerLitreCents) / 100 : 0;

  return (
    <div className="grid lg:grid-cols-12 gap-6">
      <div className="lg:col-span-7 bg-white border border-[#E4DFD1] rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-base text-[#0B2545] flex items-center gap-2">
          <Fuel className="w-5 h-5 text-[#F2A93B]" /> Log Fuel Sale &amp; Generate QR
        </h2>

        {confirmedMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-[#2E8B57]/30 text-[#2E8B57] text-sm font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> {confirmedMsg}
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-[#C0392B]/30 text-[#C0392B] text-sm font-semibold">
            {error}
          </div>
        )}

        <form onSubmit={handleGenerateQr} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="font-display text-xs text-[#5C6672] block mb-1">Fuel Type</label>
              <select
                value={fuelTypeId}
                onChange={(e) => setFuelTypeId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[#E4DFD1] text-sm"
              >
                {tanks.map((t) => (
                  <option key={t.id} value={t.fuelTypeId}>
                    {t.fuelType.name} (E{(t.pricePerLitreCents / 100).toFixed(2)}/L)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-display text-xs text-[#5C6672] block mb-1">Litres Dispensed</label>
              <input
                type="number"
                step="0.01"
                min="0.1"
                required
                value={litres}
                onChange={(e) => setLitres(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[#E4DFD1] text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="font-display text-xs text-[#5C6672] block mb-1">Customer (Optional — or scan to attach)</label>
              <input
                type="text"
                placeholder="Search phone, name or GAUGE-code"
                value={customerQuery}
                onChange={(e) => searchCustomers(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4DFD1] text-sm"
              />
              {customers.length > 0 && (
                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full mt-2 px-3 py-2 rounded-xl border border-[#E4DFD1] text-xs"
                >
                  <option value="">Any customer (scanner attaches)</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.user.name} ({c.memberCode} • {c.user.phone})
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <label className="font-display text-xs text-[#5C6672] block mb-1">Voucher Code (Optional)</label>
              <input
                type="text"
                placeholder="e.g. RDM-1A2B3C"
                value={redemptionCode}
                onChange={(e) => setRedemptionCode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4DFD1] text-sm font-mono uppercase"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#F7F4EC] flex items-center justify-between text-sm">
            <span className="text-[#5C6672]">Estimated Total</span>
            <span className="font-mono font-bold text-lg text-[#0B2545]">E{estAmount.toFixed(2)}</span>
          </div>

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-[#F2A93B] hover:bg-[#C9821A] text-[#0B2545] font-display font-bold text-sm"
          >
            Generate QR
          </button>
        </form>
      </div>

      <div className="lg:col-span-5 space-y-5">
        {pending ? (
          <div className="bg-white border-2 border-[#F2A93B] rounded-2xl p-6 text-center space-y-3">
            <span className="font-display text-xs text-[#C9821A]">Awaiting Customer Scan</span>
            <img src={pending.qrDataUrl} alt="Transaction QR" className="mx-auto w-52 h-52 rounded-xl border border-[#E4DFD1]" />
            <p className="font-mono text-lg font-bold text-[#0B2545]">
              Manual Code: {pending.transaction.manualCode}
            </p>
            <p className="text-xs text-[#5C6672] font-mono">
              {Number(pending.transaction.litres).toFixed(2)} L {pending.transaction.fuelType.name} • E{(pending.transaction.amountCents / 100).toFixed(2)} • +{pending.transaction.pointsAwarded} pts
            </p>
            <button
              onClick={handleCancel}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#C0392B] text-[#C0392B] font-display text-xs"
            >
              <XCircle className="w-4 h-4" /> Cancel Pending Sale
            </button>
          </div>
        ) : (
          <div className="bg-white border border-[#E4DFD1] rounded-2xl p-6 text-center text-xs text-[#5C6672]">
            <QrCode className="w-10 h-10 mx-auto text-[#E4DFD1] mb-2" />
            Generate a sale to display the single-use QR code for the customer.
          </div>
        )}

        <div className="bg-white border border-[#E4DFD1] rounded-2xl p-5">
          <h3 className="font-display text-xs text-[#5C6672] mb-3">Current Station Stock</h3>
          <div className="space-y-2">
            {tanks.map((t) => (
              <div key={t.id} className="flex items-center justify-between text-xs py-1.5 border-b border-[#F7F4EC]">
                <span className="font-semibold">{t.fuelType.name}</span>
                <span className="font-mono font-bold">
                  {t.currentLitres.toLocaleString()} / {t.capacityLitres.toLocaleString()} L
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
