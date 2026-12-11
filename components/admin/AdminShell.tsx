"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/browser";

const nav = [
  { href: "/admin", label: "Dashboard" },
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
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => { if (mounted) { setSession(data.session); setLoading(false); } });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { setSession(s); setLoading(false); });
    return () => { mounted = false; sub.subscription.unsubscribe(); };
  }, [supabase]);

  // keep active tab visible on mobile
  useEffect(() => {
    const el = navRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    if (el) el.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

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
        <div className="mx-auto max-w-md panel p-6 sm:p-7">
          <Link href="/" className="text-sm text-[var(--gold)] hover:underline">← Back to site</Link>
          <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">Owlz Corner · Management</p>
          <h1 className="mt-2 font-display text-3xl text-[var(--text)]">Admin login</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">Sign in with your authorized Supabase admin account.</p>
          <form onSubmit={login} className="mt-6 space-y-4">
            <div><label className="label" htmlFor="email">Email</label><input id="email" className="input" type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="username" /></div>
            <div><label className="label" htmlFor="password">Password</label><input id="password" className="input" type="password" value={password} onChange={e=>setPassword(e.target.value)} required autoComplete="current-password" /></div>
            {error && <div className="rounded-xl border border-red-900/50 bg-red-950/20 p-3 text-sm text-red-200">{error}</div>}
            <button className="btn-primary w-full" disabled={busy} type="submit">{busy ? "Signing in..." : "Sign in"}</button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="sticky top-0 z-40 border-b border-[var(--line)] bg-[rgba(28,26,23,0.96)] backdrop-blur">
        <div className="container-shell flex items-start justify-between gap-3 py-3 sm:items-center sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <img src="/OwlzLogo.png" alt="Owl'z Corner" className="h-9 w-9 shrink-0 rounded-full border border-[var(--line)] object-cover" />
            <div className="min-w-0">
              <div className="font-display text-lg leading-tight text-[var(--gold)] sm:text-xl">Owl&apos;z Corner</div>
              <div className="truncate text-[11px] text-[var(--muted)] sm:text-xs">{session.user?.email}</div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link href="/" className="btn-secondary px-3 py-2 text-xs sm:text-sm">View site</Link>
            <button onClick={logout} className="btn-secondary px-3 py-2 text-xs sm:text-sm">Log out</button>
          </div>
        </div>
        <div className="container-shell">
          <nav
            ref={navRef}
            aria-label="Admin sections"
            className="flex gap-2 overflow-x-auto pb-3 [scrollbar-width:thin] [-webkit-overflow-scrolling:touch]"
            style={{ touchAction: "pan-x" }}
          >
            {nav.map(item => {
              const active = item.href === "/admin" ? pathname === "/admin" : (pathname === item.href || pathname.startsWith(item.href + "/"));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  data-active={active ? "true" : "false"}
                  aria-current={active ? "page" : undefined}
                  className={`whitespace-nowrap rounded-[9px] px-3 py-2 text-sm font-medium transition ${active ? "bg-[var(--gold)] text-[#1c1a17] shadow-sm" : "border border-transparent text-[var(--muted)] hover:border-[var(--line)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text)]"}`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>
      <main className="container-shell py-6 sm:py-8">
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Owlz Corner · Management</p>
          <h1 className="mt-2 font-display text-3xl text-[var(--text)] sm:text-[2rem]">{title}</h1>
          {subtitle && <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--muted)]">{subtitle}</p>}
        </div>
        {children}
      </main>
    </div>
  );
}
