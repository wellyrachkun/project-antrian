import { NextRequest, NextResponse } from "next/server";
import { fetchSemicomerceApi } from "@/lib/semicomerce-api";
import { fallbackWilayahSearch } from "@/lib/wilayah";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const proxyResult = await fetchSemicomerceApi("wilayah/search", request.nextUrl.searchParams);
  if (proxyResult?.ok) {
    return NextResponse.json(proxyResult.data);
  }

  const data = fallbackWilayahSearch(request.nextUrl.searchParams);
  return NextResponse.json({
    data,
    total: data.length,
    source: "fallback",
    ...(proxyResult && !proxyResult.ok ? { upstream_error: proxyResult.error } : {})
  });
}
