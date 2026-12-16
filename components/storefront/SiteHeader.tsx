import Link from "next/link";

type SiteHeaderProps = {
  cartCount?: number;
  variant?: "storefront" | "checkout";
};

export default function SiteHeader({ cartCount = 0, variant = "storefront" }: SiteHeaderProps) {
  return (
    <header className="oc-site-header">
      <div className="oc-site-header-inner">
        <Link href="/" className="oc-site-brand" aria-label="Owl'z Corner home">
          <img src="/OwlzLogo.png" alt="" className="oc-site-brand-mark" />
          <span className="oc-site-brand-name">Owl&apos;z Corner</span>
        </Link>
        {variant === "checkout" ? (
          <Link href="/" className="oc-site-header-action">Back to menu</Link>
        ) : (
          <nav className="oc-site-header-links" aria-label="Primary">
            <Link href="/cart">Cart{cartCount > 0 ? ` (${cartCount})` : ""}</Link>
            <Link href="/contact">Contact</Link>
          </nav>
        )}
      </div>
    </header>
  );
}
