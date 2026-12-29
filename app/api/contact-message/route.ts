import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, getClientIp } from "@/lib/server/rate-limit";
import { getServiceSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const messageSchema = z.object({
  name: z.string().trim().min(1).max(80),
  phone: z.string().trim().max(32).optional().default(""),
  message: z.string().trim().min(1).max(2000),
});

export async function POST(req: Request) {
  const rate = checkRateLimit({ key: `contact-message:${getClientIp(req)}`, windowMs: 15 * 60 * 1000, max: 5 });
  if (!rate.ok) return NextResponse.json({ error: "Too many messages from this connection. Please try again later." }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });

  const body = await req.json().catch(() => null);
  const parsed = messageSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Enter your name and a message. Please keep the message under 2,000 characters." }, { status: 400 });

  try {
    const db = getServiceSupabase();
    const { error } = await db.from("messages").insert({
      name: parsed.data.name,
      phone: parsed.data.phone || null,
      message: parsed.data.message,
    });
    if (error) throw error;
    return NextResponse.json({ ok: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[contact-message] POST failed:", error);
    return NextResponse.json({ error: "Could not send your message right now. Please try again or contact us on WhatsApp." }, { status: 503 });
  }
}
