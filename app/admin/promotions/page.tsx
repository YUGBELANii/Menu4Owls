"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import type { Banner } from "@/lib/types";

function toLocalInput(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fromLocalInput(v: string) {
  if (!v) return null;
  const d = new Date(v);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

export default function AdminPromotionsPage() {
  const supabase = getBrowserSupabase();
  const [banners, setBanners] = useState<Banner[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState<Banner | null>(null);
  const [title, setTitle] = useState(""); const [content, setContent] = useState("");
  const [imageUrl, setImageUrl] = useState(""); const [destinationUrl, setDestinationUrl] = useState(""); const [theme, setTheme] = useState<"gold"|"blood"|"dark"|"vyapione">("gold");
  const [visible, setVisible] = useState(true); const [displayOrder, setDisplayOrder] = useState(0); const [placement, setPlacement] = useState<"hero"|"slider">("slider");
  const [startsAt, setStartsAt] = useState(""); const [endsAt, setEndsAt] = useState("");
  const [busy, setBusy] = useState(false);

  async function authHeader(): Promise<Record<string, string>> {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  }
  async function load() {
    setLoading(true); setErr(null);
    const res = await fetch("/api/admin-content?type=manage-banners", { headers: await authHeader(), cache: "no-store" });
    const data = await res.json().catch(() => null);
    if (!res.ok) setErr(data?.error || "Could not load banners."); else setBanners(data.banners || []);
    setLoading(false);
  }
  useEffect(() => { load(); }, []); // eslint-disable-line

  function reset() { setEditing(null); setTitle(""); setContent(""); setImageUrl(""); setDestinationUrl(""); setTheme("gold"); setVisible(true); setDisplayOrder(0); setPlacement("slider"); setStartsAt(""); setEndsAt(""); }
  function edit(b: Banner) { setEditing(b); setTitle(b.title); setContent(b.content || ""); setImageUrl(b.image_url || ""); setDestinationUrl(b.destination_url || ""); setTheme((b.theme as any) || "gold"); setVisible(b.visible !== false); setDisplayOrder(Number(b.display_order || 0)); setPlacement(b.placement || "slider"); setStartsAt(toLocalInput(b.starts_at)); setEndsAt(toLocalInput(b.ends_at)); window.scrollTo({top:0,behavior:"smooth"}); }

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null); setErr(null);
    try {
      const body: any = { type: "banner", title, content, image_url: imageUrl || null, destination_url: destinationUrl || null, theme, visible, placement, display_order: Number(displayOrder) || 0, starts_at: fromLocalInput(startsAt), ends_at: fromLocalInput(endsAt) };
      if (editing) body.id = editing.id;
      const res = await fetch("/api/admin-content", { method: editing ? "PATCH" : "POST", headers: await authHeader(), body: JSON.stringify(body) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not save banner.");
      setMsg(editing ? "Banner updated." : "Banner created.");
      reset(); await load();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  async function makeFirstSlide(b: Banner) {
    setMsg(null); setErr(null);
    const res = await fetch("/api/admin-content", { method: "PATCH", headers: await authHeader(), body: JSON.stringify({ type: "banner-featured", id: b.id }) });
    const data = await res.json().catch(() => null);
    if (!res.ok) setErr(data?.error || "Could not change the first slide.");
    else { setMsg(`"${b.title}" will appear first in the slider.`); await load(); }
  }

  async function remove(b: Banner) {
    if (!confirm(`Delete banner "${b.title}"?`)) return;
    setMsg(null); setErr(null);
    const res = await fetch("/api/admin-content", { method: "DELETE", headers: await authHeader(), body: JSON.stringify({ type: "banner", id: b.id }) });
    const data = await res.json().catch(() => null);
    if (!res.ok) setErr(data?.error || "Could not delete banner."); else { setMsg("Banner deleted."); await load(); }
  }

  return (
    <AdminShell title="Promotions & Banners" subtitle="Manage storefront banners, scheduling, visibility, and themes (including VyapiOne/blood).">
      {msg && <div className="mb-4 rounded-xl border border-emerald-900/50 bg-emerald-950/20 p-3 text-sm text-emerald-200">{msg}</div>}
      {err && <div className="mb-4 rounded-xl border border-red-900/50 bg-red-950/20 p-3 text-sm text-red-200">{err}</div>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <section className="panel min-w-0 max-w-full p-5">
          <h2 className="text-lg font-semibold">{editing ? "Edit banner" : "Create banner"}</h2>
          <form onSubmit={save} className="mt-4 space-y-4">
            <div><label className="label">Title</label><input className="input" value={title} onChange={e=>setTitle(e.target.value)} required maxLength={120} /></div>
            <div><label className="label">Content</label><textarea className="input min-h-28" value={content} onChange={e=>setContent(e.target.value)} maxLength={1000} /></div>
            <div><label className="label">Image URL (optional, https)</label><input className="input" value={imageUrl} onChange={e=>setImageUrl(e.target.value)} placeholder="https://..." /></div>
            <div><label className="label">Click-through URL (optional, https)</label><input className="input" value={destinationUrl} onChange={e=>setDestinationUrl(e.target.value)} placeholder="https://maps.google.com/..." /></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><label className="label">Theme</label>
                <select className="input" value={theme} onChange={e=>setTheme(e.target.value as any)}>
                  <option value="gold">Gold</option>
                  <option value="blood">Blood / VyapiOne</option>
                  <option value="dark">Dark</option>
                  <option value="vyapione">VyapiOne Brand</option>
                </select></div>
              <div><label className="label">Placement</label><select className="input" value={placement} onChange={e=>setPlacement(e.target.value as "hero"|"slider")}><option value="slider">Regular announcement design</option><option value="hero">Featured New Year-style slide</option></select></div><div><label className="label">Display order</label><input className="input" type="number" value={displayOrder} onChange={e=>setDisplayOrder(Number(e.target.value))} /></div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><label className="label">Starts at (optional)</label><input className="input" type="datetime-local" value={startsAt} onChange={e=>setStartsAt(e.target.value)} /></div>
              <div><label className="label">Ends at (optional)</label><input className="input" type="datetime-local" value={endsAt} onChange={e=>setEndsAt(e.target.value)} /></div>
            </div>
            <label className="flex items-center gap-2 text-sm text-[var(--muted)]"><input type="checkbox" className="h-4 w-4 accent-[#d4a853]" checked={visible} onChange={e=>setVisible(e.target.checked)} /> Visible</label>
            <div className="flex gap-2">
              <button className="btn-primary" type="submit" disabled={busy}>{busy ? "Saving..." : editing ? "Update banner" : "Create banner"}</button>
              {editing && <button type="button" className="btn-secondary" onClick={reset}>Cancel</button>}
            </div>
          </form>
        </section>

        <section className="panel min-w-0 max-w-full p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Banners</h2>
            <button className="btn-secondary" onClick={load}>Refresh</button>
          </div>
          {loading ? <p className="mt-4 text-[var(--muted)]">Loading banners...</p> : (
            <div className="mt-4 space-y-4">
              {banners.length === 0 && <p className="text-[var(--muted)]">No banners yet.</p>}
              {banners.map(b => (
                <div key={b.id} className="rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{b.title}</span>
                        <span className="badge bg-white/5 text-[var(--muted)] ring-1 ring-[var(--line)]">{b.theme}</span><span className="badge bg-white/5 text-[var(--muted)] ring-1 ring-[var(--line)]">{b.placement === "hero" ? "Featured slide" : "Announcement slider"}</span>
                        {b.is_featured && <span className="badge bg-amber-900/40 text-amber-200">First slide</span>}
                        <span className={`badge ${b.visible ? "bg-emerald-900/40 text-emerald-200" : "bg-red-900/40 text-red-200"}`}>{b.visible ? "Visible" : "Hidden"}</span>
                      </div>
                      {b.content && <p className="mt-2 whitespace-pre-line text-sm text-[var(--muted)]">{b.content.replace(/\\n/g, "\n")}</p>}
                      <p className="mt-2 text-xs text-[var(--muted)]">Order: {b.display_order} {b.starts_at ? `· Starts: ${new Date(b.starts_at).toLocaleString()}` : ""} {b.ends_at ? `· Ends: ${new Date(b.ends_at).toLocaleString()}` : ""}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button className="btn-secondary w-auto shrink-0 !px-3 !py-2 text-sm leading-tight" onClick={() => makeFirstSlide(b)} disabled={!b.visible || !!b.is_featured}>{b.is_featured ? "First slide selected" : "Make First Slide"}</button>
                      <button className="btn-secondary w-auto shrink-0 !px-4 !py-2 text-sm" onClick={() => edit(b)}>Edit</button>
                      <button className="btn-danger w-auto shrink-0 !px-4 !py-2 text-sm" onClick={() => remove(b)}>Delete</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AdminShell>
  );
}
