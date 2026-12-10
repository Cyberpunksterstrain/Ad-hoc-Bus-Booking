"use client";

// Where dispatch data lives. On Vercel this is Supabase (staff-only, see supabase/migrations).
// On a computer without Supabase keys it falls back to a demo that keeps data in this browser only.

import { createClient } from "@/lib/supabase/client";
import { addDays, sgToday, type Bus, type Driver, type Job, type LatLng, type Route, type TripCheck, type WaSend, type WaSettings } from "./logic";

export const isDemo = !process.env.SUPABASE_BROWSER_URL || !process.env.SUPABASE_BROWSER_KEY;

type Client = ReturnType<typeof createClient>;
let client: Client | null = null;
function db(): Client {
  if (!client) client = createClient();
  return client;
}

// ---------- Sign in ----------

export type Session = { email: string };

export async function getSession(): Promise<Session | null> {
  if (isDemo) return { email: "demo@localhost" };
  const { data } = await db().auth.getUser();
  return data.user?.email ? { email: data.user.email } : null;
}

export async function signIn(email: string, password: string): Promise<string | null> {
  if (isDemo) return null;
  const { error } = await db().auth.signInWithPassword({ email: email.trim(), password });
  if (!error) return null;
  return /invalid/i.test(error.message) ? "That email and password don't match. Check them and try again." : error.message;
}

export async function signOut(): Promise<void> {
  if (!isDemo) await db().auth.signOut();
}

export async function isStaff(): Promise<boolean> {
  if (isDemo) return true;
  const { data, error } = await db().rpc("is_staff");
  return !error && data === true;
}

// ---------- Demo storage ----------

const DEMO_DRIVERS = "dispatch-demo-drivers";
const DEMO_JOBS = "dispatch-demo-jobs";

function demoRead<T>(key: string, seed: () => T): T {
  const raw = localStorage.getItem(key);
  if (raw) return JSON.parse(raw) as T;
  const value = seed();
  localStorage.setItem(key, JSON.stringify(value));
  return value;
}
function demoWrite<T>(key: string, value: T) {
  localStorage.setItem(key, JSON.stringify(value));
}

function seedDrivers(): Driver[] {
  return [
    { id: "demo-d1", name: "Tan Ah Huat", phone: "90000001", usual_bus: "PC1234A", notes: null, active: true },
    { id: "demo-d2", name: "Muthu Raj", phone: "90000002", usual_bus: "PC5678B", notes: null, active: true },
    { id: "demo-d3", name: "Lim Wei Ming", phone: "90000003", usual_bus: "PD2468C", notes: "Standby on weekends", active: true },
  ];
}

function seedJobs(): Job[] {
  const tomorrow = addDays(sgToday(), 1);
  const base = {
    return_time: null,
    customer: null,
    contact_name: null,
    contact_phone: null,
    notes: null,
    sent_at: null,
    sent_snapshot: null,
    confirmed_at: null,
    cancelled_at: null,
    notify_queue: [],
  };
  return [
    {
      ...base,
      id: "demo-j1",
      job_date: tomorrow,
      pickup_time: "15:45",
      trip_type: "one_way",
      pax: 18,
      customer: "School trip (sample)",
      pickup_name: "Sample School",
      pickup_address: "21 Jurong West St 81",
      pickup_postal: "649075",
      dropoff_name: "Sample Sports Centre",
      dropoff_address: "31A Ayer Rajah Crescent",
      dropoff_postal: "139989",
      contact_name: "Teacher (sample)",
      bus: "PC1234A",
      driver_id: "demo-d1",
    },
    {
      ...base,
      id: "demo-j2",
      job_date: tomorrow,
      pickup_time: "07:30",
      trip_type: "return",
      return_time: "17:00",
      pax: 40,
      pickup_name: "Changi Airport T3",
      pickup_address: "65 Airport Boulevard",
      pickup_postal: "819663",
      dropoff_name: "Marina Bay Sands",
      dropoff_address: "10 Bayfront Avenue",
      dropoff_postal: "018956",
      bus: null,
      driver_id: null,
    },
  ];
}

// ---------- Drivers ----------

export async function listDrivers(): Promise<Driver[]> {
  if (isDemo) return demoRead(DEMO_DRIVERS, seedDrivers).sort((a, b) => a.name.localeCompare(b.name));
  const { data, error } = await db().from("drivers").select("*").order("name");
  if (error) throw new Error(error.message);
  return data as Driver[];
}

