import { createClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";

export function getServiceSupabase() {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY (server-only). Set it in .env.local / deployment env.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function getAnonServerSupabase() {
  const { url, anonKey } = getServerEnv();
  if (!url || !anonKey) throw new Error("Missing Supabase public configuration (SUPABASE_URL / SUPABASE_ANON_KEY).");
  return createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function getServerEnv() {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || SUPABASE_ANON_KEY || "";
  return { url, serviceKey, anonKey };
}
