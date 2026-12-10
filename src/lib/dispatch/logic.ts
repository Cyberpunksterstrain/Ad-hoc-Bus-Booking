// Dispatch board logic with no imports, so it can be tested directly with `node`.
// Everything here works in Singapore time.

export type TripType = "one_way" | "return" | "charter";

export type Driver = {
  id: string;
  name: string;
  phone: string;
  usual_bus: string | null;
  notes: string | null;
  active: boolean;
};

// The fields a driver is told about. A change to any of them after sending means the driver must be told again.
export type JobDetails = {
  job_date: string; // YYYY-MM-DD
  pickup_time: string; // HH:MM (24h)
  return_time: string | null;
  trip_type: TripType;
  pax: number | null;
  customer: string | null;
  pickup_name: string | null;
  pickup_address: string | null;
  pickup_postal: string | null;
  dropoff_name: string | null;
  dropoff_address: string | null;
  dropoff_postal: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  bus: string | null;
  notes: string | null;
};

export type Snapshot = JobDetails & { driver_id: string | null };

export type NotifyItem = { driver_id: string; kind: "released" | "cancelled"; snapshot: Snapshot };

export type Job = JobDetails & {
  id: string;
  driver_id: string | null;
  sent_at: string | null;
  sent_snapshot: Snapshot | null;
  confirmed_at: string | null;
  cancelled_at: string | null;
  notify_queue: NotifyItem[];
  created_at?: string;
  updated_at?: string;
};

export const DETAIL_KEYS: (keyof JobDetails)[] = [
  "job_date",
  "pickup_time",
  "return_time",
  "trip_type",
  "pax",
  "customer",
  "pickup_name",
  "pickup_address",
  "pickup_postal",
  "dropoff_name",
  "dropoff_address",
  "dropoff_postal",
  "contact_name",
  "contact_phone",
  "bus",
  "notes",
];

export function emptyDetails(date: string): JobDetails {
  return {
    job_date: date,
    pickup_time: "",
    return_time: null,
    trip_type: "one_way",
    pax: null,
    customer: null,
    pickup_name: null,
    pickup_address: null,
    pickup_postal: null,
    dropoff_name: null,
    dropoff_address: null,
    dropoff_postal: null,
    contact_name: null,
    contact_phone: null,
    bus: null,
    notes: null,
  };
}

export function snapshotOf(job: JobDetails & { driver_id: string | null }): Snapshot {
  const s = { driver_id: job.driver_id } as Snapshot;
  for (const k of DETAIL_KEYS) (s as Record<string, unknown>)[k] = job[k];
  return s;
}

// ---------- Dates and times (Singapore) ----------

const SG = "Asia/Singapore";
const WEEKDAY_ZH = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Today's date in Singapore, as YYYY-MM-DD. */
export function sgToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: SG, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The moment a job starts, as a real Date (Singapore is UTC+8 all year). */
export function jobStart(job: Pick<JobDetails, "job_date" | "pickup_time">): Date {
  return new Date(`${job.job_date}T${(job.pickup_time || "00:00").slice(0, 5)}:00+08:00`);
}

