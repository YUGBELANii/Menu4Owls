import { NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/supabase/admin";
import { isAdminRequest } from "@/lib/server/admin-auth";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function denied(req: Request) {
  return (await isAdminRequest(req)) ? null : NextResponse.json({ error: "Authorized administrator required." }, { status: 403 });
}

export async function GET(req: Request) {
  const no = await denied(req); if (no) return no;
  try {
    const db = getServiceSupabase();
    const [collections, combos, products] = await Promise.all([
      db.from("combo_collections").select("*").order("display_order"),
      db.from("combos").select("id,collection_id,product_id,compare_at_price,display_order,active,products:products!combos_product_id_fkey(id,name,price,description,image_url,available),combo_items(product_id,quantity,products:products!combo_items_product_id_fkey(id,name,price))").order("display_order"),
      db.from("products").select("id,name,price,category,available").neq("category","Combo").order("name"),
    ]);
    if (collections.error) throw collections.error;
    if (combos.error) throw combos.error;
    if (products.error) throw products.error;
    return NextResponse.json({ collections: collections.data || [], combos: combos.data || [], products: products.data || [] });
  } catch (error: any) {
    console.error("[admin-combos] load:", error?.message || error);
    return NextResponse.json({ error: "Could not load combo management data." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const no = await denied(req); if (no) return no;
  const body = await req.json().catch(() => ({}));
  const db = getServiceSupabase();
  try {
    if (body.type === "collection") {
      const name = String(body.name || "").trim();
      if (!name || name.length > 80) return NextResponse.json({ error: "Collection name is required (max 80 characters)." }, { status: 400 });
      const { data, error } = await db.from("combo_collections").insert({ name, description: String(body.description || "").trim().slice(0,300), display_order: Number(body.display_order) || 0, active: body.active !== false }).select().single();
      if (error) throw error;
      return NextResponse.json({ collection: data });
    }
    if (body.type !== "combo") return NextResponse.json({ error: "Invalid type." }, { status: 400 });
    const collectionId = String(body.collection_id || ""), name = String(body.name || "").trim(), price = Number(body.price);
    const items = Array.isArray(body.items) ? body.items : [];
    if (!UUID.test(collectionId) || !name || name.length > 160 || !Number.isFinite(price) || price < 0 || price > 100000 || items.length < 2 || items.length > 8) return NextResponse.json({ error: "Choose a collection, name, valid price and 2–8 included products." }, { status: 400 });
    const normalized = items.map((item: any) => ({ product_id: String(item.product_id || ""), quantity: Number(item.quantity) || 1 }));
    if (normalized.some((item: any) => !UUID.test(item.product_id) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20) || new Set(normalized.map((item: any) => item.product_id)).size !== normalized.length) return NextResponse.json({ error: "Combo items must be unique products with quantities between 1 and 20." }, { status: 400 });
    const { data: collection, error: collectionError } = await db.from("combo_collections").select("id").eq("id", collectionId).single();
    if (collectionError || !collection) return NextResponse.json({ error: "Selected collection was not found." }, { status: 400 });
    const { data: selected, error: selectedError } = await db.from("products").select("id,name,price,available,category").in("id", normalized.map((item: any) => item.product_id));
    if (selectedError) throw selectedError;
    if (!selected || selected.length !== normalized.length || selected.some((p: any) => !p.available || p.category === "Combo")) return NextResponse.json({ error: "One or more selected products are unavailable." }, { status: 400 });
    const selectedById = new Map<string, any>(selected.map((product: any) => [product.id, product]));
    const chosenProducts = normalized.map((item: any) => selectedById.get(item.product_id));
    if (chosenProducts.some((product: any) => !product)) return NextResponse.json({ error: "One or more selected products could not be found." }, { status: 400 });
    const original = normalized.reduce((sum: number, item: any) => sum + Number(selectedById.get(item.product_id)?.price ?? 0) * item.quantity, 0);
    const compareAt = Number.isFinite(Number(body.compare_at_price)) && Number(body.compare_at_price) > price ? Number(body.compare_at_price) : original > price ? original : null;
    const description = normalized.map((item: any) => `${item.quantity} × ${selectedById.get(item.product_id)?.name}`).join(" + ");
    const { data: product, error: productError } = await db.from("products").insert({ name, description, price, category: "Combo", available: body.active !== false, image_url: typeof body.image_url === "string" && /^https:\/\//i.test(body.image_url) ? body.image_url : null }).select("id").single();
    if (productError) throw productError;
    const { data: combo, error: comboError } = await db.from("combos").insert({ collection_id: collectionId, product_id: product.id, compare_at_price: compareAt, display_order: Number(body.display_order) || 0, active: body.active !== false }).select().single();
    if (comboError) { await db.from("products").delete().eq("id", product.id); throw comboError; }
    const { error: itemsError } = await db.from("combo_items").insert(normalized.map((item: any) => ({ combo_id: combo.id, ...item })));
    if (itemsError) { await db.from("combos").delete().eq("id", combo.id); await db.from("products").delete().eq("id", product.id); throw itemsError; }
    return NextResponse.json({ combo }, { status: 201 });
  } catch (error: any) {
    console.error("[admin-combos] create:", error?.message || error);
    return NextResponse.json({ error: "Could not save combo. Check the selected products and try again." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const no = await denied(req); if (no) return no;
  const body = await req.json().catch(() => ({})), db = getServiceSupabase();
  try {
    if (body.type === "collection") {
      if (!UUID.test(String(body.id || ""))) return NextResponse.json({ error: "Invalid collection." }, { status: 400 });
      const name = String(body.name || "").trim();
      if (!name || name.length > 80) return NextResponse.json({ error: "Collection name is required." }, { status: 400 });
      const { data, error } = await db.from("combo_collections").update({ name, description: String(body.description || "").trim().slice(0,300), display_order: Number(body.display_order) || 0, active: body.active !== false }).eq("id", body.id).select().single();
      if (error) throw error;
      return NextResponse.json({ collection: data });
    }
    if (body.type === "combo-status") {
      if (!UUID.test(String(body.id || ""))) return NextResponse.json({ error: "Invalid combo." }, { status: 400 });
      const { data: combo, error: readError } = await db.from("combos").select("product_id").eq("id", body.id).single();
      if (readError) throw readError;
      const active = body.active === true;
      const [{ error: comboError }, { error: productError }] = await Promise.all([
        db.from("combos").update({ active }).eq("id", body.id),
        db.from("products").update({ available: active }).eq("id", combo.product_id),
      ]);
      if (comboError) throw comboError; if (productError) throw productError;
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Unsupported update." }, { status: 400 });
  } catch (error: any) {
    console.error("[admin-combos] update:", error?.message || error);
    return NextResponse.json({ error: "Could not update combo settings." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const no = await denied(req); if (no) return no;
  const body = await req.json().catch(() => ({})), db = getServiceSupabase();
  try {
    if (body.type === "collection") {
      if (!UUID.test(String(body.id || ""))) return NextResponse.json({ error: "Invalid collection." }, { status: 400 });
      const { data: attached, error: attachedError } = await db.from("combos").select("product_id").eq("collection_id", body.id);
      if (attachedError) throw attachedError;
      for (const item of attached || []) {
        await db.from("products").update({ available: false, category: "Archived Combo" }).eq("id", item.product_id);
      }
      const { error } = await db.from("combo_collections").delete().eq("id", body.id);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }
    if (!UUID.test(String(body.id || ""))) return NextResponse.json({ error: "Invalid combo." }, { status: 400 });
    const { data: combo, error: readError } = await db.from("combos").select("id,product_id").eq("id", body.id).single();
    if (readError) throw readError;
    const { error } = await db.from("combos").delete().eq("id", body.id);
    if (error) throw error;
    if (combo?.product_id) await db.from("products").update({ available: false, category: "Archived Combo" }).eq("id", combo.product_id);
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    console.error("[admin-combos] delete:", error?.message || error);
    return NextResponse.json({ error: "Could not delete combo." }, { status: 500 });
  }
}
