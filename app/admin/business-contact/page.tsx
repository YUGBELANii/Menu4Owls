"use client";

import { useCallback, useEffect, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { formatStoreWhatsAppNumber } from "@/lib/use-store-contact";

export default function AdminBusinessContactPage() {
  const supabase = getBrowserSupabase();
  const [number, setNumber] = useState("");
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

  return (
    <AdminShell title="Business Contact" subtitle="Change the phone number used by customer-facing contact and WhatsApp links.">
      {message && <p role="status" className="mb-4 rounded-xl border border-emerald-900/50 bg-emerald-950/20 p-3 text-sm text-emerald-200">{message}</p>}
      {error && <p role="alert" className="mb-4 rounded-xl border border-red-900/50 bg-red-950/20 p-3 text-sm text-red-200">{error}</p>}
      <section className="panel max-w-2xl p-5 sm:p-6">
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
      <p className="mt-4 max-w-2xl text-xs leading-5 text-[var(--muted)]">This setting is managed securely by the server. Customers can read the public contact number, but only an authorized administrator can change it.</p>
    </AdminShell>
  );
}
