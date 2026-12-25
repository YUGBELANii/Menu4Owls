import { NextResponse } from "next/server";
import { getServiceSupabase, getServerEnv } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const DEFAULT_PROMPT = {
  title: "Get order updates?",
  message: "Allow notifications for order updates and relevant offers. You can continue checkout either way.",
};

export async function GET() {
  const { url, serviceKey } = getServerEnv();
  if (!url || !serviceKey) return NextResponse.json(DEFAULT_PROMPT);
  try {
    const db = getServiceSupabase();
    const { data, error } = await db.from("notification_settings")
      .select("customer_prompt_title,customer_prompt_message")
      .eq("id", 1).maybeSingle();
    if (error) throw error;
    return NextResponse.json({
      title: data?.customer_prompt_title || DEFAULT_PROMPT.title,
      message: data?.customer_prompt_message || DEFAULT_PROMPT.message,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Could not load customer notification prompt:", error);
    return NextResponse.json(DEFAULT_PROMPT, { headers: { "Cache-Control": "no-store" } });
  }
}
