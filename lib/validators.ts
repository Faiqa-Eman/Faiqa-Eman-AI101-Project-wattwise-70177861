import { z } from "zod";
import { DISCO_OPTIONS } from "./constants";

const discoCodes = DISCO_OPTIONS.map((d) => d.code) as [string, ...string[]];

export const tariffCategoryEnum = z.enum([
  "A-1a_protected",
  "A-1a_unprotected",
  "A-1b_tou",
]);

export const registerSchema = z.object({
  name: z
    .string({ required_error: "Full name is required." })
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(100, "Name must be 100 characters or fewer."),
  email: z
    .string({ required_error: "Email address is required." })
    .trim()
    .toLowerCase()
    .email("Please enter a valid email address.")
    .max(255, "Email is too long."),
  password: z
    .string({ required_error: "Password is required." })
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be 128 characters or fewer."),
  city: z.string().trim().min(2).max(80).optional().default("Lahore"),
  disco: z.enum(discoCodes).optional().default("LESCO"),
  tariffCategory: tariffCategoryEnum.optional().default("A-1a_unprotected"),
});

export const loginSchema = z.object({
  email: z
    .string({ required_error: "Email address is required." })
    .trim()
    .toLowerCase()
    .email("Please enter a valid email address."),
  password: z
    .string({ required_error: "Password is required." })
    .min(1, "Please enter your password.")
    .max(128, "Password is too long."),
});

export const householdProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(100, "Full name must be 100 characters or fewer."),
  city: z
    .string()
    .trim()
    .min(2, "Please select a city.")
    .max(80, "City name is too long."),
  disco: z.enum(discoCodes, {
    errorMap: () => ({ message: "Please select a valid DISCO provider." }),
  }),
  tariffCategory: tariffCategoryEnum,
  connectionPhase: z.enum(["single", "three"]),
  sanctionedLoadKw: z.coerce
    .number()
    .min(1, "Sanctioned load must be at least 1 kW.")
    .max(100, "Sanctioned load cannot exceed 100 kW."),
  propertySizeLabel: z
    .string()
    .trim()
    .min(2, "Please choose a property size.")
    .max(40),
  roofAreaSqFt: z.coerce
    .number()
    .int("Roof area must be a whole number.")
    .min(50, "Usable roof area must be at least 50 sq. ft.")
    .max(20000, "Usable roof area cannot exceed 20,000 sq. ft."),
  occupants: z.coerce
    .number()
    .int()
    .min(1, "Household must have at least 1 occupant.")
    .max(50, "Occupants cannot exceed 50."),
  acCount: z.coerce
    .number()
    .int()
    .min(0, "AC count cannot be negative.")
    .max(30, "AC count cannot exceed 30."),
  highUsageAlertKwh: z.coerce
    .number()
    .int()
    .min(50, "High-usage alert must be at least 50 units (kWh).")
    .max(10000, "High-usage alert cannot exceed 10,000 units (kWh)."),
  preferredLanguage: z.enum(["en", "ur"]),
});

export const manualBillSchema = z.object({
  billingMonth: z
    .string({ required_error: "Billing month is required." })
    .trim()
    .regex(
      /^(201[5-9]|202\d|203[0-5])-(0[1-9]|1[0-2])$/,
      "Billing month must be a valid YYYY-MM between 2015 and 2035."
    ),
  unitsConsumed: z.coerce
    .number({ invalid_type_error: "Units consumed must be a valid number." })
    .int("Units consumed must be a whole number of kWh units.")
    .min(0, "Units consumed cannot be negative.")
    .max(50000, "Units consumed cannot exceed 50,000 kWh."),
  totalAmountPkr: z.coerce
    .number({ invalid_type_error: "Total bill amount must be a valid number." })
    .min(0, "Total bill amount cannot be negative.")
    .max(10000000, "Total bill amount cannot exceed Rs. 10,000,000."),
  dueDate: z
    .string({ required_error: "Due date is required." })
    .trim()
    .regex(
      /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/,
      "Please select a valid due date (YYYY-MM-DD)."
    )
    .refine((val) => !Number.isNaN(Date.parse(`${val}T00:00:00Z`)), {
      message: "Please enter a real calendar due date.",
    }),
  notes: z.preprocess(
    (val) => (typeof val === "string" ? val.trim() : ""),
    z
      .string()
      .max(500, "Optional notes must be 500 characters or fewer.")
      .default("")
  ),
});

export type ManualBillInput = z.infer<typeof manualBillSchema>;

// ============================================================================
// Phase 3 — Gemini Vision Bill OCR Structured JSON Output Schema
// ============================================================================

const confidenceScoreSchema = z.number().min(0).max(1);

