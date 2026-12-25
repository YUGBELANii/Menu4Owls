"use client";

import { useState } from "react";
import { formatStoreWhatsAppNumber, useStoreContact } from "@/lib/use-store-contact";
import Link from "next/link";

export default function ContactPage() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const { whatsappNumber, loading: contactLoading } = useStoreContact();

  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = name.trim(); const cleanPhone = phone.trim(); const cleanMessage = message.trim();
    if (!cleanName || !cleanMessage) { setStatus("Please enter your name and message."); return; }
    setBusy(true); setStatus("");
    try {
      const response = await fetch("/api/contact-message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: cleanName, phone: cleanPhone, message: cleanMessage }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error || "Could not send your message.");
      setName(""); setPhone(""); setMessage("");
      setStatus("Message sent. We will get back to you soon.");
      try { (window as any).va?.("event", { name: "Contact Message Sent" }); } catch {}
    } catch (error) {
      console.error("Contact message submission failed:", error);
      setStatus("Could not send your message right now. Please try again or contact us on WhatsApp.");
    } finally { setBusy(false); }
  }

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
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--gold)]">Get in touch</p>
        <h1 className="section-title mt-2">Talk to us</h1>
        <p className="mt-3 max-w-2xl text-[var(--muted)]">Questions, orders, or feedback — send a note and we&apos;ll get back to you.</p>

        <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_1fr]">
          <section className="panel p-6">
            <h2 className="text-xl font-semibold">Reach Owlz Corner</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">Whether you&apos;re looking for something on the menu, have a question about your order, or simply want to say hello, you can reach us through any of the options below.</p>
            <dl className="mt-6 space-y-4 text-sm">
              <div><dt className="text-[var(--muted)]">Address</dt><dd className="mt-1 font-medium">Sindhi Colony, Tirora, Maharashtra</dd></div>
              <div><dt className="text-[var(--muted)]">Phone / WhatsApp</dt><dd className="mt-1 font-medium">{whatsappNumber ? <><a className="text-[var(--gold)] hover:underline" href={`https://wa.me/${whatsappNumber}`}>{formatStoreWhatsAppNumber(whatsappNumber)}</a> · <a className="text-[var(--gold)] hover:underline" href={`tel:+${whatsappNumber}`}>Call</a></> : <span className="text-[var(--muted)]">{contactLoading ? "Loading contact number…" : "Contact number temporarily unavailable"}</span>}</dd></div>
              <div><dt className="text-[var(--muted)]">Hours</dt><dd className="mt-1 font-medium">Mon – Sun · 6:00 PM – 3:00 AM</dd></div>
              <div><dt className="text-[var(--muted)]">Instagram</dt><dd className="mt-1 font-medium"><a className="text-[var(--gold)] hover:underline" href="https://instagram.com/owlzcorner" target="_blank" rel="noreferrer">@owlzcorner</a></dd></div>
            </dl>
            <div className="mt-8 rounded-xl border border-[var(--line)] bg-[var(--bg-elev-2)] p-4">
              <p className="font-medium">Prefer ordering instead?</p>
              <p className="mt-1 text-sm text-[var(--muted)]">Browse the menu and place your order directly through WhatsApp.</p>
              <Link href="/" className="btn-primary mt-4">Browse menu</Link>
            </div>
          </section>

          <section className="panel p-6">
            <h2 className="text-xl font-semibold">Send us a message</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">Fill this out and we&apos;ll get back to you as soon as we can.</p>
            <form onSubmit={send} className="mt-6 space-y-4">
              <div><label className="label" htmlFor="name">Your name</label><input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" required maxLength={80} /></div>
              <div><label className="label" htmlFor="phone">Phone (optional)</label><input id="phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Your phone number" /></div>
              <div><label className="label" htmlFor="msg">Message</label><textarea id="msg" className="input min-h-32" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="How can we help?" required maxLength={2000} /></div>
              <button type="submit" disabled={busy} className="btn-primary w-full disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Sending…" : "Send message"}</button>
              <p className="text-sm text-[var(--muted)]" role="status" aria-live="polite">{status}</p>
              {whatsappNumber && <a className="btn-secondary block w-full text-center" href={`https://wa.me/${whatsappNumber}`} target="_blank" rel="noreferrer">Contact us on WhatsApp instead</a>}
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}
