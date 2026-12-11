"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { CartItem, FulfillmentType, StoreStatus } from "@/lib/types";
import { WHATSAPP_NUMBER } from "@/lib/config";
import { buildWhatsAppMessage, cartCount, cartSubtotal, cartTotal, deliveryFeeFor, getOrCreateRequestId, hasInvalidChai, loadCart, loadFulfillment, saveCart, saveFulfillment } from "@/lib/cart";

function formatMoney(n: number) { return `₹${Number(n).toFixed(2)}`; }

export default function CartPage() {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [fulfillment, setFulfillment] = useState<FulfillmentType>("delivery");
  const [status, setStatus] = useState<StoreStatus>({ is_open: false, is_late: false, message: "Checking store status..." });
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => { setCart(loadCart()); setFulfillment(loadFulfillment()); }, []);
  useEffect(() => { saveCart(cart); }, [cart]);
  useEffect(() => { saveFulfillment(fulfillment); }, [fulfillment]);
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/admin-content", { cache: "no-store" });
        const data = await res.json();
        if (res.ok && typeof data?.is_open === "boolean") setStatus({ is_open: data.is_open, is_late: !!data.is_late, message: data.message || "" });
      } catch {}
    })();
  }, []);

  function changeQty(id: string, delta: number) { setCart(prev => prev.map(i => i.id === id ? { ...i, qty: i.qty + delta } : i).filter(i => i.qty > 0)); }
  function removeItem(id: string) { setCart(prev => prev.filter(i => i.id !== id)); }

  const subtotal = cartSubtotal(cart);
  const fee = deliveryFeeFor(fulfillment);
  const total = cartTotal(cart, fulfillment);
  const invalidChai = hasInvalidChai(cart);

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
      const { requestId, orderItems } = getOrCreateRequestId(cart);
      const res = await fetch("/api/create-order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ request_id: requestId, items: orderItems, fulfillment_type: fulfillment, policy_accepted: true }) });
      const result = await res.json().catch(() => null);
      if (!res.ok || !result?.token || !result?.order_id) {
        const message = result?.error || "Couldn't create your order. Please try again.";
        if (result?.token && result?.order_id) throw new Error(`${message} (Order token: ${result.token})`);
        throw new Error(message);
      }
      const trustedTotal = Number.isFinite(Number(result.total)) ? Number(result.total) : total;
      const trustedFee = Number.isFinite(Number(result.delivery_fee)) ? Number(result.delivery_fee) : fee;
      const msg = buildWhatsAppMessage({ token: result.token, cart, fulfillment, total: trustedTotal, deliveryFee: trustedFee });
      try { const sorted = cart.map(({ id, qty }) => ({ id, qty })).sort((a,b)=>a.id.localeCompare(b.id)); sessionStorage.removeItem("owlzz_checkout_request_" + JSON.stringify(sorted)); } catch {}
      window.location.href = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
    } catch (e: any) { setNotice(e?.message || "Checkout failed. Please try again."); }
    finally { setBusy(false); }
  }

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <header className="border-b border-[var(--line)] bg-[rgba(28,26,23,0.95)]">
        <div className="container-shell flex items-center justify-between gap-4 py-4">
          <Link href="/" className="flex items-center gap-3">
            <img src="/OwlzLogo.png" alt="Owl'z Corner logo" className="h-10 w-10 rounded-full border border-[var(--line)] object-cover" />
            <span className="font-display text-xl text-[var(--gold)]">Owl&apos;z Corner</span>
          </Link>
          <Link href="/" className="btn-secondary">Back to menu</Link>
        </div>
      </header>

      <main className="container-shell py-10">
        <div className="mb-8 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--gold)]">Checkout</p>
            <h1 className="section-title mt-2">Your cart</h1>
            <p className="mt-2 text-[var(--muted)]">Review your items, choose delivery or takeout, and place your order.</p>
          </div>
          <span className={`badge ${status.is_open ? "bg-emerald-900/50 text-emerald-300 ring-1 ring-emerald-700/50" : "bg-red-900/40 text-red-300 ring-1 ring-red-800/50"}`}>{status.message || (status.is_open ? "Open" : "Closed")}</span>
        </div>

        <div className="grid gap-8 lg:grid-cols-[1fr_420px]">
          <section className="panel p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-semibold">Items ({cartCount(cart)})</h2>
              {cart.length > 0 && <button className="text-sm text-red-300 hover:text-red-200" onClick={() => setCart([])}>Clear cart</button>}
            </div>
            {cart.length === 0 ? (
              <div className="mt-6 rounded-xl border border-dashed border-[var(--line)] p-10 text-center">
                <p className="text-[var(--muted)]">Your cart is empty.</p>
                <Link href="/" className="btn-primary mt-4">Browse menu</Link>
              </div>
            ) : (
              <div className="mt-6 space-y-4">
                {cart.map((item) => (
                  <div key={item.id} className="flex gap-4 rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] p-4">
                    {item.image_url ? <img src={item.image_url} alt={item.name} className="h-20 w-20 rounded-lg object-cover" /> : <div className="h-20 w-20 rounded-lg bg-[var(--bg-elev-2)]" />}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="font-medium text-[var(--text)]">{item.name}</div>
                          <div className="mt-1 text-sm text-[var(--muted)]">{formatMoney(item.price)} each</div>
                        </div>
                        <div className="font-semibold text-[var(--gold)]">{formatMoney(item.price * item.qty)}</div>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <button className="btn-secondary h-9 w-9 px-0" aria-label={`Decrease ${item.name}`} onClick={() => changeQty(item.id, -1)}>−</button>
                          <span className="w-6 text-center text-sm">{item.qty}</span>
                          <button className="btn-secondary h-9 w-9 px-0" aria-label={`Increase ${item.name}`} onClick={() => changeQty(item.id, 1)}>+</button>
                        </div>
                        <button onClick={() => removeItem(item.id)} className="text-sm text-red-300 hover:text-red-200">Remove</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="panel h-fit p-5 sm:p-6">
            <h2 className="text-xl font-semibold">Order summary</h2>
            <div className="mt-5 space-y-4">
              <div>
                <div className="label">Fulfillment</div>
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => setFulfillment("delivery")} className={`rounded-xl border px-3 py-3 text-left text-sm ${fulfillment === "delivery" ? "border-[var(--gold)] bg-[rgba(212,168,83,0.1)]" : "border-[var(--line)] bg-[var(--bg-elev-2)]"}`}>
                    <div className="font-medium">Delivery</div><div className="text-xs text-[var(--muted)]">Fee ₹20</div>
                  </button>
                  <button onClick={() => setFulfillment("takeout")} className={`rounded-xl border px-3 py-3 text-left text-sm ${fulfillment === "takeout" ? "border-[var(--gold)] bg-[rgba(212,168,83,0.1)]" : "border-[var(--line)] bg-[var(--bg-elev-2)]"}`}>
                    <div className="font-medium">Takeout</div><div className="text-xs text-[var(--muted)]">Free pickup</div>
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] p-4 text-sm">
                <div className="flex justify-between py-1"><span className="text-[var(--muted)]">Subtotal</span><span>{formatMoney(subtotal)}</span></div>
                <div className="flex justify-between py-1"><span className="text-[var(--muted)]">{fulfillment === "delivery" ? "Delivery fee" : "Pickup fee"}</span><span>{formatMoney(fee)}</span></div>
                <div className="mt-2 flex justify-between border-t border-[var(--line)] pt-3 text-base font-semibold"><span>Total</span><span className="text-[var(--gold)]">{formatMoney(total)}</span></div>
              </div>

              {invalidChai && <p className="rounded-xl border border-amber-800/60 bg-amber-950/30 p-3 text-sm text-amber-200">Chai orders require a minimum of 5 cups.</p>}

              <label className="flex items-start gap-3 text-sm text-[var(--muted)]">
                <input type="checkbox" className="mt-1 h-4 w-4 accent-[#d4a853]" checked={policyAccepted} onChange={(e) => setPolicyAccepted(e.target.checked)} />
                <span>I have read and accept the <Link href="/refund-policy" className="text-[var(--gold)] underline underline-offset-2">Refund & Order Policy</Link>.</span>
              </label>

              {notice && <div className="rounded-xl border border-red-900/50 bg-red-950/20 p-3 text-sm text-red-200">{notice}</div>}

              <button onClick={checkout} disabled={busy || cart.length === 0 || invalidChai || !status.is_open} className="btn-primary w-full py-3 text-base">
                {busy ? "Placing order..." : status.is_open ? "Place order on WhatsApp" : "Store is closed"}
              </button>
              <p className="text-xs text-[var(--muted)]">Your order is created securely first, then you&apos;ll confirm it on WhatsApp with a prefilled message.</p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
