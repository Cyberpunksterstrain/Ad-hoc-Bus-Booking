import { createHmac, timingSafeEqual } from "node:crypto";
import { boardLink } from "@/lib/whatsapp/server";
import { handleIncoming, handleStatus } from "@/lib/whatsapp/replies";

// Meta calls this address with drivers' replies and delivery updates.
// GET: one-time check when the webhook is set up in the Meta app. POST: messages, signed with the app secret.

export async function GET(request: Request) {
  const url = new URL(request.url);
  const expected = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
  if (expected && url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === expected) {
    return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

function signedByMeta(body: string, header: string | null): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(body).digest("hex"));
  const given = Buffer.from(header.slice(7));
  return expected.length === given.length && timingSafeEqual(expected, given);
}

type Change = {
  value?: {
    messages?: Parameters<typeof handleIncoming>[0][];
    statuses?: Parameters<typeof handleStatus>[0][];
  };
};

export async function POST(request: Request) {
  const body = await request.text();
  if (!signedByMeta(body, request.headers.get("x-hub-signature-256"))) return new Response("Bad signature", { status: 401 });
  let data: { entry?: { changes?: Change[] }[] };
  try {
    data = JSON.parse(body);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  const link = boardLink(request);
  for (const entry of data.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const msg of change.value?.messages ?? []) {
        try {
          await handleIncoming(msg, link);
        } catch (e) {
          console.error("whatsapp incoming", (e as Error).message);
        }
      }
      for (const s of change.value?.statuses ?? []) {
        try {
          await handleStatus(s);
        } catch (e) {
          console.error("whatsapp status", (e as Error).message);
        }
      }
    }
  }
  // Always 200 once the signature is good, or Meta keeps re-sending.
  return Response.json({ ok: true });
}
