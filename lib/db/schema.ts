import {
  pgTable,
  text,
  varchar,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    name: varchar("name", { length: 120 }).notNull(),
    email: varchar("email", { length: 255 }).notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    role: varchar("role", { length: 20 }).notNull().default("user"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("users_email_idx").on(table.email)]
);

export const householdProfiles = pgTable(
  "household_profiles",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    city: varchar("city", { length: 80 }).notNull().default("Lahore"),
    disco: varchar("disco", { length: 40 }).notNull().default("LESCO"),
    tariffCategory: varchar("tariff_category", { length: 80 })
      .notNull()
      .default("A-1a_unprotected"),
    connectionPhase: varchar("connection_phase", { length: 20 })
      .notNull()
      .default("single"),
    sanctionedLoadKw: doublePrecision("sanctioned_load_kw")
      .notNull()
      .default(5),
    propertySizeLabel: varchar("property_size_label", { length: 40 })
      .notNull()
      .default("5 Marla"),
    roofAreaSqFt: integer("roof_area_sq_ft").notNull().default(550),
    occupants: integer("occupants").notNull().default(5),
    acCount: integer("ac_count").notNull().default(1),
    highUsageAlertKwh: integer("high_usage_alert_kwh").notNull().default(300),
    preferredLanguage: varchar("preferred_language", { length: 10 })
      .notNull()
      .default("en"),
    onboardingCompleted: boolean("onboarding_completed")
      .notNull()
      .default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("household_profiles_user_idx").on(table.userId)]
);

export const bills = pgTable(
  "bills",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    billingMonth: varchar("billing_month", { length: 7 }).notNull(), // YYYY-MM
    unitsConsumed: integer("units_consumed").notNull(),
    totalAmountPkr: doublePrecision("total_amount_pkr").notNull(),
    dueDate: varchar("due_date", { length: 10 }).notNull(), // YYYY-MM-DD
    notes: text("notes").notNull().default(""),
    disco: varchar("disco", { length: 40 }).notNull().default("LESCO"),
    tariffCategory: varchar("tariff_category", { length: 80 })
      .notNull()
      .default("A-1a_unprotected"),
    source: varchar("source", { length: 20 }).notNull().default("manual"),
    verificationStatus: varchar("verification_status", { length: 20 })
      .notNull()
      .default("verified"),
    ocrConfidence: doublePrecision("ocr_confidence"),
    fileUrl: text("file_url"),
    tariffText: varchar("tariff_text", { length: 120 }),
    previousReading: integer("previous_reading"),
    currentReading: integer("current_reading"),
    extractionId: text("extraction_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("bills_user_month_unique_idx").on(
      table.userId,
      table.billingMonth
    ),
    index("bills_user_created_idx").on(table.userId, table.createdAt),
  ]
);

/** One row per AI request that reached the model — used for the 20/day per-user limit. */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    feature: varchar("feature", { length: 40 }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("success"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("ai_usage_user_created_idx").on(table.userId, table.createdAt)]
);

/** Every AI bill extraction, its review outcome, and user feedback (OCR accuracy measurement). */
export const billExtractions = pgTable(
  "bill_extractions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 20 }).notNull(), // pending_review | confirmed | rejected | discarded
    rejectionReason: varchar("rejection_reason", { length: 40 }),
    fileName: varchar("file_name", { length: 160 }).notNull(),
    mimeType: varchar("mime_type", { length: 40 }).notNull(),
    fileSizeBytes: integer("file_size_bytes").notNull(),
    model: varchar("model", { length: 80 }).notNull(),
    promptVersion: varchar("prompt_version", { length: 40 }).notNull(),
    attempts: integer("attempts").notNull().default(1),
    isElectricityBill: boolean("is_electricity_bill").notNull(),
    imageQuality: varchar("image_quality", { length: 20 }).notNull(),
    overallConfidence: doublePrecision("overall_confidence").notNull(),
    extractedJson: text("extracted_json").notNull(),
    warningsJson: text("warnings_json").notNull().default("[]"),
    confirmedBillId: text("confirmed_bill_id"),
    correctedFieldsJson: text("corrected_fields_json"),
    fieldsCorrectedCount: integer("fields_corrected_count"),
    userFeedback: varchar("user_feedback", { length: 20 }), // correct | incorrect
    feedbackComment: text("feedback_comment"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    feedbackAt: timestamp("feedback_at", { withTimezone: true }),
  },
  (table) => [
    index("bill_extractions_user_created_idx").on(table.userId, table.createdAt),
  ]
);

export const appMeta = pgTable("app_meta", {
  key: varchar("key", { length: 100 }).primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type UserRecord = typeof users.$inferSelect;
export type NewUserRecord = typeof users.$inferInsert;
export type HouseholdProfileRecord = typeof householdProfiles.$inferSelect;
export type NewHouseholdProfileRecord = typeof householdProfiles.$inferInsert;
export type BillRecord = typeof bills.$inferSelect;
export type NewBillRecord = typeof bills.$inferInsert;
export type BillExtractionRecord = typeof billExtractions.$inferSelect;
