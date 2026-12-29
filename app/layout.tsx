import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";

export const metadata: Metadata = {
  title: "Owl'z Corner | Fresh Cafe & Comfort Food",
  description: "Order fresh cafe favorites from Owl'z Corner. Browse the menu, customize your cart, and place delivery or takeout orders.",
  icons: { icon: "/favicon.ico" },
};

export const viewport: Viewport = {
  themeColor: "#0b0a09",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Inter:wght@400;500;600;700&family=Playfair+Display:wght@600;700&display=swap" rel="stylesheet" />
      </head>
      <body className="bg-[var(--bg)] text-[var(--text)] antialiased">
        {children}
        <dialog id="push-opt-in" className="push-opt-in-dialog" aria-labelledby="push-opt-in-title">
          <form method="dialog" className="push-opt-in-card">
            <h2 id="push-opt-in-title">Get order updates?</h2>
            <p>Allow notifications for order updates and relevant offers. You can continue checkout either way.</p>
            <div className="push-opt-in-actions">
              <button className="push-opt-in-refuse" type="button" id="push-opt-in-refuse">No thanks</button>
              <button className="push-opt-in-accept" type="button" id="push-opt-in-accept">Enable Notifications</button>
            </div>
          </form>
        </dialog>
        <Script src="/customer-push.js" strategy="afterInteractive" />
        <Script src="/vercel-analytics-loader.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