export const billOcrOutputSchema = z.object({
  isElectricityBill: z.boolean(),
  imageQuality: z.enum(["clear", "acceptable", "blurry", "unreadable"]),
  documentSummary: z.string().trim().min(1).max(400),
  discoDetected: z.string().trim().max(60).nullable().optional().default(null),
  overallConfidence: confidenceScoreSchema,
  warnings: z.array(z.string().trim().max(260)).max(10).optional().default([]),
  fields: z.object({
    billingMonth: z.object({
      value: z
        .string()
        .trim()
        .regex(/^(201[5-9]|202\d|203[0-5])-(0[1-9]|1[0-2])$/)
        .nullable(),
      rawText: z.string().trim().max(120).nullable().optional().default(null),
      confidence: confidenceScoreSchema,
    }),
    unitsConsumed: z.object({
      value: z.number().int().min(0).max(100000).nullable(),
      rawText: z.string().trim().max(120).nullable().optional().default(null),
      confidence: confidenceScoreSchema,
    }),
    totalAmountPkr: z.object({
      value: z.number().min(0).max(50000000).nullable(),
      rawText: z.string().trim().max(120).nullable().optional().default(null),
      confidence: confidenceScoreSchema,
    }),
    dueDate: z.object({
      value: z
        .string()
        .trim()
        .regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)
        .nullable(),
      rawText: z.string().trim().max(120).nullable().optional().default(null),
      confidence: confidenceScoreSchema,
    }),
    tariffCategory: z.object({
      value: z.string().trim().max(120).nullable(),
      mappedCode: tariffCategoryEnum.nullable().optional().default(null),
      confidence: confidenceScoreSchema,
    }),
    previousReading: z.object({
      value: z.number().int().min(0).max(99999999).nullable(),
      rawText: z.string().trim().max(120).nullable().optional().default(null),
      confidence: confidenceScoreSchema,
    }),
    currentReading: z.object({
      value: z.number().int().min(0).max(99999999).nullable(),
      rawText: z.string().trim().max(120).nullable().optional().default(null),
      confidence: confidenceScoreSchema,
    }),
  }),
});

export type BillOcrOutput = z.infer<typeof billOcrOutputSchema>;

const optionalMeterReadingSchema = z.preprocess(
  (val) =>
    val === "" || val === null || val === undefined ? null : Number(val),
  z
    .number({ invalid_type_error: "Meter reading must be a whole number." })
    .int("Meter reading must be a whole number.")
    .min(0, "Meter reading cannot be negative.")
    .max(99999999, "Meter reading is too large.")
    .nullable()
);

export const confirmBillExtractionSchema = manualBillSchema.extend({
  extractionId: z
    .string({ required_error: "Extraction reference ID is required." })
    .trim()
    .min(8, "Invalid extraction reference ID."),
  tariffCategory: tariffCategoryEnum.optional(),
  tariffText: z
    .preprocess(
      (val) => (typeof val === "string" ? val.trim() || null : null),
      z.string().max(120).nullable()
    )
    .optional(),
  previousReading: optionalMeterReadingSchema.optional().default(null),
  currentReading: optionalMeterReadingSchema.optional().default(null),
  overwriteExisting: z.boolean().optional().default(false),
  wasCorrect: z.boolean().optional(),
});

export type ConfirmBillExtractionInput = z.infer<
  typeof confirmBillExtractionSchema
>;

export const extractionFeedbackSchema = z.object({
  wasCorrect: z.boolean({
    required_error: "Please indicate whether the extraction was correct.",
  }),
  comment: z.preprocess(
    (val) => (typeof val === "string" ? val.trim() : ""),
    z.string().max(300, "Feedback note must be 300 characters or fewer.").default("")
  ),
});

// ============================================================================
// Phase 4 — Tariff Engine & Consumption Forecast Validation Schemas
// ============================================================================

export const tariffSlabSchema = z.object({
  fromUnits: z.number().int().min(0),
  toUnits: z.number().int().positive().nullable(),
  ratePerKwh: z.number().min(0),
});

export const tariffSlabsArraySchema = z.array(tariffSlabSchema).min(1);

export const tariffCalculateSchema = z.object({
  units: z.coerce
    .number({ invalid_type_error: "Units must be a valid number." })
    .min(0, "Units cannot be negative.")
    .max(50000, "Units cannot exceed 50,000 kWh."),
  tariffId: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .optional(),
  disco: z.enum(discoCodes).optional(),
  consumerCategory: tariffCategoryEnum.optional(),
});

export type TariffCalculateInput = z.infer<typeof tariffCalculateSchema>;

export const tariffsQuerySchema = z.object({
  disco: z.enum(discoCodes).optional(),
  consumerCategory: tariffCategoryEnum.optional(),
});

