import { NextResponse } from "next/server";
import { getCurrentAuth } from "@/lib/auth";
import { getDailyAiQuota } from "@/lib/quota";

export async function GET() {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to view your AI request quota." },
        { status: 401 }
      );
    }

    const quota = await getDailyAiQuota(auth.user.id);
    return NextResponse.json({ quota }, { status: 200 });
  } catch (error) {
    console.error("[GET /api/ai/quota] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to load AI quota status right now." },
      { status: 500 }
    );
  }
}
