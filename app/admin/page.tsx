"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AdminShell from "@/components/admin/AdminShell";
import { getBrowserSupabase } from "@/lib/supabase/browser";

const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(value) || 0);

type MetricState = { ordersTotal: number | null; pending: number | null; completed: number | null; cancelled: number | null; productsTotal: number | null; productsAvailable: number | null; revenue: number | null; avgOrder: number | null; notifAccepted: number | null; notifRefused: number | null; notifSubscribed: number | null; };

const initial: MetricState = { ordersTotal: null, pending: null, completed: null, cancelled: null, productsTotal: null, productsAvailable: null, revenue: null, avgOrder: null, notifAccepted: null, notifRefused: null, notifSubscribed: null };

function Card({ label, value, note, href }: { label: string; value: string; note: string; href?: string }) {
  const inner = (
    <div className="panel h-full p-4 sm:p-5">
      <span className="text-[0.82rem] text-[var(--muted)]">{label}</span>
      <strong className="mt-2 block font-display text-2xl leading-tight text-[var(--text)] sm:text-[2rem] break-words">{value}</strong>
      <small className="mt-2 block text-xs leading-5 text-[var(--muted)]">{note}</small>
    </div>
  );
  return href ? <Link href={href} className="block rounded-[14px] focus:outline-none focus:ring-2 focus:ring-[var(--gold)]">{inner}</Link> : inner;
}

