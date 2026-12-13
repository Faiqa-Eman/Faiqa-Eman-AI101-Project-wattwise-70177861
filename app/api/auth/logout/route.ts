import { NextResponse } from "next/server";
import { buildSessionCookieOptions } from "@/lib/session";

export async function POST() {
  const response = NextResponse.json({ ok: true }, { status: 200 });
  response.cookies.set({
    ...buildSessionCookieOptions(0),
    value: "",
  });
  return response;
}