/** "Thu 3 Dec 2026" */
export function formatDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "星期四" */
export function weekdayZh(date: string): string {
  return WEEKDAY_ZH[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

/** "15:45" -> "3:45pm" */
export function formatTime(time: string | null): string {
  if (!time) return "";
  const [h, m] = time.split(":").map(Number);
  const suffix = h >= 12 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")}${suffix}`;
}

/** "Today", "Tomorrow", or "" */
export function relativeDay(date: string, now: Date = new Date()): string {
  const today = sgToday(now);
  if (date === today) return "Today";
  if (date === addDays(today, 1)) return "Tomorrow";
  if (date === addDays(today, -1)) return "Yesterday";
  return "";
}

export function formatClock(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: SG, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
  return formatTime(parts);
}

// ---------- Phones and maps ----------

/** Digits for wa.me: Singapore 8-digit numbers get 65 in front. Returns "" if it doesn't look like a phone number. */
export function waNumber(phone: string | null | undefined): string {
  const digits = (phone || "").replace(/\D/g, "");
  if (/^[3689]\d{7}$/.test(digits)) return `65${digits}`;
  if (digits.length >= 10 && digits.length <= 15) return digits;
  return "";
}

export function prettyPhone(phone: string | null | undefined): string {
  const digits = (phone || "").replace(/\D/g, "");
  if (/^[3689]\d{7}$/.test(digits)) return `${digits.slice(0, 4)} ${digits.slice(4)}`;
  if (/^65[3689]\d{7}$/.test(digits)) return `+65 ${digits.slice(2, 6)} ${digits.slice(6)}`;
  return phone || "";
}

export function mapsLink(postal: string | null, address: string | null, name: string | null): string {
  const query = postal && /^\d{6}$/.test(postal) ? `Singapore ${postal}` : [name, address, "Singapore"].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function whatsappLink(phone: string, text: string): string {
  // api.whatsapp.com directly: the wa.me short link breaks emoji when it redirects.
  return `https://api.whatsapp.com/send?phone=${waNumber(phone)}&text=${encodeURIComponent(text)}`;
}

// ---------- The job message ----------

const TRIP_LABEL: Record<TripType, string> = { one_way: "One way", return: "Return trip", charter: "Charter" };

export function tripLabel(t: TripType): string {
  return TRIP_LABEL[t];
}

function place(name: string | null, address: string | null, postal: string | null): string {
  // Drop "Singapore 738547" typed into the address, so the postal code shows once.
  const addr = (address || "")
    .split(postal || "\u0000")
    .join("")
    .replace(/\(\s*\)/g, "")
    .replace(/[,\s]*\b(?:singapore|sg|s)\s*$/i, "")
    .replace(/[,\s]+$/, "")
    .trim();
  const main = [name, addr].filter(Boolean).join(", ");
  return postal ? `${main} (${postal})` : main;
}

function jobLines(job: JobDetails, now: Date): string[] {
  const rel = relativeDay(job.job_date, now);
  const lines: string[] = [];
  lines.push(`Date: *${formatDate(job.job_date)}* (${weekdayZh(job.job_date)})${rel ? ` *${rel.toUpperCase()}*` : ""}`);
  lines.push(`Pickup time: *${formatTime(job.pickup_time)}*`);
  if (job.trip_type === "return" && job.return_time) lines.push(`Return pickup: *${formatTime(job.return_time)}*`);
  if (job.trip_type === "charter" && job.return_time) lines.push(`Charter ends: *${formatTime(job.return_time)}*`);
  const paxBits = [job.pax ? `${job.pax} pax` : "", tripLabel(job.trip_type)].filter(Boolean).join(" · ");
  lines.push(`Passengers: ${paxBits}`);
  if (job.customer) lines.push(`Customer: ${job.customer}`);
  lines.push("");
  lines.push(`*PICKUP:* ${place(job.pickup_name, job.pickup_address, job.pickup_postal)}`);
  lines.push(mapsLink(job.pickup_postal, job.pickup_address, job.pickup_name));
  if (job.dropoff_name || job.dropoff_address || job.dropoff_postal) {
    lines.push(`*DROP-OFF:* ${place(job.dropoff_name, job.dropoff_address, job.dropoff_postal)}`);
    lines.push(mapsLink(job.dropoff_postal, job.dropoff_address, job.dropoff_name));
  }
  lines.push("");
  if (job.contact_name || job.contact_phone) {
    lines.push(`Contact on site: ${[job.contact_name, prettyPhone(job.contact_phone)].filter(Boolean).join(", ")}`);
  }
  if (job.bus) lines.push(`Bus: ${job.bus}`);
  if (job.notes) lines.push(`Notes: ${job.notes}`);
  return lines;
}

const FIELD_LABEL: Partial<Record<keyof JobDetails, string>> = {
  job_date: "Date",
  pickup_time: "Pickup time",
  return_time: "Return / end time",
  trip_type: "Trip",
  pax: "Passengers",
  customer: "Customer",
  pickup_name: "Pickup place",
  pickup_address: "Pickup address",
  pickup_postal: "Pickup postal code",
  dropoff_name: "Drop-off place",
  dropoff_address: "Drop-off address",
  dropoff_postal: "Drop-off postal code",
  contact_name: "Contact",
  contact_phone: "Contact phone",
  bus: "Bus",
  notes: "Notes",
};

function showValue(key: keyof JobDetails, value: unknown): string {
  if (value === null || value === undefined || value === "") return "(none)";
  if (key === "job_date") return formatDate(String(value));
  if (key === "pickup_time" || key === "return_time") return formatTime(String(value));
  if (key === "trip_type") return tripLabel(value as TripType);
  return String(value);
}

function same(a: unknown, b: unknown): boolean {
  const norm = (v: unknown) => (v === undefined || v === "" ? null : typeof v === "string" && /^\d{2}:\d{2}:\d{2}$/.test(v) ? v.slice(0, 5) : v);
  return norm(a) === norm(b);
}

/** Which details differ from what the driver was last sent. */
export function changedFields(job: JobDetails, snapshot: Snapshot | null): (keyof JobDetails)[] {
  if (!snapshot) return [];
  return DETAIL_KEYS.filter((k) => !same(job[k], snapshot[k]));
}

export function changeLines(job: JobDetails, snapshot: Snapshot): string[] {
  return changedFields(job, snapshot).map(
    (k) => `• ${FIELD_LABEL[k]}: ~${showValue(k, snapshot[k])}~ → *${showValue(k, job[k])}*`,
  );
}

export function buildJobMessage(job: Job, driver: Driver | undefined, now: Date = new Date()): string {
  const first = driver ? driver.name : "";
  const changes = job.sent_snapshot && job.sent_snapshot.driver_id === job.driver_id ? changeLines(job, job.sent_snapshot) : [];
  const head = changes.length
    ? [`⚠️ *JOB CHANGED* ⚠️`, `Hi ${first}, this job has changed:`, ...changes, "", "Updated job:"]
    : [`✅ *NEW JOB*`, `Hi ${first}, here is your job:`];
  return [...head, "", ...jobLines(job, now), "", "Please reply *OK* to confirm you got this job."].join("\n");
}

export function buildOffMessage(item: NotifyItem, driver: Driver | undefined, now: Date = new Date()): string {
  const first = driver ? driver.name : "";
  const s = item.snapshot;
  const why = item.kind === "cancelled" ? "This job is *CANCELLED*" : "This job has been given to another driver";
  return [
    `❌ *JOB OFF* ❌`,
    `Hi ${first}, please *do NOT go* for this job. ${why}:`,
    "",
    `Date: ${formatDate(s.job_date)} (${weekdayZh(s.job_date)})${relativeDay(s.job_date, now) ? ` ${relativeDay(s.job_date, now).toUpperCase()}` : ""}`,
    `Time: ${formatTime(s.pickup_time)}, ${place(s.pickup_name, s.pickup_address, s.pickup_postal)}`,
    "",
    "Please reply *OK* so we know you got this.",
  ].join("\n");
}

// ---------- Board status ----------

export type Tone = "red" | "amber" | "green" | "grey";

export type JobState = {
  key:
    | "tell_off"
    | "cancelled"
    | "no_driver"
    | "not_sent"
    | "changed"
    | "waiting"
    | "confirmed"
    | "done";
  tone: Tone;
  label: string;
  detail: string;
};

export const CONFIRM_WITHIN_MINUTES = 60;

export function jobState(job: Job, now: Date = new Date()): JobState {
  const past = jobStart(job).getTime() < now.getTime() - 3 * 3600_000;
  if (job.notify_queue && job.notify_queue.length) {
    return { key: "tell_off", tone: "red", label: "Tell driver it's off", detail: "A driver still thinks they have this job." };
  }
  if (job.cancelled_at) return { key: "cancelled", tone: "grey", label: "Cancelled", detail: "" };
  if (!job.driver_id) {
    return { key: "no_driver", tone: past ? "grey" : "red", label: "No driver", detail: "Pick a driver for this job." };
  }
  if (!job.sent_at) {
    const soon = job.job_date <= addDays(sgToday(now), 1);
    return {
      key: "not_sent",
      tone: past ? "grey" : soon ? "red" : "amber",
      label: "Not sent yet",
      detail: "The driver hasn't been sent this job.",
    };
  }
  const changes = changedFields(job, job.sent_snapshot);
  if (changes.length) {
    return {
      key: "changed",
      tone: past ? "grey" : "red",
      label: "Changed, not re-sent",
      detail: `The driver has the old details (${changes.map((k) => FIELD_LABEL[k]).join(", ")}).`,
    };
  }
  if (!job.confirmed_at) {
    const mins = Math.floor((now.getTime() - new Date(job.sent_at).getTime()) / 60000);
    const late = mins >= CONFIRM_WITHIN_MINUTES;
    return {
      key: "waiting",
      tone: past ? "grey" : late ? "red" : "amber",
      label: late ? "No reply" : "Waiting for driver",
      detail: `Sent ${formatClock(job.sent_at)}${late ? `, no reply for ${mins >= 120 ? `${Math.floor(mins / 60)} hours` : `${mins} min`}. Call the driver.` : "."}`,
    };
  }
  if (past) return { key: "done", tone: "grey", label: "Done", detail: "" };
  return { key: "confirmed", tone: "green", label: "Confirmed", detail: `Driver confirmed at ${formatClock(job.confirmed_at)}.` };
}

/** Other jobs on the same day with the same driver or bus. */
export function clashes(job: Job, all: Job[]): string[] {
  if (job.cancelled_at) return [];
  const out: string[] = [];
  for (const other of all) {
    if (other.id === job.id || other.cancelled_at || other.job_date !== job.job_date) continue;
    const gap = Math.abs(jobStart(other).getTime() - jobStart(job).getTime()) / 3600_000;
    if (job.driver_id && other.driver_id === job.driver_id) {
      out.push(`Same driver has another job at ${formatTime(other.pickup_time)}${gap < 3 ? " (less than 3 hours apart)" : ""}.`);
    } else if (job.bus && other.bus && job.bus.replace(/\s/g, "").toUpperCase() === other.bus.replace(/\s/g, "").toUpperCase()) {
      out.push(`Same bus is on another job at ${formatTime(other.pickup_time)}${gap < 3 ? " (less than 3 hours apart)" : ""}.`);
    }
  }
  return out;
}

// ---------- Reading a pasted WhatsApp job message ----------

const MONTH_INDEX: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function clean(s: string): string {
  // Drop emoji and leading punctuation like ":" that WhatsApp icons leave behind.
  return s
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, "")
    .replace(/^[\s:：\-–•*>]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export type ParseResult = { details: Partial<JobDetails>; found: string[] };

/** Fills in what it can from a job message written the usual way. Staff check the result before saving. */
export function parseJobText(text: string, now: Date = new Date()): ParseResult {
  const details: Partial<JobDetails> = {};
  const found: string[] = [];
  const lines = text.split(/\r?\n/).map(clean).filter(Boolean);
  const all = lines.join("\n");

  // Date: "03 Dec", "3 December", "3/12", "03/12/2026"
  const today = sgToday(now);
  const thisYear = Number(today.slice(0, 4));
  let month = 0;
  let day = 0;
  let year = 0;
  const named = all.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?(?:,?\s+(20\d{2})\b(?!\s*h))?/i);
  const numeric = all.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (named) {
    day = Number(named[1]);
    month = MONTH_INDEX[named[2].toLowerCase()];
    year = named[3] ? Number(named[3]) : 0;
  } else if (numeric) {
    day = Number(numeric[1]);
    month = Number(numeric[2]);
    year = numeric[3] ? Number(numeric[3].length === 2 ? `20${numeric[3]}` : numeric[3]) : 0;
  }
  if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
    if (!year) {
      year = thisYear;
      const candidate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      if (candidate < addDays(today, -60)) year += 1; // "3 Jan" written in December means next year
    }
    details.job_date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    found.push("date");
  }

  const times = findTimes(all);
  if (times[0]) {
    details.pickup_time = times[0];
    found.push("time");
  }

  // Passengers and trip type
  const pax = all.match(/(\d+)\s*(?:pax|passengers?|persons?|ppl)\b/i);
  if (pax) {
    details.pax = Number(pax[1]);
    found.push("passengers");
  }
  if (/\b(2\s*way|two\s*way|return|r\/t)\b/i.test(all)) {
    details.trip_type = "return";
    if (times[1]) details.return_time = times[1];
    found.push("trip type");
  } else if (/\b(charter|disposal|hourly)\b/i.test(all)) {
    details.trip_type = "charter";
    if (times[1]) details.return_time = times[1];
    found.push("trip type");
  } else if (/\b(1\s*way|one\s*way)\b/i.test(all)) {
    details.trip_type = "one_way";
    found.push("trip type");
  }

  // Places: lines with a 6-digit postal code. First is pickup, second is drop-off.
  const placeLines = lines.filter((l) => /(?<!\d)\d{6}(?!\d)/.test(l) && !/\b(hp|tel|phone|contact)\b/i.test(l));
  const readPlace = (line: string) => {
    const postal = line.match(/(?<!\d)(\d{6})(?!\d)/)![1];
    const label = line.match(/^(from|pick\s*-?\s*up|pickup|to|drop\s*-?\s*off|dropoff|destination)\s*[:：]?\s*/i);
    let rest = label ? line.slice(label[0].length) : line;
    rest = rest.replace(/\(?\s*(?:s(?:ingapore|g)?\s*)?\d{6}\s*\)?/i, "").replace(/[,\s]+$/, "").trim();
    const comma = rest.indexOf(",");
    const name = comma > 0 ? rest.slice(0, comma).trim() : rest;
    const address = comma > 0 ? rest.slice(comma + 1).trim() : "";
    return { name: name || null, address: address || null, postal };
  };
  if (placeLines[0]) {
    const p = readPlace(placeLines[0]);
    details.pickup_name = p.name;
    details.pickup_address = p.address;
    details.pickup_postal = p.postal;
    found.push("pickup");
  }
  if (placeLines[1]) {
    const p = readPlace(placeLines[1]);
    details.dropoff_name = p.name;
    details.dropoff_address = p.address;
    details.dropoff_postal = p.postal;
    found.push("drop-off");
  }

  // Contact person and phone
  const contactLine = lines.find((l) => /(in charge|i\/c|contact|person|coordinator|teacher|guide|pic)\b/i.test(l));
  if (contactLine) {
    const name = contactLine
      .replace(/^.*?(in charge|i\/c|contact person|contact|coordinator|pic)\s*[:：]?\s*/i, "")
      .split(/\/|\b(?:hp|tel|phone|mobile)\b/i)[0]
      .replace(/[,:\s]+$/, "")
      .trim();
    if (name) {
      details.contact_name = name;
      found.push("contact");
    }
  }
  const phone = all.match(/(?:\+?65[\s-]?)?\b([3689]\d{3})[\s-]?(\d{4})\b/);
  if (phone) {
    details.contact_phone = `${phone[1]}${phone[2]}`;
    found.push("contact phone");
  }

  return { details, found };
}

/** Times in order of appearance: "15.45pm", "3.45pm", "3:45 pm", "0730hrs", "1545H", "645am", "1730pm", "8am". */
export function findTimes(text: string): string[] {
  const times: string[] = [];
  const timeRe = /\b(\d{1,2})[.:](\d{2})\s*(am|pm)?\b|\b(\d{3,4})\s*(?:hrs?|h|(am|pm))\b|\b(\d{1,2})\s*(am|pm)\b/gi;
  for (const m of text.matchAll(timeRe)) {
    let h: number;
    let min: number;
    let ampm: string | undefined;
    if (m[1] !== undefined) {
      h = Number(m[1]);
      min = Number(m[2]);
      ampm = m[3];
    } else if (m[4] !== undefined) {
      const v = m[4].padStart(4, "0");
      h = Number(v.slice(0, 2));
      min = Number(v.slice(2));
      ampm = m[5];
    } else {
      h = Number(m[6]);
      min = 0;
      ampm = m[7];
    }
    if (ampm && h <= 12) {
      if (ampm.toLowerCase() === "pm" && h < 12) h += 12;
      if (ampm.toLowerCase() === "am" && h === 12) h = 0;
    }
    if (h > 23 || min > 59) continue;
    times.push(`${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`);
  }
  return times;
}

// =====================================================================
// Buses and fixed routes
// =====================================================================

export type Bus = {
  id: string;
  plate: string;
  seats: number | null;
  parks_postal: string | null;
  notes: string | null;
  active: boolean;
};

export type Stop = { name: string | null; address: string | null; postal: string | null };
export type Leg = { time: string; stops: Stop[] };

export type RouteDetails = {
  name: string;
  customer: string | null;
  bus: string | null;
  days: number[]; // 0 = Sunday ... 6 = Saturday
  legs: Leg[];
  off_dates: string[];
  starts_on: string | null;
  ends_on: string | null;
  notes: string | null;
};

export type RouteSnapshot = RouteDetails & { driver_id: string | null };
export type RouteNotify = { driver_id: string; snapshot: RouteSnapshot };

export type Route = RouteDetails & {
  id: string;
  driver_id: string | null;
  active: boolean;
  sent_at: string | null;
  sent_snapshot: RouteSnapshot | null;
  confirmed_at: string | null;
  notify_queue: RouteNotify[];
  created_at?: string;
};

export const ROUTE_KEYS: (keyof RouteDetails)[] = [
  "name",
  "customer",
  "bus",
  "days",
  "legs",
  "off_dates",
  "starts_on",
  "ends_on",
  "notes",
];

export function emptyRoute(): RouteDetails {
  return {
    name: "",
    customer: null,
    bus: null,
    days: [1, 2, 3, 4, 5],
    legs: [{ time: "", stops: [emptyStop(), emptyStop()] }],
    off_dates: [],
    starts_on: null,
    ends_on: null,
    notes: null,
  };
}

export function emptyStop(): Stop {
  return { name: null, address: null, postal: null };
}

export function routeSnapshotOf(r: RouteDetails & { driver_id: string | null }): RouteSnapshot {
  const s = { driver_id: r.driver_id } as RouteSnapshot;
  for (const k of ROUTE_KEYS) (s as Record<string, unknown>)[k] = JSON.parse(JSON.stringify(r[k] ?? null));
  return s;
}

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** [1,2,3,4,5] -> "Mon to Fri"; [1,3,5] -> "Mon, Wed, Fri" */
export function formatDays(days: number[]): string {
  const d = [...new Set(days)].sort((a, b) => a - b);
  if (d.length === 7) return "Every day";
  if (!d.length) return "No days";
  // Treat Mon..Sun as a run (Sunday last), so Mon-Sun style ranges read naturally.
  const order = d.map((x) => (x === 0 ? 7 : x)).sort((a, b) => a - b);
  const contiguous = order.every((x, i) => i === 0 || x === order[i - 1] + 1);
  const name = (x: number) => DAY_SHORT[x % 7];
  if (contiguous && order.length >= 3) return `${name(order[0])} to ${name(order[order.length - 1])}`;
  return order.map(name).join(", ");
}

function normRoute(v: unknown): string {
  return JSON.stringify(v ?? null, (_k, val) => (val === "" ? null : val));
}

const ROUTE_LABEL: Record<keyof RouteDetails, string> = {
  name: "Route name",
  customer: "Customer",
  bus: "Bus",
  days: "Days",
  legs: "Times or stops",
  off_dates: "Days off",
  starts_on: "Start date",
  ends_on: "End date",
  notes: "Notes",
};

export function routeChanges(r: RouteDetails, snap: RouteSnapshot | null): string[] {
  if (!snap) return [];
  return ROUTE_KEYS.filter((k) => normRoute(r[k]) !== normRoute(snap[k])).map((k) => ROUTE_LABEL[k]);
}

function stopLine(s: Stop): string {
  return place(s.name, s.address, s.postal);
}

/** Does the route run on this date (YYYY-MM-DD)? */
export function routeRunsOn(r: RouteDetails & { active?: boolean }, date: string): boolean {
  if (r.active === false) return false;
  if (r.starts_on && date < r.starts_on) return false;
  if (r.ends_on && date > r.ends_on) return false;
  if (r.off_dates.includes(date)) return false;
  return r.days.includes(new Date(`${date}T00:00:00Z`).getUTCDay());
}

export function buildRouteMessage(r: Route, driver: Driver | undefined, now: Date = new Date()): string {
  const name = driver ? driver.name : "";
  const changes = r.sent_snapshot && r.sent_snapshot.driver_id === r.driver_id ? routeChanges(r, r.sent_snapshot) : [];
  const head = changes.length
    ? [`⚠️ *ROUTE CHANGED* ⚠️`, `Hi ${name}, your fixed route has changed (${changes.join(", ")}). Updated route:`]
    : [`✅ *YOUR FIXED ROUTE*`, `Hi ${name}, here is your regular route:`];
  const lines: string[] = [...head, ""];
  lines.push(`Route: *${r.name}*`);
  if (r.customer) lines.push(`Customer: ${r.customer}`);
  lines.push(`Days: *${formatDays(r.days)}*`);
  if (r.starts_on) lines.push(`Starts: *${formatDate(r.starts_on)}* (${weekdayZh(r.starts_on)})`);
  if (r.ends_on) lines.push(`Last day: ${formatDate(r.ends_on)}`);
  if (r.bus) lines.push(`Bus: ${r.bus}`);
  for (const leg of r.legs) {
    lines.push("");
    lines.push(`*${formatTime(leg.time)}*`);
    leg.stops
      .filter((s) => s.name || s.address || s.postal)
      .forEach((s, i, all) => {
        const label = i === 0 ? "PICKUP" : i === all.length - 1 ? "DROP-OFF" : `STOP ${i + 1}`;
        lines.push(`${label}: ${stopLine(s)}`);
        lines.push(mapsLink(s.postal, s.address, s.name));
      });
  }
  const today = sgToday(now);
  const upcomingOff = r.off_dates.filter((d) => d >= today).sort().slice(0, 6);
  if (upcomingOff.length) {
    lines.push("");
    lines.push(`*No service on:* ${upcomingOff.map(formatDate).join(", ")}`);
  }
  if (r.notes) {
    lines.push("");
    lines.push(`Notes: ${r.notes}`);
  }
  lines.push("");
  lines.push("Please reply *OK* to confirm you got this route.");
  return lines.join("\n");
}

export function buildRouteOffMessage(item: RouteNotify, driver: Driver | undefined): string {
  const s = item.snapshot;
  return [
    `❌ *ROUTE OFF* ❌`,
    `Hi ${driver ? driver.name : ""}, you are *no longer doing* this fixed route:`,
    "",
    `Route: ${s.name} (${formatDays(s.days)})`,
    ...s.legs.map((l) => `${formatTime(l.time)}: ${l.stops.filter((x) => x.name || x.postal).map((x) => x.name || x.postal).join(" → ")}`),
    "",
    "Please reply *OK* so we know you got this.",
  ].join("\n");
}

export type RouteState = { tone: Tone; label: string; detail: string; key: "tell_off" | "stopped" | "no_driver" | "not_sent" | "changed" | "waiting" | "confirmed" };

export function routeState(r: Route, now: Date = new Date()): RouteState {
  if (r.notify_queue && r.notify_queue.length) {
    return { key: "tell_off", tone: "red", label: "Tell driver it's off", detail: "A driver still thinks this is their route." };
  }
  if (!r.active) return { key: "stopped", tone: "grey", label: "Stopped", detail: "" };
  if (!r.driver_id) return { key: "no_driver", tone: "red", label: "No driver", detail: "Pick a driver for this route." };
  if (!r.sent_at) return { key: "not_sent", tone: "red", label: "Not sent yet", detail: "The driver hasn't been sent this route." };
  const changes = routeChanges(r, r.sent_snapshot);
  if (changes.length) {
    return { key: "changed", tone: "red", label: "Changed, not re-sent", detail: `The driver has the old route (${changes.join(", ")}).` };
  }
  if (!r.confirmed_at) {
    const mins = Math.floor((now.getTime() - new Date(r.sent_at).getTime()) / 60000);
    const late = mins >= CONFIRM_WITHIN_MINUTES;
    return {
      key: "waiting",
      tone: late ? "red" : "amber",
      label: late ? "No reply" : "Waiting for driver",
      detail: `Sent ${formatClock(r.sent_at)}${late ? ". Call the driver." : "."}`,
    };
  }
  return { key: "confirmed", tone: "green", label: "Driver has it", detail: `Confirmed ${formatClock(r.confirmed_at)}.` };
}

// ---------- Reading a route written the usual way ----------

const DAY_WORDS: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

/** "Mon to Fri. 645am / 1730pm (Two ways) / Jurong east MRT (S609690) - Factory ABCD (S628xxx)" */
export function parseRouteText(text: string): { details: Partial<RouteDetails>; found: string[] } {
  const details: Partial<RouteDetails> = {};
  const found: string[] = [];
  const all = text.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, " ");

  // Days
  const range = all.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?\s*(?:to|-|–|until|till)\s*(sun|mon|tue|wed|thu|fri|sat)[a-z]*/i);
  if (/\b(daily|every\s*day)\b/i.test(all)) details.days = [0, 1, 2, 3, 4, 5, 6];
  else if (/\bweekdays?\b/i.test(all)) details.days = [1, 2, 3, 4, 5];
  else if (range) {
    const a = DAY_WORDS[range[1].toLowerCase().slice(0, 3)];
    const b = DAY_WORDS[range[2].toLowerCase().slice(0, 3)];
    const out: number[] = [];
    for (let d = a; ; d = (d + 1) % 7) {
      out.push(d);
      if (d === b || out.length > 7) break;
    }
    details.days = out;
  } else {
    const listed = [...all.matchAll(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/gi)].map((m) => DAY_WORDS[m[1].toLowerCase().slice(0, 3)]);
    if (listed.length) details.days = [...new Set(listed)];
  }
  if (details.days) found.push("days");

  // Stops: postal codes in order, each with the text before it as the place name.
  const stops: Stop[] = [];
  const stopRe = /([^\n/\-–→>]*?)\s*\(?\s*S?\s*(\d{6})\s*\)?/gi;
  for (const m of all.matchAll(stopRe)) {
    const label = m[1].replace(/^[\s,.:;]+|[\s,.:;]+$/g, "").replace(/^(from|to|pickup|pick up|drop off|drop-off)\s*[:：]?\s*/i, "");
    const comma = label.indexOf(",");
    stops.push({
      name: (comma > 0 ? label.slice(0, comma) : label).trim() || null,
      address: comma > 0 ? label.slice(comma + 1).trim() || null : null,
      postal: m[2],
    });
  }
  // Remove the stops' text before reading times, so postal codes aren't taken as times.
  const times = findTimes(all.replace(/\(?\s*S?\s*\d{6}\s*\)?/gi, " "));

  const twoWay = /\b(two|2)\s*ways?\b|\breturn\b/i.test(all);
  if (times.length && stops.length) {
    const legs: Leg[] = [{ time: times[0], stops }];
    if (twoWay || times.length > 1) {
      legs.push({ time: times[1] ?? "", stops: [...stops].reverse().map((s) => ({ ...s })) });
    }
    details.legs = legs;
    found.push("times", "stops");
    if (legs.length > 1) found.push("return trip");
  } else if (times.length) {
    details.legs = times.map((t) => ({ time: t, stops: [emptyStop(), emptyStop()] }));
    found.push("times");
  }
  return { details, found };
}

