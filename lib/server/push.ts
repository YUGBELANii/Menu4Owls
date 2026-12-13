import webpush from "web-push";
import { getServiceSupabase, getServerEnv } from "@/lib/supabase/admin";

type OrderPush = { order_id: string; order_token?: string; total?: number | null };

export async function sendNewOrderPush(order: OrderPush) {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  const { url, serviceKey } = getServerEnv();
  if (!url || !serviceKey || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) {
    throw new Error("Push environment variables are missing.");
  }
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  const db = getServiceSupabase();
  const { data, error } = await db.from("admin_push_subscriptions").select("id, subscription");
  if (error) throw error;

  let total = order.total;
  if (total == null && order.order_id) {
    const { data: savedOrder } = await db.from("orders").select("total").eq("id", order.order_id).maybeSingle();
    total = (savedOrder as any)?.total;
  }
  const amountText = total == null ? "New order received" : `₹${Number(total).toFixed(2)}`;
  const payload = JSON.stringify({
    title: "New Owlz Corner order",
    body: `Order ${order.order_token || ""} · ${amountText}`,
    tag: `owlzz-order-${order.order_id}`,
    url: "/admin/orders",
  });

  const stale: string[] = [];
  await Promise.all((data || []).map(async (row: any) => {
    try {
      await webpush.sendNotification(row.subscription, payload);
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) stale.push(row.id);
      else console.error("Push delivery failed:", e?.statusCode || e?.message);
    }
  }));
  if (stale.length) await db.from("admin_push_subscriptions").delete().in("id", stale);
}
