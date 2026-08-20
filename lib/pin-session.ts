import { NextRequest, NextResponse } from "next/server";

export const PIN_SESSION_COOKIE = "joy_queue_pin_session";
export const PIN_SESSION_VALUE = "verified";
const PIN_SESSION_MAX_AGE = 60 * 60 * 12;

export function verifyPin(pin: unknown) {
  return String(pin || "").trim() === (process.env.QUEUE_ADMIN_PIN || "123456");
}

export function hasPinSession(request: NextRequest) {
  return request.cookies.get(PIN_SESSION_COOKIE)?.value === PIN_SESSION_VALUE;
}

export function withPinSession<T>(payload: T, init?: ResponseInit) {
  const response = NextResponse.json(payload, init);
  response.cookies.set(PIN_SESSION_COOKIE, PIN_SESSION_VALUE, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: PIN_SESSION_MAX_AGE
  });
  return response;
}

export function clearPinSession<T>(payload: T, init?: ResponseInit) {
  const response = NextResponse.json(payload, init);
  response.cookies.set(PIN_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0
  });
  return response;
}
