"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { useAdminAuth } from "@/components/admin/AdminAuthGate";
import { getBrowserSupabase } from "@/lib/supabase/browser";

function toLocal(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso); if (!Number.isFinite(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
function fromLocal(v: string) { if (!v) return null; const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toISOString() : null; }
const DEFAULTS = {
  operating_mode: "schedule",
  opening_time: "18:00",
  closing_time: "03:00",
  override_mode: "closed_today",
  override_start: "",
  override_end: "",
  expires_at: "",
  open_message: "🟢 OPEN — Orders accepted",
  closed_message: "🔴 CLOSED — Opens at 6:00 PM",
  late_message: "Opening later today.",
};

export default function AdminStoreStatusPage() {
  const supabase = getBrowserSupabase();
  const { sessionEmail } = useAdminAuth();
  const [form, setForm] = useState<any>(DEFAULTS);
  const [status, setStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function authHeader(): Promise<Record<string, string>> {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  }
  async function load() {
    setLoading(true); setErr(null);
    try {
      const res = await fetch("/api/admin-content?type=settings", { headers: await authHeader(), cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not load settings.");
      const s = data.settings || {};
      setForm({
        operating_mode: s.operating_mode || "schedule",
        opening_time: (s.opening_time || "18:00:00").slice(0,5),
        closing_time: (s.closing_time || "03:00:00").slice(0,5),
        override_mode: s.override_mode || "closed_today",
        override_start: toLocal(s.override_start),
        override_end: toLocal(s.override_end),
        expires_at: toLocal(s.expires_at),
        open_message: s.open_message || DEFAULTS.open_message,
        closed_message: s.closed_message || DEFAULTS.closed_message,
        late_message: s.late_message || DEFAULTS.late_message,
      });
      const st = await fetch("/api/admin-content", { cache: "no-store" }).then(r=>r.json()).catch(()=>null);
      setStatus(st);
    } catch (e: any) { setErr(e.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line

  function set<K extends string>(k: K, v: any) { setForm((p: any) => ({ ...p, [k]: v })); }

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null); setErr(null);
    try {
      const body = {
        type: "settings",
        operating_mode: form.operating_mode,
        opening_time: form.opening_time,
        closing_time: form.closing_time,
        override_mode: form.override_mode,
        override_start: fromLocal(form.override_start),
        override_end: fromLocal(form.override_end),
        expires_at: fromLocal(form.expires_at),
        open_message: form.open_message,
        closed_message: form.closed_message,
        late_message: form.late_message,
      };
      const res = await fetch("/api/admin-content", { method: "POST", headers: await authHeader(), body: JSON.stringify(body) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not save settings.");
      setStatus(data);
      setMsg("Store settings saved.");
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  async function setManualStoreState(action: "close" | "open") {
    setBusy(true); setMsg(null); setErr(null);
    try {
      const res = await fetch("/api/admin-content", {
        method: "POST",
        headers: await authHeader(),
        body: JSON.stringify({ type: "store-control", action }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not update cafe status.");
      setStatus(data.status);
      setMsg(action === "close" ? "Cafe closed. Online ordering is disabled." : "Manual closure removed. The normal schedule now controls opening.");
    } catch (e: any) {
      setErr(e.message || "Could not update cafe status.");
    } finally {
      setBusy(false);
    }
  }

  async function quickReopen() {
    setForm((p: any) => ({ ...p, operating_mode: "schedule" }));
    setTimeout(() => { /* user clicks save */ }, 0);
    setMsg("Switched to schedule mode. Click Save settings to apply.");
  }

  return (
    <AdminShell title="Store Status" subtitle="Control opening hours, overrides, and storefront status messages.">
      {msg && <div className="mb-4 rounded-xl border border-emerald-900/50 bg-emerald-950/20 p-3 text-sm text-emerald-200">{msg}</div>}
      {err && <div className="mb-4 rounded-xl border border-red-900/50 bg-red-950/20 p-3 text-sm text-red-200">{err}</div>}

      <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
        <section className="panel min-w-0 max-w-full p-5">
          {loading ? <p className="text-[var(--muted)]">Loading settings...</p> : (
            <form onSubmit={save} className="min-w-0 max-w-full space-y-5 pr-5">
              <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="label">Operating mode</label>
                  <select className="input block w-full min-w-0 max-w-full box-border" value={form.operating_mode} onChange={e=>set("operating_mode", e.target.value)}>
                    <option value="schedule">Schedule</option>
                    <option value="override">Override</option>
                  </select>
                </div>
                <div>
                  <label className="label">Override mode</label>
                  <select className="input" value={form.override_mode} onChange={e=>set("override_mode", e.target.value)} disabled={form.operating_mode !== "override"}>
                    <option value="open">Open</option>
                    <option value="closed">Closed</option>
                    <option value="late">Late</option>
                    <option value="closed_today">Closed today</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div><label className="label">Opening time</label><input className="input block w-full min-w-0 max-w-full box-border" type="time" value={form.opening_time} onChange={e=>set("opening_time", e.target.value)} required /></div>
                <div><label className="label">Closing time</label><input className="input" type="time" value={form.closing_time} onChange={e=>set("closing_time", e.target.value)} required /></div>
              </div>

              <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-3">
                <div><label className="label">Override start</label><input className="input block w-full min-w-0 max-w-full box-border" type="datetime-local" value={form.override_start} onChange={e=>set("override_start", e.target.value)} /></div>
                <div><label className="label">Override end</label><input className="input" type="datetime-local" value={form.override_end} onChange={e=>set("override_end", e.target.value)} /></div>
                <div><label className="label">Override expiry (required for overrides)</label><input className="input" type="datetime-local" value={form.expires_at} onChange={e=>set("expires_at", e.target.value)} /></div>
              </div>

              <div><label className="label">Open message</label><input className="input" value={form.open_message} onChange={e=>set("open_message", e.target.value)} maxLength={250} required /></div>
              <div><label className="label">Closed message</label><input className="input" value={form.closed_message} onChange={e=>set("closed_message", e.target.value)} maxLength={250} required /></div>
              <div><label className="label">Late message</label><input className="input" value={form.late_message} onChange={e=>set("late_message", e.target.value)} maxLength={250} required /></div>

              <div className="flex flex-wrap gap-2">
                <button className="btn-primary" type="submit" disabled={busy}>{busy ? "Saving..." : "Save settings"}</button>
                <button type="button" className="btn-secondary" onClick={quickReopen}>Switch to schedule</button>
                <button type="button" className="btn-secondary" onClick={load}>Reload</button>
              </div>
            </form>
          )}
        </section>

        <section className="panel min-w-0 max-w-full p-5">
          <h2 className="text-lg font-semibold">Current public status</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">This is what the storefront uses.</p>
          <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] p-4">
            <div className={`text-sm font-semibold ${status?.is_open ? "text-emerald-300" : "text-red-300"}`}>{status?.is_open ? "OPEN" : "CLOSED"}</div>
            <p className="mt-2 text-sm text-[var(--muted)]">{status?.message || "No status loaded."}</p>
            {status?.is_late && <p className="mt-2 text-xs text-amber-200">Late opening is active.</p>}
          </div>
          <p className="mt-4 text-xs text-[var(--muted)]">Checkout uses this server-side status as the authority. The storefront also checks it before opening WhatsApp.</p>
          <div className="mt-5 border-t border-[var(--line)] pt-5">
            <h3 className="text-base font-semibold text-[var(--text)]">Manual cafe control</h3>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {status?.manual_closed ? "A manual closure is active. The normal schedule cannot reopen the cafe." : "No manual closure is active. The normal schedule or an existing override controls availability."}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {!status?.manual_closed ? (
                <button type="button" className="btn-secondary" disabled={busy} onClick={() => void setManualStoreState("close")}>
                  {busy ? "Updating…" : "Close cafe now"}
                </button>
              ) : sessionEmail.trim().toLowerCase() === "rajbelani449@gmail.com" ? (
                <button type="button" className="btn-primary" disabled={busy} onClick={() => void setManualStoreState("open")}>
                  {busy ? "Updating…" : "Reopen cafe"}
                </button>
              ) : (
                <p className="text-sm text-amber-200">Only the designated owner can reopen the cafe.</p>
              )}
            </div>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
