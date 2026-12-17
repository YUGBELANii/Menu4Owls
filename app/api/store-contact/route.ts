import { NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getServiceSupabase();
    const { data, error } = await db
      .from("store_settings")
      .select("whatsapp_number")
      .eq("id", 1)
      .single();

    if (error) throw error;
    const number = data?.whatsapp_number;
    if (typeof number !== "string" || !/^[0-9]{10,15}$/.test(number)) {
      return NextResponse.json({ error: "Business contact number is not configured." }, { status: 503 });
    }

    return NextResponse.json(
      { whatsapp_number: number },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error: any) {
    console.error("[store-contact] Could not load public contact setting:", error?.message || error);
    return NextResponse.json({ error: "Business contact number is temporarily unavailable." }, { status: 503 });
  }
}
