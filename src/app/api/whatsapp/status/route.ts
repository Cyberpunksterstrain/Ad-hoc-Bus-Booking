import { connection } from "next/server";
import { envReady, envStatus, staffEmail } from "@/lib/whatsapp/server";

// For the WhatsApp page: which Vercel settings exist (names only, never values).
export async function GET(request: Request) {
  await connection(); // check live on every visit, never at build time
  const ready = envReady();
  const env = envStatus().map(({ name, what, set }) => ({ name, what, set }));
  // Before the service key exists we can't check the staff list, so only say which names are missing.
  if (ready && !(await staffEmail(request))) return Response.json({ error: "Please sign in again." }, { status: 401 });
  return Response.json({ ready, env });
}
