"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/browser";

const nav = [
  { href: "/admin/orders", label: "Orders" },
  { href: "/admin/products", label: "Products" },
  { href: "/admin/promotions", label: "Promotions" },
  { href: "/admin/store-status", label: "Store Status" },
  { href: "/admin/notifications", label: "Notifications" },
  { href: "/admin/finance", label: "Finance" },
];

export default function AdminShell({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle?: string }) {
  const supabase = getBrowserSupabase();
  const pathname = usePathname();
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<any>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => { if (mounted) { setSession(data.session); setLoading(false); } });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { setSession(s); setLoading(false); });
    return () => { mounted = false; sub.subscription.unsubscribe(); };
  }, [supabase]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) setError(error.message);
    setBusy(false);
  }
  async function logout() { await supabase.auth.signOut(); }

  if (loading) return <div className="min-h-screen bg-[var(--bg)] p-8 text-[var(--muted)]">Loading admin...</div>;

  if (!session) {
    return (
      <div className="min-h-screen bg-[var(--bg)] px-4 py-10">
        <div className="mx-auto max-w-md panel p-6">
          <Link href="/" className="text-sm text-[var(--gold)] hover:underline">← Back to site</Link>
          <h1 className="mt-4 font-display text-3xl text-[var(--text)]">Admin login</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">Sign in with your authorized Supabase admin account.</p>
          <form onSubmit={login} className="mt-6 space-y-4">
            <div><label className="label" htmlFor="email">Email</label><input id="email" className="input" type="email" value={email} onChange={e=>setEmail(e.target.value)} required /></div>
            <div><label className="label" htmlFor="password">Password</label><input id="password" className="input" type="password" value={password} onChange={e=>setPassword(e.target.value)} required /></div>
            {error && <div className="rounded-xl border border-red-900/50 bg-red-950/20 p-3 text-sm text-red-200">{error}</div>}
            <button className="btn-primary w-full" disabled={busy} type="submit">{busy ? "Signing in..." : "Sign in"}</button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="border-b border-[var(--line)] bg-[rgba(11,10,9,0.95)]">
        <div className="container-shell flex flex-wrap items-center justify-between gap-4 py-4">
          <div className="flex items-center gap-3">
            <img src="/OwlzLogo.png" alt="Owl'z Corner" className="h-9 w-9 rounded-full border border-[var(--line)] object-cover" />
            <div>
              <div className="font-display text-xl text-[var(--gold)]">Owl&apos;z Corner Admin</div>
              <div className="text-xs text-[var(--muted)]">{session.user?.email}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/" className="btn-secondary">View site</Link>
            <button onClick={logout} className="btn-secondary">Log out</button>
          </div>
        </div>
        <div className="container-shell flex gap-2 overflow-x-auto pb-3">
          {nav.map(item => {
            const active = pathname === item.href;
            return <Link key={item.href} href={item.href} className={`whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium ${active ? "bg-[var(--gold)] text-[#1a1205]" : "text-[var(--muted)] hover:bg-white/5 hover:text-[var(--text)]"}`}>{item.label}</Link>;
          })}
        </div>
      </div>
      <main className="container-shell py-8">
        <div className="mb-6">
          <h1 className="font-display text-3xl text-[var(--text)]">{title}</h1>
          {subtitle && <p className="mt-2 text-[var(--muted)]">{subtitle}</p>}
        </div>
        {children}
      </main>
    </div>
  );
}
