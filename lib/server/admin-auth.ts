import { getServerEnv } from "@/lib/supabase/admin";

export type AdminUser = { id: string; email: string };

export const AUTHORIZED_ADMIN_EMAILS = [
  "rajbelani449@gmail.com",
  "yashbelani8777@gmail.com",
] as const;

const AUTHORIZED_ADMIN_EMAIL_SET = new Set<string>(AUTHORIZED_ADMIN_EMAILS);

function parseConfiguredAllowlist(raw: string | undefined): Set<string> | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const entries = raw
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  if (entries.length === 0) return null;
  const configured = new Set(entries);
  // Fail closed on arbitrary/mismatched config. Effective allowlist must be exactly the two authorized accounts.
  if (configured.size !== AUTHORIZED_ADMIN_EMAIL_SET.size) return null;
  for (const email of AUTHORIZED_ADMIN_EMAIL_SET) {
    if (!configured.has(email)) return null;
  }
  return AUTHORIZED_ADMIN_EMAIL_SET;
}

export function getAuthorizedAdminEmails(): readonly string[] {
  return AUTHORIZED_ADMIN_EMAILS;
}

export async function getAdminUser(req: Request): Promise<AdminUser | null> {
  const { url, anonKey } = getServerEnv();
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const configuredAllowlist = parseConfiguredAllowlist(process.env.ADMIN_NOTIFICATION_EMAILS);
  if (!token || !url || !anonKey || !configuredAllowlist) return null;

  const response = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!response.ok) return null;

  const user = await response.json().catch(() => null);
  const email = typeof user?.email === "string" ? user.email.trim().toLowerCase() : "";
  const id = typeof user?.id === "string" ? user.id : "";
  if (!email || !id || !user?.email_confirmed_at) return null;
  if (!configuredAllowlist.has(email)) return null;

  return { id, email };
}

export async function isAdminRequest(req: Request): Promise<boolean> {
  return (await getAdminUser(req)) !== null;
}
