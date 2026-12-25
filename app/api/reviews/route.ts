import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, getClientIp } from "@/lib/server/rate-limit";
import { getServiceSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const reviewSchema = z.object({
  name: z.string().trim().min(1).max(50),
  comment: z.string().trim().min(1).max(500),
});

export async function GET() {
  try {
    const db = getServiceSupabase();
    const { data, error } = await db.from("reviews")
      .select("id,name,comment,created_at")
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) throw error;
    return NextResponse.json({ reviews: data || [] }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[reviews] GET failed:", error);
    return NextResponse.json({ error: "Reviews are temporarily unavailable." }, { status: 503 });
  }
}

export async function POST(req: Request) {
  const rate = checkRateLimit({ key: `reviews:${getClientIp(req)}`, windowMs: 10 * 60 * 1000, max: 3 });
  if (!rate.ok) return NextResponse.json({ error: "Too many review attempts. Please try again later." }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });

  const body = await req.json().catch(() => null);
  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Enter a name (up to 50 characters) and a review (up to 500 characters)." }, { status: 400 });

  try {
    const db = getServiceSupabase();
    const { data, error } = await db.from("reviews")
      .insert({ name: parsed.data.name, comment: parsed.data.comment })
      .select("id,name,comment,created_at")
      .single();
    if (error) throw error;
    return NextResponse.json({ review: data }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[reviews] POST failed:", error);
    return NextResponse.json({ error: "Could not submit your review. Please try again." }, { status: 503 });
  }
}
