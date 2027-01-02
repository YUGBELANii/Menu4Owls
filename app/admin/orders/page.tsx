"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import type { Order, Product } from "@/lib/types";

function money(n: number) { return `₹${Number(n || 0).toFixed(2)}`; }

export default function AdminOrdersPage() {
  const supabase = getBrowserSupabase();
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(true);
  const hasLoadedRef = useRef(false);
  const loadInFlightRef = useRef(false);
  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  // manual order
  const [mName, setMName] = useState(""); const [mPhone, setMPhone] = useState(""); const [mSource, setMSource] = useState<"whatsapp"|"phone">("whatsapp");
  const [mFulfillment, setMFulfillment] = useState<"delivery"|"takeout">("delivery");
  const [mItems, setMItems] = useState<Record<string, number>>({});
  const [mBusy, setMBusy] = useState(false);

  async function authHeader(): Promise<Record<string, string>> {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  }

  async function load(options: { append?: boolean; silent?: boolean } = {}) {
    const append = Boolean(options.append);
    const silent = Boolean(options.silent);
    if (loadInFlightRef.current) return;
    loadInFlightRef.current = true;
    const pageOffset = append ? offset : 0;
    if (!silent && !hasLoadedRef.current) setLoading(true);
    if (!silent) setErr(null);
    try {
      const headers = await authHeader();
      const params = new URLSearchParams({ type: "orders", offset: String(pageOffset), limit: "50" });
      if (search.trim()) params.set("search", search.trim());
      if (dateFrom) params.set("from", dateFrom);
      if (dateTo) params.set("to", dateTo);
      const [oRes, pRes] = await Promise.all([
        fetch(`/api/admin-content?${params.toString()}`, { headers, cache: "no-store" }),
        fetch("/api/admin-content?type=products", { headers, cache: "no-store" }),
      ]);
      const oData = await oRes.json().catch(() => null);
      const pData = await pRes.json().catch(() => null);
      if (!oRes.ok) throw new Error(oData?.error || "Could not load orders.");
      if (!pRes.ok) throw new Error(pData?.error || "Could not load products.");
      const pageOrders = (oData?.orders || []) as Order[];
      if (!append) {
        const previouslyKnown = knownOrderIdsRef.current;
        const newOrders = pageOrders.filter(order => order.id && !previouslyKnown.has(order.id));
        if (previouslyKnown.size > 0 && newOrders.length > 0) {
          setMsg(`New order received${newOrders[0].order_token ? ` · ${newOrders[0].order_token}` : ""}.`);
        }
        knownOrderIdsRef.current = new Set(pageOrders.map(order => order.id).filter(Boolean));
        setOrders(pageOrders);
      } else {
        pageOrders.forEach(order => { if (order.id) knownOrderIdsRef.current.add(order.id); });
        setOrders(current => [...current, ...pageOrders]);
      }
      setOffset(pageOffset + pageOrders.length);
      setHasMore(Boolean(oData?.hasMore));
      setProducts((pData?.products || []) as any);
    } catch (e: any) {
      setErr(e?.message || "Could not load orders.");
    } finally {
      hasLoadedRef.current = true;
      loadInFlightRef.current = false;
      if (!silent) setLoading(false);
    }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line

  useEffect(() => {
    const timer = window.setTimeout(() => load(), 350);
    return () => window.clearTimeout(timer);
  }, [search, dateFrom, dateTo]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!autoRefreshEnabled) return;
    const timer = window.setInterval(() => { void load({ silent: true }); }, 15000);
    return () => window.clearInterval(timer);
  }, [autoRefreshEnabled, search, dateFrom, dateTo]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => filter === "all" ? orders : orders.filter(o => filter === "cancelled" ? ["cancelled", "canceled", "rejected"].includes(o.status) : o.status === filter), [orders, filter]);

  async function updateStatus(order: Order, status: "completed" | "cancelled") {
    setMsg(null); setErr(null);
    const res = await fetch("/api/admin-content", { method: "POST", headers: await authHeader(), body: JSON.stringify({ type: "order-status", id: order.id, status, expected_status: order.status }) });
    const data = await res.json().catch(() => null);
    if (!res.ok) { setErr(data?.error || "Could not update status."); return; }
    setMsg(`Order ${order.order_token || order.id} marked ${status}.`);
    await load();
  }

  async function updateFulfillment(order: Order, fulfillment_type: "delivery" | "takeout") {
    setMsg(null); setErr(null);
    const res = await fetch("/api/admin-content", { method: "POST", headers: await authHeader(), body: JSON.stringify({ type: "order-fulfillment", id: order.id, fulfillment_type }) });
    const data = await res.json().catch(() => null);
    if (!res.ok) { setErr(data?.error || "Could not update fulfillment."); return; }
    setMsg(`Fulfillment updated for ${order.order_token || order.id}.`);
    await load();
  }

  async function createManualOrder(e: React.FormEvent) {
    e.preventDefault();
    setMBusy(true); setMsg(null); setErr(null);
    try {
      const items = Object.entries(mItems).filter(([,q]) => q > 0).map(([id, qty]) => ({ id, qty }));
      if (!mName.trim()) throw new Error("Customer name is required.");
      if (!mPhone.trim()) throw new Error("Customer phone is required.");
      if (items.length === 0) throw new Error("Select at least one item.");
      const requestId = crypto.randomUUID();
      const { data, error } = await supabase.rpc("create_manual_order_with_token_v2", {
        p_request_id: requestId,
        p_customer_name: mName.trim(),
        p_customer_phone: mPhone.trim(),
        p_source: mSource,
        p_items: items,
        p_policy_accepted: true,
        p_fulfillment_type: mFulfillment,
      });
      if (error) throw error;
      setMsg(`Manual ${mFulfillment} order created. Token: ${data?.token || "N/A"}`);
      setMName(""); setMPhone(""); setMItems({});
      await load();
    } catch (e: any) { setErr(e?.message || "Could not create manual order."); }
    finally { setMBusy(false); }
  }

  const manualTotal = useMemo(() => {
    let subtotal = 0;
    for (const [id, qty] of Object.entries(mItems)) {
      const p = products.find(x => x.id === id);
      if (p && qty > 0) subtotal += Number(p.price) * qty;
    }
    return { subtotal, fee: mFulfillment === "delivery" ? 20 : 0, total: subtotal + (mFulfillment === "delivery" ? 20 : 0) };
  }, [mItems, products, mFulfillment]);

  return (
    <AdminShell title="Orders" subtitle="View, manage, and create orders.">
      {msg && <div className="mb-4 rounded-xl border border-emerald-900/50 bg-emerald-950/20 p-3 text-sm text-emerald-200">{msg}</div>}
      {err && <div className="mb-4 rounded-xl border border-red-900/50 bg-red-950/20 p-3 text-sm text-red-200">{err}</div>}

      <div className="grid w-full min-w-0 max-w-full grid-cols-1 gap-4 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)] xl:gap-6">
        <section className="panel box-border w-full min-w-0 max-w-full p-3 sm:p-5">
          <h2 className="text-lg font-semibold">Create manual order</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">For phone/WhatsApp orders taken by staff.</p>
          <form onSubmit={createManualOrder} className="mt-4 space-y-4">
            <div><label className="label">Customer name</label><input className="input" value={mName} onChange={e=>setMName(e.target.value)} required /></div>
            <div><label className="label">Customer phone</label><input className="input" value={mPhone} onChange={e=>setMPhone(e.target.value)} required /></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><label className="label">Source</label>
                <select className="input" value={mSource} onChange={e=>setMSource(e.target.value as any)}>
                  <option value="whatsapp">WhatsApp</option><option value="phone">Phone</option>
                </select></div>
              <div><label className="label">Fulfillment</label>
                <select className="input" value={mFulfillment} onChange={e=>setMFulfillment(e.target.value as any)}>
                  <option value="delivery">Delivery</option><option value="takeout">Takeout</option>
                </select></div>
            </div>
            <details open className="rounded-xl border border-[var(--line)] bg-[var(--bg-elev)]">
              <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-[var(--text)]">Items <span className="font-normal text-[var(--muted)]">(tap to expand/collapse)</span></summary>
              <div className="space-y-2 overflow-x-hidden border-t border-[var(--line)] p-2 sm:max-h-72 sm:overflow-y-auto sm:p-3">
                {products.filter(p => p.available !== false).map(p => (
                  <div key={p.id} className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-[var(--line-soft)] bg-[var(--bg-elev)] px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 basis-36">
                      <span className="block truncate font-medium text-[var(--text)]">{p.name}</span>
                      <span className="text-xs text-[var(--muted)]">{money(Number(p.price))}</span>
                    </span>
                    <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
                      <button type="button" className="btn-secondary h-9 w-9 px-0" aria-label={`Decrease ${p.name}`} onClick={() => setMItems(prev => ({...prev, [p.id]: Math.max(0, (prev[p.id] || 0) - 1)}))}>−</button>
                      <input type="number" min={0} max={99} className="input w-12 px-1 py-1.5 text-center sm:w-14" value={mItems[p.id] || 0} onChange={e=>setMItems(prev => ({...prev, [p.id]: Math.max(0, Math.min(99, Number(e.target.value || 0)))}))} />
                      <button type="button" className="btn-secondary h-9 w-9 px-0" aria-label={`Increase ${p.name}`} onClick={() => setMItems(prev => ({...prev, [p.id]: Math.min(99, (prev[p.id] || 0) + 1)}))}>+</button>
                    </div>
                  </div>
                ))}
                {products.length === 0 && <div className="text-sm text-[var(--muted)]">No products loaded.</div>}
              </div>
            </details>
            <div className="rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] p-3 text-sm">
              <div className="flex justify-between"><span className="text-[var(--muted)]">Subtotal</span><span>{money(manualTotal.subtotal)}</span></div>
              <div className="flex justify-between"><span className="text-[var(--muted)]">Fee</span><span>{money(manualTotal.fee)}</span></div>
              <div className="mt-1 flex justify-between font-semibold"><span>Total</span><span className="text-[var(--gold)]">{money(manualTotal.total)}</span></div>
            </div>
            <button className="btn-primary w-full" disabled={mBusy} type="submit">{mBusy ? "Creating..." : "Create manual order"}</button>
          </form>
        </section>

        <section className="panel box-border min-w-0 max-w-full p-3 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2"><h2 className="text-lg font-semibold">Recent orders</h2><span className="badge bg-white/5 text-[var(--muted)] ring-1 ring-[var(--line)]">{autoRefreshEnabled ? "Auto-refresh · 15s" : "Auto-refresh paused"}</span></div>
            <div className="flex flex-wrap items-center gap-2">
              <input className="input w-full sm:w-48" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search token / customer" aria-label="Search orders" />
              <input type="date" className="input w-full sm:w-auto" value={dateFrom} onChange={e => setDateFrom(e.target.value)} aria-label="Orders from date" />
              <input type="date" className="input w-full sm:w-auto" value={dateTo} onChange={e => setDateTo(e.target.value)} aria-label="Orders to date" />
              <select className="input w-full sm:w-auto" value={filter} onChange={e=>setFilter(e.target.value)}>
                <option value="all">All</option>
                <option value="pending">Pending</option>
                <option value="confirmed">Confirmed</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
                <option value="rejected">Rejected</option>
              </select>
              <button className="btn-secondary" onClick={() => setAutoRefreshEnabled(value => !value)}>{autoRefreshEnabled ? "Pause auto-refresh" : "Resume auto-refresh"}</button>
              <button className="btn-secondary" onClick={() => void load()}>Refresh</button>
            </div>
          </div>
          {loading && orders.length === 0 ? <p className="mt-4 text-[var(--muted)]">Loading orders...</p> : (
            <div className="mt-4 space-y-4">
              {filtered.length === 0 && <p className="text-[var(--muted)]">No orders found.</p>}
              {filtered.map(order => (
                <div key={order.id} className="rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] p-4">
                  <div className="grid w-full min-w-0 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{order.order_token || "No token"}</span>
                        <span className="badge bg-white/5 text-[var(--muted)] ring-1 ring-[var(--line)]">{order.status}</span>
                        <span className="badge bg-white/5 text-[var(--muted)] ring-1 ring-[var(--line)]">{order.fulfillment_type || "delivery"}</span>
                        {order.source && <span className="badge bg-white/5 text-[var(--muted)] ring-1 ring-[var(--line)]">{order.source}</span>}
                      </div>
                      <div className="mt-1 break-words text-xs text-[var(--muted)]">{new Date(order.created_at).toLocaleString()} {order.customer_name ? `· ${order.customer_name}` : ""} {order.customer_phone ? `· ${order.customer_phone}` : ""}</div>
                    </div>
                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-left sm:block sm:text-right">
                      <div className="font-semibold text-[var(--gold)]">{money(Number(order.total))}</div>
                      <div className="min-w-0 break-words text-xs text-[var(--muted)]">Subtotal {money(Number(order.subtotal))} · Fee {money(Number(order.delivery_fee))}</div>
                    </div>
                  </div>
                  <div className="mt-3 min-w-0 break-words [overflow-wrap:anywhere] text-sm text-[var(--muted)]">
                    {Array.isArray(order.items) ? order.items.map((it: any, idx: number) => (
                      <span key={idx}>{idx > 0 ? ", " : ""}{it.name} x{it.qty}</span>
                    )) : <span>Items unavailable</span>}
                  </div>
                  <div className="mt-4 grid min-w-0 grid-cols-1 gap-2 sm:flex sm:flex-wrap">
                    {["pending","confirmed"].includes(order.status) && (
                      <>
                        <button className="btn-secondary w-full sm:w-auto" onClick={() => updateStatus(order, "completed")}>Mark completed</button>
                        <button className="btn-danger w-full sm:w-auto" onClick={() => updateStatus(order, "cancelled")}>Cancel</button>
                      </>
                    )}
                    <button className="btn-secondary w-full sm:w-auto" onClick={() => updateFulfillment(order, order.fulfillment_type === "takeout" ? "delivery" : "takeout")}>
                      Switch to {order.fulfillment_type === "takeout" ? "delivery" : "takeout"}
                    </button>
                  </div>
                </div>
              ))}
              {hasMore && <button className="btn-secondary w-full" disabled={loading} onClick={() => load({ append: true })}>{loading ? "Loading…" : "Load older orders"}</button>}
            </div>
          )}
        </section>
      </div>
    </AdminShell>
  );
}
