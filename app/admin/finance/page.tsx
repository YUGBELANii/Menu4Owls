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
  const [sources, setSources] = useState<[string, number][]>([]);

  async function run() {
    try {
      if (from && to && from > to) { setStatus("Start date must be before end date."); return; }
      setStatus("Loading saved order records…");
      let q: any = supabase.from("orders").select("*").order("created_at", { ascending: true });
      if (from) q = q.gte("created_at", new Date(`${from}T00:00:00+05:30`).toISOString());
      if (to) q = q.lt("created_at", new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 86400000).toISOString());
      const rows: any[] = [];
      const ids = new Set<string>();
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await q.range(offset, offset + 499);
        if (error) throw error;
        for (const row of data || []) if (row.id && !ids.has(String(row.id))) { ids.add(String(row.id)); rows.push(row); }
        if (!data || data.length < 500) break;
      }
      const completed = rows.filter(o => o.status === "completed");
      setRevenue(completed.reduce((sum, o) => sum + Number(o.total || 0), 0));
      const totals = new Map<string, number>();
      for (const row of completed) {
        const label = String(row.source || row.order_source || row.channel || "Source not recorded");
        totals.set(label, (totals.get(label) || 0) + Number(row.total || 0));
      }
      setSources([...totals.entries()].sort((a,b) => b[1]-a[1]));
      setStatus(`${completed.length} completed order(s) among ${rows.length} unique records.`);
    } catch (e: any) {
      console.error(e);
      setStatus(`Could not load finance records: ${e.message}`);
    }
  }

  useEffect(() => { run(); }, []); // eslint-disable-line

  return (
    <AdminShell title="Finance" subtitle="Completed-order revenue summary by date range and source.">
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <section className="panel p-5">
          <h2 className="text-lg font-semibold">Filters</h2>
          <div className="mt-4 space-y-4">
            <div><label className="label">From (IST day)</label><input className="input min-w-0" type="date" value={from} onChange={e=>setFrom(e.target.value)} /></div>
            <div><label className="label">To (IST day)</label><input className="input min-w-0" type="date" value={to} onChange={e=>setTo(e.target.value)} /></div>
            <button className="btn-primary w-full" onClick={run}>Run report</button>
            <p className="text-sm text-[var(--muted)]">{status}</p>
          </div>
        </section>
        <section className="panel p-5">
          <h2 className="text-lg font-semibold">Revenue (completed orders)</h2>
          <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] p-5">
            <div className="text-sm text-[var(--muted)]">Total revenue</div>
            <div className="mt-2 break-words font-display text-3xl text-[var(--gold)] sm:text-4xl">{money(revenue)}</div>
          </div>
          <h3 className="mt-6 font-semibold">By source</h3>
          <div className="mt-3 space-y-2">
            {sources.length === 0 && <p className="text-sm text-[var(--muted)]">No completed order revenue in this period.</p>}
            {sources.map(([label, total]) => (
              <div key={label} className="flex flex-col gap-1 rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <span className="text-[var(--muted)]">{label}</span>
                <strong className="break-words text-[var(--text)]">{money(total)}</strong>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
