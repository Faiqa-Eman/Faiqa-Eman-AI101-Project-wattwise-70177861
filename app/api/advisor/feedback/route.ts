import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getCurrentAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { advisorReports, feedback } from "@/lib/db/schema";
import { advisorFeedbackSchema, formatZodError } from "@/lib/validators";

export async function POST(req: Request) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to submit advisor feedback." },
        { status: 401 }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request payload." },
        { status: 400 }
      );
    }

    const validated = advisorFeedbackSchema.safeParse(body);
    if (!validated.success) {
      return NextResponse.json(
        { error: formatZodError(validated.error) },
        { status: 400 }
      );
    }

    const { adviceId, wasHelpful, language, comment } = validated.data;
    const db = await getDb();

    // Per-user data isolation: ensure adviceId belongs to the authenticated user
    const reportRows = await db
      .select({ id: advisorReports.id })
      .from(advisorReports)
      .where(
        and(
          eq(advisorReports.id, adviceId),
          eq(advisorReports.userId, auth.user.id)
        )
      )
      .limit(1);

    if (reportRows.length === 0) {
      return NextResponse.json(
        { error: "Advisor report not found for your account." },
        { status: 404 }
      );
    }

    const existing = await db
      .select()
      .from(feedback)
      .where(
        and(
          eq(feedback.userId, auth.user.id),
          eq(feedback.referenceId, adviceId)
        )
      )
      .limit(1);

    if (existing[0]) {
      await db
        .update(feedback)
        .set({
          wasHelpful,
          language,
          comment,
          createdAt: new Date(),
        })
        .where(eq(feedback.id, existing[0].id));

      return NextResponse.json(
        {
          ok: true,
          feedbackId: existing[0].id,
          wasHelpful,
        },
        { status: 200 }
      );
    }

    const feedbackId = crypto.randomUUID();
    await db.insert(feedback).values({
      id: feedbackId,
      userId: auth.user.id,
      feature: "advisor",
      referenceId: adviceId,
      language,
      wasHelpful,
      comment,
      createdAt: new Date(),
    });

    return NextResponse.json(
      {
        ok: true,
        feedbackId,
        wasHelpful,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[POST /api/advisor/feedback] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to save feedback right now." },
      { status: 500 }
    );
  }
}
