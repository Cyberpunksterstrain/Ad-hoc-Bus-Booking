import { createBrowserClient } from "@supabase/ssr";

// Browser-side Supabase client. The URL and public key are copied into the bundle by
// next.config.ts from the variables Vercel's Supabase integration sets.
export function createClient() {
  return createBrowserClient(process.env.SUPABASE_BROWSER_URL!, process.env.SUPABASE_BROWSER_KEY!);
}