export default function AdminDashboardPage() {
  const supabase = getBrowserSupabase();
  const [m, setM] = useState<MetricState>(initial);
  const [status, setStatus] = useState("Loading business data…");
  const [statusErr, setStatusErr] = useState(false);

  useEffect(() => {
    (async () => {
      setStatus("Loading all-time totals from Supabase…");
      setStatusErr(false);

      async function countRows(table: string, filters: Array<[string, string, any]> = []) {
        let query: any = supabase.from(table).select("id", { count: "exact", head: true });
        for (const [method, column, value] of filters) query = query[method](column, value);
        const res = await query;
        if (res.error) throw res.error;
        return res.count ?? 0;
      }

      async function loadRevenue() {
        let total = 0; let count = 0;
        for (let offset = 0; ; offset += 500) {
          const { data, error } = await supabase.from("orders").select("total").eq("status", "completed").order("created_at", { ascending: true }).range(offset, offset + 499);
          if (error) throw error;
          for (const row of data || []) { total += Number((row as any).total) || 0; count++; }
          if (!data || data.length < 500) break;
        }
        return { total, count };
      }

      const tasks = await Promise.allSettled([
        countRows("orders"),
        countRows("orders", [["eq", "status", "pending"]]),
        countRows("orders", [["eq", "status", "completed"]]),
        countRows("orders", [["in", "status", ["cancelled", "rejected"]]]),
        countRows("products"),
        countRows("products", [["eq", "available", true]]),
        countRows("customer_notification_preferences", [["eq", "preference", "accepted"]]),
        countRows("customer_notification_preferences", [["eq", "preference", "refused"]]),
        countRows("push_subscriptions", [["eq", "active", true]]),
        loadRevenue(),
      ]);

      const labels = ["orders","pending orders","completed orders","cancelled/rejected orders","products","available products","accepted preferences","refused preferences","active notification subscriptions","revenue"];
      const errors: string[] = [];
      const next: MetricState = { ...initial };
      tasks.forEach((result, index) => {
        if (result.status === "rejected") { errors.push(labels[index]); return; }
        const value = result.value as any;
        switch (index) {
          case 0: next.ordersTotal = value; break;
          case 1: next.pending = value; break;
          case 2: next.completed = value; break;
          case 3: next.cancelled = value; break;
          case 4: next.productsTotal = value; break;
          case 5: next.productsAvailable = value; break;
          case 6: next.notifAccepted = value; break;
          case 7: next.notifRefused = value; break;
          case 8: next.notifSubscribed = value; break;
          case 9: next.revenue = value.total; next.avgOrder = value.count ? value.total / value.count : 0; break;
        }
      });
      setM(next);
      if (errors.length) { setStatus("Some dashboard figures could not be loaded: " + errors.join(" · ")); setStatusErr(true); }
      else { setStatus("Dashboard updated from live records."); setStatusErr(false); }
    })().catch((e) => { setStatus("Could not load dashboard: " + (e?.message || "Unknown error")); setStatusErr(true); });
  }, [supabase]);

  const v = (n: number | null) => n === null ? "—" : String(n);

  return (
    <AdminShell title="Business dashboard" subtitle="A single view of orders, products, revenue and customer notification preferences.">
      <p className={`mb-6 rounded-xl border px-4 py-3 text-sm ${statusErr ? "border-red-900/50 bg-red-950/20 text-red-200" : "border-[var(--line)] bg-[var(--bg-elev-2)] text-[var(--muted)]"}`} role="status">{status}</p>

      <section className="mb-8" aria-labelledby="orders-heading">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 id="orders-heading" className="font-display text-2xl text-[var(--text)]">Orders overview</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">Live order counts from Supabase.</p>
          </div>
          <Link href="/admin/orders" className="text-sm text-[var(--gold)] hover:underline">Open orders</Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <Card label="Total orders" value={v(m.ordersTotal)} note="All recorded orders" href="/admin/orders" />
          <Card label="Pending" value={v(m.pending)} note="Awaiting completion or cancellation" href="/admin/orders" />
          <Card label="Completed" value={v(m.completed)} note="Delivered and picked-up orders" href="/admin/orders" />
          <Card label="Cancelled / rejected" value={v(m.cancelled)} note="Orders not fulfilled" href="/admin/orders" />
        </div>
      </section>

      <section className="mb-8" aria-labelledby="products-heading">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 id="products-heading" className="font-display text-2xl text-[var(--text)]">Products overview</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">Catalogue availability at a glance.</p>
          </div>
          <Link href="/admin/products" className="text-sm text-[var(--gold)] hover:underline">Open products</Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <Card label="Products in catalogue" value={v(m.productsTotal)} note="All saved products" href="/admin/products" />
          <Card label="Available products" value={v(m.productsAvailable)} note="Currently marked available" href="/admin/products" />
        </div>
      </section>

      <section className="mb-8" aria-labelledby="finance-heading">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 id="finance-heading" className="font-display text-2xl text-[var(--text)]">Finance overview</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">Revenue is based on completed order totals (not net profit).</p>
          </div>
          <Link href="/admin/finance" className="text-sm text-[var(--gold)] hover:underline">Open finance</Link>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
          <Card label="Recorded revenue" value={m.revenue === null ? "—" : money(m.revenue)} note="Sum of completed order totals" href="/admin/finance" />
          <Card label="Average completed order" value={m.avgOrder === null ? "—" : money(m.avgOrder)} note="Revenue divided by completed orders" href="/admin/finance" />
        </div>
      </section>

      <section className="mb-8" aria-labelledby="notifications-heading">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 id="notifications-heading" className="font-display text-2xl text-[var(--text)]">Customer notification preferences</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">Customer opt-in choices and active subscriptions.</p>
          </div>
          <Link href="/admin/notifications" className="text-sm text-[var(--gold)] hover:underline">Open notifications</Link>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
          <Card label="Agreed to notifications" value={v(m.notifAccepted)} note="Customers who accepted the prompt" href="/admin/notifications" />
          <Card label="Disagreed to notifications" value={v(m.notifRefused)} note="Customers who refused the prompt" href="/admin/notifications" />
          <Card label="Subscribed successfully" value={v(m.notifSubscribed)} note="Browser subscriptions currently recorded" href="/admin/notifications" />
        </div>
      </section>
    </AdminShell>
  );
}
