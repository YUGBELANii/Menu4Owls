"use client";

import { useEffect, useRef, useState } from "react";

type Review = { id: string; name: string; comment: string; created_at: string };

export default function CustomerEngagement() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [shareStatus, setShareStatus] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const qrHostRef = useRef<HTMLDivElement>(null);
  const shareDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/reviews", { cache: "no-store" })
      .then(async response => {
        const result = await response.json().catch(() => null);
        if (!response.ok) throw new Error(result?.error || "Could not load reviews.");
        if (active && Array.isArray(result?.reviews)) setReviews(result.reviews as Review[]);
      })
      .catch(error => { if (active) console.warn("Could not load customer reviews:", error); });
    return () => { active = false; };
  }, []);

  async function submitReview(event: React.FormEvent) {
    event.preventDefault();
    const cleanName = name.trim();
    const cleanComment = comment.trim();
    if (!cleanName || !cleanComment) { setStatus("Please enter your name and review."); return; }
    if (cleanName.length > 50 || cleanComment.length > 500) { setStatus("Name must be under 50 characters and review under 500."); return; }
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: cleanName, comment: cleanComment }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.review) throw new Error(result?.error || "Could not submit review.");
      setReviews(current => [result.review as Review, ...current]);
      setName("");
      setComment("");
      setStatus("Thanks for sharing your experience!");
      try { (window as any).va?.("event", { name: "Review Submitted" }); } catch {}
    } catch (error) {
      console.error("Review submission failed:", error);
      setStatus("Could not submit your review. Please try again.");
    } finally {
      setBusy(false);
    }
  }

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
            if (existing) { existing.addEventListener("load", () => resolve(), { once: true }); existing.addEventListener("error", () => reject(new Error("QR generator unavailable")), { once: true }); return; }
            const script = document.createElement("script");
            script.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js";
            script.async = true; script.dataset.owlzQrcode = "true";
            script.onload = () => resolve(); script.onerror = () => { script.remove(); reject(new Error("QR generator unavailable")); };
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
      } else {
        setShareStatus(url);
      }
    } catch (error) {
      if ((error as { name?: string })?.name !== "AbortError") setShareStatus("Could not share automatically. Copy the website address from your browser.");
    }
  }

  return (
    <section className="customer-reviews-section" aria-labelledby="customer-reviews-title">
      <div className="container">
        <div className="customer-reviews-heading">
          <p className="eyebrow">Customer Reviews</p>
          <h2 id="customer-reviews-title">What people are saying</h2>
          <p>Ordered from Owl&apos;z Corner? Tell us how we did.</p>
        </div>
        <div className="customer-reviews-grid">
          <form className="customer-review-form" onSubmit={submitReview}>
            <label htmlFor="review-name">Your name</label>
            <input id="review-name" maxLength={50} autoComplete="name" required value={name} onChange={event => setName(event.target.value)} placeholder="Your name" />
            <label htmlFor="review-comment">Your review</label>
            <textarea id="review-comment" maxLength={500} required value={comment} onChange={event => setComment(event.target.value)} placeholder="How was your food?" />
            <button type="submit" disabled={busy}>{busy ? "Submitting…" : "Leave Review"}</button>
            <p className="customer-review-status" role="status" aria-live="polite">{status}</p>
          </form>
          <div className="customer-review-list" aria-live="polite">
            {reviews.length === 0 ? <p className="customer-review-empty">Be the first to leave a review ❤️</p> : reviews.map(review => (
              <article className="customer-review-card" key={review.id}>
                <div><strong>{review.name}</strong><time dateTime={review.created_at}>{new Date(review.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</time></div>
                <p>{review.comment}</p>
              </article>
            ))}
          </div>
        </div>
        <div className="customer-share-row">
          <button type="button" className="store-share-button" onClick={openShareDialog}>Share Owl&apos;z Corner ↗</button>
        </div>
        <dialog ref={shareDialogRef} className="share-dialog" aria-labelledby="share-website-title" onClose={() => setShareOpen(false)}>
          <div className="share-dialog-content">
            <button type="button" className="share-dialog-close" onClick={() => shareDialogRef.current?.close()} aria-label="Close share dialog">×</button>
            <p className="eyebrow">Spread the word</p>
            <h3 id="share-website-title">Share Owl&apos;z Corner</h3>
            <p className="share-dialog-description">Send our menu to a friend or scan this QR code to open Owl&apos;z Corner.</p>
            <div ref={qrHostRef} className="website-qr" aria-label="QR code for Owlz Corner website"><span>Preparing QR code…</span></div>
            <button type="button" className="share-primary-button" onClick={downloadQr}>Download QR code</button>
            <button type="button" className="share-secondary-button" onClick={shareWebsite}>Share website</button>
            <button type="button" className="share-copy-button" onClick={async () => { try { await navigator.clipboard.writeText(window.location.origin); setShareStatus("Website link copied!"); } catch { setShareStatus(window.location.origin); } }}>Copy website link</button>
            <p className="share-status" role="status" aria-live="polite">{shareStatus}</p>
          </div>
        </dialog>
      </div>
    </section>
  );
}