export async function saveDriver(d: Omit<Driver, "id"> & { id?: string }): Promise<Driver> {
  if (isDemo) {
    const all = demoRead(DEMO_DRIVERS, seedDrivers);
    const saved = { ...d, id: d.id ?? `demo-${crypto.randomUUID()}` } as Driver;
    demoWrite(DEMO_DRIVERS, [...all.filter((x) => x.id !== saved.id), saved]);
    return saved;
  }
  const { data, error } = await db().from("drivers").upsert(d).select().single();
  if (error) throw new Error(error.message);
  return data as Driver;
}

export async function addDrivers(list: Omit<Driver, "id">[]): Promise<void> {
  if (!list.length) return;
  if (isDemo) {
    const all = demoRead(DEMO_DRIVERS, seedDrivers);
    demoWrite(DEMO_DRIVERS, [...all, ...list.map((d) => ({ ...d, id: `demo-${crypto.randomUUID()}` }))]);
    return;
  }
  const { error } = await db().from("drivers").insert(list);
  if (error) throw new Error(error.message);
}

// ---------- Jobs ----------

function normalizeJob(row: Record<string, unknown>): Job {
  const j = row as unknown as Job;
  return {
    ...j,
    pickup_time: (j.pickup_time || "").slice(0, 5),
    return_time: j.return_time ? j.return_time.slice(0, 5) : null,
    notify_queue: Array.isArray(j.notify_queue) ? j.notify_queue : [],
  };
}

export async function listJobs(from: string, to: string): Promise<Job[]> {
  if (isDemo) {
    return demoRead(DEMO_JOBS, seedJobs)
      .filter((j) => j.job_date >= from && j.job_date <= to)
      .map((j) => normalizeJob(j as unknown as Record<string, unknown>));
  }
  const { data, error } = await db()
    .from("jobs")
    .select("*")
    .gte("job_date", from)
    .lte("job_date", to)
    .order("job_date")
    .order("pickup_time");
  if (error) throw new Error(error.message);
  return (data as Record<string, unknown>[]).map(normalizeJob);
}

export type JobInput = Omit<Job, "id" | "created_at" | "updated_at"> & { id?: string };

export async function saveJob(job: JobInput): Promise<Job> {
  const row = { ...job, return_time: job.return_time || null, updated_at: new Date().toISOString() };
  if (isDemo) {
    const all = demoRead(DEMO_JOBS, seedJobs);
    const saved = { ...row, id: job.id ?? `demo-${crypto.randomUUID()}` } as Job;
    demoWrite(DEMO_JOBS, [...all.filter((x) => x.id !== saved.id), saved]);
    return saved;
  }
  const { data, error } = await db().from("jobs").upsert(row).select().single();
  if (error) throw new Error(error.message);
  return normalizeJob(data as Record<string, unknown>);
}

