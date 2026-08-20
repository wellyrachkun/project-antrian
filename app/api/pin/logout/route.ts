import { clearPinSession } from "@/lib/pin-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  return clearPinSession({ ok: true, authenticated: false });
}
