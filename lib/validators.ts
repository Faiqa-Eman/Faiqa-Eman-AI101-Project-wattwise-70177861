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

export function formatZodError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Please check your input and try again.";
}
