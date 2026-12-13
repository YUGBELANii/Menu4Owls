import { NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

function isValidSubscription(value: any): value is { endpoint: string; keys: { p256dh: string; auth: string } } {
  return !!value
    && typeof value.endpoint === "string"
    && value.endpoint.length > 0
    && value.endpoint.length <= 2048
    && /^https:\/\//i.test(value.endpoint)
    && !!value.keys
    && typeof value.keys.p256dh === "string"
    && value.keys.p256dh.length > 0
    && value.keys.p256dh.length <= 512
    && typeof value.keys.auth === "string"
    && value.keys.auth.length > 0
    && value.keys.auth.length <= 256;
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({} as any));
  const subscription = body?.subscription;
  if (!isValidSubscription(subscription)) {
    return NextResponse.json({ error: "Invalid subscription." }, { status: 400 });
  }

  try {
    const db = getServiceSupabase();
    const { error } = await db.from("push_subscriptions").upsert(
      {
        endpoint: subscription.endpoint,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
        active: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "endpoint" }
    );
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    console.error("Subscription registration failed:", error?.message || error);
    return NextResponse.json({ error: "Could not save subscription." }, { status: 500 });
  }
}
