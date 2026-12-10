// Server-only: talks to WhatsApp (Meta Cloud API) and writes to Supabase with the service-role key.
// Never import this from a "use client" file: it reads secret environment variables.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { alertPhones, waNumber, WA_TEMPLATES, type WaSend, type WaSettings } from "@/lib/dispatch/logic";

/** Names of the settings the owner adds in Vercel (values stay in Vercel, never in the code). */
export const ENV_NAMES = [
  { name: "WHATSAPP_TOKEN", what: "Permanent access token from Meta (system user)" },
  { name: "WHATSAPP_PHONE_NUMBER_ID", what: "The Phone number ID of +65 9757 8588 (not the phone number itself)" },
  { name: "WHATSAPP_APP_SECRET", what: "App secret from the Meta app's Basic settings" },
  { name: "WHATSAPP_VERIFY_TOKEN", what: "Any long made-up word, typed again in Meta's webhook setup" },
  { name: "CRON_SECRET", what: "Any long made-up word, used by the 5-minute timer" },
  { name: "SUPABASE_SERVICE_ROLE_KEY", what: "Usually added by the Supabase integration already" },
] as const;

const env = (name: string) => process.env[name]?.trim() || "";
const serviceKey = () => env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SECRET_KEY");
// The browser URL and public key are copied in at build time by next.config.ts, so they must be read by their literal names.
const BROWSER_URL = process.env.SUPABASE_BROWSER_URL || "";
const BROWSER_KEY = process.env.SUPABASE_BROWSER_KEY || "";
const supabaseUrl = () => env("SUPABASE_URL") || env("NEXT_PUBLIC_SUPABASE_URL") || BROWSER_URL;

export function envStatus(): { name: string; what: string; set: boolean }[] {
  return ENV_NAMES.map((e) => ({
    name: e.name,
    what: e.what,
    set: e.name === "SUPABASE_SERVICE_ROLE_KEY" ? !!serviceKey() : !!env(e.name),
  }));
}

export const envReady = () => envStatus().every((e) => e.set) && !!supabaseUrl();

let adminClient: SupabaseClient | null = null;
export function admin(): SupabaseClient {
  if (!adminClient) {
    if (!supabaseUrl() || !serviceKey()) throw new Error("Supabase service key is not set");
    adminClient = createClient(supabaseUrl(), serviceKey(), { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return adminClient;
}

const DEFAULTS: WaSettings = { auto_on: false, day_start: 7, day_end: 18, owner_phone: null, ops_phones: [] };

export async function getSettings(): Promise<WaSettings> {
  const { data } = await admin().from("wa_settings").select("auto_on, day_start, day_end, owner_phone, ops_phones").eq("id", 1).maybeSingle();
  return { ...DEFAULTS, ...(data ?? {}) };
}

/** Is the person calling a signed-in staff member? Checks their Supabase sign-in and the staff list. */
export async function staffEmail(request: Request): Promise<string | null> {
  const auth = request.headers.get("authorization");
  const key = BROWSER_KEY;
  if (!auth?.startsWith("Bearer ") || !supabaseUrl() || !key) return null;
  const res = await fetch(`${supabaseUrl()}/auth/v1/user`, { headers: { apikey: key, Authorization: auth }, cache: "no-store" });
  if (!res.ok) return null;
  const user = (await res.json()) as { email?: string };
  if (!user.email) return null;
  const { data } = await admin().from("staff").select("email").ilike("email", user.email).maybeSingle();
  return data ? user.email : null;
}

type LogRow = { phone?: string; driver_id?: string | null; kind?: string; ref?: string; dedupe?: string | null; detail?: unknown };

/** Record that something happened. With a dedupe key, returns false if it was already recorded (so it isn't sent twice). */
async function claim(direction: "out" | "in", row: LogRow): Promise<number | null> {
  const { data, error } = await admin()
    .from("wa_log")
    .insert({ direction, status: direction === "out" ? "sending" : "received", ...row })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return null; // dedupe key already used
    throw new Error(error.message);
  }
  return data.id as number;
}

export async function logIncoming(row: LogRow): Promise<boolean> {
  return (await claim("in", row)) !== null;
}

/** Send one approved template. Throws with Meta's reason if it fails. Returns false if the dedupe key was already used. */
export async function sendTemplate(to: string, send: WaSend, opts: { driver_id?: string | null; dedupe?: string | null } = {}): Promise<boolean> {
  const tpl = WA_TEMPLATES.find((t) => t.name === send.template);
  if (!tpl) throw new Error(`Unknown template ${send.template}`);
  const phone = waNumber(to);
  if (!phone) throw new Error("No WhatsApp number");
  const id = await claim("out", {
    phone,
    driver_id: opts.driver_id ?? null,
    kind: send.kind,
    ref: send.ref,
    dedupe: opts.dedupe ?? null,
    detail: { template: send.template, params: send.params },
  });
  if (id === null) return false;
  const components: unknown[] = [];
  if (send.params.length) components.push({ type: "body", parameters: send.params.map((text) => ({ type: "text", text })) });
  send.payloads.slice(0, tpl.buttons.length).forEach((payload, i) =>
    components.push({ type: "button", sub_type: "quick_reply", index: String(i), parameters: [{ type: "payload", payload }] }),
  );
  const version = env("WHATSAPP_API_VERSION") || "v23.0";
  const res = await fetch(`https://graph.facebook.com/${version}/${env("WHATSAPP_PHONE_NUMBER_ID")}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("WHATSAPP_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: phone,
      type: "template",
      template: { name: send.template, language: { code: env("WHATSAPP_TEMPLATE_LANG") || "en" }, components },
    }),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
  if (!res.ok || !data.messages?.[0]) {
    const why = data.error?.message || `HTTP ${res.status}`;
    await admin().from("wa_log").update({ status: "failed", detail: { template: send.template, params: send.params, error: why } }).eq("id", id);
    throw new Error(why);
  }
  await admin().from("wa_log").update({ status: "sent", wa_id: data.messages[0].id }).eq("id", id);
  return true;
}

/** Alert office staff (day) or the owner (night). Never throws: an alert failing must not stop the rest. */
export async function alert(text: string, dedupe: string | null, link: string): Promise<void> {
  const settings = await getSettings();
  const phones = alertPhones(settings);
  for (const phone of phones) {
    try {
      await sendTemplate(
        phone,
        { template: "staff_alert", params: [text.slice(0, 900), link], payloads: [], kind: "alert", ref: dedupe ?? "" },
        { dedupe: dedupe ? `${dedupe}>${phone}` : null },
      );
    } catch {
      // Logged as failed in wa_log.
    }
  }
}

/** Where the board lives, for links in alerts. */
export function boardLink(request: Request): string {
  return `${env("DISPATCH_URL") || new URL(request.url).origin}/dispatch`;
}
