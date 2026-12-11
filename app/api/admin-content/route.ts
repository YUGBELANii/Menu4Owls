import { NextResponse } from "next/server";
import { getAnonServerSupabase, getServiceSupabase } from "@/lib/supabase/admin";
import { isAdminRequest } from "@/lib/server/admin-auth";

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function serverError(context: string, error: any) {
  const message = String(error?.message || error || "Unknown error").slice(0, 500);
  const code = typeof error?.code === "string" ? error.code : undefined;
  console.error(`[admin-content] ${context}:`, { message, code });
  // Keep response generic but not misleading; config errors are actionable.
  if (message.includes("Missing SUPABASE_SERVICE_ROLE_KEY")) {
    return NextResponse.json({ error: "Server is missing SUPABASE_SERVICE_ROLE_KEY configuration." }, { status: 500 });
  }
  return NextResponse.json({ error: "Could not load or save shared content." }, { status: 500 });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const type = url.searchParams.get("type");
  try {
    if (type === "settings") {
      if (!(await isAdminRequest(req))) return NextResponse.json({ error: "Authorized administrator required." }, { status: 403 });
      const db = getServiceSupabase();
      const { data, error } = await db.from("store_settings").select("*").eq("id", 1).single();
      if (error) throw error;
      return NextResponse.json({ settings: data });
    }
    if (type === "manage-banners") {
      if (!(await isAdminRequest(req))) return NextResponse.json({ error: "Authorized administrator required." }, { status: 403 });
      const db = getServiceSupabase();
      const { data, error } = await db.from("banners").select("*").order("display_order").order("created_at");
      if (error) throw error;
      return NextResponse.json({ banners: data || [] });
    }
    if (type === "banners") {
      // Public read: visible banners only. Uses anon key + RLS policy.
      const db = getAnonServerSupabase();
      const now = Date.now();
      const { data, error } = await db.from("banners")
        .select("id,title,content,image_url,theme,display_order,created_at,starts_at,ends_at")
        .eq("visible", true)
        .order("display_order")
        .order("created_at");
      if (error) throw error;
      const activeBanners = (data || []).filter((banner: any) => {
        const startsAt = banner.starts_at ? Date.parse(banner.starts_at) : null;
        const endsAt = banner.ends_at ? Date.parse(banner.ends_at) : null;
        return (startsAt === null || (Number.isFinite(startsAt) && startsAt <= now))
          && (endsAt === null || (Number.isFinite(endsAt) && endsAt > now));
      });
      return NextResponse.json({ banners: activeBanners });
    }
    // Public store status (anon key is sufficient; RPC is granted to anon).
    const db = getAnonServerSupabase();
    const { data, error } = await db.rpc("get_store_status");
    if (error) throw error;
    return NextResponse.json(data);
  } catch (error: any) {
    return serverError(`GET type=${type || "store-status"}`, error);
  }
}

