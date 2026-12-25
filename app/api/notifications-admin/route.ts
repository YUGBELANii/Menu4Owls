import { NextResponse } from "next/server";
import webpush from "web-push";
import { timingSafeEqual } from "crypto";
import { getAdminUser } from "@/lib/server/admin-auth";
import { getServiceSupabase, getServerEnv } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

function validateContent(body: any) {
  const title = String(body.title || "").trim();
  const text = String(body.body || "").trim();
  if (!title || title.length > 120 || !text || text.length > 500) throw new Error("Title (1–120 characters) and body (1–500 characters) are required.");
  for (const field of ["image_url", "destination_url"] as const) {
    const value = body[field];
    if (!value) continue;
    if (typeof value !== "string" || value.length > 2048) throw new Error(`${field} must be a valid HTTPS URL.`);
    if (field === "destination_url" && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\")) continue;
    let parsed: URL;
    try { parsed = new URL(value); } catch { throw new Error(`${field} must be a valid HTTPS URL.`); }
    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
    if (parsed.protocol !== "https:" || !hostname || parsed.username || parsed.password || hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
      throw new Error(`${field} must be a publicly accessible HTTPS URL.`);
    }
  }
  return { title, body: text, image_url: body.image_url || null, destination_url: body.destination_url || "/" };
}

function hasValidCronSecret(req: Request): boolean {
  const configured = process.env.NOTIFICATION_CRON_SECRET;
  const provided = req.headers.get("x-owlzz-cron-secret");
  if (typeof configured !== "string" || !configured || typeof provided !== "string" || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(configured);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function deliver(db: any, campaign: any) {
  const { data: subscriptions, error } = await db.from("push_subscriptions").select("id,endpoint,p256dh,auth").eq("active", true);
  if (error) throw error;
  const payload = JSON.stringify({ title: campaign.title, body: campaign.body, image: campaign.image_url, url: campaign.destination_url, tag: `owlzz-campaign-${campaign.id}` });
  const attempts = subscriptions || [];
  let successes = 0, failures = 0, logFailures = 0;
  await Promise.all(attempts.map(async (sub: any) => {
    let status = "sent", details: string | null = null;
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } } as any, payload);
      successes++;
    } catch (error: any) {
      status = "failed";
      details = String(error?.statusCode || error?.message).slice(0, 500);
      failures++;
      if (error?.statusCode === 404 || error?.statusCode === 410) {
        try {
          const { error: deactivateError } = await db.from("push_subscriptions").update({ active: false, updated_at: new Date().toISOString() }).eq("id", sub.id);
          if (deactivateError) throw deactivateError;
        } catch (deactivateError: any) {
          details = `${details}; subscription deactivation failed: ${deactivateError.message}`.slice(0, 500);
        }
      }
    }
    try {
      const { error: logError } = await db.from("notification_logs").insert({ campaign_id: campaign.id, subscription_id: sub.id, delivery_status: status, error_details: details });
      if (logError) throw logError;
    } catch (logError: any) {
      logFailures++;
      console.error("Notification delivery log failed:", { campaignId: campaign.id, subscriptionId: sub.id, message: logError.message });
    }
  }));
  const finalStatus = attempts.length === 0 ? "no_subscriptions" : failures === 0 && logFailures === 0 ? "sent" : successes > 0 ? "partial" : "failed";
  const counts = { status: finalStatus, sent_at: new Date().toISOString(), success_count: successes, failure_count: failures, log_failure_count: logFailures, error_details: logFailures ? `${logFailures} delivery log write(s) failed.` : null };
  Object.assign(campaign, counts);
  const { error: updateError } = await db.from("notification_campaigns").update(counts).eq("id", campaign.id);
  if (updateError) throw updateError;
  return { successes, failures, logFailures, status: finalStatus };
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({} as any));
  const automatic = hasValidCronSecret(req);
  if (!automatic) {
    const admin = await getAdminUser(req);
    if (!admin) return NextResponse.json({ error: "Authorized administrator required." }, { status: 403 });
  }
  const { url, serviceKey } = getServerEnv();
  if (!url || !serviceKey) return NextResponse.json({ error: "Notification service is not configured." }, { status: 500 });
  if ((automatic || body?.action === "send") && (!process.env.VAPID_SUBJECT || !process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY)) return NextResponse.json({ error: "Push delivery is not configured." }, { status: 500 });
  const db = getServiceSupabase();
  let campaign: any = null;
  try {
    if (automatic) {
      const kind = body?.type;
      if (!["opening", "closing"].includes(kind)) return NextResponse.json({ error: "Invalid automatic campaign type." }, { status: 400 });
      const { data, error } = await db.rpc("claim_automatic_notification", { p_type: kind });
      if (error) throw error;
      if (!data?.id) return NextResponse.json({ skipped: true, reason: data?.reason || "not-eligible" });
      campaign = data;
    } else {
      const action = body?.action;
      if (action === "summary") {
        const [{ count: subscriptions }, { data: campaigns }] = await Promise.all([
          db.from("push_subscriptions").select("id", { count: "exact", head: true }).eq("active", true),
          db.from("notification_campaigns").select("id,campaign_type,title,body,status,created_at,success_count,failure_count,log_failure_count,error_details").order("created_at", { ascending: false }).limit(50),
        ]);
        const { data: templates } = await db.from("notification_templates").select("*").order("created_at");
        const { data: settings } = await db.from("notification_settings").select("*").eq("id", 1).maybeSingle();
        return NextResponse.json({ subscriptions: subscriptions || 0, campaigns: campaigns || [], templates: templates || [], settings: settings || { opening_enabled: true, closing_enabled: true, customer_prompt_title: "Get order updates?", customer_prompt_message: "Allow notifications for order updates and relevant offers. You can continue checkout either way." } });
      }
      if (action === "customer-prompt") {
        const title = String(body.title || "").trim();
        const message = String(body.message || "").trim();
        if (!title || title.length > 120 || !message || message.length > 500) return NextResponse.json({ error: "Heading (1–120 characters) and description (1–500 characters) are required." }, { status: 400 });
        const { data: existing, error: readError } = await db.from("notification_settings").select("id").eq("id", 1).maybeSingle();
        if (readError) throw readError;
        const result = existing
          ? await db.from("notification_settings").update({ customer_prompt_title: title, customer_prompt_message: message, updated_at: new Date().toISOString() }).eq("id", 1)
          : await db.from("notification_settings").insert({ id: 1, customer_prompt_title: title, customer_prompt_message: message, updated_at: new Date().toISOString() });
        if (result.error) throw result.error;
        return NextResponse.json({ ok: true });
      }
      if (action === "template") {
        const t = body.template || {};
        if (!["opening", "closing"].includes(t.type) || !String(t.message || "").trim() || String(t.message).length > 500 || !String(t.title || "").trim() || String(t.title).length > 120) return NextResponse.json({ error: "Invalid template." }, { status: 400 });
        const patch = { type: t.type, title: t.title.trim(), message: t.message.trim(), enabled: t.enabled !== false };
        const result = t.id ? await db.from("notification_templates").update(patch).eq("id", t.id) : await db.from("notification_templates").insert(patch);
        if (result.error) throw result.error;
        return NextResponse.json({ ok: true });
      }
      if (action === "settings") {
        const { error } = await db.from("notification_settings").upsert({ id: 1, opening_enabled: !!body.opening_enabled, closing_enabled: !!body.closing_enabled, updated_at: new Date().toISOString() });
        if (error) throw error;
        return NextResponse.json({ ok: true });
      }
      if (action !== "send") return NextResponse.json({ error: "Invalid action." }, { status: 400 });
      const content = validateContent(body);
      const { data, error } = await db.from("notification_campaigns").insert({ ...content, campaign_type: "manual", status: "sending" }).select("*").single();
      if (error) throw error;
      campaign = data;
    }
    webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
    const result = await deliver(db, campaign);
    return NextResponse.json({ ok: true, ...result });
  } catch (error: any) {
    console.error("Notification request failed:", error.message);
    if (campaign?.id) {
      try {
        const { error: finalizeError } = await db.from("notification_campaigns").update({
          status: "failed", sent_at: new Date().toISOString(),
          success_count: campaign.success_count || 0, failure_count: campaign.failure_count || 0, log_failure_count: campaign.log_failure_count || 0,
          error_details: String(error.message || "Notification processing failed.").slice(0, 1000),
        }).eq("id", campaign.id);
        if (finalizeError) throw finalizeError;
      } catch (finalizeError: any) {
        console.error("Could not finalize failed campaign:", { campaignId: campaign.id, message: finalizeError.message });
      }
    }
    return NextResponse.json({ error: error.message || "Notification request failed." }, { status: 500 });
  }
}