// =====================================================================
// Where each bus is, worked out from its trips (not GPS)
// =====================================================================

export type LatLng = { lat: number; lng: number };

/** The key a place is stored under in the places table. */
export function placeKey(s: { name?: string | null; address?: string | null; postal?: string | null }): string {
  if (s.postal && /^\d{6}$/.test(s.postal)) return s.postal;
  return [s.name, s.address].filter(Boolean).join(", ").trim().toLowerCase();
}

export type TripStop = { label: string; key: string; at: number | null }; // at = minutes after midnight (planned)
export type Trip = {
  kind: "job" | "route";
  id: string;
  title: string;
  driver_id: string | null;
  bus: string | null;
  start: number; // minutes after midnight
  stops: TripStop[];
  tone: Tone;
  status: string;
  cancelled: boolean;
};

export function minutes(time: string | null): number {
  if (!time) return 0;
  const [h, m] = time.split(":").map(Number);
  return h * 60 + (m || 0);
}

export function minutesLabel(mins: number): string {
  const h = Math.floor(mins / 60) % 24;
  const m = Math.round(mins % 60);
  return formatTime(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
}

export function normPlate(p: string | null | undefined): string {
  return (p || "").replace(/\s+/g, "").toUpperCase();
}

function stopLabel(name: string | null, address: string | null, postal: string | null): string {
  return name || address || postal || "?";
}

/** All trips on a date: ad-hoc jobs plus fixed-route legs. */
export function tripsForDate(date: string, jobs: Job[], routes: Route[], drivers: Driver[], now: Date = new Date()): Trip[] {
  const usualBus = (driverId: string | null) => drivers.find((d) => d.id === driverId)?.usual_bus ?? null;
  const trips: Trip[] = [];
  for (const j of jobs) {
    if (j.job_date !== date) continue;
    const st = jobState(j, now);
    const pick = { label: stopLabel(j.pickup_name, j.pickup_address, j.pickup_postal), key: placeKey({ name: j.pickup_name, address: j.pickup_address, postal: j.pickup_postal }) };
    const hasDrop = !!(j.dropoff_name || j.dropoff_address || j.dropoff_postal);
    const drop = hasDrop
      ? { label: stopLabel(j.dropoff_name, j.dropoff_address, j.dropoff_postal), key: placeKey({ name: j.dropoff_name, address: j.dropoff_address, postal: j.dropoff_postal }) }
      : null;
    const base = {
      kind: "job" as const,
      id: j.id,
      title: j.customer || "Ad-hoc job",
      driver_id: j.driver_id,
      bus: j.bus || usualBus(j.driver_id),
      tone: st.tone,
      status: st.label,
      cancelled: !!j.cancelled_at,
    };
    const start = minutes(j.pickup_time);
    trips.push({ ...base, start, stops: [{ ...pick, at: start }, ...(drop ? [{ ...drop, at: null }] : [])] });
    if (j.trip_type === "return" && j.return_time && drop) {
      const back = minutes(j.return_time);
      trips.push({ ...base, title: `${base.title} (return)`, start: back, stops: [{ ...drop, at: back }, { ...pick, at: null }] });
    }
    if (j.trip_type === "charter" && j.return_time) {
      const end = minutes(j.return_time);
      const last = drop ?? pick;
      trips.push({ ...base, title: `${base.title} (charter until ${formatTime(j.return_time)})`, start: end, stops: [{ ...last, at: end }] });
    }
  }
  for (const r of routes) {
    if (!routeRunsOn(r, date)) continue;
    const st = routeState(r, now);
    r.legs.forEach((leg, i) => {
      if (!leg.time) return;
      const stops = leg.stops.filter((s) => s.name || s.address || s.postal);
      if (!stops.length) return;
      const start = minutes(leg.time);
      trips.push({
        kind: "route",
        id: `${r.id}#${i}`,
        title: r.name,
        driver_id: r.driver_id,
        bus: r.bus || usualBus(r.driver_id),
        start,
        stops: stops.map((s, k) => ({ label: stopLabel(s.name, s.address, s.postal), key: placeKey(s), at: k === 0 ? start : null })),
        tone: st.tone,
        status: st.label,
        cancelled: false,
      });
    });
  }
  return trips.sort((a, b) => a.start - b.start);
}

export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/** Rough drive time in Singapore: road distance ~1.35x straight line, ~38 km/h average, plus 5 minutes at the stop. */
export function driveMinutes(a: LatLng, b: LatLng): number {
  return Math.max(8, Math.round((distanceKm(a, b) * 1.35 * 60) / 38) + 5);
}

export type BusPosition = {
  plate: string;
  driver_id: string | null;
  at: LatLng | null;
  state: string; // plain words: "On the way to X", "Waiting at X"
  moving: boolean;
  trips: Trip[];
  missing: string[]; // places without a map position
  idle: boolean;
};

/** Fill in planned arrival times for stops after the first, using drive-time estimates. */
export function timedStops(trip: Trip, places: Map<string, LatLng>): { stop: TripStop; at: number; pos: LatLng | null }[] {
  const out: { stop: TripStop; at: number; pos: LatLng | null }[] = [];
  let t = trip.start;
  let prev: LatLng | null = null;
  for (const s of trip.stops) {
    const pos = places.get(s.key) ?? null;
    if (s.at != null) t = s.at;
    else if (prev && pos) t += driveMinutes(prev, pos);
    else t += 30;
    out.push({ stop: s, at: t, pos });
    if (pos) prev = pos;
  }
  return out;
}

export function busPositions(
  trips: Trip[],
  buses: Bus[],
  drivers: Driver[],
  places: Map<string, LatLng>,
  nowMinutes: number,
): BusPosition[] {
  const byBus = new Map<string, Trip[]>();
  for (const t of trips) {
    if (t.cancelled) continue;
    const key = normPlate(t.bus) || (t.driver_id ? `driver:${t.driver_id}` : "");
    if (!key) continue;
    if (!byBus.has(key)) byBus.set(key, []);
    byBus.get(key)!.push(t);
  }
  const out: BusPosition[] = [];
  const parkFor = (plate: string) => {
    const bus = buses.find((b) => normPlate(b.plate) === plate);
    return bus?.parks_postal ? places.get(bus.parks_postal) ?? null : null;
  };

  for (const [key, list] of byBus) {
    const plate = key.startsWith("driver:") ? (drivers.find((d) => `driver:${d.id}` === key)?.name ?? "No bus") : list[0].bus!.trim().toUpperCase();
    const legs = list.map((t) => ({ trip: t, stops: timedStops(t, places) })).sort((a, b) => a.trip.start - b.trip.start);
    const missing = [...new Set(legs.flatMap((l) => l.stops.filter((s) => !s.pos).map((s) => s.stop.label)))];
    const driverId = list.find((t) => t.driver_id)?.driver_id ?? null;
    let at: LatLng | null = null;
    let state = "";
    let moving = false;

    const first = legs[0];
    const firstPos = first.stops.find((s) => s.pos);
    if (nowMinutes < first.stops[0].at) {
      at = parkFor(key) ?? firstPos?.pos ?? null;
      state = `First trip at ${minutesLabel(first.trip.start)} from ${first.stops[0].stop.label}`;
    } else {
      // Find the leg we're in, or the last one that started.
      let current = first;
      for (const l of legs) if (l.stops[0].at <= nowMinutes) current = l;
      const placed = current.stops.filter((s) => s.pos);
      const end = current.stops[current.stops.length - 1];
      if (nowMinutes >= end.at || placed.length < 2) {
        const lastPlaced = placed[placed.length - 1];
        at = lastPlaced?.pos ?? null;
        const next = legs.find((l) => l.stops[0].at > nowMinutes);
        state = `${nowMinutes >= end.at ? "Done at" : "At"} ${end.stop.label}${next ? `. Next trip ${minutesLabel(next.trip.start)}` : ". No more trips today"}`;
      } else {
        for (let i = 0; i < placed.length - 1; i++) {
          const a = placed[i];
          const b = placed[i + 1];
          if (nowMinutes >= a.at && nowMinutes <= b.at) {
            const f = b.at === a.at ? 1 : (nowMinutes - a.at) / (b.at - a.at);
            at = { lat: a.pos!.lat + (b.pos!.lat - a.pos!.lat) * f, lng: a.pos!.lng + (b.pos!.lng - a.pos!.lng) * f };
            state = `On the way to ${b.stop.label}, due ${minutesLabel(b.at)}`;
            moving = true;
            break;
          }
        }
        if (!at) {
          at = placed[0].pos;
          state = `At ${placed[0].stop.label}`;
        }
      }
    }
    out.push({ plate, driver_id: driverId, at, state, moving, trips: list.sort((a, b) => a.start - b.start), missing, idle: false });
  }

  for (const b of buses) {
    if (!b.active || byBus.has(normPlate(b.plate))) continue;
    const driver = drivers.find((d) => normPlate(d.usual_bus) === normPlate(b.plate));
    out.push({
      plate: b.plate.toUpperCase(),
      driver_id: driver?.id ?? null,
      at: b.parks_postal ? places.get(b.parks_postal) ?? null : null,
      state: "No trips today",
      moving: false,
      trips: [],
      missing: b.parks_postal && !places.get(b.parks_postal) ? [b.parks_postal] : [],
      idle: true,
    });
  }
  return out.sort((a, b) => a.plate.localeCompare(b.plate));
}

/** Fixed routes this driver has on this date, as "6:45am Jurong East MRT → Factory ABCD". */
export function driverRouteTimes(driverId: string | null, date: string, routes: Route[]): { time: string; label: string }[] {
  if (!driverId) return [];
  return routes
    .filter((r) => r.driver_id === driverId && routeRunsOn(r, date))
    .flatMap((r) =>
      r.legs
        .filter((l) => l.time)
        .map((l) => ({ time: l.time, label: `${r.name}: ${l.stops.filter((s) => s.name || s.postal).map((s) => s.name || s.postal).join(" → ")}` })),
    );
}

// ---------- Trip check-ins: "on the way" and "passengers on board" ----------

/** Rule from the owner: ask "are you on the way?" 60 minutes before pickup. */
export const ON_WAY_CHECK_MINUTES = 60;

export type TripCheck = {
  key: string;
  run_date: string;
  driver_id: string | null;
  on_way_at: string | null;
  onboard_at: string | null;
};

/** One key per trip per day. Return and charter legs of a job have their own start time, so their own key. */
export function checkKey(trip: Pick<Trip, "kind" | "id" | "start">, date: string): string {
  return trip.kind === "route" ? `route:${trip.id}:${date}` : `job:${trip.id}:${trip.start}`;
}

export type CheckState = {
  key: "later" | "due" | "on_way" | "late" | "waiting_pax" | "onboard" | "missed";
  tone: Tone;
  label: string;
};

/**
 * Where a trip stands for check-ins at `now` (minutes after midnight) on its date.
 * dayOffset: 0 = the trip is today, negative = an earlier day, positive = a later day.
 */
export function checkState(trip: Pick<Trip, "start">, check: TripCheck | undefined, nowMinutes: number, dayOffset = 0): CheckState {
  if (check?.onboard_at) return { key: "onboard", tone: "green", label: `Passengers on board ${formatClock(check.onboard_at)}` };
  const now = nowMinutes + dayOffset * -1440; // minutes relative to the trip's own midnight
  const toGo = trip.start - now;
  if (check?.on_way_at) {
    if (toGo > 0) return { key: "on_way", tone: "green", label: `On the way since ${formatClock(check.on_way_at)}` };
    if (-toGo <= 120) return { key: "waiting_pax", tone: "amber", label: "Pickup time. Waiting for passengers on board" };
    return { key: "missed", tone: "grey", label: "On the way, but no passengers-on-board tap" };
  }
  if (toGo > ON_WAY_CHECK_MINUTES) return { key: "later", tone: "grey", label: `On-the-way check at ${minutesLabel(trip.start - ON_WAY_CHECK_MINUTES)}` };
  if (toGo > 0) return { key: "due", tone: "red", label: `Pickup in ${toGo} min. Check the driver is on the way` };
  if (-toGo <= 120) return { key: "late", tone: "red", label: `Pickup was ${-toGo} min ago. Driver not confirmed on the way` };
  return { key: "missed", tone: "grey", label: "No check recorded" };
}

// ---------- Trip counts for driver pay ----------

export type PayRow = {
  driver_id: string;
  jobs: number; // ad-hoc jobs (a return job counts once)
  jobTrips: number; // ad-hoc trips driven (a return job counts twice)
  routeRuns: number; // fixed-route trips (each leg on each day)
  onboard: number; // trips with "passengers on board" recorded
  days: number; // days with at least one trip
};

/** Every day in a month "YYYY-MM", up to and including `lastDay`. */
export function monthDays(month: string, lastDay?: string): string[] {
  const out: string[] = [];
  for (let d = `${month}-01`; d.startsWith(month); d = addDays(d, 1)) {
    if (lastDay && d > lastDay) break;
    out.push(d);
  }
  return out;
}

/**
 * Trips per driver for a month. Jobs count on their date (up to `upTo`) for the driver on the job.
 * Fixed-route trips count on every day the route ran up to `upTo`: for the driver recorded at check-in that day,
 * otherwise the route's driver now.
 */
export function payCounts(month: string, jobs: Job[], routes: Route[], checks: TripCheck[], upTo: string): PayRow[] {
  const rows = new Map<string, PayRow & { dayset: Set<string> }>();
  const row = (id: string) => {
    if (!rows.has(id)) rows.set(id, { driver_id: id, jobs: 0, jobTrips: 0, routeRuns: 0, onboard: 0, days: 0, dayset: new Set() });
    return rows.get(id)!;
  };
  const byKey = new Map(checks.map((c) => [c.key, c]));
  for (const j of jobs) {
    if (!j.job_date.startsWith(month) || j.job_date > upTo || j.cancelled_at || !j.driver_id) continue;
    const r = row(j.driver_id);
    r.jobs++;
    r.jobTrips += j.trip_type === "return" && j.return_time ? 2 : 1;
    r.dayset.add(j.job_date);
  }
  for (const date of monthDays(month, upTo)) {
    for (const rt of routes) {
      if (!routeRunsOn(rt, date)) continue;
      if (rt.created_at && date < sgToday(new Date(rt.created_at))) continue; // not on the system yet
      rt.legs.forEach((leg, i) => {
        if (!leg.time) return;
        const check = byKey.get(`route:${rt.id}#${i}:${date}`);
        const driver = check?.driver_id ?? rt.driver_id;
        if (!driver) return;
        const r = row(driver);
        r.routeRuns++;
        r.dayset.add(date);
      });
    }
  }
  for (const c of checks) if (c.run_date.startsWith(month) && c.onboard_at && c.driver_id) row(c.driver_id).onboard++;
  return [...rows.values()].map(({ dayset, ...r }) => ({ ...r, days: dayset.size }));
}

/** Minutes after midnight, Singapore time. */
export function sgMinutes(now: Date = new Date()): number {
  const d = new Date(now.getTime() + 8 * 3600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

// ---------- Automatic WhatsApp (stage 2) ----------
// Messages a business starts must use templates that Meta has approved. Each template has fixed text with
// {{1}}, {{2}} ... filled in per message, and quick-reply buttons whose hidden "payload" tells us which job
// or trip the driver tapped. The texts below are what the owner submits in WhatsApp Manager, word for word.

export type WaTemplate = {
  name: string;
  purpose: string;
  body: string;
  buttons: string[];
  example: string[];
};

export const WA_TEMPLATES: WaTemplate[] = [
  {
    name: "job_new",
    purpose: "A new job for a driver (sent when staff press Send).",
    body: "New job 新工作\nDate 日期: {{1}}\nPickup time 时间: {{2}}\nPassengers 人数: {{3}}\nPickup 接: {{4}}\nDrop-off 送: {{5}}\nContact on site 联系人: {{6}}\nBus 巴士: {{7}}\nNotes: {{8}}\n\nPlease tap Got it within 1 hour to confirm. 请在1小时内按 Got it 确认。",
    buttons: ["Got it 收到", "Can't do 不能"],
    example: ["Fri 11 Dec 2026 (星期五)", "7:30am", "40 pax, return 5:00pm", "Changi Airport T3 https://maps.app.goo.gl/x", "Marina Bay Sands (018956)", "Mr Tan 9123 4567", "PC1234A", "-"],
  },
  {
    name: "job_changed",
    purpose: "A job the driver already has was changed.",
    body: "JOB CHANGED 工作更改\nWhat changed 更改: {{1}}\n\nDate 日期: {{2}}\nPickup time 时间: {{3}}\nPassengers 人数: {{4}}\nPickup 接: {{5}}\nDrop-off 送: {{6}}\nContact on site 联系人: {{7}}\nBus 巴士: {{8}}\nNotes: {{9}}\n\nPlease tap Got it to confirm the change. 请按 Got it 确认。",
    buttons: ["Got it 收到", "Can't do 不能"],
    example: ["Pickup time 7:30am → 8:00am", "Fri 11 Dec 2026 (星期五)", "8:00am", "40 pax, one way", "Changi Airport T3", "Marina Bay Sands (018956)", "Mr Tan 9123 4567", "PC1234A", "-"],
  },
  {
    name: "job_off",
    purpose: "A job is cancelled or given to another driver.",
    body: "JOB OFF 工作取消\nPlease do NOT go for this job 请不要去: {{1}}\nReason: {{2}}\n\nPlease tap Noted. 请按 Noted。",
    buttons: ["Noted 知道了"],
    example: ["Fri 11 Dec 2026 7:30am, Changi Airport T3", "Cancelled by the customer"],
  },
  {
    name: "route_update",
    purpose: "A fixed route is new or changed for the driver.",
    body: "Fixed route 固定路线: {{1}}\nDays 日子: {{2}}\nTimes and stops 时间和站: {{3}}\nBus 巴士: {{4}}\nWhat changed 更改: {{5}}\n\nPlease tap Got it to confirm. 请按 Got it 确认。",
    buttons: ["Got it 收到", "Can't do 不能"],
    example: ["ABC factory staff run", "Mon to Fri", "6:45am Jurong East MRT → ABC factory; 5:30pm ABC factory → Jurong East MRT", "PC5678B", "New route"],
  },
  {
    name: "trip_on_way",
    purpose: "Sent 60 minutes before pickup: is the driver on the way?",
    body: "Pickup at {{1}} today 今天, {{2}}.\nAre you on the way? 您出发了吗？\n\nTrip: {{3}}",
    buttons: ["On my way 出发了", "Running late 会迟到", "Problem 有问题"],
    example: ["7:30am", "Changi Airport T3", "Changi Airport T3 → Marina Bay Sands"],
  },
  {
    name: "trip_onboard",
    purpose: "Sent at pickup time: tap when passengers are on board.",
    body: "Pickup time {{1}} at {{2}}.\nPlease tap when the passengers are on board. 乘客上车后请按。",
    buttons: ["Passengers on board 已上车", "Problem 有问题"],
    example: ["7:30am", "Changi Airport T3"],
  },
  {
    name: "staff_alert",
    purpose: "Alert to office staff (7am to 6pm) or the owner (other times).",
    body: "Goh Transport dispatch alert: {{1}}\n\nOpen the board: {{2}}",
    buttons: [],
    example: ["Tan Ah Huat has not confirmed the 7:30am Changi job sent 1 hour ago.", "https://example.com/dispatch"],
  },
];

/** A template parameter: one line, no tabs or long runs of spaces (Meta's rules), never empty. */
export function waParam(v: string | number | null | undefined, max = 600): string {
  const s = String(v ?? "")
    .replace(/[*_~]/g, "")
    .replace(/\s*\n+\s*/g, " · ")
    .replace(/\t/g, " ")
    .replace(/ {2,}/g, " ")
    .trim();
  if (!s) return "-";
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** What one template message needs: template name, the {{n}} values in order, one payload per button. */
export type WaSend = { template: string; params: string[]; payloads: string[]; kind: string; ref: string };

function jobParams(job: Job): string[] {
  const back =
    job.trip_type === "return" && job.return_time
      ? `, return ${formatTime(job.return_time)}`
      : job.trip_type === "charter" && job.return_time
        ? `, until ${formatTime(job.return_time)}`
        : "";
  const pax = [job.pax ? `${job.pax} pax` : "", back ? "" : tripLabel(job.trip_type).toLowerCase()].filter(Boolean).join(", ");
  const pick = `${place(job.pickup_name, job.pickup_address, job.pickup_postal)} ${mapsLink(job.pickup_postal, job.pickup_address, job.pickup_name)}`;
  const drop =
    job.dropoff_name || job.dropoff_address || job.dropoff_postal
      ? `${place(job.dropoff_name, job.dropoff_address, job.dropoff_postal)} ${mapsLink(job.dropoff_postal, job.dropoff_address, job.dropoff_name)}`
      : "";
  return [
    waParam(`${formatDate(job.job_date)} (${weekdayZh(job.job_date)})`),
    waParam(formatTime(job.pickup_time)),
    waParam(back ? `${pax}${back}`.replace(/^, /, "") : pax),
    waParam(pick),
    waParam(drop),
    waParam([job.contact_name, prettyPhone(job.contact_phone)].filter(Boolean).join(" ")),
    waParam(job.bus),
    waParam([job.customer ? `Customer: ${job.customer}` : "", job.notes].filter(Boolean).join(". ")),
  ];
}

/** The template for sending a job (new, or changed if the same driver already had it). */
export function jobSend(job: Job): WaSend {
  const changes = job.sent_snapshot && job.sent_snapshot.driver_id === job.driver_id ? changedFields(job, job.sent_snapshot) : [];
  const payloads = [`confirm|job|${job.id}`, `cant|job|${job.id}`];
  if (!changes.length) return { template: "job_new", params: jobParams(job), payloads, kind: "job", ref: job.id };
  const what = changes.map((k) => `${FIELD_LABEL[k]} ${showValue(k, job.sent_snapshot![k])} → ${showValue(k, job[k])}`).join("; ");
  return { template: "job_changed", params: [waParam(what), ...jobParams(job)], payloads, kind: "job", ref: job.id };
}

export function jobOffSend(item: NotifyItem): WaSend {
  const s = item.snapshot;
  return {
    template: "job_off",
    params: [
      waParam(`${formatDate(s.job_date)} ${formatTime(s.pickup_time)}, ${place(s.pickup_name, s.pickup_address, s.pickup_postal)}`),
      waParam(item.kind === "cancelled" ? "The job is cancelled" : "The job was given to another driver"),
    ],
    payloads: [`noted|job|${s.job_date}`],
    kind: "job_off",
    ref: `${s.job_date}:${s.pickup_time}`,
  };
}

export function routeSend(r: Route): WaSend {
  const legs = r.legs
    .filter((l) => l.time)
    .map((l) => `${formatTime(l.time)} ${l.stops.map((s) => s.name || s.postal).filter(Boolean).join(" → ")}`)
    .join("; ");
  const changes = r.sent_snapshot && r.sent_snapshot.driver_id === r.driver_id ? routeChanges(r, r.sent_snapshot) : [];
  return {
    template: "route_update",
    params: [waParam(r.name), waParam(formatDays(r.days)), waParam(legs), waParam(r.bus), waParam(changes.length ? changes.join("; ") : "New route")],
    payloads: [`confirm|route|${r.id}`, `cant|route|${r.id}`],
    kind: "route",
    ref: r.id,
  };
}

export function onWaySend(trip: Trip, date: string): WaSend {
  const key = checkKey(trip, date);
  const from = trip.stops[0]?.label ?? "the pickup";
  const to = trip.stops.length > 1 ? ` → ${trip.stops[trip.stops.length - 1].label}` : "";
  return {
    template: "trip_on_way",
    params: [waParam(minutesLabel(trip.start)), waParam(from), waParam(`${from}${to} (${trip.title})`)],
    payloads: [`onway|${date}|${key}`, `late|${date}|${key}`, `problem|${date}|${key}`],
    kind: "ask_onway",
    ref: key,
  };
}

export function onboardSend(trip: Trip, date: string): WaSend {
  const key = checkKey(trip, date);
  return {
    template: "trip_onboard",
    params: [waParam(minutesLabel(trip.start)), waParam(trip.stops[0]?.label ?? "the pickup")],
    payloads: [`onboard|${date}|${key}`, `problem|${date}|${key}`],
    kind: "ask_onboard",
    ref: key,
  };
}

export type WaSettings = {
  auto_on: boolean;
  day_start: number; // hour, Singapore time
  day_end: number;
  owner_phone: string | null;
  ops_phones: string[];
};

/** Owner's rule: alerts go to office staff from 7am to 6pm, to the owner at other times. */
export function alertPhones(s: WaSettings, now: Date = new Date()): string[] {
  const hour = Math.floor(sgMinutes(now) / 60);
  const day = hour >= s.day_start && hour < s.day_end;
  const ops = s.ops_phones.map(waNumber).filter(Boolean);
  const owner = waNumber(s.owner_phone);
  const list = day && ops.length ? ops : owner ? [owner] : ops;
  return [...new Set(list)];
}

/** A driver's reply: a button tap (payload) or typed words. */
export type WaReply =
  | { action: "confirm" | "cant" | "noted"; target: "job" | "route"; id: string }
  | { action: "onway" | "late" | "problem" | "onboard"; date: string; key: string }
  | { action: "text"; words: "onway" | "onboard" | "ok" | "late" | null };

export function parsePayload(payload: string): WaReply | null {
  const [action, a, ...rest] = payload.split("|");
  const b = rest.join("|");
  if ((action === "confirm" || action === "cant" || action === "noted") && (a === "job" || a === "route") && b) return { action, target: a, id: b };
  if ((action === "onway" || action === "late" || action === "problem" || action === "onboard") && /^\d{4}-\d{2}-\d{2}$/.test(a) && b) return { action, date: a, key: b };
  return null;
}

/** Typed replies, for drivers who answer in words instead of tapping. */
export function parseWords(text: string): WaReply {
  const t = text.trim().toLowerCase();
  if (/^(on ?(the|my)? ?way|otw|omw|出发了?|在路上)\b/.test(t)) return { action: "text", words: "onway" };
  if (/^(on ?board|passengers? on ?board|pax on ?board|已?上车)/.test(t)) return { action: "text", words: "onboard" };
  if (/^(late|running late|会?迟到)/.test(t)) return { action: "text", words: "late" };
  if (/^(ok|okay|got it|noted|收到|好|confirm(ed)?)\b/.test(t) || /^(ok|收到|好)$/.test(t)) return { action: "text", words: "ok" };
  return { action: "text", words: null };
}

export type TickAction =
  | { type: "send"; driver_id: string; send: WaSend; dedupe: string }
  | { type: "alert"; text: string; dedupe: string };

/**
 * What the 5-minute timer should do now. `done` holds the dedupe keys already handled, so nothing goes twice.
 * Trips are today's (jobs and fixed-route legs); `upcoming` are jobs sent but not yet confirmed.
 */
export function tickPlan(input: {
  date: string;
  nowMinutes: number;
  now: Date;
  trips: Trip[];
  checks: TripCheck[];
  drivers: Driver[];
  upcoming: Job[];
  routes: Route[];
  done: Set<string>;
}): TickAction[] {
  const { date, nowMinutes, now, trips, checks, drivers, upcoming, routes, done } = input;
  const out: TickAction[] = [];
  const name = (id: string | null) => drivers.find((d) => d.id === id)?.name ?? "No driver";
  const byKey = new Map(checks.map((c) => [c.key, c]));
  const push = (a: TickAction) => {
    if (!done.has(a.dedupe)) out.push(a);
  };
  for (const t of trips) {
    if (t.cancelled) continue;
    const key = checkKey(t, date);
    const c = byKey.get(key);
    const toGo = t.start - nowMinutes;
    const where = `${minutesLabel(t.start)} pickup at ${t.stops[0]?.label ?? "?"} (${t.title})`;
    if (!t.driver_id) {
      if (toGo <= ON_WAY_CHECK_MINUTES && toGo > -30) push({ type: "alert", text: `No driver for the ${where}.`, dedupe: `nodriver:${key}` });
      continue;
    }
    if (c?.onboard_at) continue;
    if (!c?.on_way_at) {
      if (toGo <= ON_WAY_CHECK_MINUTES && toGo > 0) push({ type: "send", driver_id: t.driver_id, send: onWaySend(t, date), dedupe: `ask_onway:${key}` });
      if (toGo <= 15 && toGo > -60) push({ type: "alert", text: `${name(t.driver_id)} has not said they are on the way for the ${where}.`, dedupe: `alert_onway:${key}` });
    } else {
      if (toGo <= 0 && toGo > -60) push({ type: "send", driver_id: t.driver_id, send: onboardSend(t, date), dedupe: `ask_onboard:${key}` });
      if (toGo <= -30 && toGo > -120) push({ type: "alert", text: `No "passengers on board" from ${name(t.driver_id)} for the ${where}.`, dedupe: `alert_onboard:${key}` });
    }
  }
  const hourAgo = now.getTime() - CONFIRM_WITHIN_MINUTES * 60_000;
  for (const j of upcoming) {
    if (j.cancelled_at || !j.sent_at || j.confirmed_at || !j.driver_id) continue;
    if (new Date(j.sent_at).getTime() > hourAgo) continue;
    push({
      type: "alert",
      text: `${name(j.driver_id)} has not confirmed the ${formatDate(j.job_date)} ${formatTime(j.pickup_time)} job (${j.pickup_name || j.pickup_postal || "pickup"}) sent over an hour ago.`,
      dedupe: `unconfirmed:job:${j.id}:${j.sent_at}`,
    });
  }
  for (const r of routes) {
    if (!r.active || !r.sent_at || r.confirmed_at || !r.driver_id) continue;
    if (new Date(r.sent_at).getTime() > hourAgo) continue;
    push({ type: "alert", text: `${name(r.driver_id)} has not confirmed the fixed route "${r.name}" sent over an hour ago.`, dedupe: `unconfirmed:route:${r.id}:${r.sent_at}` });
  }
  return out;
}

export function routeOffSend(item: RouteNotify): WaSend {
  return {
    template: "job_off",
    params: [waParam(`Fixed route ${item.snapshot.name}`), waParam("The route is stopped or given to another driver")],
    payloads: [`noted|route|${item.snapshot.name.slice(0, 60)}`],
    kind: "route_off",
    ref: item.snapshot.name,
  };
}
