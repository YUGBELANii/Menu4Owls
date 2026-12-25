"use client";

import { useEffect, useRef, useState } from "react";
import "@/components/storefront/storefront.css";
import { formatStoreWhatsAppNumber, useStoreContact } from "@/lib/use-store-contact";
import Link from "next/link";

export default function ContactPage() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const { whatsappNumber, loading: contactLoading } = useStoreContact();

  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [shareStatus, setShareStatus] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const qrHostRef = useRef<HTMLDivElement>(null);
  const shareDialogRef = useRef<HTMLDialogElement>(null);

  function openShareDialog() {
    setShareStatus("");
    shareDialogRef.current?.showModal();
    setShareOpen(true);
  }

  useEffect(() => {
    if (!shareOpen || !qrHostRef.current) return;
    let cancelled = false;
    async function renderQr() {
      try {
        const win = window as any;
        if (!win.QRCode) {
          await new Promise<void>((resolve, reject) => {
            const existing = document.querySelector<HTMLScriptElement>("script[data-owlz-qrcode]");
            if (existing) {
              if (win.QRCode) { resolve(); return; }
              existing.addEventListener("load", () => resolve(), { once: true });
              existing.addEventListener("error", () => reject(new Error("QR generator unavailable")), { once: true });
              return;
            }
            const script = document.createElement("script");
            script.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js";
            script.async = true; script.dataset.owlzQrcode = "true";
            script.onload = () => resolve();
            script.onerror = () => { script.remove(); reject(new Error("QR generator unavailable")); };
            document.head.append(script);
          });
        }
        if (cancelled || !qrHostRef.current || !win.QRCode) return;
        qrHostRef.current.replaceChildren();
        new win.QRCode(qrHostRef.current, { text: new URL("/", window.location.origin).href, width: 220, height: 220, colorDark: "#171717", colorLight: "#ffffff", correctLevel: win.QRCode.CorrectLevel.M });
      } catch (error) {
        if (!cancelled && qrHostRef.current) qrHostRef.current.textContent = "QR code is unavailable right now. You can still copy or share the website link.";
        console.warn("Website QR generation failed:", error);
      }
    }
    void renderQr();
    return () => { cancelled = true; };
  }, [shareOpen]);

  function downloadQr() {
    const canvas = qrHostRef.current?.querySelector("canvas");
    const image = qrHostRef.current?.querySelector("img");
    const dataUrl = canvas?.toDataURL("image/png") || image?.src;
    if (!dataUrl) { setShareStatus("QR code is not ready yet."); return; }
    const link = document.createElement("a"); link.href = dataUrl; link.download = "owlz-corner-qr.png";
    document.body.append(link); link.click(); link.remove();
  }

  async function shareWebsite() {
    const url = window.location.origin;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Owl'z Corner", text: "Check out the menu at Owl'z Corner!", url });
        setShareStatus("Thanks for sharing!");
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setShareStatus("Website link copied.");
      } else setShareStatus(url);
    } catch (error) {
      if ((error as { name?: string })?.name !== "AbortError") setShareStatus("Could not share automatically. Copy the website address from your browser.");
    }
  }

  async function copyWebsiteLink() {
    try { await navigator.clipboard.writeText(window.location.origin); setShareStatus("Website link copied!"); }
    catch { setShareStatus(window.location.origin); }
  }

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
          <div className="flex items-center gap-2"><button type="button" className="store-share-button" onClick={openShareDialog}>Share ↗</button><Link href="/" className="btn-secondary">Menu</Link></div>
        </div>
      </header>
      <dialog ref={shareDialogRef} className="share-dialog" aria-labelledby="share-website-title" onClose={() => setShareOpen(false)}>
        <div className="share-dialog-content">
          <button type="button" className="share-dialog-close" onClick={() => shareDialogRef.current?.close()} aria-label="Close share dialog">×</button>
          <p className="eyebrow">Spread the word</p>
          <h3 id="share-website-title">Share Owl&apos;z Corner</h3>
          <p className="share-dialog-description">Send our menu to a friend or scan this QR code to open Owl&apos;z Corner.</p>
          <div ref={qrHostRef} className="website-qr" aria-label="QR code for Owlz Corner website"><span>Preparing QR code…</span></div>
          <button type="button" className="share-primary-button" onClick={downloadQr}>Download QR code</button>
          <button type="button" className="share-secondary-button" onClick={shareWebsite}>Share website</button>
          <button type="button" className="share-copy-button" onClick={copyWebsiteLink}>Copy website link</button>
          <p className="share-status" role="status" aria-live="polite">{shareStatus}</p>
        </div>
      </dialog>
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
