// Server-only: what to do when a driver taps a button or types a reply, and what the 5-minute timer does.
import {
  addDays,
  checkKey,
  formatDate,
  formatTime,
  minutesLabel,
  parsePayload,
  parseWords,
  sgMinutes,
  sgToday,
  tickPlan,
  tripsForDate,
  waNumber,
  type Driver,
  type Job,
  type Route,
  type Trip,
  type TripCheck,
  type WaReply,
} from "@/lib/dispatch/logic";
import { admin, alert, getSettings, logIncoming, sendTemplate } from "./server";

async function rows<T>(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

const loadDrivers = () => rows<Driver>(admin().from("drivers").select("*"));
const loadRoutes = () => rows<Route>(admin().from("routes").select("*"));
const loadJobs = (from: string, to: string) => rows<Job>(admin().from("jobs").select("*").gte("job_date", from).lte("job_date", to));
const loadChecks = (date: string) => rows<TripCheck>(admin().from("trip_checks").select("key, run_date, driver_id, on_way_at, onboard_at").eq("run_date", date));

async function markCheck(key: string, date: string, driverId: string | null, what: "on_way" | "onboard") {
  const { data } = await admin().from("trip_checks").select("on_way_at, onboard_at").eq("key", key).maybeSingle();
  const now = new Date().toISOString();
  const row = {
    key,
    run_date: date,
    driver_id: driverId,
    on_way_at: data?.on_way_at ?? now,
    onboard_at: what === "onboard" ? (data?.onboard_at ?? now) : (data?.onboard_at ?? null),
    updated_at: now,
  };
  const { error } = await admin().from("trip_checks").upsert(row);
  if (error) throw new Error(error.message);
}

function tripName(t: Trip | undefined, key: string): string {
  return t ? `${minutesLabel(t.start)} ${t.stops[0]?.label ?? ""} (${t.title})` : key;
}

/** Today's trips for one driver, with the one a typed reply most likely means first. */
async function driverTripsToday(driverId: string, drivers: Driver[]) {
  const date = sgToday();
  const [jobs, routes, checks] = await Promise.all([loadJobs(date, date), loadRoutes(), loadChecks(date)]);
  const trips = tripsForDate(date, jobs, routes, drivers).filter((t) => t.driver_id === driverId && !t.cancelled);
  const byKey = new Map(checks.map((c) => [c.key, c]));
  const now = sgMinutes();
  // Nearest pickup first: the one about to happen, or that just happened.
  trips.sort((a, b) => Math.abs(a.start - now) - Math.abs(b.start - now));
  return { date, trips, byKey };
}

/** Handle one incoming WhatsApp message. */
export async function handleIncoming(
  msg: { id: string; from: string; type: string; button?: { payload?: string; text?: string }; interactive?: { button_reply?: { id?: string; title?: string } }; text?: { body?: string } },
  link: string,
): Promise<void> {
  const drivers = await loadDrivers();
  const driver = drivers.find((d) => waNumber(d.phone) === msg.from);
  const payload = msg.button?.payload ?? msg.interactive?.button_reply?.id ?? "";
  const words = msg.text?.body ?? msg.button?.text ?? msg.interactive?.button_reply?.title ?? "";
  const fresh = await logIncoming({
    phone: msg.from,
    driver_id: driver?.id ?? null,
    kind: payload ? "button" : msg.type,
    ref: payload || undefined,
    dedupe: `in:${msg.id}`,
    detail: { payload, words },
  });
  if (!fresh) return; // Meta sent the same message twice
  const settings = await getSettings();
  if (!settings.auto_on) return;

  const who = driver?.name ?? `+${msg.from} (not on the driver list)`;
  const reply: WaReply | null = payload ? parsePayload(payload) : parseWords(words);
  if (!driver || !reply) {
    await alert(`WhatsApp from ${who}: "${words || msg.type}"`, `in:${msg.id}`, link);
    return;
  }
  const now = new Date().toISOString();

  if (reply.action === "confirm") {
    const table = reply.target === "job" ? "jobs" : "routes";
    await admin().from(table).update({ confirmed_at: now }).eq("id", reply.id).not("sent_at", "is", null).is("confirmed_at", null);
    return;
  }
  if (reply.action === "noted") return;
  if (reply.action === "cant") {
    let what = "a job";
    if (reply.target === "job") {
      const { data } = await admin().from("jobs").select("job_date, pickup_time, pickup_name, pickup_postal").eq("id", reply.id).maybeSingle();
      if (data) what = `the ${formatDate(data.job_date)} ${formatTime(data.pickup_time)} job (${data.pickup_name || data.pickup_postal || "pickup"})`;
    } else {
      const { data } = await admin().from("routes").select("name").eq("id", reply.id).maybeSingle();
      what = `the fixed route "${data?.name ?? ""}"`;
    }
    await alert(`${who} says they CAN'T DO ${what}. Find another driver.`, `in:${msg.id}`, link);
    return;
  }
  if (reply.action === "onway" || reply.action === "onboard") {
    await markCheck(reply.key, reply.date, driver.id, reply.action === "onway" ? "on_way" : "onboard");
    return;
  }
  if (reply.action === "late" || reply.action === "problem") {
    const { trips } = await driverTripsToday(driver.id, drivers);
    const t = trips.find((x) => reply.key === checkKey(x, reply.date));
    const text = reply.action === "late" ? `${who} is RUNNING LATE for ${tripName(t, reply.key)}.` : `${who} has a PROBLEM with ${tripName(t, reply.key)}. Call them.`;
    await alert(text, `in:${msg.id}`, link);
    return;
  }

  // Typed words.
  if (reply.action === "text") {
    if (reply.words === "onway" || reply.words === "onboard") {
      const { date, trips, byKey } = await driverTripsToday(driver.id, drivers);
      const open = trips.find((t) => !byKey.get(checkKey(t, date))?.onboard_at && (reply.words === "onboard" || !byKey.get(checkKey(t, date))?.on_way_at));
      if (open) {
        await markCheck(checkKey(open, date), date, driver.id, reply.words === "onway" ? "on_way" : "onboard");
        return;
      }
    }
    if (reply.words === "ok") {
      // Confirm the newest job or route sent to this driver that isn't confirmed yet.
      const { data: job } = await admin()
        .from("jobs")
        .select("id")
        .eq("driver_id", driver.id)
        .not("sent_at", "is", null)
        .is("confirmed_at", null)
        .is("cancelled_at", null)
        .gte("job_date", sgToday())
        .order("sent_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (job) {
        await admin().from("jobs").update({ confirmed_at: now }).eq("id", job.id);
        return;
      }
      const { data: route } = await admin()
        .from("routes")
        .select("id")
        .eq("driver_id", driver.id)
        .not("sent_at", "is", null)
        .is("confirmed_at", null)
        .order("sent_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (route) {
        await admin().from("routes").update({ confirmed_at: now }).eq("id", route.id);
        return;
      }
    }
    if (reply.words === "late") {
      const { trips } = await driverTripsToday(driver.id, drivers);
      await alert(`${who} is RUNNING LATE${trips[0] ? ` for ${tripName(trips[0], "")}` : ""}: "${words}"`, `in:${msg.id}`, link);
      return;
    }
    // Anything else goes to a person, so no message is missed.
    await alert(`WhatsApp from ${who}: "${words}"`, `in:${msg.id}`, link);
  }
}

/** Update a sent message's delivery status (sent, delivered, read, failed). */
export async function handleStatus(s: { id: string; status: string; errors?: { title?: string; message?: string }[] }): Promise<void> {
  const why = s.errors?.[0]?.message || s.errors?.[0]?.title;
  await admin()
    .from("wa_log")
    .update(why ? { status: s.status, detail: { error: why } } : { status: s.status })
    .eq("wa_id", s.id)
    .eq("direction", "out");
}

/** The 5-minute timer: on-the-way questions, passengers-on-board questions, and alerts. */
export async function tick(link: string): Promise<{ off?: true; done: number; failed: string[] }> {
  const settings = await getSettings();
  if (!settings.auto_on) return { off: true, done: 0, failed: [] };
  const date = sgToday();
  const now = new Date();
  const since = new Date(now.getTime() - 4 * 86400_000).toISOString();
  const [drivers, routes, jobs, checks, log] = await Promise.all([
    loadDrivers(),
    loadRoutes(),
    loadJobs(date, addDays(date, 3)),
    loadChecks(date),
    rows<{ dedupe: string | null }>(admin().from("wa_log").select("dedupe").gte("created_at", since).not("dedupe", "is", null)),
  ]);
  const done = new Set<string>();
  for (const l of log) if (l.dedupe) done.add(l.dedupe.split(">")[0]);
  const trips = tripsForDate(date, jobs.filter((j) => j.job_date === date), routes, drivers, now);
  const plan = tickPlan({ date, nowMinutes: sgMinutes(now), now, trips, checks, drivers, upcoming: jobs, routes, done });
  const failed: string[] = [];
  for (const a of plan) {
    try {
      if (a.type === "send") {
        const d = drivers.find((x) => x.id === a.driver_id);
        if (d) await sendTemplate(d.phone, a.send, { driver_id: d.id, dedupe: a.dedupe });
      } else {
        await alert(a.text, a.dedupe, link);
      }
    } catch (e) {
      failed.push(`${a.dedupe}: ${(e as Error).message}`);
    }
  }
  return { done: plan.length, failed };
}
