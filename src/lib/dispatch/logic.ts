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

  // Times: "15.45pm", "3.45pm", "3:45 pm", "0730hrs", "1545H"
  const times: string[] = [];
  const timeRe = /\b(\d{1,2})[.:](\d{2})\s*(am|pm)?\b|\b(\d{3,4})\s*(?:hrs?|h)\b|\b(\d{1,2})\s*(am|pm)\b/gi;
  for (const m of all.matchAll(timeRe)) {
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
    } else {
      h = Number(m[5]);
      min = 0;
      ampm = m[6];
    }
    if (ampm && h <= 12) {
      if (ampm.toLowerCase() === "pm" && h < 12) h += 12;
      if (ampm.toLowerCase() === "am" && h === 12) h = 0;
    }
    if (h > 23 || min > 59) continue;
    times.push(`${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`);
  }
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
