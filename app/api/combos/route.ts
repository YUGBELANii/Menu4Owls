import { NextResponse } from "next/server";
import { getAnonServerSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getAnonServerSupabase();
    const { data: collections, error: collectionError } = await db.from("combo_collections").select("id,name,description,display_order").eq("active", true).order("display_order");
    if (collectionError) throw collectionError;
    const { data: combos, error: comboError } = await db.from("combos")
      .select("id,collection_id,product_id,compare_at_price,display_order,products:products!combos_product_id_fkey(id,name,price,description,image_url,available),combo_items(product_id,quantity,products:products!combo_items_product_id_fkey(id,name,price,available))")
      .eq("active", true).order("display_order");
    if (comboError) throw comboError;
    const availableCombos = (combos || []).filter((combo: any) =>
      combo.products?.available !== false && Array.isArray(combo.combo_items) && combo.combo_items.length > 0 &&
      combo.combo_items.every((item: any) => item.products?.available !== false)
    );
    return NextResponse.json({ collections: collections || [], combos: availableCombos });
  } catch (error: any) {
    console.error("[combos] public read failed:", error?.message || error);
    return NextResponse.json({ error: "Could not load combos." }, { status: 500 });
  }
}
