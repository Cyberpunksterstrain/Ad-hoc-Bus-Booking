import { boardLink, envReady } from "@/lib/whatsapp/server";
import { tick } from "@/lib/whatsapp/replies";

// The 5-minute timer (Supabase pg_cron calls this). Protected by CRON_SECRET.
async function run(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Forbidden", { status: 403 });
  if (!envReady()) return Response.json({ off: true, reason: "WhatsApp settings missing in Vercel" });
  try {
    return Response.json(await tick(boardLink(request)));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
