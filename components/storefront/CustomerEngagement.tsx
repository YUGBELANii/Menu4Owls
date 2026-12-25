"use client";

import { useEffect, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/browser";

type Review = { id: string; name: string; comment: string; created_at: string };

export default function CustomerEngagement() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [shareStatus, setShareStatus] = useState("");

  useEffect(() => {
    let active = true;
    getBrowserSupabase().from("reviews").select("id,name,comment,created_at")
      .order("created_at", { ascending: false }).limit(30)
      .then(({ data, error }) => {
        if (active && !error && Array.isArray(data)) setReviews(data as Review[]);
        if (error) console.warn("Could not load customer reviews:", error.message);
      });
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
      const { data, error } = await getBrowserSupabase().from("reviews")
        .insert({ name: cleanName, comment: cleanComment })
        .select("id,name,comment,created_at").single();
      if (error) throw error;
      setReviews(current => [data as Review, ...current]);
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
          <button type="button" className="store-share-button" onClick={shareWebsite}>Share Owl&apos;z Corner ↗</button>
          <span role="status" aria-live="polite">{shareStatus}</span>
        </div>
      </div>
    </section>
  );
}
