import { z } from "zod";

export const aiAuditScopeSchema = z.enum(["global", "animal"]);

export const aiRecommendationPrioritySchema = z.enum([
  "critical",
  "high",
  "medium",
]);

export const aiRecommendationCategorySchema = z.enum([
  "procurement",
  "overpayment",
  "substitution",
  "nutrition",
  "operations",
]);

export const aiRecommendationStatusSchema = z.enum([
  "new",
  "accepted",
  "deferred",
  "dismissed",
  "resolved",
]);

export type ConstraintViolationCode =
  | "WAREHOUSE_CAPACITY_EXCEEDED"
  | "CUMULATIVE_WAREHOUSE_CAPACITY_EXCEEDED"
  | "SHELF_LIFE_EXCEEDED"
  | "UNAUTHORIZED_SUBSTITUTION"
  | "TRANSITION_BUFFER_TOO_SHORT"
  | "MISSING_BRIDGE_ORDER_WARNING"
  | "FORBIDDEN_FOOD_RECOMMENDED"
  | "UNREALISTIC_SAVINGS_ESTIMATE";

export interface ConstraintViolation {
  recommendationIndex: number;
  recommendationTitle: string;
  code: ConstraintViolationCode;
  severity: "hard" | "warning";
  message: string;
  suggestedFix: string;
}

export interface ValidationReport {
  passed: boolean;
  attempts: number;
  autoCorrected: boolean;
  checksPerformed: string[];
  initialViolations: ConstraintViolation[];
  remainingViolations: ConstraintViolation[];
  clampedAdjustments: string[];
  validatedAt: string;
}

export const aiGeneratedRecommendationSchema = z.object({
  priority: aiRecommendationPrioritySchema.describe(
    "Urgency level: critical (immediate action within 1-3 days), high (this week), medium (optimization)"
  ),
  category: aiRecommendationCategorySchema.describe(
    "Domain category of the recommendation"
  ),
  title: z
    .string()
    .describe("Short, clear Ukrainian headline (max 120 characters)"),
  explanation: z
    .string()
    .describe(
      "Concrete Ukrainian reasoning citing exact numbers, invoice numbers, animal names, or Prozorro prices from the provided context"
    ),
  action_step: z
    .string()
    .describe("Specific next step for the zoo manager in Ukrainian"),
  potential_impact_uah: z
    .number()
    .nullable()
    .describe(
      "Estimated financial savings or prevented overpayment in UAH if applicable, otherwise null"
    ),
  recommended_quantity: z
    .number()
    .nonnegative()
    .nullable()
    .describe(
      "For procurement recommendations: exact numeric quantity to order in the item's base unit (null if not applicable)"
    ),
  proposed_substitute_item_id: z
    .string()
    .nullable()
    .describe(
      "For substitution recommendations: exact UUID of the substitute inventory item from the provided list (null otherwise)"
    ),
  planned_transition_days: z
    .number()
    .int()
    .nonnegative()
    .nullable()
    .describe(
      "For substitution recommendations: proposed gradual adaptation period in days (null if not applicable)"
    ),
  animal_id: z
    .string()
    .nullable()
    .describe("Exact UUID of the related animal from the context, or null"),
  inventory_item_id: z
    .string()
    .nullable()
    .describe(
      "Exact UUID of the related inventory item from the context, or null"
    ),
  expense_id: z
    .string()
    .nullable()
    .describe(
      "Exact UUID of the related expense invoice from the context, or null"
    ),
});

export const aiGeneratedAuditSchema = z.object({
  executive_summary: z
    .string()
    .describe(
      "Concise 2-3 sentence summary of the current zoo procurement and operations state in Ukrainian"
    ),
  estimated_savings_uah: z
    .number()
    .nonnegative()
    .describe(
      "Total estimated savings in UAH from following all recommendations"
    ),
  recommendations: z
    .array(aiGeneratedRecommendationSchema)
    .min(1)
    .max(8)
    .describe("Prioritized list of actionable recommendations"),
});

export const updateRecommendationDecisionSchema = z.object({
  status: aiRecommendationStatusSchema,
  decision_note: z
    .string()
    .trim()
    .max(1000)
    .nullable()
    .optional()
    .transform(val => (val === "" ? null : (val ?? null))),
});

export type AiAuditScope = z.infer<typeof aiAuditScopeSchema>;
export type AiRecommendationPriority = z.infer<
  typeof aiRecommendationPrioritySchema
>;
export type AiRecommendationCategory = z.infer<
  typeof aiRecommendationCategorySchema
>;
export type AiRecommendationStatus = z.infer<
  typeof aiRecommendationStatusSchema
>;
export type AiGeneratedAudit = z.infer<typeof aiGeneratedAuditSchema>;
export type UpdateRecommendationDecisionValues = z.infer<
  typeof updateRecommendationDecisionSchema
>;

export type AiAuditRun = {
  id: string;
  scope: AiAuditScope;
  animal_id: string | null;
  model_used: string;
  executive_summary: string;
  estimated_savings_uah: number;
  recommendations_count: number;
  validation_report?: ValidationReport | null;
  created_at: string;
};

export type AiRecommendation = {
  id: string;
  run_id: string;
  priority: AiRecommendationPriority;
  category: AiRecommendationCategory;
  status: AiRecommendationStatus;
  title: string;
  explanation: string;
  action_step: string;
  potential_impact_uah: number | null;
  recommended_quantity?: number | null;
  planned_transition_days?: number | null;
  animal_id: string | null;
  inventory_item_id: string | null;
  expense_id: string | null;
  decision_note: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
  animals?: {
    id: string;
    name: string;
    inventory_number: string;
  } | null;
  inventory_items?: {
    id: string;
    name: string;
    unit: string;
  } | null;
  expenses?: {
    id: string;
    vendor: string;
    invoice_number: string | null;
  } | null;
};

export type AiAuditRunWithStats = AiAuditRun & {
  animals?: {
    id: string;
    name: string;
    inventory_number: string;
  } | null;
  stats: {
    total: number;
    newCount: number;
    acceptedCount: number;
    deferredCount: number;
    dismissedCount: number;
    resolvedCount: number;
    reviewedCount: number;
    criticalNewCount: number;
  };
};
