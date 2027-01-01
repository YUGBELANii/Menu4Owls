"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useAdminAuth } from "@/components/admin/AdminAuthGate";

const nav = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/orders", label: "Orders" },
  { href: "/admin/products", label: "Products" },
  { href: "/admin/combos", label: "Combos" },
  { href: "/admin/promotions", label: "Promotions" },
  { href: "/admin/store-status", label: "Store Status" },
  { href: "/admin/business-contact", label: "Business Operations" },
  { href: "/admin/notifications", label: "Notifications" },
  { href: "/admin/finance", label: "Finance" },
];

export default function AdminShell({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle?: string }) {
  const pathname = usePathname();
  const { sessionEmail, logout } = useAdminAuth();
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const container = navRef.current;
    const active = container?.querySelector<HTMLElement>('[data-active="true"]');
    if (!container || !active) return;

    // Scroll only the tab strip. scrollIntoView() can also move the page
    // horizontally on mobile, clipping the brand header and page content.
    const containerRect = container.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    const nextLeft =
      container.scrollLeft +
      activeRect.left -
      containerRect.left -
      (container.clientWidth - activeRect.width) / 2;

    container.scrollTo({ left: Math.max(0, nextLeft), behavior: "auto" });
  }, [pathname]);

  return (
    <div className="admin-page min-h-screen w-full min-w-0 max-w-full overflow-x-clip bg-[var(--bg)]">
      <div className="sticky top-0 z-40 border-b border-[var(--line)] bg-[rgba(28,26,23,0.96)] backdrop-blur">
        <div className="container-shell flex min-w-0 items-center justify-between gap-2 py-3 sm:gap-3 sm:py-4">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <img src="/OwlzLogo.png" alt="Owl'z Corner" className="h-8 w-8 shrink-0 rounded-full border border-[var(--line)] object-cover sm:h-9 sm:w-9" />
            <div className="min-w-0">
              <div className="truncate font-display text-base leading-tight text-[var(--gold)] sm:text-xl">Owl&apos;z Corner</div>
              <div className="truncate text-[11px] text-[var(--muted)] sm:text-xs">{sessionEmail}</div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link href="/" className="btn-secondary whitespace-nowrap px-2.5 py-2 text-[11px] sm:px-3 sm:text-sm">View site</Link>
            <button onClick={() => void logout()} className="btn-secondary whitespace-nowrap px-2.5 py-2 text-[11px] sm:px-3 sm:text-sm">Log out</button>
          </div>
        </div>
        <div className="container-shell">
          <nav ref={navRef} aria-label="Admin sections" className="flex min-w-0 max-w-full gap-2 overflow-x-auto overscroll-x-contain pb-3 [scrollbar-width:thin] [-webkit-overflow-scrolling:touch]" style={{ touchAction: "pan-x" }}>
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
      <main className="container-shell min-w-0 py-6 sm:py-8">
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
