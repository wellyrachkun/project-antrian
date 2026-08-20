import { NextRequest, NextResponse } from "next/server";
import { callNextQueue, getQueueSnapshot } from "@/lib/db";
import { hasPinSession } from "@/lib/pin-session";
import { emitQueueSnapshot } from "@/lib/queue-events";
import { QUEUE_PURPOSES, QueuePurpose } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!hasPinSession(request)) {
    return NextResponse.json({ error: "PIN diperlukan untuk akses admin." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const purpose = body?.purpose as QueuePurpose;

  if (!QUEUE_PURPOSES.includes(purpose)) {
    return NextResponse.json({ error: "Tujuan antrian tidak valid." }, { status: 422 });
  }

  const current = callNextQueue(purpose);
  emitQueueSnapshot();
  return NextResponse.json({ ok: true, current, snapshot: getQueueSnapshot() });
}
