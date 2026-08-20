import { NextRequest, NextResponse } from "next/server";
import { hasPinSession } from "@/lib/pin-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return NextResponse.json({ authenticated: hasPinSession(request) });
}
