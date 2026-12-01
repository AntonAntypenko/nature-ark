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

export type Animal = AnimalFormValues & {
  id: string;
  created_at: string;
  updated_at: string;
  enclosures?: {
    name: string;
  } | null;
};
