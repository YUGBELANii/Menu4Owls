import { NextResponse } from "next/server";
import { createOrderSchema } from "@/lib/validation/order";
import { getServerEnv } from "@/lib/supabase/admin";
import { computeOrderTotal, getDeliveryFee } from "@/lib/order-pricing";
import { checkRateLimit, getClientIp } from "@/lib/server/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  // Best-effort abuse throttle (per warm serverless instance). Does NOT provide
  // distributed/global guarantees; pair with platform WAF/edge rate limiting.
  const ip = getClientIp(req);
  const rate = checkRateLimit({ key: `create-order:${ip}`, windowMs: 5 * 60 * 1000, max: 20 });
  if (!rate.ok) {
    return NextResponse.json(
      { error: "Too many checkout attempts. Please wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const { url, serviceKey } = getServerEnv();
  if (!url || !serviceKey) {
    console.error("Order API is not configured:", { hasSupabaseUrl: Boolean(url), hasServiceRoleKey: Boolean(serviceKey) });
    return NextResponse.json({ error: "Order service is not configured." }, { status: 500 });
  }

  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }
  const parsed = createOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid checkout details or policy acceptance." }, { status: 400 });
  }
  const { request_id, items, fulfillment_type, policy_accepted } = parsed.data;


  try {
    // Resolve the active delivery fee from persisted settings. Expired overrides fall back automatically.
    const settingsResponse = await fetch(url + "/rest/v1/store_settings?id=eq.1&select=delivery_fee_default,delivery_fee_temporary,delivery_fee_temporary_enabled,delivery_fee_starts_at,delivery_fee_expires_at", { headers: { apikey: serviceKey, Authorization: "Bearer " + serviceKey }, cache: "no-store" });
    const settingsRows = await settingsResponse.json().catch(() => null);
    if (!settingsResponse.ok || !Array.isArray(settingsRows) || !settingsRows[0]) {
      return NextResponse.json({ error: "Delivery pricing is temporarily unavailable. Please try again shortly." }, { status: 503 });
    }
    const rateSettings = settingsRows[0];
    const deliveryFee = getDeliveryFee(fulfillment_type, {
      default_fee: rateSettings.delivery_fee_default,
      temporary_fee: rateSettings.delivery_fee_temporary,
      temporary_enabled: rateSettings.delivery_fee_temporary_enabled,
      starts_at: rateSettings.delivery_fee_starts_at,
      expires_at: rateSettings.delivery_fee_expires_at,
    });

    // Store status gate (authoritative DB status)
    const statusResponse = await fetch(`${url}/rest/v1/rpc/get_store_status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
      body: "{}",
      cache: "no-store",
    });
    const storeStatus = await statusResponse.json().catch(() => null);
    if (!statusResponse.ok || !storeStatus) {
      return NextResponse.json({ error: "Store status is temporarily unavailable. Please try again shortly." }, { status: 503 });
    }
    if (!storeStatus.is_open) {
      return NextResponse.json({ error: storeStatus.message || "Owlz Corner is currently closed." }, { status: 403 });
    }

    // Create order via existing secure RPC (idempotent by request_id)
    const response = await fetch(`${url}/rest/v1/rpc/create_order_with_token`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
      body: JSON.stringify({
        p_request_id: request_id,
        p_items: items.map(({ id, qty }) => ({ id, qty: String(qty) })),
        p_policy_accepted: policy_accepted,
      }),
      cache: "no-store",
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      console.error("Supabase order creation failed:", {
        requestId: request_id,
        status: response.status,
        code: result?.code,
        message: String(result?.message || "Unknown database error").slice(0, 500),
        details: String(result?.details || "").slice(0, 500),
      });
      const upstreamFailure = response.status >= 500;
      return NextResponse.json({
        error: upstreamFailure ? "Order service temporarily unavailable." : "Could not create the order. Please check your cart and try again.",
      }, { status: upstreamFailure ? 502 : 400 });
    }
    if (!result?.token || !result?.order_id) {
      return NextResponse.json({ error: "Unexpected response from the order service." }, { status: 502 });
    }

    // The RPC intentionally returns only order_id/token/status (including
    // idempotent retries). Read the trusted persisted subtotal/discount instead
    // of relying on a nonexistent result.total field.
    const orderLookup = await fetch(
      `${url}/rest/v1/orders?id=eq.${encodeURIComponent(result.order_id)}&select=id,subtotal,discount`,
      { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` }, cache: "no-store" }
    );
    const orderRows = await orderLookup.json().catch(() => null);
    const savedOrder = Array.isArray(orderRows) ? orderRows[0] : null;
    const pricing = (!orderLookup.ok || !savedOrder)
      ? { error: "Invalid persisted pricing values." as const }
      : computeOrderTotal({ subtotal: (savedOrder as any).subtotal, discount: (savedOrder as any).discount, fulfillmentType: fulfillment_type, deliveryFeeOverride: deliveryFee });
    if ("error" in pricing) {
      console.error("Could not read persisted order pricing:", { orderId: result.order_id, status: orderLookup.status });
      return NextResponse.json({
        error: "Order created, but its pricing could not be verified. Please contact the shop before retrying.",
        order_id: result.order_id,
        token: result.token,
        status: result.status,
      }, { status: 502 });
    }
    const finalTotal = pricing.total;

    // Persist fulfillment and recalculate fee server-side. Idempotent for retries.
    const orderUpdate = await fetch(`${url}/rest/v1/orders?id=eq.${encodeURIComponent(result.order_id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, Prefer: "return=minimal" },
      body: JSON.stringify({ fulfillment_type, delivery_fee: deliveryFee, total: finalTotal }),
      cache: "no-store",
    });
    if (!orderUpdate.ok) {
      const updateError = await orderUpdate.text().catch(() => "");
      console.error("Could not persist order fulfillment:", orderUpdate.status, updateError.slice(0, 400));
      return NextResponse.json({
        error: "Order created, but fulfillment details could not be saved. Please contact the shop before retrying.",
        order_id: result.order_id,
        token: result.token,
      }, { status: 502 });
    }

    // Best-effort push (use persisted/verified total)
    try {
      const { sendNewOrderPush } = await import("@/lib/server/push");
      await sendNewOrderPush({ order_id: result.order_id, order_token: result.token, total: finalTotal });
    } catch (error: any) {
      console.error("New-order push failed:", error?.message || error);
    }

    return NextResponse.json({
      order_id: result.order_id,
      token: result.token,
      status: result.status,
      total: finalTotal,
      delivery_fee: deliveryFee,
      fulfillment_type,
    });
  } catch (error: any) {
    console.error("Order API request failed:", { requestId: request_id, message: String(error?.message || error).slice(0, 500) });
    return NextResponse.json({ error: "Order service temporarily unavailable." }, { status: 502 });
  }
}
