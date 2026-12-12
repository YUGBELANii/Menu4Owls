import { NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

function isValidPayload(value: any): value is { endpoint: string; keys: { p256dh: string; auth: string } } {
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
  // Require endpoint + keys to prove ownership of the anonymous customer subscription.
  const subscription = body?.subscription && typeof body.subscription === "object" ? body.subscription : body;
  if (!isValidPayload(subscription)) {
    return NextResponse.json({ error: "Invalid subscription." }, { status: 400 });
  }

  try {
    const db = getServiceSupabase();
    // Only deactivate when endpoint AND keys match (prevents deactivating someone else's subscription by endpoint alone).
    const { data, error } = await db
      .from("push_subscriptions")
      .update({ active: false, updated_at: new Date().toISOString() })
      .eq("endpoint", subscription.endpoint)
      .eq("p256dh", subscription.keys.p256dh)
      .eq("auth", subscription.keys.auth)
      .select("id");
    if (error) throw error;
    if (!data || data.length === 0) {
      return NextResponse.json({ error: "Subscription not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    console.error("Unsubscribe failed:", error?.message || error);
    return NextResponse.json({ error: "Could not unsubscribe." }, { status: 500 });
  }
}
