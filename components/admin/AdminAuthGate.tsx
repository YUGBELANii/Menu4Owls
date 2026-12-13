"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/browser";

type AuthState = "loading" | "signed_out" | "authorized" | "forbidden";
type AdminAuthContextValue = { sessionEmail: string; logout: () => Promise<void> };
const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function useAdminAuth() {
  const value = useContext(AdminAuthContext);
  if (!value) throw new Error("useAdminAuth must be used inside AdminAuthGate.");
  return value;
}

export default function AdminAuthGate({ children }: { children: React.ReactNode }) {
  const supabase = getBrowserSupabase();
  const [authState, setAuthState] = useState<AuthState>("loading");
  const [sessionEmail, setSessionEmail] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let mounted = true;
    let verification = 0;

    async function verifySession(session: any) {
      const currentVerification = ++verification;
      if (!session?.access_token) {
        if (!mounted || currentVerification !== verification) return;
        setSessionEmail("");
        setAuthState("signed_out");
        return;
      }
      setSessionEmail(typeof session.user?.email === "string" ? session.user.email : "");
      setAuthState("loading");
      try {
        // This is a UX gate only; every protected API still authorizes requests server-side.
        const res = await fetch("/api/admin-content?type=settings", {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: "no-store",
        });
        if (!mounted || currentVerification !== verification) return;
        setAuthState(res.ok ? "authorized" : "forbidden");
      } catch {
        if (!mounted || currentVerification !== verification) return;
        setAuthState("forbidden");
      }
    }

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      void verifySession(session);
    });
    void supabase.auth.getSession().then(({ data }) => {
      if (mounted) void verifySession(data.session);
    });

    return () => {
      mounted = false;
      verification += 1;
      subscription.subscription.unsubscribe();
    };
  }, [supabase]);

  const logout = useCallback(async () => {
    setError(null);
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      setError(signOutError.message);
      return;
    }
    setSessionEmail("");
    setAuthState("signed_out");
  }, [supabase]);

  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (signInError) setError(signInError.message);
    setBusy(false);
  }

  const contextValue = useMemo(() => ({ sessionEmail, logout }), [sessionEmail, logout]);

  if (authState === "loading") {
    return (
      <div className="min-h-screen bg-[var(--bg)] px-4 py-10" role="status" aria-live="polite" aria-label="Checking admin access">
        <div className="mx-auto max-w-6xl animate-pulse">
          <div className="mb-6 h-14 rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)]" />
          <div className="mb-8 h-10 max-w-xs rounded-lg bg-[var(--bg-elev-2)]" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => <div key={index} className="panel h-28 bg-[var(--bg-elev-2)]" />)}
          </div>
          <span className="sr-only">Checking admin access…</span>
        </div>
      </div>
    );
  }

  if (authState === "signed_out") {
    return (
      <div className="min-h-screen bg-[var(--bg)] px-4 py-10">
        <div className="mx-auto max-w-md panel p-6 sm:p-7">
          <Link href="/" className="text-sm text-[var(--gold)] hover:underline">← Back to site</Link>
          <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">Owlz Corner · Management</p>
          <h1 className="mt-2 font-display text-3xl text-[var(--text)]">Admin login</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">Sign in with your authorized Supabase admin account.</p>
          <form onSubmit={login} className="mt-6 space-y-4">
            <div><label className="label" htmlFor="email">Email</label><input id="email" className="input" type="email" value={email} onChange={event => setEmail(event.target.value)} required autoComplete="username" /></div>
            <div><label className="label" htmlFor="password">Password</label><input id="password" className="input" type="password" value={password} onChange={event => setPassword(event.target.value)} required autoComplete="current-password" /></div>
            {error && <div className="rounded-xl border border-red-900/50 bg-red-950/20 p-3 text-sm text-red-200">{error}</div>}
            <button className="btn-primary w-full" disabled={busy} type="submit">{busy ? "Signing in…" : "Sign in"}</button>
          </form>
        </div>
      </div>
    );
  }

  if (authState === "forbidden") {
    return (
      <div className="min-h-screen bg-[var(--bg)] px-4 py-10">
        <div className="mx-auto max-w-md panel p-6 sm:p-7">
          <Link href="/" className="text-sm text-[var(--gold)] hover:underline">← Back to site</Link>
          <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">Owlz Corner · Management</p>
          <h1 className="mt-2 font-display text-3xl text-[var(--text)]">Access denied</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">This account is signed in but is not authorized for Owl&apos;z Corner admin access.</p>
          {sessionEmail && <p className="mt-3 text-sm text-[var(--muted)]">Signed in as <span className="text-[var(--text)]">{sessionEmail}</span>.</p>}
          {error && <p className="mt-3 text-sm text-red-200">{error}</p>}
          <div className="mt-6 flex gap-3">
            <button onClick={() => void logout()} className="btn-primary">Sign out</button>
            <Link href="/" className="btn-secondary">Go to site</Link>
          </div>
        </div>
      </div>
    );
  }

  return <AdminAuthContext.Provider value={contextValue}>{children}</AdminAuthContext.Provider>;
}
