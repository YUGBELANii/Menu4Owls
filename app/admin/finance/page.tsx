"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { getBrowserSupabase } from "@/lib/supabase/browser";

function money(n: number) { return `₹${Number(n || 0).toFixed(2)}`; }

export default function AdminFinancePage() {
  const supabase = getBrowserSupabase();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState("Loading saved order records…");
  const [revenue, setRevenue] = useState(0);
  const [sources, setSources] = useState<{ label: string; total: number }[]>([]);

  async function run() {
    try {
      if (from && to && from > to) { setStatus("Start date must be before end date."); return; }
      setStatus("Loading saved order records…");
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const params = new URLSearchParams({ type: "finance-report" });
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      const res = await fetch(`/api/admin-content?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not load finance records.");
      const report = data?.report || { revenue: 0, completedCount: 0, totalCount: 0, sources: [] };
      setRevenue(Number(report.revenue || 0));
      setSources(Array.isArray(report.sources) ? report.sources : []);
      setStatus(`${report.completedCount ?? 0} completed order(s) among ${report.totalCount ?? 0} unique records.`);
    } catch (e: any) {
      console.error(e);
      setStatus(`Could not load finance records: ${e.message}`);
    }
  }

  useEffect(() => { run(); }, []); // eslint-disable-line

  return (
    <AdminShell title="Finance" subtitle="Completed-order revenue summary by date range and source.">
      <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <section className="panel min-w-0 max-w-full p-5">
          <h2 className="text-lg font-semibold">Filters</h2>
          <div className="mt-4 min-w-0 max-w-full space-y-4">
            <div><label className="label">From (IST day)</label><input className="input block w-full min-w-0 max-w-full box-border" type="date" value={from} onChange={e=>setFrom(e.target.value)} /></div>
            <div><label className="label">To (IST day)</label><input className="input block w-full min-w-0 max-w-full box-border" type="date" value={to} onChange={e=>setTo(e.target.value)} /></div>
            <button className="btn-primary w-full" onClick={run}>Run report</button>
            <p className="text-sm text-[var(--muted)]">{status}</p>
          </div>
        </section>
        <section className="panel min-w-0 max-w-full p-5">
          <h2 className="text-lg font-semibold">Revenue (completed orders)</h2>
          <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] p-5">
            <div className="text-sm text-[var(--muted)]">Total revenue</div>
            <div className="mt-2 break-words font-display text-3xl text-[var(--gold)] sm:text-4xl">{money(revenue)}</div>
          </div>
          <h3 className="mt-6 font-semibold">By source</h3>
          <div className="mt-3 space-y-2">
            {sources.length === 0 && <p className="text-sm text-[var(--muted)]">No completed order revenue in this period.</p>}
            {sources.map((s) => (
              <div key={s.label} className="flex flex-col gap-1 rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <span className="text-[var(--muted)]">{s.label}</span>
                <strong className="break-words text-[var(--text)]">{money(s.total)}</strong>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
