import { NextResponse } from "next/server";
import { getAnonServerSupabase, getServiceSupabase } from "@/lib/supabase/admin";
import { getAdminUser, isAdminRequest } from "@/lib/server/admin-auth";
import { computeOrderTotal, getDeliveryFee } from "@/lib/order-pricing";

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
    if (type === "delivery-rate-public") {
      const db = getServiceSupabase();
      const { data, error } = await db.from("store_settings").select("delivery_fee_default,delivery_fee_temporary,delivery_fee_temporary_enabled,delivery_fee_starts_at,delivery_fee_expires_at").eq("id", 1).single();
      if (error) throw error;
      const now = Date.now(), start = data.delivery_fee_starts_at ? Date.parse(data.delivery_fee_starts_at) : NaN, expiry = data.delivery_fee_expires_at ? Date.parse(data.delivery_fee_expires_at) : NaN;
      const active = data.delivery_fee_temporary_enabled && Number.isFinite(start) && Number.isFinite(expiry) && start <= now && now < expiry && Number(data.delivery_fee_temporary) >= 0;
      return NextResponse.json({ delivery_fee: active ? Number(data.delivery_fee_temporary) : Number(data.delivery_fee_default) });
    }
    if (type === "delivery-rate") {
      if (!(await isAdminRequest(req))) return NextResponse.json({ error: "Authorized administrator required." }, { status: 403 });
      const db = getServiceSupabase();
      const { data, error } = await db.from("store_settings").select("delivery_fee_default,delivery_fee_temporary,delivery_fee_temporary_enabled,delivery_fee_starts_at,delivery_fee_expires_at").eq("id", 1).single();
      if (error) throw error;
      return NextResponse.json({ default_fee: data.delivery_fee_default, temporary_fee: data.delivery_fee_temporary ?? data.delivery_fee_default, temporary_enabled: data.delivery_fee_temporary_enabled, starts_at: data.delivery_fee_starts_at, expires_at: data.delivery_fee_expires_at });
    }
    if (type === "contact-settings") {
      if (!(await isAdminRequest(req))) return NextResponse.json({ error: "Authorized administrator required." }, { status: 403 });
      const db = getServiceSupabase();
      const { data, error } = await db.from("store_settings").select("whatsapp_number").eq("id", 1).single();
      if (error) throw error;
      return NextResponse.json({ whatsapp_number: data.whatsapp_number });
    }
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
    if (type === "products") {
      if (!(await isAdminRequest(req))) return NextResponse.json({ error: "Authorized administrator required." }, { status: 403 });
      const db = getServiceSupabase();
      const { data, error } = await db.from("products").select("id,name,price,category,image_url,description,available,created_at").order("name");
      if (error) throw error;
      return NextResponse.json({ products: data || [] });
    }
    if (type === "orders") {
      if (!(await isAdminRequest(req))) return NextResponse.json({ error: "Authorized administrator required." }, { status: 403 });
      const db = getServiceSupabase();
      const offsetRaw = Number(url.searchParams.get("offset") || 0);
      const limitRaw = Number(url.searchParams.get("limit") || 50);
      const offset = Number.isSafeInteger(offsetRaw) ? Math.max(0, Math.min(offsetRaw, 1000000)) : 0;
      const limit = Number.isSafeInteger(limitRaw) ? Math.max(1, Math.min(limitRaw, 100)) : 50;
      const from = (url.searchParams.get("from") || "").trim();
      const to = (url.searchParams.get("to") || "").trim();
      const search = (url.searchParams.get("search") || "").trim().slice(0, 80).replace(/[,%()]/g, " ");
      const datePattern = /^\d{4}-\d{2}-\d{2}$/;
      const isValidDate = (value: string) => {
        if (!datePattern.test(value)) return false;
        const [year, month, day] = value.split("-").map(Number);
        const parsed = new Date(Date.UTC(year, month - 1, day));
        return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
      };
      if ((from && !isValidDate(from)) || (to && !isValidDate(to)) || (from && to && from > to)) {
        return NextResponse.json({ error: "Invalid order date filter." }, { status: 400 });
      }
      let query: any = db.from("orders").select("*").order("created_at", { ascending: false });
      if (from) query = query.gte("created_at", new Date(`${from}T00:00:00+05:30`).toISOString());
      if (to) query = query.lt("created_at", new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 86400000).toISOString());
      if (search) query = query.or(`order_token.ilike.%${search}%,customer_name.ilike.%${search}%,customer_phone.ilike.%${search}%`);
      const { data, error } = await query.range(offset, offset + limit - 1);
      if (error) throw error;
      return NextResponse.json({ orders: data || [], hasMore: (data || []).length === limit, offset, limit });
    }
    if (type === "dashboard-metrics") {
      if (!(await isAdminRequest(req))) return NextResponse.json({ error: "Authorized administrator required." }, { status: 403 });
      const db = getServiceSupabase();
      async function countRows(table: string, filters: Array<[string, string, any]> = []) {
        let query: any = db.from(table).select("id", { count: "exact", head: true });
        for (const [method, column, value] of filters) query = query[method](column, value);
        const res = await query;
        if (res.error) throw res.error;
        return res.count ?? 0;
      }
      async function loadRevenue() {
        let total = 0; let count = 0;
        for (let offset = 0; ; offset += 500) {
          const { data, error } = await db.from("orders").select("total").eq("status", "completed").order("created_at", { ascending: true }).range(offset, offset + 499);
          if (error) throw error;
          for (const row of data || []) { total += Number((row as any).total) || 0; count++; }
          if (!data || data.length < 500) break;
        }
        return { total, count };
      }
      const [ordersTotal, pending, completed, cancelled, productsTotal, productsAvailable, notifAccepted, notifRefused, notifSubscribed, revenue] = await Promise.all([
        countRows("orders"),
        countRows("orders", [["eq", "status", "pending"]]),
        countRows("orders", [["eq", "status", "completed"]]),
        countRows("orders", [["in", "status", ["cancelled", "rejected"]]]),
        countRows("products"),
        countRows("products", [["eq", "available", true]]),
        countRows("customer_notification_preferences", [["eq", "preference", "accepted"]]),
        countRows("customer_notification_preferences", [["eq", "preference", "refused"]]),
        countRows("push_subscriptions", [["eq", "active", true]]),
        loadRevenue(),
      ]);
      return NextResponse.json({
        metrics: {
          ordersTotal, pending, completed, cancelled,
          productsTotal, productsAvailable,
          revenue: revenue.total,
          avgOrder: revenue.count ? revenue.total / revenue.count : 0,
          notifAccepted, notifRefused, notifSubscribed,
        },
      });
    }
    if (type === "finance-report") {
      if (!(await isAdminRequest(req))) return NextResponse.json({ error: "Authorized administrator required." }, { status: 403 });
      const from = (url.searchParams.get("from") || "").trim();
      const to = (url.searchParams.get("to") || "").trim();
      const datePattern = /^\d{4}-\d{2}-\d{2}$/;
      const isValidDate = (v: string) => {
        if (!datePattern.test(v)) return false;
        const [y, m, d] = v.split("-").map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d));
        return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
      };
      if ((from && !isValidDate(from)) || (to && !isValidDate(to))) {
        return NextResponse.json({ error: "Invalid date filter." }, { status: 400 });
      }
      if (from && to && from > to) {
        return NextResponse.json({ error: "Start date must be before end date." }, { status: 400 });
      }
      const db = getServiceSupabase();
      let q: any = db.from("orders").select("id,total,status,source,created_at").order("created_at", { ascending: true });
      if (from) q = q.gte("created_at", new Date(`${from}T00:00:00+05:30`).toISOString());
      if (to) q = q.lt("created_at", new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 86400000).toISOString());
      const rows: any[] = [];
      const ids = new Set<string>();
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await q.range(offset, offset + 499);
        if (error) throw error;
        for (const row of data || []) if (row.id && !ids.has(String(row.id))) { ids.add(String(row.id)); rows.push(row); }
        if (!data || data.length < 500) break;
      }
      const completed = rows.filter(o => o.status === "completed");
      const revenue = completed.reduce((sum, o) => sum + Number(o.total || 0), 0);
      const totals = new Map<string, number>();
      for (const row of completed) {
        const label = String(row.source || "Source not recorded");
        totals.set(label, (totals.get(label) || 0) + Number(row.total || 0));
      }
      const sources = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([label, total]) => ({ label, total }));
      return NextResponse.json({
        report: { revenue, completedCount: completed.length, totalCount: rows.length, sources },
      });
    }
    if (type === "banners") {
      // Public read: visible banners only. Uses anon key + RLS policy.
      const db = getAnonServerSupabase();
      const now = Date.now();
      const { data, error } = await db.from("banners")
        .select("id,title,content,image_url,destination_url,theme,display_order,created_at,starts_at,ends_at,is_featured,placement")
        .eq("visible", true)
        .order("is_featured", { ascending: false })
        .order("created_at", { ascending: false });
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
  const adminUser = await getAdminUser(req);
  if (!adminUser) return NextResponse.json({ error: "Authorized administrator required." }, { status: 403 });
  const body = await req.json().catch(() => ({} as any));
  let db: ReturnType<typeof getServiceSupabase>;
  try {
    db = getServiceSupabase();
  } catch (error: any) {
    return serverError("mutate:init", error);
  }
  try {
    if (body.type === "store-control") {
      if (body.action !== "close" && body.action !== "open") {
        return NextResponse.json({ error: "Invalid store action." }, { status: 400 });
      }
      if (body.action === "open" && adminUser.email !== "rajbelani449@gmail.com") {
        return NextResponse.json({ error: "Only the designated store owner can reopen the cafe." }, { status: 403 });
      }
      const manualClosed = body.action === "close";
      const { error } = await db.from("store_settings")
        .update({ manual_closed: manualClosed, updated_at: new Date().toISOString() })
        .eq("id", 1);
      if (error) throw error;
      const { data: status, error: statusError } = await db.rpc("get_store_status");
      if (statusError) throw statusError;
      return NextResponse.json({ manual_closed: manualClosed, status });
    }
    if (body.type === "delivery-rate") {
      const base = Number(body.default_fee), temporary = Number(body.temporary_fee);
      if (!Number.isFinite(base) || base < 0 || base > 10000) return NextResponse.json({ error: "Default delivery rate must be between ₹0 and ₹10,000." }, { status: 400 });
      if (body.temporary_enabled) {
        const start = Date.parse(body.starts_at || ""), expiry = Date.parse(body.expires_at || "");
        if (!Number.isFinite(temporary) || temporary < 0 || temporary > 10000 || !Number.isFinite(start) || !Number.isFinite(expiry) || expiry <= Date.now() || expiry <= start) return NextResponse.json({ error: "Temporary rate needs a valid non-negative amount and future start and expiry times." }, { status: 400 });
      }
      const patch = { delivery_fee_default: base, delivery_fee_temporary: body.temporary_enabled ? temporary : null, delivery_fee_temporary_enabled: body.temporary_enabled === true, delivery_fee_starts_at: body.temporary_enabled ? new Date(body.starts_at).toISOString() : null, delivery_fee_expires_at: body.temporary_enabled ? new Date(body.expires_at).toISOString() : null, updated_at: new Date().toISOString() };
      const { data, error } = await db.from("store_settings").update(patch).eq("id", 1).select("delivery_fee_default,delivery_fee_temporary,delivery_fee_temporary_enabled,delivery_fee_starts_at,delivery_fee_expires_at").single();
      if (error) throw error;
      return NextResponse.json({ default_fee: data.delivery_fee_default, temporary_fee: data.delivery_fee_temporary ?? data.delivery_fee_default, temporary_enabled: data.delivery_fee_temporary_enabled, starts_at: data.delivery_fee_starts_at, expires_at: data.delivery_fee_expires_at });
    }
    if (body.type === "contact-settings") {
      const number = typeof body.whatsapp_number === "string" ? body.whatsapp_number.replace(/\D/g, "") : "";
      if (!/^[0-9]{10,15}$/.test(number)) {
        return NextResponse.json({ error: "Enter a valid contact number with country code (10–15 digits)." }, { status: 400 });
      }
      const { data, error } = await db.from("store_settings")
        .update({ whatsapp_number: number }).eq("id", 1)
        .select("whatsapp_number")
        .single();
      if (error) throw error;
      return NextResponse.json({ whatsapp_number: data.whatsapp_number });
    }
    if (body.type === "category-rename") {
      const oldName = typeof body.old_name === "string" ? body.old_name.trim() : "";
      const newName = typeof body.new_name === "string" ? body.new_name.trim() : "";
      if (!oldName || oldName.length > 60 || !newName || newName.length > 60) {
        return NextResponse.json({ error: "Category names must contain 1–60 characters." }, { status: 400 });
      }
      if (oldName.toLocaleLowerCase() === newName.toLocaleLowerCase()) {
        return NextResponse.json({ error: "Choose a different category name." }, { status: 400 });
      }
      const { data, error } = await db.from("products").update({ category: newName }).eq("category", oldName).select("id");
      if (error) throw error;
      if (!data?.length) return NextResponse.json({ error: "No products were found in that category." }, { status: 404 });
      return NextResponse.json({ renamed: data.length, old_name: oldName, new_name: newName });
    }

    if (body.type === "order-fulfillment") {
      if (typeof body.id !== "string" || !UUID_PATTERN.test(body.id)) return NextResponse.json({ error: "A valid order ID is required." }, { status: 400 });
      if (!["delivery", "takeout"].includes(body.fulfillment_type)) return NextResponse.json({ error: "Fulfillment must be delivery or takeout." }, { status: 400 });
      const { data: current, error: readError } = await db.from("orders").select("id,subtotal,discount").eq("id", body.id).maybeSingle();
      if (readError) throw readError;
      if (!current) return NextResponse.json({ error: "Order not found." }, { status: 404 });
      const { data: rateSettings, error: rateError } = await db.from("store_settings").select("delivery_fee_default,delivery_fee_temporary,delivery_fee_temporary_enabled,delivery_fee_starts_at,delivery_fee_expires_at").eq("id", 1).single();
      if (rateError) throw rateError;
      const deliveryFee = getDeliveryFee(body.fulfillment_type, {
        default_fee: rateSettings.delivery_fee_default,
        temporary_fee: rateSettings.delivery_fee_temporary,
        temporary_enabled: rateSettings.delivery_fee_temporary_enabled,
        starts_at: rateSettings.delivery_fee_starts_at,
        expires_at: rateSettings.delivery_fee_expires_at,
      });
      const pricing = computeOrderTotal({
        subtotal: (current as any).subtotal,
        discount: (current as any).discount,
        fulfillmentType: body.fulfillment_type,
        deliveryFeeOverride: deliveryFee,
      });
      if ("error" in pricing) {
        return NextResponse.json({ error: "Order pricing data is invalid; fulfillment was not changed." }, { status: 409 });
      }
      const { data, error } = await db.from("orders")
        .update({ fulfillment_type: body.fulfillment_type, delivery_fee: pricing.deliveryFee, total: pricing.total })
        .eq("id", body.id)
        .select("id,fulfillment_type,delivery_fee,total")
        .single();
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
    if (body.type === "product") {
      if (req.method === "DELETE") {
        if (typeof body.id !== "string" || !UUID_PATTERN.test(body.id)) return NextResponse.json({ error: "A valid product ID is required." }, { status: 400 });
        const { error } = await db.from("products").delete().eq("id", body.id);
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }
      const name = String(body.name || "").trim();
      const price = Number(body.price);
      const category = String(body.category || "").trim();
      const description = String(body.description || "").trim();
      const available = body.available !== false;
      if (!name || name.length > 160) return NextResponse.json({ error: "Product name is required (max 160 chars)." }, { status: 400 });
      if (!Number.isFinite(price) || price < 0 || price > 100000) return NextResponse.json({ error: "Price must be a valid non-negative number." }, { status: 400 });
      if (category.length > 80) return NextResponse.json({ error: "Category is too long." }, { status: 400 });
      if (description.length > 1000) return NextResponse.json({ error: "Description is too long." }, { status: 400 });
      const payload: any = { name, price, category: category || null, description: description || null, available };
      if (Object.prototype.hasOwnProperty.call(body, "image_url")) {
        if (body.image_url === null || body.image_url === "") payload.image_url = null;
        else if (typeof body.image_url === "string" && /^https:\/\//i.test(body.image_url) && body.image_url.length <= 2048) payload.image_url = body.image_url;
        else return NextResponse.json({ error: "Image URL must be a valid HTTPS URL." }, { status: 400 });
      }
      if (req.method === "POST") {
        const { data, error } = await db.from("products").insert(payload).select("id,name,price,category,image_url,description,available,created_at").single();
        if (error) throw error;
        return NextResponse.json({ product: data });
      }
      if (req.method === "PATCH") {
        if (typeof body.id !== "string" || !UUID_PATTERN.test(body.id)) return NextResponse.json({ error: "A valid product ID is required." }, { status: 400 });
        const { data, error } = await db.from("products").update(payload).eq("id", body.id).select("id,name,price,category,image_url,description,available,created_at").single();
        if (error) throw error;
        return NextResponse.json({ product: data });
      }
      return NextResponse.json({ error: "Method not supported." }, { status: 405 });
    }
    if (body.type === "banner-featured") {
      if (typeof body.id !== "string" || !UUID_PATTERN.test(body.id)) return NextResponse.json({ error: "A valid banner UUID is required." }, { status: 400 });
      const { data: target, error: targetError } = await db.from("banners").select("id,visible").eq("id", body.id).maybeSingle();
      if (targetError) throw targetError;
      if (!target || !target.visible) return NextResponse.json({ error: "Only a visible banner can be selected as the first slide." }, { status: 400 });
      const { error: clearError } = await db.from("banners").update({ is_featured: false }).neq("id", body.id);
      if (clearError) throw clearError;
      const { data, error } = await db.from("banners").update({ is_featured: true }).eq("id", body.id).select().single();
      if (error) throw error;
      return NextResponse.json({ banner: data });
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
    let destinationUrl: string | null = null;
    if (body.destination_url) {
      let destination: URL;
      try { destination = new URL(body.destination_url); } catch { return NextResponse.json({ error: "Destination URL must be a valid HTTPS URL." }, { status: 400 }); }
      if (destination.protocol !== "https:" || destination.username || destination.password) return NextResponse.json({ error: "Destination URL must be a valid public HTTPS URL." }, { status: 400 });
      destinationUrl = destination.toString();
    }
    const theme = ["gold", "blood", "dark", "vyapione"].includes(body.theme) ? body.theme : "gold";
    const startsAt = body.starts_at ? new Date(body.starts_at) : null;
    const endsAt = body.ends_at ? new Date(body.ends_at) : null;
    if ((body.starts_at && !Number.isFinite(startsAt?.getTime())) || (body.ends_at && !Number.isFinite(endsAt?.getTime())) || (startsAt && endsAt && endsAt <= startsAt)) {
      return NextResponse.json({ error: "Banner schedule dates are invalid. End must be after start." }, { status: 400 });
    }
    const placement = body.placement === "hero" ? "hero" : "slider";
    const patch: any = { title, content, image_url: body.image_url || null, destination_url: destinationUrl, theme, placement, starts_at: startsAt?.toISOString() || null, ends_at: endsAt?.toISOString() || null, display_order: Math.max(-10000, Math.min(10000, Number(body.display_order) || 0)), visible: body.visible !== false, updated_at: new Date().toISOString() };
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
