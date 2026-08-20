import { NextRequest, NextResponse } from "next/server";
import { verifyPin, withPinSession } from "@/lib/pin-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PinAttempt = {
  failedCount: number;
  lockUntil: number;
};

const attemptStore = new Map<string, PinAttempt>();
const lockAfterFailures = 3;
const baseLockSeconds = 15;

function getClientKey(request: NextRequest) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
}

function getLockSeconds(failedCount: number) {
  const lockLevel = Math.max(0, failedCount - lockAfterFailures);
  return baseLockSeconds * 2 ** lockLevel;
}

export async function POST(request: NextRequest) {
  const clientKey = getClientKey(request);
  const attempt = attemptStore.get(clientKey);
  const now = Date.now();

  if (attempt && attempt.lockUntil > now) {
    return NextResponse.json(
      {
        error: "Terlalu banyak percobaan. Coba lagi beberapa saat.",
        locked: true,
        retryAfter: Math.ceil((attempt.lockUntil - now) / 1000)
      },
      { status: 429 }
    );
  }

  const body = await request.json().catch(() => null);

  if (!verifyPin(body?.pin)) {
    const failedCount = (attempt?.failedCount || 0) + 1;
    const nextAttempt: PinAttempt = { failedCount, lockUntil: 0 };
    let retryAfter = 0;

    if (failedCount >= lockAfterFailures) {
      retryAfter = getLockSeconds(failedCount);
      nextAttempt.lockUntil = now + retryAfter * 1000;
    }

    attemptStore.set(clientKey, nextAttempt);

    return NextResponse.json(
      {
        error: retryAfter > 0 ? "PIN salah beberapa kali. Akses dikunci sementara." : "PIN tidak sesuai.",
        locked: retryAfter > 0,
        retryAfter
      },
      { status: retryAfter > 0 ? 429 : 401 }
    );
  }

  attemptStore.delete(clientKey);
  return withPinSession({ ok: true, authenticated: true });
}
