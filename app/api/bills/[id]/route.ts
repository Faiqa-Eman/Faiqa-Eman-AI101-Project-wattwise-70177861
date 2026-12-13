import { NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { getCurrentAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { bills } from "@/lib/db/schema";
import { manualBillSchema, formatZodError } from "@/lib/validators";
import { formatBillingMonth } from "@/lib/format";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_req: Request, context: RouteContext) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to view this bill." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const db = await getDb();

    const found = await db
      .select()
      .from(bills)
      .where(and(eq(bills.id, id), eq(bills.userId, auth.user.id)))
      .limit(1);

    if (!found[0]) {
      return NextResponse.json({ error: "Bill not found." }, { status: 404 });
    }

    return NextResponse.json({ bill: found[0] }, { status: 200 });
  } catch (error) {
    console.error("[GET /api/bills/[id]] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to load bill details." },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request, context: RouteContext) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to edit this bill." },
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

    const parsed = manualBillSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const db = await getDb();

    // Strict ownership check: User A can never edit User B's bill
    const existing = await db
      .select()
      .from(bills)
      .where(and(eq(bills.id, id), eq(bills.userId, auth.user.id)))
      .limit(1);

    if (!existing[0]) {
      return NextResponse.json({ error: "Bill not found." }, { status: 404 });
    }

    // Prevent colliding with another bill of the same user for that month
    const conflict = await db
      .select({ id: bills.id })
      .from(bills)
      .where(
        and(
          eq(bills.userId, auth.user.id),
          eq(bills.billingMonth, data.billingMonth),
          ne(bills.id, id)
        )
      )
      .limit(1);

    if (conflict.length > 0) {
      return NextResponse.json(
        {
          error: `You already have another bill recorded for ${formatBillingMonth(
            data.billingMonth
          )}.`,
        },
        { status: 409 }
      );
    }

    const now = new Date();
    await db
      .update(bills)
      .set({
        billingMonth: data.billingMonth,
        unitsConsumed: data.unitsConsumed,
        totalAmountPkr: Math.round(data.totalAmountPkr * 100) / 100,
        dueDate: data.dueDate,
        notes: data.notes ?? "",
        updatedAt: now,
      })
      .where(and(eq(bills.id, id), eq(bills.userId, auth.user.id)));

    const updatedRows = await db
      .select()
      .from(bills)
      .where(and(eq(bills.id, id), eq(bills.userId, auth.user.id)))
      .limit(1);

    return NextResponse.json({ bill: updatedRows[0] }, { status: 200 });
  } catch (error) {
    console.error("[PUT /api/bills/[id]] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to update bill right now. Please try again." },
      { status: 500 }
    );
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const auth = await getCurrentAuth();
    if (!auth) {
      return NextResponse.json(
        { error: "Please log in to delete this bill." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const db = await getDb();

    const existing = await db
      .select({ id: bills.id })
      .from(bills)
      .where(and(eq(bills.id, id), eq(bills.userId, auth.user.id)))
      .limit(1);

    if (!existing[0]) {
      return NextResponse.json({ error: "Bill not found." }, { status: 404 });
    }

    await db
      .delete(bills)
      .where(and(eq(bills.id, id), eq(bills.userId, auth.user.id)));

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error("[DELETE /api/bills/[id]] Unexpected error:", error);
    return NextResponse.json(
      { error: "Unable to delete bill right now. Please try again." },
      { status: 500 }
    );
  }
}
