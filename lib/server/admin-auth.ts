import { getServerEnv } from "@/lib/supabase/admin";

export async function isAdminRequest(req: Request): Promise<boolean> {
  const { url, anonKey } = getServerEnv();
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const allow = process.env.ADMIN_NOTIFICATION_EMAILS;
  if (!token || !url || !anonKey || !allow) return false;
  const response = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!response.ok) return false;
  const user = await response.json().catch(() => null);
  const email = typeof user?.email === "string" ? user.email.trim().toLowerCase() : "";
  if (!email || !user?.email_confirmed_at) return false;
  return allow.split(",").some((x) => x.trim().toLowerCase() === email);
}
