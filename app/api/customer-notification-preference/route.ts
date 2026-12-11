import { NextResponse } from "next/server";
import { getServerEnv } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = new Set(["subscribed", "unavailable", "denied", "failed", "not_attempted"]);

function config() {
  const { url, serviceKey } = getServerEnv();
  if (!url || !serviceKey) return null;
  return { url, key: serviceKey };
}

async function readPreference(url: string, key: string, browserId: string) {
  const query = new URLSearchParams({ browser_id: `eq.${browserId}`, select: "preference,subscription_status,updated_at", limit: "1" });
  const response = await fetch(`${url}/rest/v1/customer_notification_preferences?${query}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: "no-store"
  });
  const rows = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error((rows as any)?.message || "Preference lookup failed."), { status: response.status });
  return (rows as any)?.[0] || null;
}

export async function GET(req: Request) {
  const cfg = config();
  if (!cfg) return NextResponse.json({ error: "Notification preferences are not configured." }, { status: 500 });
  const browserId = new URL(req.url).searchParams.get("browser_id");
  if (typeof browserId !== "string" || !UUID_V4.test(browserId)) return NextResponse.json({ error: "A valid browser ID is required." }, { status: 400 });
  try {
    return NextResponse.json({ preference: await readPreference(cfg.url, cfg.key, browserId) });
  } catch (error: any) {
    console.error("Customer notification preference GET failed:", { status: error.status, message: String(error.message || error).slice(0, 400) });
    return NextResponse.json({ error: "Could not save or load your notification preference." }, { status: 502 });
  }
}

export async function POST(req: Request) {
  const cfg = config();
  if (!cfg) return NextResponse.json({ error: "Notification preferences are not configured." }, { status: 500 });
  const input = await req.json().catch(() => ({} as any));
  const browserId = input.browser_id;
  if (typeof browserId !== "string" || !UUID_V4.test(browserId)) return NextResponse.json({ error: "A valid browser ID is required." }, { status: 400 });
  const { preference, subscription_status: subscriptionStatus } = input;
  if (!["accepted", "refused"].includes(preference) || !STATUSES.has(subscriptionStatus)) {
    return NextResponse.json({ error: "Invalid notification preference." }, { status: 400 });
  }
  try {
    const response = await fetch(`${cfg.url}/rest/v1/customer_notification_preferences?on_conflict=browser_id`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({ browser_id: browserId, preference, subscription_status: subscriptionStatus, updated_at: new Date().toISOString() }),
    });
    const rows = await response.json().catch(() => null);
    if (!response.ok) throw Object.assign(new Error((rows as any)?.message || "Preference save failed."), { status: response.status });
    return NextResponse.json({ preference: (rows as any)?.[0] || { browser_id: browserId, preference, subscription_status: subscriptionStatus } });
  } catch (error: any) {
    console.error("Customer notification preference POST failed:", { status: error.status, message: String(error.message || error).slice(0, 400) });
    return NextResponse.json({ error: "Could not save or load your notification preference." }, { status: 502 });
  }
}
