"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useAdminAuth } from "@/components/admin/AdminAuthGate";

const nav = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/orders", label: "Orders" },
  { href: "/admin/products", label: "Products" },
  { href: "/admin/promotions", label: "Promotions" },
  { href: "/admin/store-status", label: "Store Status" },
  { href: "/admin/business-contact", label: "Business Contact" },
  { href: "/admin/notifications", label: "Notifications" },
  { href: "/admin/finance", label: "Finance" },
];

export default function AdminShell({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle?: string }) {
  const pathname = usePathname();
  const { sessionEmail, logout } = useAdminAuth();
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = navRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    if (el) el.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="sticky top-0 z-40 border-b border-[var(--line)] bg-[rgba(28,26,23,0.96)] backdrop-blur">
        <div className="container-shell flex items-start justify-between gap-3 py-3 sm:items-center sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <img src="/OwlzLogo.png" alt="Owl'z Corner" className="h-9 w-9 shrink-0 rounded-full border border-[var(--line)] object-cover" />
            <div className="min-w-0">
              <div className="font-display text-lg leading-tight text-[var(--gold)] sm:text-xl">Owl&apos;z Corner</div>
              <div className="truncate text-[11px] text-[var(--muted)] sm:text-xs">{sessionEmail}</div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link href="/" className="btn-secondary px-3 py-2 text-xs sm:text-sm">View site</Link>
            <button onClick={() => void logout()} className="btn-secondary px-3 py-2 text-xs sm:text-sm">Log out</button>
          </div>
        </div>
        <div className="container-shell">
          <nav ref={navRef} aria-label="Admin sections" className="flex gap-2 overflow-x-auto pb-3 [scrollbar-width:thin] [-webkit-overflow-scrolling:touch]" style={{ touchAction: "pan-x" }}>
            {nav.map(item => {
              const active = item.href === "/admin" ? pathname === "/admin" : (pathname === item.href || pathname.startsWith(item.href + "/"));
              return (
                <Link key={item.href} href={item.href} data-active={active ? "true" : "false"} aria-current={active ? "page" : undefined}
                  className={`whitespace-nowrap rounded-[9px] px-3 py-2 text-sm font-medium transition ${active ? "bg-[var(--gold)] text-[#1c1a17] shadow-sm" : "border border-transparent text-[var(--muted)] hover:border-[var(--line)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text)]"}`}>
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
