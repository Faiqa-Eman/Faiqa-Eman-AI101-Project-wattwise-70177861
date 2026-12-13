import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getCurrentAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { billExtractions } from "@/lib/db/schema";
import { extractionFeedbackSchema, formatZodError } from "@/lib/validators";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(req: Request, context: RouteContext) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to submit extraction feedback." },
        { status: 401 }
      );
    }

    const { id } = await context.params;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const parsed = extractionFeedbackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const db = await getDb();
    const existing = await db
      .select({ id: billExtractions.id })
      .from(billExtractions)
      .where(
        and(
          eq(billExtractions.id, id),
          eq(billExtractions.userId, auth.user.id)
        )
      )
      .limit(1);

    if (!existing[0]) {
      return NextResponse.json(
        { error: "Extraction record not found." },
        { status: 404 }
      );
    }

    const feedbackValue = parsed.data.wasCorrect ? "correct" : "incorrect";

    await db
      .update(billExtractions)
      .set({
        userFeedback: feedbackValue,
        feedbackComment: parsed.data.comment || null,
        feedbackAt: new Date(),
      })
      .where(
        and(
          eq(billExtractions.id, id),
          eq(billExtractions.userId, auth.user.id)
        )
      );

    return NextResponse.json(
      {
        ok: true,
        userFeedback: feedbackValue,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error(
      "[POST /api/bills/extractions/[id]/feedback] Unexpected error:",
      error
    );
    return NextResponse.json(
      { error: "Unable to save feedback right now." },
      { status: 500 }
    );
  }
}
