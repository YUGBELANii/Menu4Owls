"use client";

import { useState } from "react";
import Link from "next/link";
import { WHATSAPP_NUMBER } from "@/lib/config";

export default function ContactPage() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");

  function send(e: React.FormEvent) {
    e.preventDefault();
    const lines = [
      "Hello Owlz Corner,",
      name ? `Name: ${name}` : "",
      phone ? `Phone: ${phone}` : "",
      "",
      message || "I have a question.",
    ].filter(Boolean);
    window.location.href = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join("\n"))}`;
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
              <div><dt className="text-[var(--muted)]">Phone / WhatsApp</dt><dd className="mt-1 font-medium"><a className="text-[var(--gold)] hover:underline" href={`https://wa.me/${WHATSAPP_NUMBER}`}>+91 80876 93869</a></dd></div>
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
              <div><label className="label" htmlFor="name">Your name</label><input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" /></div>
              <div><label className="label" htmlFor="phone">Phone (optional)</label><input id="phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Your phone number" /></div>
              <div><label className="label" htmlFor="msg">Message</label><textarea id="msg" className="input min-h-32" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="How can we help?" required /></div>
              <button type="submit" className="btn-primary w-full">Send on WhatsApp</button>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}
