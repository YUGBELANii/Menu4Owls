import { createClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";

export function createBrowserSupabase() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
}

// Singleton for client components
let browserClient: ReturnType<typeof createBrowserSupabase> | null = null;
export function getBrowserSupabase() {
  if (!browserClient) browserClient = createBrowserSupabase();
  return browserClient;
}
