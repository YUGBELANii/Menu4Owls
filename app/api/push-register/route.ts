import { NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/admin";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const subscription = (await req.json().catch(() => ({}))).subscription;
  if (!subscription?.endpoint || subscription.endpoint.length > 2048 || !/^https:\/\//i.test(subscription.endpoint) || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    return NextResponse.json({ error: "Invalid subscription." }, { status: 400 });
  }
  try {
    const db = getServiceSupabase();
    const { error } = await db.from("push_subscriptions").upsert({ endpoint: subscription.endpoint, p256dh: subscription.keys.p256dh, auth: subscription.keys.auth, active: true, updated_at: new Date().toISOString() }, { onConflict: "endpoint" });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    console.error("Subscription registration failed:", error.message);
    return NextResponse.json({ error: "Could not save subscription." }, { status: 500 });
  }
}
