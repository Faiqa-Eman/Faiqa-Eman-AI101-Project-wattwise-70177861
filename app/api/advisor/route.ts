import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { getCurrentAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { advisorReports, feedback } from "@/lib/db/schema";
import { getDailyAiQuota, recordAiUsage } from "@/lib/quota";
import { collectVerifiedAdvisorContext } from "@/lib/advisor-context";
import { AiServiceError, generateBilingualEnergyAdvice } from "@/lib/ai";
import {
  advisorGenerateRequestSchema,
  advisorSingleLanguageSchema,
  formatZodError,
} from "@/lib/validators";

export const maxDuration = 60;

export async function GET() {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to access the AI Energy Advisor." },
        { status: 401 }
      );
    }

    const db = await getDb();

    const [quota, verifiedContext, savedReports] = await Promise.all([
      getDailyAiQuota(auth.user.id),
      collectVerifiedAdvisorContext(db, auth.user.id, auth.profile),
      db
        .select()
        .from(advisorReports)
        .where(eq(advisorReports.userId, auth.user.id))
        .orderBy(desc(advisorReports.createdAt))
        .limit(1),
    ]);

    const latestReport = savedReports[0] ?? null;
    let latestAdvice: {
      adviceId: string;
      modelUsed: string;
      createdAt: string;
      bilingual: {
        en: {
          summary: string;
          tips: string[];
          solarAdvice: string;
          warnings: string[];
        };
        ur: {
          summary: string;
          tips: string[];
          solarAdvice: string;
          warnings: string[];
        };
      };
      existingFeedback: { wasHelpful: boolean; comment: string } | null;
    } | null = null;

    if (latestReport) {
      try {
        const enParsed = advisorSingleLanguageSchema.parse(
          JSON.parse(latestReport.adviceEnJson)
        );
        const urParsed = advisorSingleLanguageSchema.parse(
          JSON.parse(latestReport.adviceUrJson)
        );

        const fbRows = await db
          .select()
          .from(feedback)
          .where(
            and(
              eq(feedback.userId, auth.user.id),
              eq(feedback.referenceId, latestReport.id)
            )
          )
          .orderBy(desc(feedback.createdAt))
          .limit(1);

        latestAdvice = {
          adviceId: latestReport.id,
          modelUsed: latestReport.model,
          createdAt: latestReport.createdAt.toISOString(),
          bilingual: {
            en: enParsed,
            ur: urParsed,
          },
          existingFeedback: fbRows[0]
            ? {
                wasHelpful: fbRows[0].wasHelpful,
                comment: fbRows[0].comment,
              }
            : null,
        };
      } catch (err) {
        console.warn("[GET /api/advisor] Stored report parse warning:", err);
      }
    }

    return NextResponse.json(
      {
        preferredLanguage:
          auth.profile.preferredLanguage === "ur" ? "ur" : "en",
        quota,
        verifiedContext,
        latestAdvice,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[GET /api/advisor] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to load AI Energy Advisor context right now." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to generate AI Energy Advice." },
        { status: 401 }
      );
    }

    let rawBody: unknown = {};
    try {
      rawBody = await req.json();
    } catch {
      rawBody = {};
    }

    const validated = advisorGenerateRequestSchema.safeParse(rawBody);
    if (!validated.success) {
      return NextResponse.json(
        { error: formatZodError(validated.error) },
        { status: 400 }
      );
    }

    // Enforce shared 20 AI requests/day limit per user
    const preQuota = await getDailyAiQuota(auth.user.id);
    if (preQuota.remaining <= 0) {
      return NextResponse.json(
        {
          code: "DAILY_LIMIT_REACHED",
          error:
            "Daily limit of 20 AI requests reached. Your quota resets at midnight UTC.",
          quota: preQuota,
        },
        { status: 429 }
      );
    }

    const db = await getDb();
    const verifiedContext = await collectVerifiedAdvisorContext(
      db,
      auth.user.id,
      auth.profile
    );

    let aiResult;
    try {
      aiResult = await generateBilingualEnergyAdvice({
        VERIFIED_BACKEND_NUMBERS: verifiedContext,
      });
    } catch (err) {
      const elapsedMs = Date.now() - startedAt;
      if (err instanceof AiServiceError) {
        console.error(
          `[POST /api/advisor] AI advice failed in ${elapsedMs}ms (code=${err.code}, status=${err.statusCode}): ${err.message}`
        );
        return NextResponse.json(
          {
            code: err.code,
            error: err.message,
            quota: preQuota,
          },
          { status: err.statusCode }
        );
      }
      throw err;
    }

    // Deduct 1 request from daily 20/day limit ONLY after successful generation
    const quota = await recordAiUsage(auth.user.id, "advisor", "success");

    const adviceId = crypto.randomUUID();
    const now = new Date();
    await db.insert(advisorReports).values({
      id: adviceId,
      userId: auth.user.id,
      model: aiResult.modelUsed,
      promptVersion: aiResult.promptVersion,
      verifiedContextJson: JSON.stringify(verifiedContext),
      adviceEnJson: JSON.stringify(aiResult.advice.en),
      adviceUrJson: JSON.stringify(aiResult.advice.ur),
      createdAt: now,
    });

    const activeLang = validated.data.language;
    console.info(
      `[POST /api/advisor] Generated bilingual advice in ${
        Date.now() - startedAt
      }ms (model=${aiResult.modelUsed}, attempts=${aiResult.attempts})`
    );

    return NextResponse.json(
      {
        adviceId,
        modelUsed: aiResult.modelUsed,
        createdAt: now.toISOString(),
        language: activeLang,
        activeAdvice: aiResult.advice[activeLang],
        bilingual: aiResult.advice,
        verifiedContext,
        quota,
      },
      { status: 200 }
    );
  } catch (error) {
    const elapsedMs = Date.now() - startedAt;
    const safeMsg =
      error instanceof Error ? error.message : "Unexpected server exception";
    console.error(
      `[POST /api/advisor] Unexpected error after ${elapsedMs}ms: ${safeMsg}`
    );
    return NextResponse.json(
      {
        code: "SERVER_ERROR",
        error: `Unable to generate AI energy advice right now (${safeMsg}). Please retry.`,
      },
      { status: 500 }
    );
  }
}
