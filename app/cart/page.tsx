"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import SiteHeader from "@/components/storefront/SiteHeader";
import type { Product, StoreStatus } from "@/lib/types";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { useStoreContact } from "@/lib/use-store-contact";
import { buildWhatsAppMessage, cartCount, cartSubtotal, getOrCreateRequestId, hasInvalidChai } from "@/lib/cart";
import { useCart } from "@/lib/use-cart";
import { PRODUCT_IMAGES_ENABLED } from "@/lib/feature-flags";

function formatMoney(n: number) { return `₹${Number(n).toFixed(2)}`; }

export default function CartPage() {
  const { cart, fulfillment, setFulfillment, changeQty, removeItem, clearCart, addItem } = useCart();
  const [menuProducts, setMenuProducts] = useState<Product[]>([]);
  const [status, setStatus] = useState<StoreStatus>({ is_open: false, is_late: false, message: "Checking store status..." });
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [deliveryRate, setDeliveryRate] = useState(20);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const { refresh: refreshWhatsAppNumber } = useStoreContact();

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const supabase = getBrowserSupabase();
        const { data } = await supabase.from("products").select("id,name,price,category,image_url,description,available").eq("available", true);
        if (active && data) setMenuProducts(data as Product[]);
      } catch {}
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/admin-content", { cache: "no-store" });
        const data = await res.json();
        if (res.ok && typeof data?.is_open === "boolean") setStatus({ is_open: data.is_open, is_late: !!data.is_late, message: data.message || "" });
      } catch {}
    })();
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch("/api/admin-content?type=delivery-rate-public", { cache: "no-store" });
        const data = await response.json().catch(() => null);
        if (active && response.ok && Number.isFinite(Number(data?.delivery_fee)) && Number(data.delivery_fee) >= 0) setDeliveryRate(Number(data.delivery_fee));
      } catch {}
    })();
    return () => { active = false; };
  }, []);

  const subtotal = cartSubtotal(cart);
  const fee = fulfillment === "delivery" ? deliveryRate : 0;
  const total = subtotal + fee;
  const invalidChai = hasInvalidChai(cart);

  const suggestions = useMemo(() => {
    if (!cart.length || !menuProducts.length) return [];
    const productById = new Map(menuProducts.map((product) => [product.id, product]));
    const categories = cart.map((item) => (productById.get(item.id)?.category || "").toLowerCase());
    const priorities: string[] = [];
    if (categories.some((category) => category.includes("burger"))) priorities.push("fries", "beverages", "coffee");
    if (categories.some((category) => category.includes("pizza"))) priorities.push("beverages", "fries");
    if (categories.some((category) => category.includes("sandwich"))) priorities.push("fries", "beverages", "coffee");
    if (categories.some((category) => category.includes("momo"))) priorities.push("beverages", "fries");
    if (categories.some((category) => category.includes("maggi") || category.includes("noodle"))) priorities.push("beverages");
    if (!priorities.length) priorities.push("beverages", "fries");
    const uniquePriorities = Array.from(new Set(priorities));
    const cartIds = new Set(cart.map((item) => item.id));
    return menuProducts
      .filter((product) => product.available !== false && !cartIds.has(product.id))
      .map((product) => ({ product, rank: uniquePriorities.findIndex((category) => (product.category || "").toLowerCase().includes(category)) }))
      .filter((entry) => entry.rank >= 0)
      .sort((a, b) => a.rank - b.rank || a.product.name.localeCompare(b.product.name))
      .slice(0, 4)
      .map((entry) => entry.product);
  }, [cart, menuProducts]);

  async function checkout() {
    if (busy) return;
    setBusy(true); setNotice(null);
    try {
      try { const w = window as any; if (typeof w.askCustomerPushOptIn === "function") await w.askCustomerPushOptIn(); } catch {}
      if (!policyAccepted) throw new Error("Please accept the Refund & Order Policy before ordering.");
      if (cart.length === 0) throw new Error("Your cart is empty.");
      if (invalidChai) throw new Error("Chai orders require a minimum of 5 cups.");
      const stRes = await fetch("/api/admin-content", { cache: "no-store" });
      const st = await stRes.json().catch(() => null);
      if (stRes.ok && typeof st?.is_open === "boolean") setStatus({ is_open: st.is_open, is_late: !!st.is_late, message: st.message || "" });
      const isOpen = stRes.ok && typeof st?.is_open === "boolean" ? st.is_open : status.is_open;
      if (!isOpen) throw new Error((st?.message) || status.message || "Owlz Corner is currently closed.");
      // Resolve the current business number before creating the order.
      const whatsappNumber = await refreshWhatsAppNumber();
      const { requestId, orderItems } = getOrCreateRequestId(cart);
      try { (window as any).va?.("event", { name: "Checkout Started" }); } catch {}
      const res = await fetch("/api/create-order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ request_id: requestId, items: orderItems, fulfillment_type: fulfillment, policy_accepted: true }) });
      const result = await res.json().catch(() => null);
      if (!res.ok || !result?.token || !result?.order_id) {
        const message = result?.error || "Couldn't create your order. Please try again.";
        if (result?.token && result?.order_id) throw new Error(`${message} (Order token: ${result.token})`);
        throw new Error(message);
      }
      try { (window as any).va?.("event", { name: "Order Token Created" }); } catch {}
      const trustedTotal = Number.isFinite(Number(result.total)) ? Number(result.total) : total;
      const trustedFee = Number.isFinite(Number(result.delivery_fee)) ? Number(result.delivery_fee) : fee;
      const msg = buildWhatsAppMessage({ token: result.token, cart, fulfillment, total: trustedTotal, deliveryFee: trustedFee });
      try { const sorted = cart.map(({ id, qty }) => ({ id, qty })).sort((a,b)=>a.id.localeCompare(b.id)); sessionStorage.removeItem("owlzz_checkout_request_" + JSON.stringify(sorted)); } catch {}
      try { (window as any).va?.("event", { name: "WhatsApp Order Opened" }); } catch {}
      window.location.href = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(msg)}`;
    } catch (e: any) {
      try { (window as any).va?.("event", { name: "Checkout Failed" }); } catch {}
      setNotice(e?.message || "Checkout failed. Please try again.");
    }
    finally { setBusy(false); }
  }

  const canCheckout = !busy && cart.length > 0 && !invalidChai && status.is_open;

  return (
    <div className="min-h-screen bg-[var(--bg)] pb-32">
      <SiteHeader variant="checkout" />

      <main className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-8">
        <div className="mb-5 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--gold)]">Checkout</p>
            <h1 className="mt-1 break-words font-display text-2xl leading-tight text-[var(--text)] sm:text-3xl">Your order</h1>
            <p className="mt-1 text-sm text-[var(--muted)]">{cartCount(cart)} {cartCount(cart) === 1 ? "item" : "items"} in your cart</p>
          </div>
          <span className={`inline-flex max-w-full flex-wrap items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold ${status.is_open ? "bg-emerald-900/30 text-emerald-300 ring-1 ring-emerald-700/40" : "bg-red-900/25 text-red-300 ring-1 ring-red-800/40"}`}>
            <span className={`h-2 w-2 shrink-0 rounded-full ${status.is_open ? "bg-emerald-400" : "bg-red-400"}`} aria-hidden="true" />
            {status.is_open ? "Open · Orders accepted" : status.message || "Closed"}
          </span>
        </div>

        {cart.length === 0 ? (
          <section className="panel rounded-2xl p-8 text-center">
            <p className="text-[var(--muted)]">Your cart is empty.</p>
            <Link href="/" className="btn-primary mt-4 inline-flex">Browse menu</Link>
          </section>
        ) : (
          <div className="space-y-4">
            <section className="panel overflow-hidden rounded-2xl">
              <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3 sm:px-5">
                <h2 className="font-semibold text-[var(--text)]">Items in your order</h2>
                <button className="text-xs font-medium text-red-300 hover:text-red-200" onClick={clearCart}>Clear cart</button>
              </div>
              <div className="divide-y divide-[var(--line)]">
                {cart.map((item) => (
                  <div key={item.id} className="flex items-center gap-3 px-4 py-3 sm:gap-4 sm:px-5">
                    {PRODUCT_IMAGES_ENABLED && (item.image_url
                      ? <img src={item.image_url} alt={item.name} className="h-14 w-14 shrink-0 rounded-xl object-cover sm:h-16 sm:w-16" />
                      : <div className="h-14 w-14 shrink-0 rounded-xl bg-[var(--bg-elev-2)] sm:h-16 sm:w-16" />)}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--text)] sm:text-base">{item.name}</p>
                      <p className="mt-0.5 text-xs text-[var(--muted)]">{formatMoney(item.price)} each</p>
                      <button onClick={() => removeItem(item.id)} className="mt-1 text-xs text-[var(--muted)] underline decoration-[var(--line)] underline-offset-2 hover:text-red-300">Remove</button>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <span className="text-sm font-semibold text-[var(--text)]">{formatMoney(item.price * item.qty)}</span>
                      <div className="flex h-8 items-center gap-3 rounded-lg border border-[var(--line)] bg-[var(--bg-elev-2)] px-2">
                        <button className="min-w-4 text-lg leading-none text-[var(--gold)]" aria-label={`Decrease ${item.name}`} onClick={() => changeQty(item.id, -1)}>−</button>
                        <span className="min-w-3 text-center text-xs font-semibold tabular-nums">{item.qty}</span>
                        <button className="min-w-4 text-lg leading-none text-[var(--gold)]" aria-label={`Increase ${item.name}`} onClick={() => changeQty(item.id, 1)}>+</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="border-t border-[var(--line)] px-4 py-3 sm:px-5">
                <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--gold)] hover:opacity-80">＋ Add more items</Link>
              </div>
            </section>

            {suggestions.length > 0 && (
              <section className="panel rounded-2xl p-4 sm:p-5">
                <div className="mb-3">
                  <h2 className="text-base font-semibold text-[var(--text)]">Goes well with your order</h2>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">A few picks that complement what you added.</p>
                </div>
                <div className="divide-y divide-[var(--line)]">
                  {suggestions.map((product) => (
                    <div key={product.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                      {PRODUCT_IMAGES_ENABLED && product.image_url ? (
                        <img src={product.image_url} alt={product.name} className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-elev-2)] text-lg" aria-hidden="true">
                          {String(product.category || "").toLowerCase().includes("fries") ? "🍟" : String(product.category || "").toLowerCase().includes("beverage") ? "🥤" : "☕"}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-[var(--text)]">{product.name}</p>
                        <p className="text-xs text-[var(--muted)]">{formatMoney(Number(product.price))}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => addItem({ id: product.id, name: product.name, price: Number(product.price), image_url: product.image_url }, 1)}
                        className="rounded-lg border border-[var(--gold)]/50 px-3 py-1.5 text-xs font-semibold text-[var(--gold)] transition hover:bg-[rgba(212,168,83,0.10)]"
                        aria-label={`Add ${product.name} to your order`}
                      >
                        + Add
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="panel rounded-2xl p-4 sm:p-5">
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">How would you like your order?</h2>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" aria-pressed={fulfillment === "delivery"} onClick={() => setFulfillment("delivery")} className={`flex min-h-[76px] items-center gap-3 rounded-xl border px-3 py-3 text-left transition ${fulfillment === "delivery" ? "border-[var(--gold)] bg-[rgba(212,168,83,0.10)] ring-1 ring-[var(--gold)]" : "border-[var(--line)] bg-[var(--bg-elev-2)] hover:border-[var(--gold)]/50"}`}>
                  <span className="text-2xl" aria-hidden="true">🛵</span>
                  <span><span className="block text-sm font-semibold text-[var(--text)]">Delivery</span><span className="mt-0.5 block text-xs text-[var(--muted)]">Fee {formatMoney(deliveryRate)}</span></span>
                  {fulfillment === "delivery" && <span className="ml-auto text-sm text-[var(--gold)]">✓</span>}
                </button>
                <button type="button" aria-pressed={fulfillment === "takeout"} onClick={() => setFulfillment("takeout")} className={`flex min-h-[76px] items-center gap-3 rounded-xl border px-3 py-3 text-left transition ${fulfillment === "takeout" ? "border-[var(--gold)] bg-[rgba(212,168,83,0.10)] ring-1 ring-[var(--gold)]" : "border-[var(--line)] bg-[var(--bg-elev-2)] hover:border-[var(--gold)]/50"}`}>
                  <span className="text-2xl" aria-hidden="true">🛍️</span>
                  <span><span className="block text-sm font-semibold text-[var(--text)]">Takeout</span><span className="mt-0.5 block text-xs text-[var(--muted)]">Free pickup</span></span>
                  {fulfillment === "takeout" && <span className="ml-auto text-sm text-[var(--gold)]">✓</span>}
                </button>
              </div>
            </section>

            <section className="panel rounded-2xl px-4 py-3 sm:px-5">
              <details>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[rgba(212,168,83,0.12)] text-[var(--gold)]">₹</span>
                    <span><span className="block text-sm font-semibold text-[var(--text)]">Bill details</span><span className="block text-xs text-[var(--muted)]">Includes {fulfillment === "delivery" ? "delivery" : "free pickup"}</span></span>
                  </span>
                  <span className="flex items-center gap-3"><strong className="text-base text-[var(--gold)]">{formatMoney(total)}</strong><span className="text-[var(--muted)]">⌄</span></span>
                </summary>
                <div className="mt-3 space-y-2 border-t border-[var(--line)] pt-3 text-sm">
                  <div className="flex justify-between"><span className="text-[var(--muted)]">Item total</span><span>{formatMoney(subtotal)}</span></div>
                  <div className="flex justify-between"><span className="text-[var(--muted)]">{fulfillment === "delivery" ? "Delivery fee" : "Pickup fee"}</span><span>{formatMoney(fee)}</span></div>
                  <div className="flex justify-between border-t border-[var(--line)] pt-2 font-semibold"><span>Total to pay</span><span className="text-[var(--gold)]">{formatMoney(total)}</span></div>
                </div>
              </details>
            </section>

            {invalidChai && <p className="rounded-xl border border-amber-800/60 bg-amber-950/30 p-3 text-sm text-amber-200">Chai orders require a minimum of 5 cups.</p>}

            <section className="panel rounded-2xl p-4 sm:p-5">
              <label className="flex cursor-pointer items-start gap-3 text-sm text-[var(--muted)]">
                <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#d4a853]" checked={policyAccepted} onChange={(e) => setPolicyAccepted(e.target.checked)} />
                <span>I accept the <Link href="/refund-policy" className="font-medium text-[var(--gold)] underline underline-offset-2">Refund &amp; Order Policy</Link>.</span>
              </label>
              {notice && <div role="alert" className="mt-3 rounded-xl border border-red-900/50 bg-red-950/20 p-3 text-sm text-red-200">{notice}</div>}
            </section>
          </div>
        )}
      </main>

      {cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--line)] bg-[rgba(28,26,23,0.96)] px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_32px_rgba(0,0,0,0.28)] backdrop-blur-xl">
          <div className="mx-auto flex max-w-3xl items-center gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] uppercase tracking-wider text-[var(--muted)]">Total to pay</p>
              <p className="text-xl font-bold tabular-nums text-[var(--text)]">{formatMoney(total)}</p>
            </div>
            <button onClick={checkout} disabled={!canCheckout} className="btn-primary min-h-12 min-w-0 flex-1 px-4 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none sm:min-w-[260px]">
              {busy ? "Preparing order..." : !status.is_open ? "Store is closed" : !policyAccepted ? "Accept policy to continue" : "Continue to WhatsApp →"}
            </button>
          </div>
          <p className="mx-auto mt-1.5 max-w-3xl text-center text-[10px] text-[var(--muted)]">Your order is securely created before WhatsApp confirmation.</p>
        </div>
      )}
    </div>
  );
}
