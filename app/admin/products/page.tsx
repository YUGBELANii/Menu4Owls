"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import type { Category, Product } from "@/lib/types";
import { PRODUCT_IMAGES_ENABLED, assertProductImagesEnabled } from "@/lib/feature-flags";

const MAX_IMAGE = 5 * 1024 * 1024;

export default function AdminProductsPage() {
  const supabase = getBrowserSupabase();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // form
  const [editing, setEditing] = useState<Product | null>(null);
  const [name, setName] = useState(""); const [price, setPrice] = useState(""); const [category, setCategory] = useState("");
  const [description, setDescription] = useState(""); const [available, setAvailable] = useState(true);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [newCat, setNewCat] = useState("");
  const [renameFrom, setRenameFrom] = useState("");
  const [renameTo, setRenameTo] = useState("");
  const [renameBusy, setRenameBusy] = useState(false);

  function deriveCategories(prods: any[]) {
    return Array.from(new Set(prods.map((x: any) => String(x.category || "").trim()).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({ id: name, name } as any));
  }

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
      const res = await fetch("/api/admin-content?type=products", { headers: await authHeader(), cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not load products.");
      const prods = (data?.products || []) as any[];
      setProducts(prods as any);
      setCategories(deriveCategories(prods));
    } catch (e: any) {
      setErr(e?.message || "Could not load products.");
      setProducts([]);
      setCategories([]);
    } finally {
      setLoading(false);
    }
  }
    useEffect(() => { load(); }, []); // eslint-disable-line

  function resetForm() { setEditing(null); setName(""); setPrice(""); setCategory(""); setDescription(""); setAvailable(true); setImageFile(null); }
  function startEdit(p: Product) { setEditing(p); setName(p.name); setPrice(String(p.price)); setCategory(p.category || ""); setDescription(p.description || ""); setAvailable(p.available !== false); setImageFile(null); window.scrollTo({ top: 0, behavior: "smooth" }); }

  async function uploadImage(file: File) {
    assertProductImagesEnabled();
    const allowed = ["image/jpeg","image/png","image/webp","image/gif"];
    if (!allowed.includes(file.type)) throw new Error("Please upload a JPG, PNG, WEBP or GIF image.");
    if (file.size > MAX_IMAGE) throw new Error("Image must be smaller than 5 MB.");
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/admin-upload", {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.url) throw new Error(data?.error || "Image upload failed.");
    return data.url as string;
  }

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null); setErr(null);
    try {
      const n = name.trim(); const pr = Number(price);
      if (!n) throw new Error("Name is required.");
      if (!Number.isFinite(pr) || pr < 0) throw new Error("Price must be a valid number.");
      const payload: any = { name: n, price: pr, category: category.trim() || null, description: description.trim() || null, available };
      if (PRODUCT_IMAGES_ENABLED) {
        let image_url = editing?.image_url || null;
        if (imageFile) image_url = await uploadImage(imageFile);
        payload.image_url = image_url;
      }
      // When images are disabled, do NOT send image_url so existing URLs remain untouched.
      if (editing) {
        const res = await fetch("/api/admin-content", { method: "PATCH", headers: await authHeader(), body: JSON.stringify({ type: "product", id: editing.id, ...payload }) });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || "Could not update product.");
        setMsg("Product updated.");
      } else {
        const res = await fetch("/api/admin-content", { method: "POST", headers: await authHeader(), body: JSON.stringify({ type: "product", ...payload }) });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || "Could not create product.");
        setMsg("Product created.");
      }
      resetForm();
      await load();
    } catch (e: any) { setErr(e?.message || "Could not save product."); }
    finally { setBusy(false); }
  }

  async function remove(p: Product) {
    if (!confirm(`Delete "${p.name}"? This cannot be undone.`)) return;
    setMsg(null); setErr(null);
    const res = await fetch("/api/admin-content", { method: "DELETE", headers: await authHeader(), body: JSON.stringify({ type: "product", id: p.id }) });
    const data = await res.json().catch(() => null);
    if (!res.ok) setErr(data?.error || "Could not delete product."); else { setMsg("Product deleted."); await load(); }
  }

  async function toggleAvailability(p: Product) {
    setMsg(null); setErr(null);
    const res = await fetch("/api/admin-content", { method: "PATCH", headers: await authHeader(), body: JSON.stringify({ type: "product", id: p.id, name: p.name, price: p.price, category: p.category || "", description: p.description || "", available: !p.available, image_url: p.image_url ?? null }) });
    const data = await res.json().catch(() => null);
    if (!res.ok) setErr(data?.error || "Could not update availability."); else await load();
  }

  async function renameCategory(e: React.FormEvent) {
    e.preventDefault();
    const oldName = renameFrom.trim(); const newName = renameTo.trim();
    if (!oldName || !newName) { setErr("Choose the existing category and enter its new name."); return; }
    if (!confirm(`Rename category "${oldName}" to "${newName}" for all its products?`)) return;
    setRenameBusy(true); setMsg(null); setErr(null);
    try {
      const res = await fetch("/api/admin-content", { method: "POST", headers: await authHeader(), body: JSON.stringify({ type: "category-rename", old_name: oldName, new_name: newName }) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not rename category.");
      setMsg(`Renamed ${data.renamed} product(s) from "${oldName}" to "${newName}".`);
      setRenameFrom(""); setRenameTo("");
      await load();
    } catch (error: any) { setErr(error?.message || "Could not rename category."); }
    finally { setRenameBusy(false); }
  }

  function addCategorySuggestion(e: React.FormEvent) {
    e.preventDefault();
    const n = newCat.trim(); if (!n) return;
    setMsg(null); setErr(null);
    setCategories((prev) => {
      if (prev.some((c) => c.name.toLowerCase() === n.toLowerCase())) return prev;
      return [...prev, { id: n, name: n } as any].sort((a: any, b: any) => a.name.localeCompare(b.name));
    });
    setCategory(n);
    setNewCat("");
    setMsg("Category added to suggestions. It will be saved when a product uses it.");
  }

  return (
    <AdminShell title="Products" subtitle={PRODUCT_IMAGES_ENABLED ? "Manage menu items, availability, categories, and images." : "Manage menu items, availability, and categories."}>
      {msg && <div className="mb-4 rounded-xl border border-emerald-900/50 bg-emerald-950/20 p-3 text-sm text-emerald-200">{msg}</div>}
      {err && <div className="mb-4 rounded-xl border border-red-900/50 bg-red-950/20 p-3 text-sm text-red-200">{err}</div>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <div className="space-y-6">
          <section className="panel min-w-0 max-w-full p-5">
            <h2 className="text-lg font-semibold">{editing ? "Edit product" : "Add product"}</h2>
            <form onSubmit={save} className="mt-4 space-y-4">
              <div><label className="label">Name</label><input className="input" value={name} onChange={e=>setName(e.target.value)} required /></div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div><label className="label">Price (₹)</label><input className="input" type="number" min="0" step="0.01" value={price} onChange={e=>setPrice(e.target.value)} required /></div>
                <div><label className="label">Category</label>
                  <input className="input" list="category-options" value={category} onChange={e=>setCategory(e.target.value)} placeholder="e.g. Snacks" />
                  <datalist id="category-options">{categories.map(c => <option key={c.id} value={c.name} />)}</datalist>
                </div>
              </div>
              <div><label className="label">Description</label><textarea className="input min-h-24" value={description} onChange={e=>setDescription(e.target.value)} /></div>
              {PRODUCT_IMAGES_ENABLED && (
                <div><label className="label">Image {editing?.image_url ? "(leave empty to keep current)" : ""}</label><input className="input" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e=>setImageFile(e.target.files?.[0] || null)} /></div>
              )}
              <label className="flex items-center gap-2 text-sm text-[var(--muted)]"><input type="checkbox" className="h-4 w-4 accent-[#d4a853]" checked={available} onChange={e=>setAvailable(e.target.checked)} /> Available</label>
              <div className="flex gap-2">
                <button className="btn-primary" disabled={busy} type="submit">{busy ? "Saving..." : editing ? "Update product" : "Add product"}</button>
                {editing && <button type="button" className="btn-secondary" onClick={resetForm}>Cancel</button>}
              </div>
            </form>
          </section>

          <section className="panel min-w-0 max-w-full p-5">
            <h2 className="text-lg font-semibold">Categories</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">Categories are derived from product category values (no separate categories table).</p>
            <form onSubmit={addCategorySuggestion} className="mt-4 flex gap-2">
              <input className="input" placeholder="New category name" value={newCat} onChange={e=>setNewCat(e.target.value)} />
              <button className="btn-secondary" type="submit">Add</button>
            </form>
            <form onSubmit={renameCategory} className="mt-4 space-y-2 rounded-lg border border-[var(--line)] bg-[var(--bg-elev-2)] p-3">
              <p className="text-sm font-medium">Rename existing category</p>
              <select className="input" value={renameFrom} onChange={e => setRenameFrom(e.target.value)} required>
                <option value="">Choose category</option>
                {categories.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
              </select>
              <input className="input" value={renameTo} onChange={e => setRenameTo(e.target.value)} maxLength={60} placeholder="New category name" required />
              <button className="btn-secondary w-full" type="submit" disabled={renameBusy || categories.length === 0}>{renameBusy ? "Renaming…" : "Rename category"}</button>
            </form>

            <div className="mt-4 space-y-2">
              {categories.map(c => {
                const count = products.filter(p => String(p.category || "").trim().toLowerCase() === c.name.toLowerCase()).length;
                return (
                  <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg-elev-2)] px-3 py-2 text-sm">
                    <span>{c.name}</span>
                    <span className="text-xs text-[var(--muted)]">{count} product{count === 1 ? "" : "s"}</span>
                  </div>
                );
              })}
              {categories.length === 0 && <p className="text-sm text-[var(--muted)]">No categories yet. Type a category when creating a product.</p>}
            </div>
          </section>
        </div>

        <section className="panel min-w-0 max-w-full p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Menu items</h2>
            <button className="btn-secondary" onClick={load}>Refresh</button>
          </div>
          {loading ? <p className="mt-4 text-[var(--muted)]">Loading products...</p> : (
            <>
              {/* Mobile cards */}
              <div className="mt-4 space-y-3 md:hidden">
                {products.length === 0 && <p className="text-[var(--muted)]">No products found.</p>}
                {products.map(p => (
                  <div key={p.id} className="rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] p-3">
                    <div className="flex gap-3">
                      {PRODUCT_IMAGES_ENABLED && (p.image_url ? <img src={p.image_url} alt={p.name} className="h-16 w-16 shrink-0 rounded-lg object-cover" /> : <div className="h-16 w-16 shrink-0 rounded-lg bg-[var(--bg-elev)]" />)}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate font-medium text-[var(--text)]">{p.name}</div>
                            <div className="mt-0.5 text-xs text-[var(--muted)]">{p.category || "No category"}</div>
                          </div>
                          <div className="shrink-0 font-semibold text-[var(--gold)]">₹{Number(p.price).toFixed(2)}</div>
                        </div>
                        {p.description && <p className="mt-1 line-clamp-2 text-xs text-[var(--muted)]">{p.description}</p>}
                        <div className="mt-2">
                          <span className={`badge ${p.available === false ? "bg-red-900/40 text-red-200" : "bg-emerald-900/40 text-emerald-200"}`}>{p.available === false ? "Unavailable" : "Available"}</span>
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button className="btn-secondary px-3 py-1.5 text-xs" onClick={() => startEdit(p)}>Edit</button>
                      <button className="btn-secondary px-3 py-1.5 text-xs" onClick={() => toggleAvailability(p)}>{p.available === false ? "Enable" : "Disable"}</button>
                      <button className="btn-danger px-3 py-1.5 text-xs" onClick={() => remove(p)}>Delete</button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="mt-4 hidden overflow-x-auto md:block">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="text-[var(--muted)]">
                    <tr className="border-b border-[var(--line)]">
                      <th className="py-2 pr-3">Item</th><th className="py-2 pr-3">Category</th><th className="py-2 pr-3">Price</th><th className="py-2 pr-3">Status</th><th className="py-2">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map(p => (
                      <tr key={p.id} className="border-b border-[var(--line)] align-top">
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-3">
                            {PRODUCT_IMAGES_ENABLED && (p.image_url ? <img src={p.image_url} alt={p.name} className="h-12 w-12 rounded-lg object-cover" /> : <div className="h-12 w-12 rounded-lg bg-[var(--bg-elev)]" />)}
                            <div className="min-w-0"><div className="font-medium text-[var(--text)]">{p.name}</div>{p.description && <div className="max-w-xs truncate text-xs text-[var(--muted)]">{p.description}</div>}</div>
                          </div>
                        </td>
                        <td className="py-3 pr-3 text-[var(--muted)]">{p.category || "—"}</td>
                        <td className="py-3 pr-3">₹{Number(p.price).toFixed(2)}</td>
                        <td className="py-3 pr-3">
                          <span className={`badge ${p.available === false ? "bg-red-900/40 text-red-200" : "bg-emerald-900/40 text-emerald-200"}`}>{p.available === false ? "Unavailable" : "Available"}</span>
                        </td>
                        <td className="py-3">
                          <div className="flex flex-wrap gap-2">
                            <button className="btn-secondary px-3 py-1.5" onClick={() => startEdit(p)}>Edit</button>
                            <button className="btn-secondary px-3 py-1.5" onClick={() => toggleAvailability(p)}>{p.available === false ? "Enable" : "Disable"}</button>
                            <button className="btn-danger px-3 py-1.5" onClick={() => remove(p)}>Delete</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {products.length === 0 && <tr><td className="py-6 text-[var(--muted)]" colSpan={5}>No products found.</td></tr>}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>
    </AdminShell>
  );
}
