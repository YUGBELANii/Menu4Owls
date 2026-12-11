"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import type { Banner, CartItem, Category, FulfillmentType, Product, StoreStatus } from "@/lib/types";
import { WHATSAPP_NUMBER } from "@/lib/config";
import {
  buildWhatsAppMessage,
  cartCount,
  cartSubtotal,
  cartTotal,
  deliveryFeeFor,
  getOrCreateRequestId,
  hasInvalidChai,
  loadCart,
  loadFulfillment,
  saveCart,
  saveFulfillment,
} from "@/lib/cart";

const fallbackStatus: StoreStatus = { is_open: false, is_late: false, message: "Checking store status..." };

function formatMoney(n: number) { return `₹${Number(n).toFixed(2)}`; }

export default function Storefront() {
  const supabase = getBrowserSupabase();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [status, setStatus] = useState<StoreStatus>(fallbackStatus);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [fulfillment, setFulfillment] = useState<FulfillmentType>("delivery");
  const [cartOpen, setCartOpen] = useState(false);
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // hydrate cart
  useEffect(() => {
    setCart(loadCart());
    setFulfillment(loadFulfillment());
  }, []);
  useEffect(() => { saveCart(cart); }, [cart]);
  useEffect(() => { saveFulfillment(fulfillment); }, [fulfillment]);

  async function loadStatus() {
    try {
      const res = await fetch("/api/admin-content", { cache: "no-store" });
      const data = await res.json();
      if (res.ok && typeof data?.is_open === "boolean") setStatus({ is_open: data.is_open, is_late: !!data.is_late, message: data.message || "" });
    } catch { /* keep previous */ }
  }
  async function loadBanners() {
    try {
      const res = await fetch("/api/admin-content?type=banners", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) setBanners(data.banners || []);
    } catch { /* ignore */ }
  }

  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [pRes, cRes] = await Promise.all([
          supabase.from("products").select("id,name,price,category,image_url,description,available").order("name"),
          supabase.from("categories").select("id,name,slug,sort_order").order("sort_order", { ascending: true }).order("name"),
        ]);
        if (pRes.error) throw pRes.error;
        // categories table may not exist in all setups; tolerate
        if (!mounted) return;
        setProducts((pRes.data || []) as Product[]);
        if (!cRes.error) setCategories((cRes.data || []) as Category[]);
      } catch (e: any) {
        if (!mounted) return;
        setError(e?.message || "Could not load the menu.");
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    loadStatus();
    loadBanners();
    const t = setInterval(loadStatus, 60000);
    return () => { mounted = false; clearInterval(t); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const categoryNames = useMemo(() => {
    const fromCats = categories.map(c => c.name).filter(Boolean);
    const fromProducts = Array.from(new Set(products.map(p => p.category).filter(Boolean))) as string[];
    const names = fromCats.length ? fromCats : fromProducts;
    return ["all", ...Array.from(new Set(names))];
  }, [categories, products]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter(p => {
      const matchesQ = !q || p.name.toLowerCase().includes(q) || (p.description || "").toLowerCase().includes(q) || (p.category || "").toLowerCase().includes(q);
      const matchesC = activeCategory === "all" || (p.category || "") === activeCategory;
      return matchesQ && matchesC;
    });
  }, [products, query, activeCategory]);

  function addToCart(p: Product) {
    if (p.available === false) return;
    setCart(prev => {
      const found = prev.find(i => i.id === p.id);
      if (found) return prev.map(i => i.id === p.id ? { ...i, qty: i.qty + 1 } : i);
      return [...prev, { id: p.id, name: p.name, price: Number(p.price), qty: 1, image_url: p.image_url }];
    });
    setCartOpen(true);
    setNotice(`${p.name} added to cart.`);
    setTimeout(() => setNotice(null), 1500);
  }
  function changeQty(id: string, delta: number) {
    setCart(prev => prev.map(i => i.id === id ? { ...i, qty: i.qty + delta } : i).filter(i => i.qty > 0));
  }
  function removeItem(id: string) { setCart(prev => prev.filter(i => i.id !== id)); }

  const subtotal = cartSubtotal(cart);
  const fee = deliveryFeeFor(fulfillment);
  const total = cartTotal(cart, fulfillment);
  const invalidChai = hasInvalidChai(cart);

  async function checkout() {
    if (checkoutBusy) return;
    setCheckoutBusy(true);
    setNotice(null);
    try {
      // Best-effort notification opt-in (preserve existing behavior) - uses public scripts if present.
      try {
        const w = window as any;
        if (typeof w.askCustomerPushOptIn === "function") await w.askCustomerPushOptIn();
      } catch (e) { console.warn("Notification opt-in skipped:", e); }

      if (!policyAccepted) throw new Error("Please accept the Refund & Order Policy before ordering.");
      if (cart.length === 0) throw new Error("Your cart is empty.");
      if (invalidChai) throw new Error("Chai orders require a minimum of 5 cups.");
      // Use authoritative server status (refresh first)
      const stRes = await fetch("/api/admin-content", { cache: "no-store" });
      const st = await stRes.json().catch(() => null);
      if (stRes.ok && typeof st?.is_open === "boolean") setStatus({ is_open: st.is_open, is_late: !!st.is_late, message: st.message || "" });
      const isOpen = stRes.ok && typeof st?.is_open === "boolean" ? st.is_open : status.is_open;
      if (!isOpen) throw new Error((st?.message) || status.message || "Owlz Corner is currently closed.");

      const { requestId, orderItems } = getOrCreateRequestId(cart);
      const res = await fetch("/api/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_id: requestId, items: orderItems, fulfillment_type: fulfillment, policy_accepted: true }),
      });
      const result = await res.json().catch(() => null);
      if (!res.ok || !result?.token || !result?.order_id) {
        const message = res.status === 405 || res.status === 404
          ? "The checkout API is unavailable. Please try again."
          : result?.error || "Couldn't create your order. Please try again.";
        // If order was created but fulfillment patch failed, surface token so user doesn't lose it.
        if (result?.token && result?.order_id) {
          throw new Error(`${message} (Order token: ${result.token})`);
        }
        throw new Error(message);
      }

      const trustedTotal = Number.isFinite(Number(result.total)) ? Number(result.total) : total;
      const trustedFee = Number.isFinite(Number(result.delivery_fee)) ? Number(result.delivery_fee) : fee;
      const msg = buildWhatsAppMessage({ token: result.token, cart, fulfillment, total: trustedTotal, deliveryFee: trustedFee });
      const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
      // Clear the request id for this cart so a fresh identical order can be placed later.
      try {
        const orderItemsSorted = cart.map(({ id, qty }) => ({ id, qty })).sort((a, b) => a.id.localeCompare(b.id));
        sessionStorage.removeItem("owlzz_checkout_request_" + JSON.stringify(orderItemsSorted));
      } catch { /* ignore */ }
      window.location.href = whatsappUrl;
    } catch (e: any) {
      setNotice(e?.message || "Checkout failed. Please try again.");
    } finally {
      setCheckoutBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <header className="sticky top-0 z-40 border-b border-[var(--line)] bg-[rgba(28,26,23,0.95)] backdrop-blur">
        <div className="container-shell flex items-center justify-between gap-4 py-3">
          <Link href="/" className="flex items-center gap-3">
            <img src="/OwlzLogo.png" alt="Owl'z Corner logo" className="h-11 w-11 rounded-full border border-[var(--line)] object-cover" />
            <div>
              <div className="font-display text-xl leading-none text-[var(--gold)]">Owl&apos;z Corner</div>
              <div className="text-xs text-[var(--muted)]">Fresh. Comforting. Late night.</div>
            </div>
          </Link>
          <nav className="hidden items-center gap-5 text-sm text-[var(--muted)] md:flex">
            <a href="#menu" className="hover:text-[var(--text)]">Menu</a>
            <Link href="/cart" className="hover:text-[var(--text)]">Cart</Link>
            <Link href="/contact" className="hover:text-[var(--text)]">Contact</Link>
            <Link href="/refund-policy" className="hover:text-[var(--text)]">Policy</Link>
          </nav>
          <button onClick={() => setCartOpen(v => !v)} className="btn-secondary relative" aria-label="Open cart">
            <span>Cart</span>
            <span className="ml-1 inline-flex min-w-6 items-center justify-center rounded-full bg-[var(--gold)] px-1.5 py-0.5 text-xs font-bold text-[#1a1205]">{cartCount(cart)}</span>
          </button>
        </div>
      </header>

      <main>
        <section className="border-b border-[var(--line)] bg-[radial-gradient(ellipse_at_top,_rgba(212,168,83,0.16),_transparent_55%)]">
          <div className="container-shell grid gap-8 py-12 md:grid-cols-2 md:items-center md:py-16">
            <div>
              <p className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-[var(--gold)]">Sinnar&apos;s comfort food spot</p>
              <h1 className="font-display text-4xl font-semibold leading-tight sm:text-5xl">Good food, made fresh, <span className="text-[var(--gold)]">served with care.</span></h1>
              <p className="mt-4 max-w-xl text-base text-[var(--muted)]">Browse the menu, build your cart, and place your order for delivery or takeout. We&apos;ll confirm everything on WhatsApp.</p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a href="#menu" className="btn-primary">Explore menu</a>
                <Link href="/cart" className="btn-secondary">View cart</Link>
                <span className={`badge ${status.is_open ? "bg-emerald-900/50 text-emerald-300 ring-1 ring-emerald-700/50" : "bg-red-900/40 text-red-300 ring-1 ring-red-800/50"}`}>
                  {status.message || (status.is_open ? "Open" : "Closed")}
                </span>
              </div>
            </div>
            <div className="panel p-6">
              <div className="text-sm text-[var(--muted)]">How it works</div>
              <ol className="mt-4 space-y-4 text-sm">
                <li className="flex gap-3"><span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--gold)] text-xs font-bold text-[#1a1205]">1</span><div><div className="font-medium">Pick your favorites</div><div className="text-[var(--muted)]">Add items, choose delivery or takeout.</div></div></li>
                <li className="flex gap-3"><span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--gold)] text-xs font-bold text-[#1a1205]">2</span><div><div className="font-medium">Place the order</div><div className="text-[var(--muted)]">We create your order securely and generate a token.</div></div></li>
                <li className="flex gap-3"><span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--gold)] text-xs font-bold text-[#1a1205]">3</span><div><div className="font-medium">Confirm on WhatsApp</div><div className="text-[var(--muted)]">Send the prefilled message to confirm.</div></div></li>
              </ol>
            </div>
          </div>
        </section>

        {banners.length > 0 && (
          <section className="container-shell py-6">
            <div className="grid gap-4 md:grid-cols-2">
              {banners.map((b) => (
                <div key={b.id} className={`panel overflow-hidden p-5 ${b.theme === "blood" ? "border-red-800/70 bg-gradient-to-br from-[#2a0f10] to-[#141212]" : b.theme === "dark" ? "bg-[#111]" : "bg-gradient-to-br from-[#1f1a12] to-[#141311]"}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className={`text-xs font-semibold uppercase tracking-[0.18em] ${b.theme === "blood" ? "text-red-300" : "text-[var(--gold)]"}`}>Announcement</p>
                      <h2 className="mt-2 font-display text-2xl text-[var(--text)]">{b.title}</h2>
                    </div>
                    {b.theme === "blood" && <span className="badge bg-red-900/60 text-red-200 ring-1 ring-red-700/60">VyapiOne</span>}
                  </div>
                  {b.content && <p className="mt-3 whitespace-pre-line text-sm text-[var(--muted)]">{b.content}</p>}
                  {b.image_url && <img src={b.image_url} alt={b.title} className="mt-4 max-h-56 w-full rounded-xl object-cover" />}
                </div>
              ))}
            </div>
          </section>
        )}

        <section id="menu" className="container-shell py-10">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--gold)]">Our menu</p>
              <h2 className="section-title mt-2">What are you craving?</h2>
            </div>
            <div className="w-full md:max-w-sm">
              <label className="label" htmlFor="menu-search">Search menu</label>
              <input id="menu-search" className="input" placeholder="Search for chai, maggi, fries..." value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-2">
            {categoryNames.map((c) => (
              <button key={c} onClick={() => setActiveCategory(c)} className={`rounded-full px-4 py-2 text-sm font-medium transition ${activeCategory === c ? "bg-[var(--gold)] text-[#1a1205]" : "border border-[var(--line)] bg-[var(--bg-elev)] text-[var(--muted)] hover:text-[var(--text)]"}`}>
                {c === "all" ? "All" : c}
              </button>
            ))}
          </div>

          {loading && <div className="mt-10 panel p-8 text-center text-[var(--muted)]">Loading menu...</div>}
          {error && <div className="mt-10 panel border-red-900/60 p-8 text-center text-red-300">{error}</div>}
          {!loading && !error && filtered.length === 0 && (
            <div className="mt-10 panel p-8 text-center text-[var(--muted)]">No items found. Try a different search or category.</div>
          )}

          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((p) => (
              <article key={p.id} className="panel flex h-full flex-col overflow-hidden">
                <div className="aspect-[4/3] bg-[var(--bg-elev-2)]">
                  {p.image_url ? (
                    <img src={p.image_url} alt={p.name} className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-[var(--muted)]">No image</div>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-semibold text-[var(--text)]">{p.name}</h3>
                      {p.category && <p className="mt-0.5 text-xs uppercase tracking-wide text-[var(--muted)]">{p.category}</p>}
                    </div>
                    <div className="text-base font-semibold text-[var(--gold)]">{formatMoney(Number(p.price))}</div>
                  </div>
                  {p.description && <p className="mt-3 text-sm text-[var(--muted)] line-clamp-2">{p.description}</p>}
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <span className={`text-xs font-medium ${p.available === false ? "text-red-300" : "text-emerald-300"}`}>
                      {p.available === false ? "Out of stock" : "Available"}
                    </span>
                    <button className="btn-primary" disabled={p.available === false} onClick={() => addToCart(p)}>
                      {p.available === false ? "Unavailable" : "Add to cart"}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--line)] py-10">
        <div className="container-shell flex flex-col gap-4 text-sm text-[var(--muted)] md:flex-row md:items-center md:justify-between">
          <div>© {new Date().getFullYear()} Owl&apos;z Corner. All rights reserved.</div>
          <div className="flex flex-wrap gap-4">
            <Link href="/contact" className="hover:text-[var(--text)]">Contact</Link>
            <Link href="/refund-policy" className="hover:text-[var(--text)]">Refund & Order Policy</Link>
            <Link href="/admin/orders" className="hover:text-[var(--text)]">Admin</Link>
          </div>
        </div>
      </footer>

      {/* Cart drawer */}
      <div className={`fixed inset-0 z-50 ${cartOpen ? "" : "pointer-events-none"}`} aria-hidden={!cartOpen}>
        <div className={`absolute inset-0 bg-black/60 transition-opacity ${cartOpen ? "opacity-100" : "opacity-0"}`} onClick={() => setCartOpen(false)} />
        <aside className={`absolute right-0 top-0 flex h-full w-full max-w-md flex-col border-l border-[var(--line)] bg-[var(--bg-elev)] shadow-2xl transition-transform ${cartOpen ? "translate-x-0" : "translate-x-full"}`}>
          <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-4">
            <div>
              <h2 className="font-display text-2xl text-[var(--text)]">Your cart</h2>
              <p className="text-sm text-[var(--muted)]">{cartCount(cart)} item(s)</p>
            </div>
            <button className="btn-secondary" onClick={() => setCartOpen(false)}>Close</button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4">
            {cart.length === 0 ? (
              <div className="panel-soft p-6 text-center text-[var(--muted)]">Your cart is empty. Add something tasty from the menu.</div>
            ) : (
              <div className="space-y-4">
                {cart.map((item) => (
                  <div key={item.id} className="flex items-start justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] p-3">
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--text)]">{item.name}</div>
                      <div className="mt-1 text-sm text-[var(--muted)]">{formatMoney(item.price)} each</div>
                      <button onClick={() => removeItem(item.id)} className="mt-2 text-xs text-red-300 hover:text-red-200">Remove</button>
                    </div>
                    <div className="flex items-center gap-2">
                      <button className="btn-secondary h-9 w-9 px-0" aria-label={`Decrease ${item.name}`} onClick={() => changeQty(item.id, -1)}>−</button>
                      <span className="w-6 text-center text-sm">{item.qty}</span>
                      <button className="btn-secondary h-9 w-9 px-0" aria-label={`Increase ${item.name}`} onClick={() => changeQty(item.id, 1)}>+</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-6 space-y-4">
              <div>
                <div className="label">Fulfillment</div>
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => setFulfillment("delivery")} className={`rounded-xl border px-3 py-3 text-left text-sm ${fulfillment === "delivery" ? "border-[var(--gold)] bg-[rgba(212,168,83,0.1)]" : "border-[var(--line)] bg-[var(--bg-elev-2)]"}`}>
                    <div className="font-medium">Delivery</div>
                    <div className="text-xs text-[var(--muted)]">Fee ₹20</div>
                  </button>
                  <button onClick={() => setFulfillment("takeout")} className={`rounded-xl border px-3 py-3 text-left text-sm ${fulfillment === "takeout" ? "border-[var(--gold)] bg-[rgba(212,168,83,0.1)]" : "border-[var(--line)] bg-[var(--bg-elev-2)]"}`}>
                    <div className="font-medium">Takeout</div>
                    <div className="text-xs text-[var(--muted)]">Free pickup</div>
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

              {notice && <div className="rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] p-3 text-sm text-[var(--muted)]">{notice}</div>}

              <button
                onClick={checkout}
                disabled={checkoutBusy || cart.length === 0 || invalidChai || !status.is_open}
                className="btn-primary w-full py-3 text-base"
              >
                {checkoutBusy ? "Placing order..." : status.is_open ? "Order on WhatsApp" : "Store is closed"}
              </button>
              <p className="text-xs text-[var(--muted)]">You&apos;ll be redirected to WhatsApp after your order is securely created.</p>
              <Link href="/cart" onClick={() => setCartOpen(false)} className="block text-center text-sm text-[var(--gold)] underline underline-offset-2">Open full cart page</Link>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