export const predictQuerySchema = z.object({
  saveSnapshot: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

// ============================================================================
// Phase 5 & 6 — Solar Capacity Estimator & On-Grid vs Hybrid Comparison Schemas
// ============================================================================

export const solarEstimateInputSchema = z.object({
  monthlyUnitsKwh: z.coerce
    .number({ invalid_type_error: "Monthly units must be a valid number." })
    .min(1, "Average monthly units must be at least 1 kWh.")
    .max(50000, "Average monthly units cannot exceed 50,000 kWh."),
  performanceRatio: z.coerce
    .number({ invalid_type_error: "Performance ratio must be a valid number." })
    .min(0.5, "Performance ratio must be between 0.50 and 0.95.")
    .max(0.95, "Performance ratio must be between 0.50 and 0.95.")
    .optional()
    .default(0.75),
  roofAreaSqFt: z.coerce
    .number({ invalid_type_error: "Roof area must be a valid whole number." })
    .int("Roof area must be a whole number.")
    .min(50, "Roof area must be at least 50 sq. ft.")
    .max(20000, "Roof area cannot exceed 20,000 sq. ft.")
    .optional(),
  city: z.string().trim().min(2).max(80).optional(),
  saveEstimate: z.boolean().optional().default(true),
});

export type SolarEstimateInput = z.infer<typeof solarEstimateInputSchema>;

const optionalPositiveNumber = (min: number, max: number, label: string) =>
  z.preprocess(
    (val) =>
      val === "" || val === null || val === undefined ? undefined : Number(val),
    z
      .number({ invalid_type_error: `${label} must be a valid number.` })
      .min(min, `${label} must be at least ${min}.`)
      .max(max, `${label} cannot exceed ${max}.`)
      .optional()
  );

export const solarCompareInputSchema = z.object({
  monthlyUnitsKwh: z.coerce
    .number({ invalid_type_error: "Monthly units must be a valid number." })
    .min(1, "Monthly consumption must be at least 1 kWh.")
    .max(50000, "Monthly consumption cannot exceed 50,000 kWh."),
  performanceRatio: z.coerce
    .number()
    .min(0.5, "Performance ratio must be between 0.50 and 0.95.")
    .max(0.95, "Performance ratio must be between 0.50 and 0.95.")
    .optional()
    .default(0.75),
  systemKwOverride: optionalPositiveNumber(1, 100, "System capacity (kW)"),
  batteryKwhOverride: optionalPositiveNumber(2.5, 100, "Battery size (kWh)"),
  essentialLoadWatts: z.coerce
    .number({ invalid_type_error: "Essential load must be a valid number." })
    .int("Essential load must be a whole number of Watts.")
    .min(100, "Essential backup load must be at least 100 W.")
    .max(15000, "Essential backup load cannot exceed 15,000 W.")
    .optional()
    .default(800),
  city: z.string().trim().min(2).max(80).optional(),
  tariffId: z.string().trim().min(1).max(120).optional(),
  saveEstimate: z.boolean().optional().default(true),
});

export type SolarCompareInput = z.infer<typeof solarCompareInputSchema>;

// ============================================================================
// Phase 7 — Bilingual AI Energy Advisor & Feedback Validation Schemas
// ============================================================================

export const advisorSingleLanguageSchema = z.object({
  summary: z.string().trim().min(10).max(1500),
  tips: z.array(z.string().trim().min(4).max(500)).min(1).max(8),
  solarAdvice: z.string().trim().min(10).max(1500),
  warnings: z.array(z.string().trim().min(3).max(500)).max(8).default([]),
});

export type AdvisorSingleLanguageOutput = z.infer<
  typeof advisorSingleLanguageSchema
>;

export const advisorBilingualOutputSchema = z.object({
  en: advisorSingleLanguageSchema,
  ur: advisorSingleLanguageSchema,
});

export type AdvisorBilingualOutput = z.infer<
  typeof advisorBilingualOutputSchema
>;

export const advisorGenerateRequestSchema = z.object({
  language: z.enum(["en", "ur"]).optional().default("en"),
});

export const advisorFeedbackSchema = z.object({
  adviceId: z
    .string({ required_error: "Advisor report ID is required." })
    .trim()
    .min(6, "Invalid advisor report ID.")
    .max(120),
  wasHelpful: z.boolean({
    required_error: "Please indicate whether this advice was helpful.",
  }),
  language: z.enum(["en", "ur"]).optional().default("en"),
  comment: z.preprocess(
    (val) => (typeof val === "string" ? val.trim() : ""),
    z.string().max(300, "Feedback note must be 300 characters or fewer.").default("")
  ),
});

export type AdvisorFeedbackInput = z.infer<typeof advisorFeedbackSchema>;

export function formatZodError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Please check your input and try again.";
}
