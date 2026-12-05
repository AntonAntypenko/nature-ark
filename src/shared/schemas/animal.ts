import { z } from "zod";

export const animalStatusSchema = z.enum([
  "healthy",
  "sick",
  "quarantine",
  "recovery",
]);

export const dietCategorySchema = z.enum([
  "carnivore",
  "herbivore",
  "omnivore",
  "piscivore",
]);

export const animalGenderSchema = z.enum(["male", "female", "unknown"]);

const optionalUuid = z
  .string()
  .uuid()
  .nullable()
  .optional()
  .or(z.literal(""))
  .transform(val => (val === "" ? null : val));

const optionalText = z
  .string()
  .nullable()
  .optional()
  .transform(val => (val === "" ? null : val));

export const animalFormSchema = z.object({
  name: z.string().trim().min(1, "Вкажіть ім'я тварини"),
  species: z.string().trim().min(1, "Вкажіть вид тварини"),
  scientific_name: optionalText,
  inventory_number: z.string().trim().min(1, "Вкажіть інвентарний номер"),
  gender: animalGenderSchema.nullable().optional(),
  birth_date: optionalText,
  enclosure_id: optionalUuid,
  status: animalStatusSchema,
  weight_kg: z.coerce.number().positive("Вага має бути більшою за 0"),
  bcs_score: z
    .number()
    .int("Індекс BCS має бути цілим числом")
    .min(1, "Мінімум 1")
    .max(10, "Максимум 10")
    .nullable()
    .optional(),
  diet_type: dietCategorySchema,
  daily_food_norm_kg: z.coerce
    .number()
    .positive("Добова норма має бути більшою за 0"),
  estimated_daily_cost: z.coerce
    .number()
    .nonnegative("Вартість не може бути від'ємною"),
  is_winter_heating_required: z.boolean(),
  notes: optionalText,
});

export type AnimalStatus = z.infer<typeof animalStatusSchema>;
export type DietCategory = z.infer<typeof dietCategorySchema>;
export type AnimalGender = z.infer<typeof animalGenderSchema>;
export type AnimalFormValues = z.infer<typeof animalFormSchema>;

export const extractedCareGuidelinesSchema = z.object({
  summary: z
    .string()
    .describe("Short 2-3 sentence Ukrainian overview of the care guideline"),
  recommended_diet: z
    .array(z.string())
    .describe(
      "Recommended foods, portions, vitamins, or feeding rules in Ukrainian"
    ),
  forbidden_foods: z
    .array(z.string())
    .describe(
      "Forbidden, toxic, or restricted foods/ingredients in Ukrainian (empty array if none mentioned)"
    ),
  seasonal_and_fasting_notes: z
    .string()
    .describe(
      "Seasonal diet adjustments, fasting days, or temperature/heating requirements in Ukrainian"
    ),
  housing_and_health_notes: z
    .string()
    .describe(
      "Enclosure conditions, veterinary care, behavioral or health notes in Ukrainian"
    ),
});

export const animalCareGuidelinesSchema = extractedCareGuidelinesSchema.extend({
  source_file_name: z.string().nullable(),
  extracted_at: z.string(),
});

export type ExtractedCareGuidelines = z.infer<
  typeof extractedCareGuidelinesSchema
>;
export type AnimalCareGuidelines = z.infer<typeof animalCareGuidelinesSchema>;

export type Animal = AnimalFormValues & {
  id: string;
  created_at: string;
  updated_at: string;
  care_guidelines?: AnimalCareGuidelines | null;
  enclosures?: {
    name: string;
  } | null;
};
