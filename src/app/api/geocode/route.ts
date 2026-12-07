import type { NextRequest } from "next/server";

// Finds a Singapore place on the map for the dispatch map.
// Staff only (checks the Supabase sign-in). Uses OneMap when ONEMAP_EMAIL / ONEMAP_PASSWORD are set,
// otherwise OpenStreetMap's free search (Nominatim, at most one request a second).

type Found = { lat: number; lng: number; label: string; source: string };

const SUPABASE_URL = process.env.SUPABASE_BROWSER_URL;
const SUPABASE_KEY = process.env.SUPABASE_BROWSER_KEY;
const demo = !SUPABASE_URL || !SUPABASE_KEY;

function inSingapore(lat: number, lng: number) {
  return lat > 1.15 && lat < 1.48 && lng > 103.59 && lng < 104.1;
}

async function isSignedIn(request: NextRequest): Promise<boolean> {
  if (demo) return process.env.NODE_ENV !== "production";
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return false;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_KEY!, Authorization: auth },
    cache: "no-store",
  });
  return res.ok;
}

// ---------- OneMap ----------

let oneMapToken: { value: string; expires: number } | null = null;

async function getOneMapToken(): Promise<string | null> {
  const email = process.env.ONEMAP_EMAIL;
  const password = process.env.ONEMAP_PASSWORD;
  if (!email || !password) return null;
  if (oneMapToken && oneMapToken.expires > Date.now() + 60_000) return oneMapToken.value;
  const res = await fetch("https://www.onemap.gov.sg/api/auth/post/getToken", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
    cache: "no-store",
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { access_token?: string; expiry_timestamp?: string };
  if (!data.access_token) return null;
  const expires = data.expiry_timestamp ? Number(data.expiry_timestamp) * 1000 : Date.now() + 24 * 3600_000;
  oneMapToken = { value: data.access_token, expires };
  return data.access_token;
}

async function oneMap(query: string): Promise<Found | null> {
  const token = await getOneMapToken();
  if (!token) return null;
  const url = `https://www.onemap.gov.sg/api/common/elastic/search?searchVal=${encodeURIComponent(query)}&returnGeom=Y&getAddrDetails=Y&pageNum=1`;
  const res = await fetch(url, { headers: { Authorization: token }, cache: "no-store" });
  if (!res.ok) return null;
  const data = (await res.json()) as { results?: { LATITUDE: string; LONGITUDE: string; ADDRESS: string; BUILDING: string }[] };
  const hit = data.results?.[0];
  if (!hit) return null;
  const lat = Number(hit.LATITUDE);
  const lng = Number(hit.LONGITUDE);
  if (!inSingapore(lat, lng)) return null;
  const label = hit.BUILDING && hit.BUILDING !== "NIL" ? hit.BUILDING : hit.ADDRESS;
  return { lat, lng, label, source: "onemap" };
}

// ---------- OpenStreetMap (Nominatim) ----------

let queue: Promise<unknown> = Promise.resolve();

function nominatim(params: Record<string, string>): Promise<Found | null> {
  // One request at a time, at least 1.1 s apart (their usage rule).
  const run = queue.then(async () => {
    const qs = new URLSearchParams({ format: "jsonv2", countrycodes: "sg", limit: "1", ...params });
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?${qs}`, {
        headers: { "User-Agent": "dispatch-board/1.0", "Accept-Language": "en" },
        cache: "no-store",
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { lat: string; lon: string; display_name: string; name?: string }[];
      const hit = data[0];
      if (!hit) return null;
      const lat = Number(hit.lat);
      const lng = Number(hit.lon);
      if (!inSingapore(lat, lng)) return null;
      return { lat, lng, label: hit.name || hit.display_name.split(",")[0], source: "osm" } as Found;
    } finally {
      await new Promise((r) => setTimeout(r, 1100));
    }
  });
  queue = run.catch(() => null);
  return run;
}

export async function GET(request: NextRequest) {
  if (!(await isSignedIn(request))) return Response.json({ error: "Sign in first." }, { status: 401 });

  const postal = (request.nextUrl.searchParams.get("postal") || "").trim();
  const q = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 120);
  if (postal && !/^\d{6}$/.test(postal)) return Response.json({ error: "Postal code must be 6 digits." }, { status: 400 });
  if (!postal && !q) return Response.json({ error: "Nothing to look up." }, { status: 400 });

  let found: Found | null = null;
  try {
    if (postal) found = await oneMap(postal);
    if (!found && q) found = await oneMap(q);
    if (!found && postal) found = await nominatim({ postalcode: postal });
    if (!found && q) found = await nominatim({ q: `${q}, Singapore` });
  } catch {
    found = null;
  }
  return Response.json(found, { headers: { "Cache-Control": "no-store" } });
}