export async function deleteJob(id: string): Promise<void> {
  if (isDemo) {
    demoWrite(DEMO_JOBS, demoRead(DEMO_JOBS, seedJobs).filter((j) => j.id !== id));
    return;
  }
  const { error } = await db().from("jobs").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

// ---------- Buses ----------

const DEMO_BUSES = "dispatch-demo-buses";
const DEMO_ROUTES = "dispatch-demo-routes";
const DEMO_PLACES = "dispatch-demo-places";

function seedBuses(): Bus[] {
  return [
    { id: "demo-b1", plate: "PC1234A", seats: 45, parks_postal: "640123", notes: null, active: true },
    { id: "demo-b2", plate: "PC5678B", seats: 40, parks_postal: "520123", notes: null, active: true },
    { id: "demo-b3", plate: "PD2468C", seats: 23, parks_postal: "560123", notes: null, active: true },
  ];
}

export async function listBuses(): Promise<Bus[]> {
  if (isDemo) return demoRead(DEMO_BUSES, seedBuses).sort((a, b) => a.plate.localeCompare(b.plate));
  const { data, error } = await db().from("buses").select("*").order("plate");
  if (error) throw new Error(error.message);
  return data as Bus[];
}

export async function saveBus(b: Omit<Bus, "id"> & { id?: string }): Promise<Bus> {
  const row = { ...b, plate: b.plate.replace(/\s+/g, "").toUpperCase() };
  if (isDemo) {
    const all = demoRead(DEMO_BUSES, seedBuses);
    const saved = { ...row, id: b.id ?? `demo-${crypto.randomUUID()}` } as Bus;
    demoWrite(DEMO_BUSES, [...all.filter((x) => x.id !== saved.id), saved]);
    return saved;
  }
  const { data, error } = await db().from("buses").upsert(row).select().single();
  if (error) throw new Error(/duplicate|unique/i.test(error.message) ? `Bus ${row.plate} is already on the list.` : error.message);
  return data as Bus;
}

export async function addBuses(list: Omit<Bus, "id">[]): Promise<void> {
  if (!list.length) return;
  const rows = list.map((b) => ({ ...b, plate: b.plate.replace(/\s+/g, "").toUpperCase() }));
  if (isDemo) {
    const all = demoRead(DEMO_BUSES, seedBuses);
    demoWrite(DEMO_BUSES, [...all, ...rows.map((b) => ({ ...b, id: `demo-${crypto.randomUUID()}` }))]);
    return;
  }
  const { error } = await db().from("buses").insert(rows);
  if (error) throw new Error(error.message);
}

/** Remove drivers for good. Their jobs and routes stay, with no driver. */
export async function deleteDrivers(ids: string[]): Promise<void> {
  if (!ids.length) return;
  if (isDemo) {
    demoWrite(DEMO_DRIVERS, demoRead(DEMO_DRIVERS, seedDrivers).filter((d) => !ids.includes(d.id)));
    return;
  }
  const { error } = await db().from("drivers").delete().in("id", ids);
  if (error) throw new Error(error.message);
}

/** Remove buses for good. Drivers, routes and jobs keep the plate written on them. */
export async function deleteBuses(ids: string[]): Promise<void> {
  if (!ids.length) return;
  if (isDemo) {
    demoWrite(DEMO_BUSES, demoRead(DEMO_BUSES, seedBuses).filter((b) => !ids.includes(b.id)));
    return;
  }
  const { error } = await db().from("buses").delete().in("id", ids);
  if (error) throw new Error(error.message);
}

// ---------- Fixed routes ----------

function seedRoutes(): Route[] {
  return [
    {
      id: "demo-r1",
      name: "Sample factory staff run",
      customer: "Sample factory",
      driver_id: "demo-d2",
      bus: "PC5678B",
      days: [1, 2, 3, 4, 5],
      legs: [
        {
          time: "06:45",
          stops: [
            { name: "Jurong East MRT", address: null, postal: "609690" },
            { name: "Sample factory", address: null, postal: "649075" },
          ],
        },
        {
          time: "17:30",
          stops: [
            { name: "Sample factory", address: null, postal: "649075" },
            { name: "Jurong East MRT", address: null, postal: "609690" },
          ],
        },
      ],
      off_dates: [],
      starts_on: null,
      ends_on: null,
      notes: null,
      active: true,
      sent_at: null,
      sent_snapshot: null,
      confirmed_at: null,
      notify_queue: [],
    },
  ];
}

function normalizeRoute(row: Record<string, unknown>): Route {
  const r = row as unknown as Route;
  return {
    ...r,
    days: Array.isArray(r.days) ? r.days : [],
    legs: (Array.isArray(r.legs) ? r.legs : []).map((l) => ({ ...l, time: (l.time || "").slice(0, 5) })),
    off_dates: Array.isArray(r.off_dates) ? r.off_dates : [],
    notify_queue: Array.isArray(r.notify_queue) ? r.notify_queue : [],
  };
}

export async function listRoutes(): Promise<Route[]> {
  if (isDemo) return demoRead(DEMO_ROUTES, seedRoutes).map((r) => normalizeRoute(r as unknown as Record<string, unknown>));
  const { data, error } = await db().from("routes").select("*").order("name");
  if (error) throw new Error(error.message);
  return (data as Record<string, unknown>[]).map(normalizeRoute);
}

export type RouteInput = Omit<Route, "id"> & { id?: string };

export async function saveRoute(r: RouteInput): Promise<Route> {
  const row = { ...r, updated_at: new Date().toISOString() };
  if (isDemo) {
    const all = demoRead(DEMO_ROUTES, seedRoutes);
    const saved = { ...row, id: r.id ?? `demo-${crypto.randomUUID()}` } as Route;
    demoWrite(DEMO_ROUTES, [...all.filter((x) => x.id !== saved.id), saved]);
    return saved;
  }
  const { data, error } = await db().from("routes").upsert(row).select().single();
  if (error) throw new Error(error.message);
  return normalizeRoute(data as Record<string, unknown>);
}

export async function deleteRoute(id: string): Promise<void> {
  if (isDemo) {
    demoWrite(DEMO_ROUTES, demoRead(DEMO_ROUTES, seedRoutes).filter((r) => r.id !== id));
    return;
  }
  const { error } = await db().from("routes").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

// ---------- Map places ----------

export type Place = LatLng & { key: string; label: string | null; source: string | null };

export async function listPlaces(): Promise<Place[]> {
  if (isDemo) return demoRead<Place[]>(DEMO_PLACES, () => []);
  const { data, error } = await db().from("places").select("key, lat, lng, label, source");
  if (error) throw new Error(error.message);
  return data as Place[];
}

export async function savePlace(p: Place): Promise<void> {
  if (isDemo) {
    const all = demoRead<Place[]>(DEMO_PLACES, () => []);
    demoWrite(DEMO_PLACES, [...all.filter((x) => x.key !== p.key), p]);
    return;
  }
  const { error } = await db().from("places").upsert({ ...p, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

/** Asks our server to find a place on the map. Returns null when it can't be found. */
export async function lookupPlace(key: string, postal: string | null, text: string | null): Promise<Place | null> {
  const headers: Record<string, string> = {};
  if (!isDemo) {
    const { data } = await db().auth.getSession();
    if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`;
  }
  const qs = new URLSearchParams();
  if (postal) qs.set("postal", postal);
  if (text) qs.set("q", text);
  const res = await fetch(`/api/geocode?${qs}`, { headers });
  if (!res.ok) return null;
  const found = (await res.json()) as { lat: number; lng: number; label: string; source: string } | null;
  if (!found) return null;
  const place: Place = { key, ...found };
  await savePlace(place);
  return place;
}

// ---------- Trip check-ins ----------

const DEMO_CHECKS = "dispatch-demo-checks";

export async function listChecks(from: string, to: string): Promise<TripCheck[]> {
  if (isDemo) return demoRead<TripCheck[]>(DEMO_CHECKS, () => []).filter((c) => c.run_date >= from && c.run_date <= to);
  const { data, error } = await db()
    .from("trip_checks")
    .select("key, run_date, driver_id, on_way_at, onboard_at")
    .gte("run_date", from)
    .lte("run_date", to);
  if (error) throw new Error(error.message);
  return data as TripCheck[];
}

export async function saveCheck(c: TripCheck): Promise<void> {
  if (isDemo) {
    const all = demoRead<TripCheck[]>(DEMO_CHECKS, () => []);
    demoWrite(DEMO_CHECKS, [...all.filter((x) => x.key !== c.key), c]);
    return;
  }
  const { error } = await db().from("trip_checks").upsert({ ...c, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

// ---------- Automatic WhatsApp ----------

const DEMO_WA = "dispatch-demo-wa";
const WA_DEFAULTS: WaSettings = { auto_on: false, day_start: 7, day_end: 18, owner_phone: null, ops_phones: [] };

export async function getWaSettings(): Promise<WaSettings> {
  if (isDemo) return demoRead<WaSettings>(DEMO_WA, () => WA_DEFAULTS);
  const { data, error } = await db().from("wa_settings").select("auto_on, day_start, day_end, owner_phone, ops_phones").eq("id", 1).maybeSingle();
  if (error) throw new Error(error.message);
  return { ...WA_DEFAULTS, ...(data ?? {}) };
}

export async function saveWaSettings(s: WaSettings): Promise<void> {
  if (isDemo) {
    demoWrite(DEMO_WA, s);
    waAuto = s.auto_on;
    return;
  }
  const { error } = await db().from("wa_settings").upsert({ id: 1, ...s, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  waAuto = s.auto_on;
}

export type WaLogRow = { id: number; created_at: string; direction: "in" | "out"; phone: string | null; driver_id: string | null; kind: string | null; status: string | null; detail: Record<string, unknown> | null };

export async function listWaLog(limit = 60): Promise<WaLogRow[]> {
  if (isDemo) return [];
  const { data, error } = await db().from("wa_log").select("id, created_at, direction, phone, driver_id, kind, status, detail").order("created_at", { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return data as WaLogRow[];
}

async function authHeaders(): Promise<Record<string, string>> {
  if (isDemo) return {};
  const { data } = await db().auth.getSession();
  return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
}

export type WaStatus = { ready: boolean; env: { name: string; what: string; set: boolean }[] };

export async function getWaStatus(): Promise<WaStatus> {
  const res = await fetch("/api/whatsapp/status", { headers: await authHeaders(), cache: "no-store" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data as WaStatus;
}

/** Cached master switch, so Send buttons know at once whether to open WhatsApp or send automatically. */
let waAuto = false;
export const waAutoOn = () => waAuto;
export async function loadWaAuto(): Promise<boolean> {
  try {
    waAuto = (await getWaSettings()).auto_on;
  } catch {
    waAuto = false; // table not created yet: stay manual
  }
  return waAuto;
}

/** Send a template through the server. Returns an error message, or null when sent. */
export async function sendWa(driverId: string, send: WaSend): Promise<string | null> {
  try {
    const res = await fetch("/api/whatsapp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await authHeaders()) },
      body: JSON.stringify({ driver_id: driverId, send }),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok ? null : (data.error ?? `HTTP ${res.status}`);
  } catch (e) {
    return (e as Error).message;
  }
}
