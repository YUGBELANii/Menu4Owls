import { NextResponse } from "next/server";
import { createOrderSchema } from "@/lib/validation/order";
import { getServerEnv } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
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
  const deliveryFee = fulfillment_type === "delivery" ? 20 : 0;

  try {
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

    // The RPC returns the persisted total (delivery-default pricing). Adjust for fulfillment.
    // If total is missing, fall back to reading the order row.
    let baseTotal = Number(result.total);
    if (!Number.isFinite(baseTotal)) {
      const read = await fetch(`${url}/rest/v1/orders?id=eq.${encodeURIComponent(result.order_id)}&select=total,subtotal,delivery_fee`, {
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
        cache: "no-store",
      });
      const rows = await read.json().catch(() => null);
      const row = Array.isArray(rows) ? rows[0] : null;
      baseTotal = Number(row?.total);
      if (!Number.isFinite(baseTotal) && Number.isFinite(Number(row?.subtotal))) {
        // assume legacy default delivery fee 20 was applied
        baseTotal = Number(row.subtotal) + 20;
      }
    }
    if (!Number.isFinite(baseTotal)) {
      console.error("Order total unavailable for fulfillment adjustment", { orderId: result.order_id });
      return NextResponse.json({ error: "Order created, but pricing could not be confirmed. Please contact support with your order token." , order_id: result.order_id, token: result.token, status: result.status }, { status: 502 });
    }

    // Persist fulfillment and recalculate fee server-side. Idempotent for retries.
    const finalTotal = baseTotal - 20 + deliveryFee;
    const orderUpdate = await fetch(`${url}/rest/v1/orders?id=eq.${encodeURIComponent(result.order_id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, Prefer: "return=minimal" },
      body: JSON.stringify({ fulfillment_type, delivery_fee: deliveryFee, total: finalTotal }),
      cache: "no-store",
    });
    if (!orderUpdate.ok) {
      const updateError = await orderUpdate.text().catch(() => "");
      console.error("Could not persist order fulfillment:", orderUpdate.status, updateError.slice(0, 400));
      return NextResponse.json({ error: "Order created, but fulfillment details could not be saved. Please retry checkout.", order_id: result.order_id, token: result.token }, { status: 502 });
    }

    // Best-effort push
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