async function handleMutate(req: Request) {
  if (!(await isAdminRequest(req))) return NextResponse.json({ error: "Authorized administrator required." }, { status: 403 });
  const body = await req.json().catch(() => ({} as any));
  let db: ReturnType<typeof getServiceSupabase>;
  try {
    db = getServiceSupabase();
  } catch (error: any) {
    return serverError("mutate:init", error);
  }
  try {
    if (body.type === "order-fulfillment") {
      if (typeof body.id !== "string" || !UUID_PATTERN.test(body.id)) return NextResponse.json({ error: "A valid order ID is required." }, { status: 400 });
      if (!["delivery", "takeout"].includes(body.fulfillment_type)) return NextResponse.json({ error: "Fulfillment must be delivery or takeout." }, { status: 400 });
      const { data: current, error: readError } = await db.from("orders").select("id,subtotal").eq("id", body.id).maybeSingle();
      if (readError) throw readError;
      if (!current) return NextResponse.json({ error: "Order not found." }, { status: 404 });
      const deliveryFee = body.fulfillment_type === "delivery" ? 20 : 0;
      const { data, error } = await db.from("orders").update({ fulfillment_type: body.fulfillment_type, delivery_fee: deliveryFee, total: Number((current as any).subtotal || 0) + deliveryFee }).eq("id", body.id).select("id,fulfillment_type,delivery_fee,total").single();
      if (error) throw error;
      return NextResponse.json({ order: data });
    }
    if (body.type === "order-status") {
      if (typeof body.id !== "string" || !UUID_PATTERN.test(body.id)) return NextResponse.json({ error: "A valid order ID is required." }, { status: 400 });
      if (!["completed", "cancelled"].includes(body.status)) return NextResponse.json({ error: "Status must be completed or cancelled." }, { status: 400 });
      if (!["pending", "confirmed", "completed", "cancelled", "rejected"].includes(body.expected_status)) return NextResponse.json({ error: "A valid current order status is required." }, { status: 400 });
      const { data, error } = await db.from("orders").update({ status: body.status }).eq("id", body.id).eq("status", body.expected_status).select("id,status").maybeSingle();
      if (error) throw error;
      if (!data) return NextResponse.json({ error: "The order status changed elsewhere. Refresh the order and try again." }, { status: 409 });
      return NextResponse.json({ order: data });
    }
    if (body.type === "settings") {
      const allowed = ["schedule", "override"];
      const modes = ["open", "closed", "late", "closed_today"];
      const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
      if (!allowed.includes(body.operating_mode) || !timePattern.test(body.opening_time || "") || !timePattern.test(body.closing_time || "") || (body.operating_mode === "override" && !modes.includes(body.override_mode))) {
        return NextResponse.json({ error: "Invalid store settings." }, { status: 400 });
      }
      if (body.opening_time === body.closing_time) return NextResponse.json({ error: "Opening and closing times must be different." }, { status: 400 });
      for (const field of ["override_start", "override_end", "expires_at"]) if (body[field] && !Number.isFinite(Date.parse(body[field]))) return NextResponse.json({ error: `${field} must be a valid timestamp.` }, { status: 400 });
      if (body.override_start && body.override_end && Date.parse(body.override_end) <= Date.parse(body.override_start)) return NextResponse.json({ error: "Override end must be after its start." }, { status: 400 });
      if (body.operating_mode === "override" && body.override_mode === "late" && (!body.override_start || !body.override_end)) return NextResponse.json({ error: "Late opening needs a start time and an end time for the delayed opening." }, { status: 400 });
      if (body.operating_mode === "override") {
        const expiry = Date.parse(body.expires_at || "");
        const now = Date.now();
        if (!Number.isFinite(expiry) || expiry <= now) return NextResponse.json({ error: "Every temporary override needs a future expiry time." }, { status: 400 });
        if (expiry > now + 30 * 24 * 60 * 60 * 1000) return NextResponse.json({ error: "Temporary overrides can be set for at most 30 days." }, { status: 400 });
        if ((body.override_start && Date.parse(body.override_start) >= expiry) || (body.override_end && Date.parse(body.override_end) > expiry)) return NextResponse.json({ error: "Override start and end must fall before its expiry." }, { status: 400 });
      }
      const messages: any = {};
      for (const [field, label] of [["open_message", "Open"], ["closed_message", "Closed"], ["late_message", "Late-opening"]] as const) {
        const value = String(body[field] || "").trim();
        if (!value || value.length > 250) return NextResponse.json({ error: `${label} message is required and must be at most 250 characters.` }, { status: 400 });
        messages[field] = value;
      }
      const patch = { id: 1, operating_mode: body.operating_mode, opening_time: body.opening_time, closing_time: body.closing_time,
        override_mode: body.operating_mode === "override" ? body.override_mode : null,
        override_start: body.override_start || null, override_end: body.override_end || null, expires_at: body.expires_at || null,
        ...messages, updated_at: new Date().toISOString() };
      const { error } = await db.from("store_settings").upsert(patch);
      if (error) throw error;
      const result = await db.rpc("get_store_status");
      if (result.error) throw result.error;
      return NextResponse.json(result.data);
    }
    if (body.type !== "banner") return NextResponse.json({ error: "Invalid content type." }, { status: 400 });
    // banner create/update/delete
    if (req.method === "DELETE") {
      if (typeof body.id !== "string" || !UUID_PATTERN.test(body.id)) return NextResponse.json({ error: "A valid banner UUID is required." }, { status: 400 });
      const { error } = await db.from("banners").delete().eq("id", body.id);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }
    if (req.method === "PATCH" && (typeof body.id !== "string" || !UUID_PATTERN.test(body.id))) {
      return NextResponse.json({ error: "A valid banner UUID is required." }, { status: 400 });
    }
    const title = String(body.title || "").trim();
    const content = String(body.content || "").trim();
    if (!title || title.length > 120 || content.length > 1000) return NextResponse.json({ error: "Title is required (up to 120 characters); content must be at most 1000 characters." }, { status: 400 });
    if (body.image_url) {
      let image: URL;
      try { image = new URL(body.image_url); } catch { return NextResponse.json({ error: "Image URL must be a valid HTTPS URL." }, { status: 400 }); }
      if (image.protocol !== "https:" || image.username || image.password || image.hostname === "localhost" || image.hostname.endsWith(".local")) return NextResponse.json({ error: "Image URL must be a public HTTPS URL." }, { status: 400 });
    }
    const theme = ["gold", "blood", "dark", "vyapione"].includes(body.theme) ? body.theme : "gold";
    const startsAt = body.starts_at ? new Date(body.starts_at) : null;
    const endsAt = body.ends_at ? new Date(body.ends_at) : null;
    if ((body.starts_at && !Number.isFinite(startsAt?.getTime())) || (body.ends_at && !Number.isFinite(endsAt?.getTime())) || (startsAt && endsAt && endsAt <= startsAt)) {
      return NextResponse.json({ error: "Banner schedule dates are invalid. End must be after start." }, { status: 400 });
    }
    const patch: any = { title, content, image_url: body.image_url || null, theme, starts_at: startsAt?.toISOString() || null, ends_at: endsAt?.toISOString() || null, display_order: Math.max(-10000, Math.min(10000, Number(body.display_order) || 0)), visible: body.visible !== false, updated_at: new Date().toISOString() };
    const query = req.method === "POST" ? db.from("banners").insert(patch) : db.from("banners").update(patch).eq("id", body.id);
    const { data, error } = await query.select().single();
    if (error) throw error;
    return NextResponse.json({ banner: data });
  } catch (error: any) {
    return serverError(`mutate type=${(body as any)?.type || "unknown"}`, error);
  }
}

export async function POST(req: Request) { return handleMutate(req); }
export async function PATCH(req: Request) { return handleMutate(req); }
export async function DELETE(req: Request) { return handleMutate(req); }
