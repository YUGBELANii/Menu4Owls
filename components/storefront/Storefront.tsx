"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import SiteHeader from "./SiteHeader";
// Next.js handles side-effect CSS imports for app-bundled styles.
import "./storefront.css";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import type { Banner, Category, Product, StoreStatus } from "@/lib/types";
import { cartCount } from "@/lib/cart";
import { useCart } from "@/lib/use-cart";
import { PRODUCT_IMAGES_ENABLED } from "@/lib/feature-flags";
import { getTodaysDropProducts, TODAYS_DROP_WINDOW_MS } from "@/lib/product-drop";
import { matchesMenuSearch } from "@/lib/menu-search";

const fallbackStatus: StoreStatus = { is_open: false, is_late: false, message: "Checking store status…" };

function categoryId(category: string) {
  return `cat-${String(category).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "general"}`;
}

function safeImageUrl(value: string) {
  try {
    const url = new URL(value, window.location.origin);
    if (url.protocol === "http:" || url.protocol === "https:") return url.href;
  } catch { /* ignore */ }
  return "";
}

export default function Storefront() {
  const supabase = getBrowserSupabase();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const heroBanner = banners.find((banner) => banner.placement === "hero");
  const sliderBanners = banners.filter((banner) => banner.placement !== "hero");
  const [activeBanner, setActiveBanner] = useState(0);
  const touchStartX = useRef<number | null>(null);
  const [status, setStatus] = useState<StoreStatus>(fallbackStatus);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const { cart, addItem } = useCart();
  const [weekly, setWeekly] = useState<any[] | null>(null);
  const [comboData, setComboData] = useState<{ collections: any[]; combos: any[] }>({ collections: [], combos: [] });
  const [visitorCollectionId, setVisitorCollectionId] = useState<string | null>(null);
  const [dropNow, setDropNow] = useState(() => Date.now());
  const [unavailableProduct, setUnavailableProduct] = useState<Product | null>(null);

  async function loadStatus() {
    try {
      const res = await fetch("/api/admin-content", { cache: "no-store" });
      const data = await res.json();
      if (res.ok && typeof data?.is_open === "boolean") {
        const nextStatus = { is_open: data.is_open, is_late: !!data.is_late, message: data.message || "" };
        setStatus(current => (
          current.is_open === nextStatus.is_open &&
          current.is_late === nextStatus.is_late &&
          current.message === nextStatus.message
            ? current
            : nextStatus
        ));
      }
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
        // Categories are derived from product.category (legacy behavior).
        // Avoid querying a dedicated categories table that may not exist in this Supabase project.
        const pRes = await supabase
          .from("products")
          .select("id,name,price,category,image_url,description,available,created_at")
          .neq("category", "Combo")
          .order("name");
        if (pRes.error) throw pRes.error;
        if (!mounted) return;
        const prods = (pRes.data || []) as Product[];
        setProducts(prods);
        const derived = Array.from(new Set(prods.map(p => (p.category || "").trim()).filter(Boolean)));
        setCategories(derived.map((name) => ({ id: name, name })));
      } catch (e: any) {
        if (!mounted) return;
        setError(e?.message || "Could not load the menu.");
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    loadStatus();
    loadBanners();
    fetch("/api/combos", { cache: "no-store" }).then(res => res.ok ? res.json() : null).then(data => { if (mounted && data) setComboData({ collections: data.collections || [], combos: data.combos || [] }); }).catch(() => {});
    // weekly leaderboard (best-effort, legacy feature)
    (async () => {
      try {
        const { data, error } = await supabase.rpc("get_weekly_product_leaderboard");
        if (!error && Array.isArray(data)) setWeekly(data);
      } catch { /* optional */ }
    })();
    const t = setInterval(loadStatus, 60000);
    return () => { mounted = false; clearInterval(t); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setActiveBanner(0); }, [banners]);
  useEffect(() => {
    if (banners.length < 2) return;
    const timer = window.setInterval(() => setActiveBanner(current => (current + 1) % sliderBanners.length), 6000);
    return () => window.clearInterval(timer);
  }, [banners.length]);

  useEffect(() => {
    const nextExpiry = products.reduce<number | null>((nearest, product) => {
      if (!product.created_at) return nearest;
      const createdAt = Date.parse(product.created_at);
      if (!Number.isFinite(createdAt)) return nearest;
      const expiresAt = createdAt + TODAYS_DROP_WINDOW_MS;
      if (expiresAt <= dropNow) return nearest;
      return nearest === null || expiresAt < nearest ? expiresAt : nearest;
    }, null);
    if (nextExpiry === null) return;
    const timer = window.setTimeout(() => setDropNow(Date.now()), Math.max(0, nextExpiry - Date.now()) + 50);
    return () => window.clearTimeout(timer);
  }, [products, dropNow]);

  const todaysDrop = useMemo(() => getTodaysDropProducts(products, dropNow), [products, dropNow]);

  // Assign one collection per browser for 30 minutes. The assignment is local to
  // this browser and rotates to a different collection when possible.
  useEffect(() => {
    const eligible = comboData.collections.filter((collection) =>
      comboData.combos.some((combo) => combo.collection_id === collection.id)
    );
    if (!eligible.length) { setVisitorCollectionId(null); return; }
    const storageKey = "owlz-combo-rotation-v1";
    const now = Date.now();
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      const stillValid = saved && saved.expiresAt > now && eligible.some((item) => item.id === saved.collectionId);
      if (stillValid) {
        setVisitorCollectionId(saved.collectionId);
        return;
      }
      const choices = eligible.length > 1
        ? eligible.filter((item) => item.id !== saved?.collectionId)
        : eligible;
      const selected = choices[Math.floor(Math.random() * choices.length)];
      const assignment = { collectionId: selected.id, expiresAt: now + 30 * 60 * 1000 };
      localStorage.setItem(storageKey, JSON.stringify(assignment));
      setVisitorCollectionId(selected.id);
    } catch {
      setVisitorCollectionId(eligible[Math.floor(Math.random() * eligible.length)].id);
    }
  }, [comboData]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const eligible = comboData.collections.filter((collection) =>
        comboData.combos.some((combo) => combo.collection_id === collection.id)
      );
      if (eligible.length < 2) return;
      try {
        const storageKey = "owlz-combo-rotation-v1";
        const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
        if (saved?.expiresAt && saved.expiresAt > Date.now()) return;
        const choices = eligible.filter((item) => item.id !== visitorCollectionId);
        const selected = choices[Math.floor(Math.random() * choices.length)] || eligible[0];
        localStorage.setItem(storageKey, JSON.stringify({ collectionId: selected.id, expiresAt: Date.now() + 30 * 60 * 1000 }));
        setVisitorCollectionId(selected.id);
      } catch { /* local storage may be unavailable */ }
    }, 15000);
    return () => window.clearInterval(timer);
  }, [comboData, visitorCollectionId]);

  const categoryNames = useMemo(() => {
    const fromCats = categories.map(c => c.name).filter(Boolean);
    const fromProducts = Array.from(new Set(products.map(p => p.category).filter(Boolean))) as string[];
    return (fromCats.length ? fromCats : fromProducts);
  }, [categories, products]);

  const filtered = useMemo(() => {
    return products.filter((product) => {
      const matchesQ = matchesMenuSearch(product, query);
      const matchesC = activeCategory === "all" || (product.category || "") === activeCategory;
      return matchesQ && matchesC;
    });
  }, [products, query, activeCategory]);

  const groups = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const p of filtered) {
      const cat = p.category || "General";
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(p);
    }
    // preserve category order when possible
    const ordered: Array<[string, Product[]]> = [];
    const seen = new Set<string>();
    for (const name of categoryNames) {
      if (map.has(name)) { ordered.push([name, map.get(name)!]); seen.add(name); }
    }
    for (const [name, items] of map.entries()) { if (!seen.has(name)) ordered.push([name, items]); }
    return ordered;
  }, [filtered, categoryNames]);

  const addToCart = useCallback((p: Product) => {
    if (p.available === false) {
      setUnavailableProduct(p);
      return;
    }
    // IMPORTANT: add only. Do NOT open cart, do NOT navigate.
    addItem({ id: p.id, name: p.name, price: Number(p.price), image_url: p.image_url }, 1);
  }, [addItem]);

  const unavailableAlternatives = useMemo(() => {
    if (!unavailableProduct) return [];
    const available = products.filter((product) => product.available !== false && product.id !== unavailableProduct.id);
    const sameCategory = available.filter((product) => product.category === unavailableProduct.category);
    return (sameCategory.length ? sameCategory : available).slice(0, 3);
  }, [products, unavailableProduct]);

  function scrollToCategory(name: string) {
    setActiveCategory(name);
    const el = document.getElementById(categoryId(name));
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const count = cartCount(cart);

  return (
    <div className="storefront-legacy">
      <SiteHeader cartCount={count} />

      <header className="hero">
        {heroBanner && (
          <div className="container hero-feature-wrap" aria-label="Featured banner">
            <section className={`hero-feature-banner ${heroBanner.theme}`}>
              <span className="hero-feature-year" aria-hidden="true">2027</span>
              <div className="hero-feature-copy">
                <p className="hero-feature-kicker">OWL’Z CORNER · NEW YEAR 2027</p>
                <h2>{heroBanner.title}</h2>
                {heroBanner.content && <><p className="hero-feature-description">{heroBanner.content.split("\n")[0]}</p>{heroBanner.content.split("\n").slice(1).join(" ").trim() && <p className="hero-feature-cta">{heroBanner.content.split("\n").slice(1).join(" ").trim()}</p>}</>}
              </div>
            </section>
          </div>
        )}

        {sliderBanners.length > 0 && (
          <div className="container announcement-wrap" aria-label="Store announcements">
            <div className="banner-slider">
              <div
                className="banner-slider-viewport"
                onTouchStart={(event) => { touchStartX.current = event.touches[0]?.clientX ?? null; }}
                onTouchEnd={(event) => {
                  if (touchStartX.current === null) return;
                  const delta = (event.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
                  if (Math.abs(delta) > 45) setActiveBanner(current => (current + (delta < 0 ? 1 : -1) + sliderBanners.length) % sliderBanners.length);
                  touchStartX.current = null;
                }}
              >
                <div className="banner-slider-track" style={{ transform: `translateX(-${activeBanner * 100}%)` }}>
                  {sliderBanners.map((b, index) => (
                    <section key={b.id} className={`announcement banner-slide ${b.theme === "blood" ? "blood" : b.theme === "dark" ? "dark" : b.theme === "vyapione" ? "vyapione" : "gold"} ${b.is_featured && b.theme === "gold" ? "new-year" : ""}`} aria-hidden={index !== activeBanner}>
                      {b.image_url && (
                        <img className="banner-slide-image" src={safeImageUrl(b.image_url)} alt={b.title} loading={index === 0 ? "eager" : "lazy"} decoding="async" onError={(event) => { event.currentTarget.style.display = "none"; }} />
                      )}
                      <span className="banner-new-year-year" aria-hidden="true">2027</span>
                      <div className="banner-slide-copy">
                        <p className="ann-kicker">{b.is_featured && b.theme === "gold" ? "OWL’Z CORNER · NEW YEAR 2027" : "Announcement"} {!b.is_featured && <span>{String(index + 1).padStart(2, "0")} / {String(banners.length).padStart(2, "0")}</span>}</p>
                        <h2>{b.title}</h2>
                        {b.content && (b.is_featured && b.theme === "gold" ? <><p className="banner-new-year-copy">{b.content.split("\n")[0]}</p>{b.content.split("\n").slice(1).join(" ").trim() && <p className="banner-new-year-cta">{b.content.split("\n").slice(1).join(" ").trim()}</p>}</> : <p>{b.content}</p>)}
                        {b.destination_url && <a className="banner-slide-link" href={b.destination_url} target="_blank" rel="noopener noreferrer">Visit store / Get directions ↗</a>}
                      </div>
                    </section>
                  ))}
                </div>
              </div>
              {sliderBanners.length > 1 && (
                <div className="banner-slider-controls">
                  <button type="button" aria-label="Previous banner" onClick={() => setActiveBanner(current => (current - 1 + sliderBanners.length) % sliderBanners.length)}>←</button>
                  <div className="banner-slider-dots">
                    {sliderBanners.map((banner, index) => <button key={banner.id} type="button" aria-label={`Show banner ${index + 1}: ${banner.title}`} aria-current={index === activeBanner ? "true" : undefined} className={index === activeBanner ? "active" : ""} onClick={() => setActiveBanner(index)} />)}
                  </div>
                  <button type="button" aria-label="Next banner" onClick={() => setActiveBanner(current => (current + 1) % banners.length)}>→</button>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="container" style={{ paddingTop: (heroBanner || sliderBanners.length > 0) ? 12 : 0 }}>
          <p className="eyebrow">Today&apos;s Menu</p>
          <h1>What we&apos;re serving</h1>
          <p>Everything below is made fresh, updated straight from our kitchen list — nothing here is stale.</p>
          <span className="timing">Timings <strong>Mon-Sun: 6:00 PM - 3:00 AM</strong></span>
          <div>
            <p className={`store-status ${status.is_open ? "open" : "closed"}`} aria-live="polite">
              {status.message || (status.is_open ? "Open" : "Closed")}
            </p>
          </div>
        </div>
      </header>

      <main className="menu-section">
        <div className="container">
          <div className="search-bar">
            <div className="search-input">
              <span>⌕</span>
              <input
                type="search"
                id="menuSearch"
                placeholder="Search pizza, 🍕, burger, 🧀…"
                aria-label="Search the menu"
                aria-controls="menu-root"
                autoComplete="off"
                value={query}
                onChange={(e) => { setQuery(e.target.value); if (activeCategory !== "all") setActiveCategory("all"); }}
              />
            </div>
          </div>
          <p className="search-status" aria-live="polite">{query.trim() ? `Showing results for “${query.trim()}”` : ""}</p>

          <div id="category-nav" className="category-nav" aria-label="Menu categories">
            <button className={`category-chip ${activeCategory === "all" ? "active" : ""}`} onClick={() => setActiveCategory("all")}>All</button>
            {categoryNames.map((name) => (
              <button key={name} className={`category-chip ${activeCategory === name ? "active" : ""}`} onClick={() => scrollToCategory(name)}>
                {name}
              </button>
            ))}
          </div>

          <div id="menu-root">
            {loading && <p className="loading-state">Loading menu…</p>}
            {error && <p className="empty-state">{error}</p>}
            {!loading && !error && groups.length === 0 && <p className="empty-state">No items found 😔</p>}

            {!loading && !error && activeCategory === "all" && !query.trim() && todaysDrop.length > 0 && (
              <section className="category-block todays-drop-section" aria-labelledby="todays-drop-title">
                <h2 id="todays-drop-title" className="category-title">Today&apos;s Drop</h2>
                <p className="todays-drop-note">Fresh additions · Featured for 48 hours</p>
                {todaysDrop.map(product => <ProductRow key={`drop-${product.id}`} product={product} onAdd={addToCart} onUnavailable={setUnavailableProduct} />)}
              </section>
            )}

            {!loading && !error && activeCategory === "all" && !query.trim() && visitorCollectionId && (
              <section className="category-block" aria-label="Combo offers">
                <h2 className="category-title">Combo Offers</h2>
                {comboData.combos.filter((combo) => combo.collection_id === visitorCollectionId).map((combo) => (
                  <div className="item-row combo-item-row" key={combo.id}>
                    <div className="combo-offer">
                      <div className="combo-offer-title">{combo.products?.name}</div>
                      <p className="item-desc combo-offer-description">{(combo.combo_items || []).map((item: any) => `${item.quantity} × ${item.products?.name}`).join(" · ")}</p>
                      <div className="combo-offer-purchase">
                        <div className="combo-offer-pricing">
                          <span className="item-price">₹{Number(combo.products?.price || 0).toFixed(0)}</span>
                          {combo.compare_at_price && (
                            <span className="combo-offer-compare">₹{Number(combo.compare_at_price).toFixed(0)}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          className="order-btn"
                          onClick={() => addItem({ id: combo.products.id, name: combo.products.name, price: Number(combo.products.price) }, 1)}
                        >
                          Add to Cart
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </section>
            )}
            {!loading && !error && weekly && weekly.length > 0 && activeCategory === "all" && !query.trim() && (
              <section className="category-block leaderboard-section" aria-labelledby="leaderboard-title">
                <h2 id="leaderboard-title" className="category-title">Most Ordered This Week</h2>
                {weekly.map((item: any, index: number) => {
                  const menuProduct = products.find(p => String(p.id) === String(item.product_id));
                  const p: Product = {
                    id: menuProduct?.id ?? String(item.product_id),
                    name: item.product_name,
                    price: Number(item.product_price),
                    category: menuProduct?.category || null,
                    image_url: item.product_image || menuProduct?.image_url || null,
                    description: `#${index + 1} this week · ${Number(item.total_quantity || 0).toLocaleString()} ordered`,
                    available: menuProduct?.available !== false,
                  };
                  return <ProductRow key={`lb-${item.product_id}-${index}`} product={p} onAdd={addToCart} onUnavailable={setUnavailableProduct} />;
                })}
              </section>
            )}

            {!loading && !error && groups.map(([category, items]) => (
              <section className="category-block" id={categoryId(category)} key={category}>
                <h2 className="category-title">{category}</h2>
                {items.map((p) => <ProductRow key={p.id} product={p} onAdd={addToCart} onUnavailable={setUnavailableProduct} />)}
              </section>
            ))}
          </div>
        </div>
      </main>

      {unavailableProduct && (
        <div className="stock-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setUnavailableProduct(null); }}>
          <section className="stock-dialog" role="dialog" aria-modal="true" aria-labelledby="stock-dialog-title">
            <button type="button" className="stock-dialog-close" aria-label="Close" onClick={() => setUnavailableProduct(null)}>×</button>
            <p className="stock-dialog-kicker">Kitchen update</p>
            <h2 id="stock-dialog-title">Sorry, {unavailableProduct.name} is unavailable</h2>
            <p className="stock-dialog-copy">That item can’t be added right now. Here are a few things you can order instead.</p>
            {unavailableAlternatives.length > 0 ? (
              <div className="stock-alternatives">
                <h3>{unavailableAlternatives.some((item) => item.category === unavailableProduct.category) ? "You might also like" : "Available alternatives"}</h3>
                {unavailableAlternatives.map((product) => (
                  <div className="stock-alternative" key={product.id}>
                    <div className="stock-alternative-details">
                      <span>{product.name}</span>
                      <strong>₹{Number(product.price).toFixed(0)}</strong>
                    </div>
                    <button type="button" className="order-btn" onClick={() => { addToCart(product); setUnavailableProduct(null); }}>Add</button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="stock-no-alternatives">No other items are available at the moment.</p>
            )}
            <button type="button" className="stock-continue-btn" onClick={() => setUnavailableProduct(null)}>Continue browsing</button>
          </section>
        </div>
      )}

      <footer style={{ borderTop: "1px solid var(--border)", padding: "28px 0 90px" }}>
        <div className="container" style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", color: "var(--muted)", fontSize: "0.9rem" }}>
          <span>© {new Date().getFullYear()} Owl&apos;z Corner</span>
          <span style={{ display: "flex", gap: 16 }}>
            <Link href="/contact" style={{ color: "var(--muted)" }}>Contact</Link>
            <Link href="/refund-policy" style={{ color: "var(--muted)" }}>Refund &amp; Order Policy</Link>
          </span>
        </div>
      </footer>

      {/* Restored floating cart button (bottom-right) - explicit navigation to /cart */}
      <div className="cart-widget">
        <Link href="/cart" className="cart-toggle" aria-label={`Open cart, ${count} ${count === 1 ? "item" : "items"}`}>
          <span className="cart-count-badge" data-count={String(count)} aria-hidden="true">{count}</span>
          <span aria-hidden="true">🛒</span>
          <span>Cart</span>
        </Link>
      </div>
    </div>
  );
}

const ProductRow = memo(function ProductRow({ product, onAdd, onUnavailable }: { product: Product; onAdd: (p: Product) => void; onUnavailable: (p: Product) => void }) {
  const imageUrl = PRODUCT_IMAGES_ENABLED && typeof product.image_url === "string" && product.image_url.trim() ? safeImageUrl(product.image_url) : "";
  const canOrder = product.available !== false;
  const price = Number(product.price);

  return (
    <div className={`item-row ${!canOrder ? "item-unavailable" : ""}`}>
      <div className="item-content">
        {imageUrl ? (
          <div className="item-image-wrap">
            <img className="item-image" src={imageUrl} alt={product.name || "Menu item"} loading="lazy" decoding="async" />
          </div>
        ) : null}
        <div className="item-details">
          <div className="item-name-row">
            <span className="item-name">{product.name || "Menu item"}</span>
            <span className="item-leader"></span>
            <span className="item-price">₹{Number.isFinite(price) ? price.toFixed(0) : "—"}</span>
            <button
              type="button"
              className="order-btn"
              aria-label={`Add ${product.name || "menu item"} to cart`}
              onClick={(e) => { e.stopPropagation(); canOrder ? onAdd(product) : onUnavailable(product); }}
            >
              Add to Cart
            </button>
          </div>
          {product.description ? <p className="item-desc">{product.description}</p> : null}
        </div>
      </div>
    </div>
  );
});
