"use client";

import { useEffect, useState } from "react";
import { CustomerPortal } from "@/components/CustomerPortal";
import { AttendantTerminal } from "@/components/AttendantTerminal";
import { ManagerDashboard } from "@/components/ManagerDashboard";
import { LogOut } from "lucide-react";

interface UserInfo {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  role: "CUSTOMER" | "ATTENDANT" | "MANAGER" | "ADMIN";
  stationId: string | null;
}

export default function HomePage() {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState<"login" | "register" | "otp">("login");

  const [identifier, setIdentifier] = useState("customer@gauge.sz");
  const [password, setPassword] = useState("password123");
  const [regForm, setRegForm] = useState({ name: "", phone: "+268", email: "", password: "" });
  const [otpTarget, setOtpTarget] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [devCodeHint, setDevCodeHint] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  async function fetchMe() {
    try {
      const res = await fetch("/api/me");
      if (res.ok) {
        const data = await res.json();
        setUser(data.user);
      } else {
        setUser(null);
      }
    } finally {
      setBooting(false);
    }
  }

  useEffect(() => {
    fetchMe();
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Login failed");
      await fetchMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(regForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Registration failed");
      if (data.otpSent && regForm.email) {
        setOtpTarget(regForm.email);
        if (data.devOtpCode) setDevCodeHint(data.devOtpCode);
        setNotice("Account created! Enter the 6-digit OTP sent to your email.");
        setTab("otp");
      }
      await fetchMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: otpTarget, code: otpCode, purpose: "VERIFY" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "OTP verification failed");
      setNotice("Verification successful!");
      setDevCodeHint("");
      await fetchMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
  }

  function fillDemo(email: string) {
    setTab("login");
    setIdentifier(email);
    setPassword("password123");
    setError("");
  }

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-[#5C6672]">
        Loading GAUGE...
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-[#0B2545] text-white border-b border-[#163864]">
        <div className="max-w-6xl mx-auto px-4 py-3.5 flex items-center justify-between">
          <div>
            <span className="font-display text-2xl font-bold tracking-wider text-[#F2A93B]">GAUGE</span>
            <span className="block text-[11px] text-slate-300">Fuel loyalty, measured. • Eswatini</span>
          </div>
          {user && (
            <div className="flex items-center gap-3">
              <span className="text-xs px-2.5 py-1 rounded-full bg-white/10 font-mono">
                {user.name} ({user.role})
              </span>
              <button
                onClick={handleLogout}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-display"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign Out
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-8">
        {!user ? (
          <div className="max-w-md mx-auto bg-white border border-[#E4DFD1] rounded-2xl p-6 shadow-sm">
            <div className="flex gap-1 bg-[#F7F4EC] p-1 rounded-xl mb-5">
              {(["login", "register", "otp"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => {
                    setTab(t);
                    setError("");
                  }}
                  className={`flex-1 py-2 rounded-lg font-display text-xs transition ${
                    tab === t ? "bg-[#0B2545] text-white" : "text-[#5C6672] hover:text-[#0B2545]"
                  }`}
                >
                  {t === "login" ? "Sign In" : t === "register" ? "Register" : "Verify OTP"}
                </button>
              ))}
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-[#C0392B]/30 text-[#C0392B] text-xs font-semibold">
                {error}
              </div>
            )}
            {notice && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-[#2E8B57]/30 text-[#2E8B57] text-xs font-semibold">
                {notice}
              </div>
            )}

            {tab === "login" && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="font-display text-xs text-[#5C6672] block mb-1">Email or Phone</label>
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E4DFD1] bg-[#F7F4EC]/50 text-sm focus:outline-none focus:ring-2 focus:ring-[#F2A93B]"
                  />
                </div>
                <div>
                  <label className="font-display text-xs text-[#5C6672] block mb-1">Password</label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E4DFD1] bg-[#F7F4EC]/50 text-sm focus:outline-none focus:ring-2 focus:ring-[#F2A93B]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-[#F2A93B] hover:bg-[#C9821A] text-[#0B2545] font-display font-bold text-sm transition"
                >
                  {loading ? "Signing in..." : "Sign In"}
                </button>

                <div className="pt-4 border-t border-[#E4DFD1]">
                  <p className="font-display text-[11px] text-[#5C6672] mb-2">Demo Accounts (password123)</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => fillDemo("customer@gauge.sz")} className="text-xs py-1.5 px-2 rounded-lg bg-[#F7F4EC] hover:bg-[#E4DFD1] font-medium">
                      Customer
                    </button>
                    <button type="button" onClick={() => fillDemo("attendant@gauge.sz")} className="text-xs py-1.5 px-2 rounded-lg bg-[#F7F4EC] hover:bg-[#E4DFD1] font-medium">
                      Attendant
                    </button>
                    <button type="button" onClick={() => fillDemo("manager@gauge.sz")} className="text-xs py-1.5 px-2 rounded-lg bg-[#F7F4EC] hover:bg-[#E4DFD1] font-medium">
                      Manager
                    </button>
                    <button type="button" onClick={() => fillDemo("owner@gauge.sz")} className="text-xs py-1.5 px-2 rounded-lg bg-[#F7F4EC] hover:bg-[#E4DFD1] font-medium">
                      Owner / Admin
                    </button>
                  </div>
                </div>
              </form>
            )}

            {tab === "register" && (
              <form onSubmit={handleRegister} className="space-y-3">
                <div>
                  <label className="font-display text-xs text-[#5C6672] block mb-1">Full Name</label>
                  <input type="text" required value={regForm.name} onChange={(e) => setRegForm({ ...regForm, name: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border border-[#E4DFD1] text-sm" placeholder="Thabo Mamba" />
                </div>
                <div>
                  <label className="font-display text-xs text-[#5C6672] block mb-1">Phone (Eswatini)</label>
                  <input type="text" required value={regForm.phone} onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border border-[#E4DFD1] text-sm font-mono" placeholder="+26876123456" />
                </div>
                <div>
                  <label className="font-display text-xs text-[#5C6672] block mb-1">Email (for OTP &amp; Receipts)</label>
                  <input type="email" value={regForm.email} onChange={(e) => setRegForm({ ...regForm, email: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border border-[#E4DFD1] text-sm" placeholder="name@example.com" />
                </div>
                <div>
                  <label className="font-display text-xs text-[#5C6672] block mb-1">Password</label>
                  <input type="password" required minLength={6} value={regForm.password} onChange={(e) => setRegForm({ ...regForm, password: e.target.value })} className="w-full px-3.5 py-2 rounded-xl border border-[#E4DFD1] text-sm" />
                </div>
                <button type="submit" disabled={loading} className="w-full py-3 rounded-xl bg-[#0B2545] text-white font-display font-bold text-sm">
                  {loading ? "Creating..." : "Create Member Account"}
                </button>
              </form>
            )}

            {tab === "otp" && (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div>
                  <label className="font-display text-xs text-[#5C6672] block mb-1">Email or Phone</label>
                  <input type="text" required value={otpTarget} onChange={(e) => setOtpTarget(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-[#E4DFD1] text-sm" />
                </div>
                <div>
                  <label className="font-display text-xs text-[#5C6672] block mb-1">6-Digit OTP</label>
                  <input type="text" required maxLength={6} value={otpCode} onChange={(e) => setOtpCode(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-[#E4DFD1] text-sm font-mono tracking-widest" placeholder="123456" />
                  {devCodeHint && (
                    <p className="text-[11px] text-[#C9821A] mt-1 font-mono">
                      Dev OTP preview (SMTP not configured): {devCodeHint}
                    </p>
                  )}
                </div>
                <button type="submit" disabled={loading} className="w-full py-3 rounded-xl bg-[#2E8B57] text-white font-display font-bold text-sm">
                  Verify Code
                </button>
              </form>
            )}
          </div>
        ) : user.role === "CUSTOMER" ? (
          <CustomerPortal />
        ) : user.role === "ATTENDANT" ? (
          <AttendantTerminal stationId={user.stationId || ""} />
        ) : (
          <ManagerDashboard defaultStationId={user.stationId || "all"} />
        )}
      </main>
    </div>
  );
}
