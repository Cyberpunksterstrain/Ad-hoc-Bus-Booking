import { WA_TEMPLATES, type WaSend } from "@/lib/dispatch/logic";
import { admin, envReady, getSettings, sendTemplate, staffEmail } from "@/lib/whatsapp/server";

// Staff press Send on the board: send the job or route to the driver as an approved template.
// Only to someone on the driver list, only by signed-in staff, only while automatic WhatsApp is on.
export async function POST(request: Request) {
  if (!envReady()) return Response.json({ error: "Automatic WhatsApp isn't set up in Vercel yet." }, { status: 400 });
  if (!(await staffEmail(request))) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const settings = await getSettings();
  if (!settings.auto_on) return Response.json({ error: "Automatic WhatsApp is switched off." }, { status: 400 });

  const body = (await request.json().catch(() => null)) as { driver_id?: string; send?: WaSend } | null;
  const send = body?.send;
  const tpl = WA_TEMPLATES.find((t) => t.name === send?.template);
  const holes = tpl ? (tpl.body.match(/\{\{\d+\}\}/g) ?? []).length : -1;
  if (
    !body?.driver_id ||
    !send ||
    !tpl ||
    tpl.name === "staff_alert" ||
    !Array.isArray(send.params) ||
    send.params.length !== holes ||
    !send.params.every((p) => typeof p === "string" && p.length > 0 && p.length <= 1024 && !/[\n\t]/.test(p)) ||
    !Array.isArray(send.payloads) ||
    send.payloads.length !== tpl.buttons.length ||
    !send.payloads.every((p) => typeof p === "string" && p.length <= 256)
  ) {
    return Response.json({ error: "That message isn't in the right shape." }, { status: 400 });
  }
  const { data: driver } = await admin().from("drivers").select("id, phone").eq("id", body.driver_id).maybeSingle();
  if (!driver) return Response.json({ error: "That driver isn't on the list." }, { status: 404 });
  try {
    await sendTemplate(driver.phone, { ...send, kind: String(send.kind).slice(0, 40), ref: String(send.ref).slice(0, 200) }, { driver_id: driver.id });
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: `WhatsApp said: ${(e as Error).message}` }, { status: 502 });
  }
}
