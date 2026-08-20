import { NextRequest, NextResponse } from "next/server";
import { fetchSemicomerceApi } from "@/lib/semicomerce-api";
import { fallbackWilayah, isWilayahLevel } from "@/lib/wilayah";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = {
  params: Promise<{ level: string }>;
};

export async function GET(request: NextRequest, context: Context) {
  const { level } = await context.params;
  if (!isWilayahLevel(level)) {
    return NextResponse.json({ error: "Level wilayah tidak valid." }, { status: 400 });
  }

  const proxyResult = await fetchSemicomerceApi(level, request.nextUrl.searchParams);
  if (proxyResult?.ok) {
    return NextResponse.json(proxyResult.data);
  }

  const data = fallbackWilayah(level, request.nextUrl.searchParams);
  return NextResponse.json({
    data,
    total: data.length,
    source: "fallback",
    ...(proxyResult && !proxyResult.ok ? { upstream_error: proxyResult.error } : {})
  });
}
