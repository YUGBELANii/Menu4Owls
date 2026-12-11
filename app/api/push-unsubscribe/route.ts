import { NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/admin";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const endpoint = (await req.json().catch(() => ({}))).endpoint;
  if (typeof endpoint !== "string" || endpoint.length > 2048 || !/^https:\/\//i.test(endpoint)) {
    return NextResponse.json({ error: "Invalid endpoint." }, { status: 400 });
  }
  try {
    const db = getServiceSupabase();
    const { error } = await db.from("push_subscriptions").update({ active: false, updated_at: new Date().toISOString() }).eq("endpoint", endpoint);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    console.error("Unsubscribe failed:", error.message);
    return NextResponse.json({ error: "Could not unsubscribe." }, { status: 500 });
  }
}
