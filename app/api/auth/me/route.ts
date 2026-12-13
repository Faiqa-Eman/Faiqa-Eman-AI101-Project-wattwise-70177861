import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";

export async function GET() {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to continue." },
        { status: 401 }
      );
    }
    return NextResponse.json(auth, { status: 200 });
  } catch (error) {
    console.error("[GET /api/auth/me] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to verify session." },
      { status: 500 }
    );
  }
}
