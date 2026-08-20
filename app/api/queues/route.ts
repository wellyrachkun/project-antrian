import { NextRequest, NextResponse } from "next/server";
import { createQueue, getQueueSnapshot } from "@/lib/db";
import { emitQueueSnapshot } from "@/lib/queue-events";
import { QUEUE_PURPOSES, QueuePurpose } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function cleanText(value: unknown) {
  return String(value || "").trim();
}

export async function GET() {
  return NextResponse.json(getQueueSnapshot());
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const purpose = body?.purpose as QueuePurpose;
  const name = cleanText(body?.name);
  const phone = cleanText(body?.phone).replace(/[^0-9+]/g, "");

  if (!QUEUE_PURPOSES.includes(purpose)) {
    return NextResponse.json({ error: "Tujuan wajib dipilih." }, { status: 422 });
  }

  if (!name || !phone) {
    return NextResponse.json({ error: "Nama dan No Telephone wajib diisi." }, { status: 422 });
  }

  const item = createQueue({
    purpose,
    name,
    phone,
    kabupaten_id: body?.kabupaten_id ? Number(body.kabupaten_id) : null,
    kabupaten_nama: cleanText(body?.kabupaten_nama),
    kecamatan_id: body?.kecamatan_id ? Number(body.kecamatan_id) : null,
    kecamatan_nama: cleanText(body?.kecamatan_nama),
    desa_id: body?.desa_id ? Number(body.desa_id) : null,
    desa_nama: cleanText(body?.desa_nama),
    address: cleanText(body?.address),
    service_note: cleanText(body?.service_note),
    purchase_intent: purpose === "purchase" ? cleanText(body?.purchase_intent) : ""
  });
  emitQueueSnapshot();

  return NextResponse.json({ ok: true, item }, { status: 201 });
}
