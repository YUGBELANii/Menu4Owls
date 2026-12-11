import { NextResponse } from "next/server";
import { getServerEnv, getServiceSupabase } from "@/lib/supabase/admin";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { url, anonKey } = getServerEnv();
  if (!url || !anonKey || !process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ error: "Server is not configured." }, { status: 500 });
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  try {
    const verify = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!verify.ok) return NextResponse.json({ error: "Invalid session." }, { status: 401 });
    const user = await verify.json();
    const { subscription } = await req.json().catch(() => ({} as any));
    if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) return NextResponse.json({ error: "Invalid push subscription." }, { status: 400 });
    const db = getServiceSupabase();
    const { error } = await db.from("admin_push_subscriptions").upsert({ user_id: user.id, endpoint: subscription.endpoint, subscription }, { onConflict: "endpoint" });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error("Push subscription failed:", e.message);
    return NextResponse.json({ error: "Could not save notification subscription." }, { status: 500 });
  }
}
