"use client";

import { useEffect, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { getBrowserSupabase } from "@/lib/supabase/browser";

export default function AdminNotificationsPage() {
  const supabase = getBrowserSupabase();
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [promptTitle, setPromptTitle] = useState("Get order updates?");
  const [promptMessage, setPromptMessage] = useState("Allow notifications for order updates and relevant offers. You can continue checkout either way.");
  // manual campaign
  const [title, setTitle] = useState(""); const [body, setBody] = useState(""); const [imageUrl, setImageUrl] = useState(""); const [destUrl, setDestUrl] = useState("/");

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
      const res = await fetch("/api/notifications-admin", { method: "POST", headers: await authHeader(), body: JSON.stringify({ action: "summary" }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not load notifications.");
      setSummary(data);
      setPromptTitle(data?.settings?.customer_prompt_title || "Get order updates?");
      setPromptMessage(data?.settings?.customer_prompt_message || "Allow notifications for order updates and relevant offers. You can continue checkout either way.");
    } catch (e: any) { setErr(e.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line

  async function saveSettings(patch: any) {
    setMsg(null); setErr(null);
    const res = await fetch("/api/notifications-admin", { method: "POST", headers: await authHeader(), body: JSON.stringify({ action: "settings", ...patch }) });
    const data = await res.json().catch(()=>null);
    if (!res.ok) setErr(data?.error || "Could not save settings."); else { setMsg("Settings saved."); load(); }
  }

  async function saveCustomerPrompt() {
    setMsg(null); setErr(null);
    const res = await fetch("/api/notifications-admin", { method: "POST", headers: await authHeader(), body: JSON.stringify({ action: "customer-prompt", title: promptTitle, message: promptMessage }) });
    const data = await res.json().catch(()=>null);
    if (!res.ok) setErr(data?.error || "Could not save customer opt-in text."); else { setMsg("Customer opt-in text saved."); load(); }
  }

  async function saveTemplate(t: any) {
    setMsg(null); setErr(null);
    const res = await fetch("/api/notifications-admin", { method: "POST", headers: await authHeader(), body: JSON.stringify({ action: "template", template: t }) });
    const data = await res.json().catch(()=>null);
    if (!res.ok) setErr(data?.error || "Could not save template."); else { setMsg("Template saved."); load(); }
  }

  async function sendCampaign(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null); setErr(null);
    try {
      const res = await fetch("/api/notifications-admin", { method: "POST", headers: await authHeader(), body: JSON.stringify({ action: "send", title, body, image_url: imageUrl || null, destination_url: destUrl || "/" }) });
      const data = await res.json().catch(()=>null);
      if (!res.ok) throw new Error(data?.error || "Could not send campaign.");
      setMsg(`Campaign sent. Success: ${data.successes ?? 0}, Failures: ${data.failures ?? 0}.`);
      setTitle(""); setBody(""); setImageUrl(""); setDestUrl("/");
      load();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  async function enableDevice() {
    setMsg(null); setErr(null);
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) throw new Error("Push is not supported in this browser.");
      const perm = await Notification.requestPermission();
      if (perm !== "granted") throw new Error("Notification permission was not granted.");
      const reg = await navigator.serviceWorker.register("/sw.js");
      const keyRes = await fetch("/api/push-public-key", { cache: "no-store" });
      const { publicKey } = await keyRes.json();
      if (!publicKey) throw new Error("Push public key not configured.");
      const padded = publicKey.replace(/-/g, "+").replace(/_/g, "/");
      const applicationServerKey = Uint8Array.from(atob(padded + "=".repeat((4 - padded.length % 4) % 4)), c => c.charCodeAt(0));
      const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const res = await fetch("/api/push-subscribe", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ subscription: sub.toJSON() }) });
      const data = await res.json().catch(()=>null);
      if (!res.ok) throw new Error(data?.error || "Could not save subscription.");
      setMsg("This device is subscribed for admin order notifications.");
    } catch (e: any) { setErr(e.message); }
  }

  const settings = summary?.settings || { opening_enabled: true, closing_enabled: true };
  const templates = summary?.templates || [];
  const campaigns = summary?.campaigns || [];

  return (
    <AdminShell title="Notifications" subtitle="Manage push subscriptions, templates, and manual campaigns.">
      {msg && <div className="mb-4 rounded-xl border border-emerald-900/50 bg-emerald-950/20 p-3 text-sm text-emerald-200">{msg}</div>}
      {err && <div className="mb-4 rounded-xl border border-red-900/50 bg-red-950/20 p-3 text-sm text-red-200">{err}</div>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <div className="space-y-6">
          <section className="panel min-w-0 max-w-full p-5">
            <h2 className="text-lg font-semibold">Admin device</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">Enable push notifications on this device for new order alerts.</p>
            <button className="btn-primary mt-4" onClick={enableDevice}>Enable notifications on this device</button>
            <p className="mt-3 text-sm text-[var(--muted)]">Active customer subscriptions: <span className="text-[var(--text)]">{summary?.subscriptions ?? "—"}</span></p>
          </section>

          <section className="panel min-w-0 max-w-full p-5">
            <h2 className="text-lg font-semibold">Automatic settings</h2>
            {loading ? <p className="mt-3 text-[var(--muted)]">Loading...</p> : (
              <div className="mt-4 space-y-3">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#d4a853]" checked={!!settings.opening_enabled} onChange={e=>saveSettings({ opening_enabled: e.target.checked, closing_enabled: !!settings.closing_enabled })} /> Opening notifications enabled</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#d4a853]" checked={!!settings.closing_enabled} onChange={e=>saveSettings({ opening_enabled: !!settings.opening_enabled, closing_enabled: e.target.checked })} /> Closing notifications enabled</label>
              </div>
            )}
          </section>

          <section className="panel min-w-0 max-w-full p-5">
            <h2 className="text-lg font-semibold">Customer opt-in popup</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">Edit the heading and description shown when customers are asked to enable order notifications.</p>
            <div className="mt-4 space-y-3">
              <div><label className="label">Heading</label><input className="input" value={promptTitle} onChange={e=>setPromptTitle(e.target.value)} maxLength={120} /></div>
              <div><label className="label">Description</label><textarea className="input min-h-24" value={promptMessage} onChange={e=>setPromptMessage(e.target.value)} maxLength={500} /></div>
              <button className="btn-secondary w-full" type="button" onClick={saveCustomerPrompt}>Save popup text</button>
            </div>
          </section>

          <section className="panel min-w-0 max-w-full p-5">
            <h2 className="text-lg font-semibold">Send manual campaign</h2>
            <form onSubmit={sendCampaign} className="mt-4 space-y-3">
              <div><label className="label">Title</label><input className="input" value={title} onChange={e=>setTitle(e.target.value)} required maxLength={120} /></div>
              <div><label className="label">Body</label><textarea className="input min-h-24" value={body} onChange={e=>setBody(e.target.value)} required maxLength={500} /></div>
              <div><label className="label">Image URL (optional)</label><input className="input" value={imageUrl} onChange={e=>setImageUrl(e.target.value)} placeholder="https://..." /></div>
              <div><label className="label">Destination URL</label><input className="input" value={destUrl} onChange={e=>setDestUrl(e.target.value)} placeholder="/" /></div>
              <button className="btn-primary w-full" disabled={busy} type="submit">{busy ? "Sending..." : "Send campaign"}</button>
            </form>
          </section>
        </div>

        <div className="space-y-6">
          <section className="panel min-w-0 max-w-full p-5">
            <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Templates</h2><button className="btn-secondary" onClick={load}>Refresh</button></div>
            <div className="mt-4 space-y-4">
              {templates.map((t: any) => (
                <TemplateEditor key={t.id || t.type} template={t} onSave={saveTemplate} />
              ))}
              {templates.length === 0 && <p className="text-sm text-[var(--muted)]">No templates found.</p>}
            </div>
          </section>

          <section className="panel min-w-0 max-w-full p-5">
            <h2 className="text-lg font-semibold">Recent campaigns</h2>
            <div className="mt-4 space-y-3">
              {campaigns.map((c: any) => (
                <div key={c.id} className="rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-medium">{c.title}</div>
                    <span className="badge bg-white/5 text-[var(--muted)] ring-1 ring-[var(--line)]">{c.status}</span>
                  </div>
                  <div className="mt-1 text-[var(--muted)]">{c.campaign_type} · {c.created_at ? new Date(c.created_at).toLocaleString() : ""}</div>
                  <div className="mt-1 text-xs text-[var(--muted)]">Success: {c.success_count ?? 0} · Failures: {c.failure_count ?? 0} {c.log_failure_count ? `· Log failures: ${c.log_failure_count}` : ""}</div>
                </div>
              ))}
              {campaigns.length === 0 && <p className="text-sm text-[var(--muted)]">No campaigns yet.</p>}
            </div>
          </section>
        </div>
      </div>
    </AdminShell>
  );
}

function TemplateEditor({ template, onSave }: { template: any; onSave: (t: any) => void }) {
  const [title, setTitle] = useState(template.title || "");
  const [message, setMessage] = useState(template.message || "");
  const [enabled, setEnabled] = useState(template.enabled !== false);
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="font-medium capitalize">{template.type} template</div>
        <label className="flex items-center gap-2 text-xs text-[var(--muted)]"><input type="checkbox" className="h-4 w-4 accent-[#d4a853]" checked={enabled} onChange={e=>setEnabled(e.target.checked)} /> Enabled</label>
      </div>
      <div className="space-y-3">
        <input className="input" value={title} onChange={e=>setTitle(e.target.value)} maxLength={120} />
        <textarea className="input min-h-20" value={message} onChange={e=>setMessage(e.target.value)} maxLength={500} />
        <button className="btn-secondary" onClick={() => onSave({ id: template.id, type: template.type, title, message, enabled })}>Save template</button>
      </div>
    </div>
  );
}
