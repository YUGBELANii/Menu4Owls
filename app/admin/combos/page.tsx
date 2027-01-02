"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { getBrowserSupabase } from "@/lib/supabase/browser";

type Collection = { id: string; name: string; description: string; display_order: number; active: boolean };
type Product = { id: string; name: string; price: number; category: string | null; available: boolean };
type Combo = { id: string; collection_id: string; product_id: string; compare_at_price: number | null; display_order: number; active: boolean; products: { id: string; name: string; price: number; description: string | null; available: boolean }; combo_items: Array<{ product_id: string; quantity: number; products: { name: string; price: number } }> };

export default function AdminCombosPage() {
  const supabase = getBrowserSupabase();
  const [collections, setCollections] = useState<Collection[]>([]);
  const [combos, setCombos] = useState<Combo[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [collectionName, setCollectionName] = useState("");
  const [name, setName] = useState("");
  const [collectionId, setCollectionId] = useState("");
  const [price, setPrice] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function headers() {
    const { data } = await supabase.auth.getSession();
    return { "Content-Type": "application/json", ...(data.session?.access_token ? { Authorization: `Bearer ${data.session.access_token}` } : {}) };
  }
  async function load() {
    setLoading(true); setError("");
    try {
      const res = await fetch("/api/admin-combos", { headers: await headers(), cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load combos.");
      setCollections(data.collections || []); setCombos(data.combos || []); setProducts(data.products || []);
      if (!data.collections?.some((collection: Collection) => collection.id === collectionId)) setCollectionId(data.collections?.[0]?.id || "");
    } catch (e: any) { setError(e.message || "Could not load combo data."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  async function saveCollection(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setNotice(""); setError("");
    try {
      const res = await fetch("/api/admin-combos", { method: "POST", headers: await headers(), body: JSON.stringify({ type: "collection", name: collectionName, display_order: collections.length }) });
      const data = await res.json(); if (!res.ok) throw new Error(data.error || "Could not create collection.");
      setCollectionName(""); setNotice("Collection created."); await load();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }
  async function saveCombo(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setNotice(""); setError("");
    try {
      if (selected.length < 2) throw new Error("Select at least two products for a combo.");
      const res = await fetch("/api/admin-combos", { method: "POST", headers: await headers(), body: JSON.stringify({ type: "combo", collection_id: collectionId, name, price: Number(price), items: selected.map(product_id => ({ product_id, quantity: 1 })), display_order: combos.filter(c => c.collection_id === collectionId).length }) });
      const data = await res.json(); if (!res.ok) throw new Error(data.error || "Could not create combo.");
      setName(""); setPrice(""); setSelected([]); setNotice("Combo created."); await load();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }
  async function mutate(payload: any, method: "PATCH" | "DELETE", success: string) {
    setBusy(true); setNotice(""); setError("");
    try {
      const res = await fetch("/api/admin-combos", { method, headers: await headers(), body: JSON.stringify(payload) });
      const data = await res.json(); if (!res.ok) throw new Error(data.error || "Action failed.");
      setNotice(success); await load();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }
  const money = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(n) || 0);

  return (
    <AdminShell title="Combo builder" subtitle="Create discounted bundles from existing menu products and organise them into customer-facing collections.">
      {notice && <p className="mb-4 rounded-xl border border-emerald-900/50 bg-emerald-950/20 p-3 text-sm text-emerald-200">{notice}</p>}
      {error && <p role="alert" className="mb-4 rounded-xl border border-red-900/50 bg-red-950/20 p-3 text-sm text-red-200">{error}</p>}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,420px)_1fr]">
        <div className="space-y-5">
          <section className="panel min-w-0 max-w-full p-5">
            <h2 className="text-lg font-semibold">Collections</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">Create and name the sections customers can switch between.</p>
            <form onSubmit={saveCollection} className="mt-4 flex gap-2">
              <input className="input min-w-0 flex-1" value={collectionName} onChange={e=>setCollectionName(e.target.value)} placeholder="e.g. Collection name" maxLength={80} required />
              <button className="btn-secondary" disabled={busy}>Add</button>
            </form>
            <div className="mt-4 space-y-2">
              {collections.map((collection) => (
                <div key={collection.id} className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] p-3">
                  <span className="min-w-0 flex-1 text-sm font-medium">{collection.name}</span>
                  <button className="text-xs text-[var(--gold)]" disabled={busy} onClick={() => { const next = prompt("Rename collection", collection.name); if (next?.trim()) void mutate({ type:"collection", id:collection.id, name:next, description:collection.description, display_order:collection.display_order, active:true }, "PATCH", "Collection renamed."); }}>Rename</button>
                  <button className="text-xs text-red-300" disabled={busy} onClick={() => { if (confirm("Delete this collection and all combos inside it?")) void mutate({ type:"collection", id:collection.id }, "DELETE", "Collection deleted."); }}>Delete</button>
                </div>
              ))}
              {!loading && collections.length === 0 && <p className="text-sm text-[var(--muted)]">No collections yet.</p>}
            </div>
          </section>
          <section className="panel min-w-0 max-w-full p-5">
            <h2 className="text-lg font-semibold">Create a combo</h2>
            <form onSubmit={saveCombo} className="mt-4 space-y-4">
              <div><label className="label">Collection</label><select className="input" value={collectionId} onChange={e=>setCollectionId(e.target.value)} required><option value="">Choose a collection</option>{collections.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
              <div><label className="label">Combo name</label><input className="input" value={name} onChange={e=>setName(e.target.value)} maxLength={160} required placeholder="Name customers will see" /></div>
              <div><label className="label">Combo price (₹)</label><input className="input" type="number" min="0" step="1" value={price} onChange={e=>setPrice(e.target.value)} required /></div>
              <div>
                <label className="label">Included products (choose 2–8)</label>
                <div className="mt-2 max-h-64 space-y-2 overflow-y-auto rounded-xl border border-[var(--line)] p-3">
                  {products.filter(p=>p.available).map(p=><label key={p.id} className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="accent-[#d4a853]" checked={selected.includes(p.id)} onChange={e=>setSelected(prev=>e.target.checked?[...prev,p.id]:prev.filter(id=>id!==p.id))} /><span className="min-w-0 flex-1">{p.name}</span><span className="text-xs text-[var(--muted)]">{money(p.price)}</span></label>)}
                </div>
                <p className="mt-1 text-xs text-[var(--muted)]">{selected.length} products selected. One of each will be included.</p>
              </div>
              <button className="btn-primary w-full" disabled={busy || !collections.length || selected.length < 2}>{busy ? "Saving..." : "Create combo"}</button>
            </form>
          </section>
        </div>
        <section className="panel min-w-0 max-w-full p-5">
          <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">Saved combos</h2><button className="btn-secondary" onClick={()=>void load()}>Refresh</button></div>
          {loading ? <p className="mt-4 text-sm text-[var(--muted)]">Loading combos...</p> : collections.map(collection => {
            const rows = combos.filter(combo=>combo.collection_id===collection.id);
            return <div key={collection.id} className="mt-5">
              <h3 className="font-semibold text-[var(--gold)]">{collection.name} <span className="text-xs text-[var(--muted)]">({rows.length})</span></h3>
              <div className="mt-2 space-y-2">
                {rows.map(combo=><div key={combo.id} className="rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] p-3">
                  <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-medium">{combo.products?.name}</p><p className="mt-1 text-xs text-[var(--muted)]">{(combo.combo_items||[]).map(i=>`${i.quantity} × ${i.products?.name}`).join(" · ")}</p></div><div className="shrink-0 text-right"><p className="font-semibold text-[var(--gold)]">{money(combo.products?.price || 0)}</p>{combo.compare_at_price && <p className="text-xs text-[var(--muted)] line-through">{money(combo.compare_at_price)}</p>}</div></div>
                  <div className="mt-3 flex justify-end gap-3"><button className="text-xs text-[var(--gold)]" disabled={busy} onClick={()=>void mutate({ type:"combo-status", id:combo.id, active:!combo.active }, "PATCH", combo.active ? "Combo paused." : "Combo activated.")}>{combo.active ? "Pause" : "Activate"}</button><button className="text-xs text-red-300" disabled={busy} onClick={()=>{if(confirm("Delete this combo?")) void mutate({id:combo.id},"DELETE","Combo deleted.");}}>Delete</button></div>
                </div>)}
                {rows.length===0 && <p className="text-sm text-[var(--muted)]">No combos in this collection yet.</p>}
              </div>
            </div>;
          })}
        </section>
      </div>
    </AdminShell>
  );
}
