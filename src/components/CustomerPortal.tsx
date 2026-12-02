"use client";

import { useEffect, useState } from "react";
import { GaugeDial } from "./GaugeDial";
import { QrCode, Gift, History, CheckCircle2, Camera } from "lucide-react";

interface LoyaltyData {
  customer: {
    id: string;
    memberCode: string;
    pointsBalance: number;
    lifetimePoints: number;
    tier: string;
  };
  ledger: { id: string; type: string; points: number; balanceAfter: number; note: string; createdAt: string }[];
  redemptions: { id: string; code: string; pointsSpent: number; valueAmountCents: number; status: string; reward: { name: string } }[];
  transactions: { id: string; litres: string; amountCents: number; pointsAwarded: number; confirmedAt: string; fuelType: { name: string }; station: { name: string } }[];
}

interface Reward {
  id: string;
  name: string;
  pointsCost: number;
  valueAmountCents: number;
}

export function CustomerPortal() {
  const [data, setData] = useState<LoyaltyData | null>(null);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [qrInput, setQrInput] = useState("");
  const [manualCode, setManualCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const [lRes, rRes] = await Promise.all([
      fetch("/api/customers/me/loyalty"),
      fetch("/api/rewards"),
    ]);
    if (lRes.ok) setData(await lRes.json());
    if (rRes.ok) {
      const rJson = await rRes.json();
      setRewards(rJson.rewards || []);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleConfirm(payload: { qrToken?: string; manualCode?: string; method: "QR_SCAN" | "MANUAL_CODE" }) {
    setError("");
    setMessage("");
    const res = await fetch("/api/transactions/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Confirmation failed.");
      return;
    }
    setMessage(
      json.alreadyConfirmed
        ? "Purchase already confirmed!"
        : `Confirmed! +${json.transaction.pointsAwarded} pts added. New balance: ${json.newBalance} pts.`
    );
    setQrInput("");
    setManualCode("");
    load();
  }

  async function startScanner() {
    setScanning(true);
    setError("");
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const scanner = new Html5Qrcode("qr-reader");
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: 220 },
        async (decodedText) => {
          await scanner.stop();
          setScanning(false);
          handleConfirm({ qrToken: decodedText, method: "QR_SCAN" });
        },
        () => {}
      );
    } catch {
      setScanning(false);
      setError("Camera unavailable. Enter the 6-digit manual code or token below.");
    }
  }

  async function handleRedeem(rewardId: string) {
    setError("");
    setMessage("");
    const res = await fetch("/api/redemptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rewardId }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Redemption failed.");
      return;
    }
    setMessage(`Redeemed! Show voucher code ${json.redemption.code} to the attendant.`);
    load();
  }

  if (!data) return <div className="text-sm text-[#5C6672]">Loading loyalty profile...</div>;

  return (
    <div className="space-y-6">
      {message && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-[#2E8B57]/30 text-[#2E8B57] text-sm font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {message}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-[#C0392B]/30 text-[#C0392B] text-sm font-semibold">
          {error}
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-5">
        <GaugeDial
          label={`Member ${data.customer.memberCode} • ${data.customer.tier}`}
          value={data.customer.pointsBalance}
          max={500}
          unit="pts"
          sublabel={`Lifetime: ${data.customer.lifetimePoints} pts (tier never downgrades on redeem)`}
          colorMode="points"
        />

        {/* Scan QR / Manual Code Card */}
        <div className="bg-white border border-[#E4DFD1] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm text-[#0B2545] flex items-center gap-2">
              <QrCode className="w-4 h-4 text-[#F2A93B]" /> Confirm Purchase at Pump
            </h2>
            <button
              onClick={startScanner}
              disabled={scanning}
              className="px-3 py-1.5 rounded-xl bg-[#F2A93B] hover:bg-[#C9821A] text-[#0B2545] font-display text-xs font-bold flex items-center gap-1.5"
            >
              <Camera className="w-3.5 h-3.5" /> {scanning ? "Scanning..." : "Scan QR"}
            </button>
          </div>

          <div id="qr-reader" className={scanning ? "w-full rounded-xl overflow-hidden" : "hidden"} />

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              maxLength={6}
              placeholder="6-digit manual code"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#E4DFD1] text-sm font-mono"
            />
            <button
              onClick={() => handleConfirm({ manualCode, method: "MANUAL_CODE" })}
              disabled={manualCode.length !== 6}
              className="px-3 py-2 rounded-xl bg-[#0B2545] disabled:opacity-40 text-white font-display text-xs"
            >
              Confirm Code
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Or paste QR token"
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#E4DFD1] text-xs font-mono"
            />
            <button
              onClick={() => handleConfirm({ qrToken: qrInput, method: "QR_SCAN" })}
              disabled={qrInput.length < 8}
              className="px-3 py-2 rounded-xl border border-[#0B2545] text-[#0B2545] disabled:opacity-40 font-display text-xs"
            >
              Submit Token
            </button>
          </div>
        </div>
      </div>

      {/* Rewards Catalog */}
      <div className="bg-white border border-[#E4DFD1] rounded-2xl p-5">
        <h2 className="font-display text-sm text-[#0B2545] mb-3 flex items-center gap-2">
          <Gift className="w-4 h-4 text-[#F2A93B]" /> Redeem Fuel Rewards
        </h2>
        <div className="grid sm:grid-cols-3 gap-3">
          {rewards.map((r) => (
            <div key={r.id} className="p-4 rounded-xl bg-[#F7F4EC] border border-[#E4DFD1] flex flex-col justify-between gap-3">
              <div>
                <p className="font-bold text-sm text-[#0B2545]">{r.name}</p>
                <p className="font-mono text-xs text-[#5C6672] mt-0.5">
                  {r.pointsCost} pts • Value E{(r.valueAmountCents / 100).toFixed(2)}
                </p>
              </div>
              <button
                onClick={() => handleRedeem(r.id)}
                disabled={data.customer.pointsBalance < r.pointsCost}
                className="w-full py-2 rounded-xl bg-[#0B2545] hover:bg-[#163864] disabled:opacity-40 text-white font-display text-xs"
              >
                Redeem
              </button>
            </div>
          ))}
        </div>

        {data.redemptions.length > 0 && (
          <div className="mt-4 pt-4 border-t border-[#E4DFD1]">
            <p className="font-display text-xs text-[#5C6672] mb-2">Your Vouchers</p>
            <div className="flex flex-wrap gap-2">
              {data.redemptions.map((rd) => (
                <span key={rd.id} className="px-3 py-1.5 rounded-xl bg-white border border-[#E4DFD1] text-xs font-mono">
                  <strong>{rd.code}</strong> ({rd.reward.name} • {rd.status})
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Ledger */}
      <div className="bg-white border border-[#E4DFD1] rounded-2xl p-5">
        <h2 className="font-display text-sm text-[#0B2545] mb-3 flex items-center gap-2">
          <History className="w-4 h-4 text-[#2E8B57]" /> Points Ledger
        </h2>
        <div className="space-y-2">
          {data.ledger.length === 0 ? (
            <p className="text-xs text-[#5C6672]">No points activity yet.</p>
          ) : (
            data.ledger.map((l) => (
              <div key={l.id} className="flex items-center justify-between py-2 border-b border-[#F7F4EC] text-xs">
                <div>
                  <span className="font-semibold text-[#0B2545]">{l.note}</span>
                  <span className="block text-[11px] text-[#5C6672]">{new Date(l.createdAt).toLocaleString()}</span>
                </div>
                <span className={`font-mono font-bold ${l.points >= 0 ? "text-[#2E8B57]" : "text-[#C0392B]"}`}>
                  {l.points >= 0 ? `+${l.points}` : l.points} pts
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
