import { NextRequest, NextResponse } from "next/server";
import { PIN_SESSION_COOKIE, PIN_SESSION_VALUE } from "@/lib/pin-session";

const PUBLIC_PATH_PREFIXES = ["/api/pin", "/api/wilayah", "/_next", "/favicon.ico"];

function isPublicPath(pathname: string) {
  return pathname === "/pin" || PUBLIC_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isAuthenticated = request.cookies.get(PIN_SESSION_COOKIE)?.value === PIN_SESSION_VALUE;

  if (isAuthenticated && pathname === "/pin") {
    return NextResponse.redirect(new URL("/", request.url));
  }

  if (isAuthenticated || isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const pinUrl = new URL("/pin", request.url);
  pinUrl.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(pinUrl);
}

export const config = {
  matcher: ["/((?!.*\\..*).*)"]
};
