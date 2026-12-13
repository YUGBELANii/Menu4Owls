import { NextResponse } from "next/server";
import { getAdminUser } from "@/lib/server/admin-auth";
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
  const admin = await getAdminUser(req);
  if (!admin) return NextResponse.json({ error: "Authorized administrator required." }, { status: 403 });

  const body = await req.json().catch(() => ({} as any));
  const subscription = body?.subscription;
  if (!isValidSubscription(subscription)) {
    return NextResponse.json({ error: "Invalid push subscription." }, { status: 400 });
  }

  try {
    const db = getServiceSupabase();
    const { error } = await db.from("admin_push_subscriptions").upsert(
      { user_id: admin.id, endpoint: subscription.endpoint, subscription },
      { onConflict: "endpoint" }
    );
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error("Push subscription failed:", e?.message || e);
    return NextResponse.json({ error: "Could not save notification subscription." }, { status: 500 });
  }
}
