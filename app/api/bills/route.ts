import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, count, desc, eq } from "drizzle-orm";
import { getCurrentAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { bills } from "@/lib/db/schema";
import { manualBillSchema, formatZodError } from "@/lib/validators";
import { formatBillingMonth } from "@/lib/format";

export async function GET(req: Request) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to view your bills." },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const rawPage = Number(searchParams.get("page") ?? "1");
    const rawLimit = Number(searchParams.get("limit") ?? "5");

    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
    const limit =
      Number.isFinite(rawLimit) && rawLimit >= 1
        ? Math.min(50, Math.floor(rawLimit))
        : 5;

    const db = await getDb();

    const totalRows = await db
      .select({ value: count() })
      .from(bills)
      .where(eq(bills.userId, auth.user.id));

    const totalCount = Number(totalRows[0]?.value ?? 0);
    const totalPages = Math.max(1, Math.ceil(totalCount / limit));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * limit;

    const userBills = await db
      .select()
      .from(bills)
      .where(eq(bills.userId, auth.user.id))
      .orderBy(desc(bills.billingMonth), desc(bills.createdAt))
      .limit(limit)
      .offset(offset);

    return NextResponse.json(
      {
        bills: userBills,
        pagination: {
          page: safePage,
          limit,
          totalCount,
          totalPages,
          hasNextPage: safePage < totalPages,
          hasPrevPage: safePage > 1,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[GET /api/bills] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to load bill history right now. Please try again." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to save a bill." },
        { status: 401 }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const parsed = manualBillSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const db = await getDb();

    const duplicate = await db
      .select({ id: bills.id })
      .from(bills)
      .where(
        and(
          eq(bills.userId, auth.user.id),
          eq(bills.billingMonth, data.billingMonth)
        )
      )
      .limit(1);

    if (duplicate.length > 0) {
      return NextResponse.json(
        {
          error: `A bill for ${formatBillingMonth(
            data.billingMonth
          )} already exists. You can edit or delete it in Bill History.`,
        },
        { status: 409 }
      );
    }

    const now = new Date();
    const newBill = {
      id: crypto.randomUUID(),
      userId: auth.user.id,
      billingMonth: data.billingMonth,
      unitsConsumed: data.unitsConsumed,
      totalAmountPkr: Math.round(data.totalAmountPkr * 100) / 100,
      dueDate: data.dueDate,
      notes: data.notes ?? "",
      disco: auth.profile.disco,
      tariffCategory: auth.profile.tariffCategory,
      source: "manual",
      verificationStatus: "verified",
      ocrConfidence: null,
      fileUrl: null,
      createdAt: now,
      updatedAt: now,
    };

    await db.insert(bills).values(newBill);

    return NextResponse.json({ bill: newBill }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/bills] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to save your bill right now. Please try again." },
      { status: 500 }
    );
  }
}
