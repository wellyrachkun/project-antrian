import { NextRequest, NextResponse } from "next/server";
import { createQueueReplayEvent, getQueueSnapshot } from "@/lib/db";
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

  const snapshot = getQueueSnapshot();
  const current = snapshot.current_by_purpose[purpose];

  if (!current) {
    return NextResponse.json({ error: "Belum ada nomor yang sedang dilayani." }, { status: 404 });
  }

  const replayId = createQueueReplayEvent(current.id, purpose);

  emitQueueSnapshot({
    latest_replay: replayId ? { id: replayId, queue: current } : null,
    replay_queue: current,
    replay_token: replayId || Date.now()
  });

  return NextResponse.json({ ok: true, current, snapshot });
}
