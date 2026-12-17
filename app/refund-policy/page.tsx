"use client";

import Link from "next/link";
import { formatStoreWhatsAppNumber, useStoreContact } from "@/lib/use-store-contact";

export const metadata = { title: "Refund & Order Policy | Owl'z Corner" };

export default function RefundPolicyPage() {
  const { whatsappNumber } = useStoreContact();
  const contactDescription = whatsappNumber
    ? `For order issues, cancellations, or refund requests, contact Owlz Corner through our official WhatsApp ordering number: ${formatStoreWhatsAppNumber(whatsappNumber)}.`
    : "Our WhatsApp contact number is temporarily unavailable. Please try again shortly.";
  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <header className="border-b border-[var(--line)]">
        <div className="container-shell flex items-center justify-between py-4">
          <Link href="/" className="flex items-center gap-3">
            <img src="/OwlzLogo.png" alt="Owl'z Corner logo" className="h-10 w-10 rounded-full border border-[var(--line)] object-cover" />
            <span className="font-display text-xl text-[var(--gold)]">Owl&apos;z Corner</span>
          </Link>
          <Link href="/" className="btn-secondary">Menu</Link>
        </div>
      </header>
      <main className="container-shell py-12">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--gold)]">The important details</p>
        <h1 className="section-title mt-2">Refund &amp; Order Policy</h1>
        <p className="mt-3 max-w-2xl text-[var(--muted)]">Clear information about order confirmation, cancellations and refunds at Owlz Corner.</p>

        <div className="mt-6 rounded-2xl border border-amber-800/50 bg-amber-950/20 p-5 text-sm text-amber-100">
          <p className="font-semibold">Important: your order is confirmed on WhatsApp</p>
          <p className="mt-2 text-amber-100/90">Generating an order token on the website does not mean Owlz Corner has accepted or confirmed your order. Please send the prepared WhatsApp message to submit it.</p>
        </div>

        <div className="mt-10 grid gap-5">
          {[
            ["01", "Order Confirmation", "Orders are initiated through our website and completed through WhatsApp. Generating an order token does not, by itself, mean Owlz Corner has accepted or confirmed the order. Please send the WhatsApp message to submit your order."],
            ["02", "Cancellation", "Please contact us on WhatsApp as soon as possible if you need to cancel or change an order. Once preparation has started, cancellation may not be possible."],
            ["03", "Incorrect, Missing, or Damaged Items", "If your order arrives with an incorrect or missing item, or an item is damaged, contact us promptly through WhatsApp with your order token and details so we can review the issue."],
            ["04", "Refunds", "Refunds are considered case by case, including where an order was paid for but could not be fulfilled. Any approved refund will be discussed with the customer directly."],
            ["05", "Delivery Fee", "The website currently lists a ₹20 delivery fee for delivery orders. If an order cannot be fulfilled, the treatment of any delivery fee will be discussed with the customer."],
            ["06", "Contact", contactDescription],
          ].map(([n, title, body]) => (
            <section key={n} className="panel p-6">
              <div className="flex items-start gap-4">
                <span className="mt-0.5 text-sm font-semibold text-[var(--gold)]">{n}</span>
                <div>
                  <h2 className="text-xl font-semibold">{title}</h2>
                  <p className="mt-2 text-sm leading-7 text-[var(--muted)]">{body}</p>
                </div>
              </div>
            </section>
          ))}
        </div>

        <div className="mt-10 panel p-6">
          <h2 className="text-xl font-semibold">Need a hand?</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">Keep your order token and a short explanation ready so we can understand the issue and help you faster.</p>
          {whatsappNumber ? <a className="btn-primary mt-4 inline-flex" href={`https://wa.me/${whatsappNumber}`}>Contact us on WhatsApp</a> : <p className="mt-4 text-sm text-[var(--muted)]">WhatsApp contact is temporarily unavailable.</p>}
          <p className="mt-4 text-xs text-[var(--muted)]">By accepting this policy at checkout, you confirm that you have read and understood it.</p>
        </div>

        <div className="mt-8 flex gap-4 text-sm">
          <Link href="/" className="text-[var(--gold)] hover:underline">Back to the menu</Link>
        </div>
        <p className="mt-10 text-xs text-[var(--muted)]">Last updated · 27 October 2026</p>
      </main>
    </div>
  );
}
