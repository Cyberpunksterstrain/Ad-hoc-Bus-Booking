"use client";

// Where dispatch data lives. On Vercel this is Supabase (staff-only, see supabase/migrations).
// On a computer without Supabase keys it falls back to a demo that keeps data in this browser only.

import { createClient } from "@/lib/supabase/client";
import { addDays, sgToday, type Driver, type Job } from "./logic";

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
