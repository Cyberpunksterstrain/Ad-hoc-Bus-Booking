import type { NextConfig } from "next";

// The Supabase integration on Vercel sets the project URL as NEXT_PUBLIC_SUPABASE_URL, but the
// public (anon / publishable) key only under server-side names. Copy whichever exists into the
// browser bundle. These keys are meant to be public: what data they can reach is limited by
// row-level security. Never add the service-role / secret key here.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? "";
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  process.env.SUPABASE_PUBLISHABLE_KEY ??
  process.env.SUPABASE_ANON_KEY ??
  "";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  env: {
    SUPABASE_BROWSER_URL: supabaseUrl,
    SUPABASE_BROWSER_KEY: supabaseKey,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
