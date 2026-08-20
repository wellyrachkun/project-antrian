import { NextRequest, NextResponse } from "next/server";
import { getQueueByUniqueCode } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = {
  params: Promise<{ code: string }>;
};

export async function GET(_request: NextRequest, context: Context) {
  const { code } = await context.params;
  const item = getQueueByUniqueCode(decodeURIComponent(code || ""));

  if (!item) {
    return NextResponse.json({ error: "Data antrian tidak ditemukan." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, item });
}
