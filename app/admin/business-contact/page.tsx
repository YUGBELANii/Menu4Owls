"use client";

import { useCallback, useEffect, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { formatStoreWhatsAppNumber } from "@/lib/use-store-contact";

function toDateTimeLocal(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export default function AdminBusinessContactPage() {
  const supabase = getBrowserSupabase();
  const [number, setNumber] = useState("");
  const [defaultFee, setDefaultFee] = useState("20");
  const [temporaryFee, setTemporaryFee] = useState("20");
  const [startsAt, setStartsAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [temporaryEnabled, setTemporaryEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, [supabase]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/admin-content?type=contact-settings", {
        headers: await authHeaders(),
        cache: "no-store",
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Could not load business contact settings.");
      setNumber(data.whatsapp_number || "");
      const rateResponse = await fetch("/api/admin-content?type=delivery-rate", { headers: await authHeaders(), cache: "no-store" });
      const rateData = await rateResponse.json().catch(() => null);
      if (!rateResponse.ok) throw new Error(rateData?.error || "Could not load delivery rate settings.");
      setDefaultFee(String(rateData.default_fee ?? 20));
      setTemporaryFee(String(rateData.temporary_fee ?? rateData.default_fee ?? 20));
      setStartsAt(rateData.starts_at ? toDateTimeLocal(rateData.starts_at) : "");
      setExpiresAt(rateData.expires_at ? toDateTimeLocal(rateData.expires_at) : "");
      setTemporaryEnabled(!!rateData.temporary_enabled);
    } catch (e: any) {
      setError(e?.message || "Could not load business contact settings.");
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => { void load(); }, [load]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    setError(null);
    const normalized = number.replace(/\D/g, "");
    if (!/^[0-9]{10,15}$/.test(normalized)) {
      setError("Enter a valid phone number with country code, using 10–15 digits only.");
      setBusy(false);
      return;
    }
    try {
      const response = await fetch("/api/admin-content", {
        method: "POST",
        headers: await authHeaders(),
        body: JSON.stringify({ type: "contact-settings", whatsapp_number: normalized }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Could not save business contact number.");
      setNumber(data.whatsapp_number);
      setMessage("Business WhatsApp number saved. Customer-facing pages will use the new number on their next load.");
    } catch (e: any) {
      setError(e?.message || "Could not save business contact number.");
    } finally {
      setBusy(false);
    }
  }

  async function saveDeliveryRate(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setMessage(null); setError(null);
    const base = Number(defaultFee), temporary = Number(temporaryFee);
    if (!Number.isFinite(base) || base < 0 || base > 10000 || (temporaryEnabled && (!Number.isFinite(temporary) || temporary < 0 || temporary > 10000))) {
      setError("Delivery rates must be between ₹0 and ₹10,000."); setBusy(false); return;
    }
    if (temporaryEnabled && (!startsAt || !expiresAt || new Date(expiresAt) <= new Date(startsAt) || new Date(expiresAt) <= new Date())) {
      setError("Choose a start and a future expiry. Expiry must be after the start."); setBusy(false); return;
    }
    try {
      const response = await fetch("/api/admin-content", { method: "POST", headers: await authHeaders(), body: JSON.stringify({
        type: "delivery-rate", default_fee: base, temporary_fee: temporary, temporary_enabled: temporaryEnabled,
        starts_at: temporaryEnabled ? new Date(startsAt).toISOString() : null,
        expires_at: temporaryEnabled ? new Date(expiresAt).toISOString() : null,
      }) });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Could not save delivery rate.");
      setMessage("Delivery rate settings saved."); await load();
    } catch (e: any) { setError(e?.message || "Could not save delivery rate."); }
    finally { setBusy(false); }
  }

  return (
    <AdminShell title="Business Operations" subtitle="Manage the business WhatsApp contact and delivery pricing.">
      {message && <p role="status" className="mb-4 rounded-xl border border-emerald-900/50 bg-emerald-950/20 p-3 text-sm text-emerald-200">{message}</p>}
      {error && <p role="alert" className="mb-4 rounded-xl border border-red-900/50 bg-red-950/20 p-3 text-sm text-red-200">{error}</p>}
      <section className="panel min-w-0 max-w-full p-5 sm:p-6">
        {loading ? <p className="text-sm text-[var(--muted)]">Loading business contact...</p> : (
          <form onSubmit={save} className="space-y-5">
            <div>
              <label htmlFor="business-whatsapp" className="label">WhatsApp / contact number</label>
              <input
                id="business-whatsapp"
                className="input"
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                value={number}
                onChange={event => setNumber(event.target.value.replace(/[^0-9+\s()-]/g, ""))}
                placeholder="919370693869"
                maxLength={20}
                required
              />
              <p className="mt-2 text-xs text-[var(--muted)]">Include the country code. Save digits only, for example 91 followed by the 10-digit Indian mobile number. Current display: {number.replace(/\D/g, "").length >= 10 ? formatStoreWhatsAppNumber(number.replace(/\D/g, "")) : "Not set"}.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" type="submit" disabled={busy}>{busy ? "Saving..." : "Save contact number"}</button>
              <button className="btn-secondary" type="button" onClick={() => void load()} disabled={busy}>Reload</button>
            </div>
          </form>
        )}
      </section>
      <section className="panel mt-5 min-w-0 max-w-full p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-[var(--text)]">Delivery Rate Management</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">Set the standard delivery fee and an optional scheduled temporary rate. Takeout remains free.</p>
        <form onSubmit={saveDeliveryRate} className="mt-5 space-y-4">
          <div><label htmlFor="default-delivery-fee" className="label">Default delivery rate (₹)</label><input id="default-delivery-fee" className="input" type="number" min="0" max="10000" step="0.01" value={defaultFee} onChange={e => setDefaultFee(e.target.value)} required /></div>
          <label className="flex items-center gap-3 text-sm text-[var(--text)]"><input type="checkbox" className="h-4 w-4 accent-[#d4a853]" checked={temporaryEnabled} onChange={e => setTemporaryEnabled(e.target.checked)} />Enable temporary delivery rate</label>
          {temporaryEnabled && <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><label htmlFor="temporary-delivery-fee" className="label">Temporary delivery rate (₹)</label><input id="temporary-delivery-fee" className="input" type="number" min="0" max="10000" step="0.01" value={temporaryFee} onChange={e => setTemporaryFee(e.target.value)} required /></div>
            <div><label htmlFor="delivery-rate-start" className="label">Starts at</label><input id="delivery-rate-start" className="input min-w-0 w-full" type="datetime-local" value={startsAt} onChange={e => setStartsAt(e.target.value)} required /></div>
            <div><label htmlFor="delivery-rate-expiry" className="label">Expires at</label><input id="delivery-rate-expiry" className="input min-w-0 w-full" type="datetime-local" value={expiresAt} onChange={e => setExpiresAt(e.target.value)} required /></div>
          </div>}
          <p className="text-xs leading-5 text-[var(--muted)]">After expiry, the system automatically uses the default rate. A temporary rate of ₹0 is supported.</p>
          <button className="btn-primary" type="submit" disabled={busy}>{busy ? "Saving..." : "Save delivery rate"}</button>
        </form>
      </section>
      <p className="mt-4 max-w-2xl text-xs leading-5 text-[var(--muted)]">These settings are managed securely by the server. Only an authorized administrator can change them.</p>
    </AdminShell>
  );
}
