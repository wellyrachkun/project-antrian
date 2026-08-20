import { NextRequest, NextResponse } from "next/server";
import { getQueueByLookup, getQueueSnapshot, updateQueueStatus } from "@/lib/db";
import { emitQueueSnapshot } from "@/lib/queue-events";
import { QueueStatus } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const statusOrder: QueueStatus[] = ["waiting", "serving", "done"];

function cleanLookup(value: unknown) {
  return String(value || "").trim();
}

function isQueueStatus(value: unknown): value is QueueStatus {
  return statusOrder.includes(value as QueueStatus);
}

function canMoveStatus(currentStatus: QueueStatus, nextStatus: QueueStatus) {
  const currentIndex = statusOrder.indexOf(currentStatus);
  const nextIndex = statusOrder.indexOf(nextStatus);
  return nextIndex === currentIndex || nextIndex === currentIndex + 1;
}

export async function GET(request: NextRequest) {
  const lookup = cleanLookup(request.nextUrl.searchParams.get("lookup"));

  if (!lookup) {
    return NextResponse.json({ error: "Nomor antrian atau kode QR wajib diisi." }, { status: 422 });
  }

  const item = getQueueByLookup(lookup);

  if (!item) {
    return NextResponse.json({ error: "Data antrian tidak ditemukan." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, item });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const lookup = cleanLookup(body?.lookup);
  const nextStatus = body?.status;

  if (!lookup) {
    return NextResponse.json({ error: "Nomor antrian atau kode QR wajib diisi." }, { status: 422 });
  }

  if (!isQueueStatus(nextStatus)) {
    return NextResponse.json({ error: "Status tujuan tidak valid." }, { status: 422 });
  }

  const item = getQueueByLookup(lookup);

  if (!item) {
    return NextResponse.json({ error: "Data antrian tidak ditemukan." }, { status: 404 });
  }

  if (!canMoveStatus(item.status, nextStatus)) {
    return NextResponse.json({ error: "Status antrian harus maju satu tahap sesuai urutan." }, { status: 422 });
  }

  const updatedItem = updateQueueStatus(item.id, nextStatus);
  emitQueueSnapshot();

  return NextResponse.json({ ok: true, item: updatedItem, snapshot: getQueueSnapshot() });
}
