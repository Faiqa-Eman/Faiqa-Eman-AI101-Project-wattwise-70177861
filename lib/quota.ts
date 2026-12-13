import crypto from "node:crypto";
import { and, count, eq, gte } from "drizzle-orm";
import { getDb } from "./db";
import { aiUsage } from "./db/schema";
import { DAILY_AI_REQUEST_LIMIT } from "./constants";

export interface DailyAiQuota {
  used: number;
  limit: number;
  remaining: number;
  resetsAt: string;
}

function getTodayUtcWindow(): { startOfDay: Date; nextMidnight: Date } {
  const now = new Date();
  const startOfDay = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
  );
  const nextMidnight = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);
  return { startOfDay, nextMidnight };
}

export async function getDailyAiQuota(userId: string): Promise<DailyAiQuota> {
  const db = await getDb();
  const { startOfDay, nextMidnight } = getTodayUtcWindow();

  const rows = await db
    .select({ value: count() })
    .from(aiUsage)
    .where(and(eq(aiUsage.userId, userId), gte(aiUsage.createdAt, startOfDay)));

  const used = Number(rows[0]?.value ?? 0);
  const remaining = Math.max(0, DAILY_AI_REQUEST_LIMIT - used);

  return {
    used,
    limit: DAILY_AI_REQUEST_LIMIT,
    remaining,
    resetsAt: nextMidnight.toISOString(),
  };
}

export async function recordAiUsage(
  userId: string,
  feature: "bill_ocr" | "advisor",
  status: "success" | "failed" = "success"
): Promise<DailyAiQuota> {
  const db = await getDb();
  await db.insert(aiUsage).values({
    id: crypto.randomUUID(),
    userId,
    feature,
    status,
    createdAt: new Date(),
  });
  return getDailyAiQuota(userId);
}
