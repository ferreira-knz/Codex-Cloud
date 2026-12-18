import { createClient } from "@supabase/supabase-js";

// Publishable values only. Secret keys never go in browser code.
const url =
  (import.meta.env["VITE_SUPABASE_URL"] as string | undefined) ??
  "https://fotqaelmrdtuiqwosbea.supabase.co";
const publishableKey =
  (import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined) ??
  "sb_publishable_EXV2rG3XzGjPQZGhP4ZicQ_16emysxs";

export const AUTH_STORAGE_KEY = "ahava-studio-auth";

const inBrowser = typeof window !== "undefined";

export const supabase = createClient(url, publishableKey, {
  auth: {
    storageKey: AUTH_STORAGE_KEY,
    persistSession: inBrowser,
    autoRefreshToken: inBrowser,
    // Tokens in the URL are consumed only by the /auth/callback handler (src/lib/auth/callback.ts).
    detectSessionInUrl: false,
  },
});
