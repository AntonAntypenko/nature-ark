import { z } from "zod";

export const inventoryCategorySchema = z.enum([
  "feed",
  "veterinary",
  "utilities",
  "logistics",
  "maintenance",
]);

export const inventoryUnitSchema = z.enum([
  "kg",
  "liter",
  "dose",
  "piece",
  "kwh",
]);

const optionalUuid = z
  .string()
  .uuid()
  .nullable()
  .optional()
  .or(z.literal(""))
  .transform(val => (val === "" ? null : val));

export const inventoryFormSchema = z.object({
  name: z.string().trim().min(1, "Вкажіть назву позиції"),
  category: inventoryCategorySchema,
  unit: inventoryUnitSchema,
  target_stock: z.coerce.number().nonnegative("Не може бути від'ємним"),
  current_stock: z.coerce.number().nonnegative("Не може бути від'ємним"),
  warehouse_id: optionalUuid,
  dry_matter_percent: z.coerce
    .number()
    .positive("Має бути більше 0%")
    .max(100, "Не може перевищувати 100%")
    .optional(),
  density_kg_m3: z.coerce
    .number()
    .positive("Щільність має бути більшою за 0")
    .optional(),
  shelf_life_days: z
    .number()
    .int("Вкажіть цілу кількість днів")
    .positive("Термін зберігання має бути більшим за 0")
    .nullable()
    .optional(),
  cpv_code: z.string().trim().max(20).nullable().optional(),
  prozorro_keywords: z.array(z.string().trim().min(1)).optional(),
});

export type InventoryCategory = z.infer<typeof inventoryCategorySchema>;
export type InventoryUnit = z.infer<typeof inventoryUnitSchema>;
export type InventoryFormValues = z.infer<typeof inventoryFormSchema>;

export type InventoryItem = Omit<
  InventoryFormValues,
  | "cpv_code"
  | "prozorro_keywords"
  | "warehouse_id"
  | "dry_matter_percent"
  | "density_kg_m3"
  | "shelf_life_days"
> & {
  id: string;
  warehouse_id: string | null;
  dry_matter_percent: number;
  density_kg_m3: number;
  shelf_life_days: number | null;
  cpv_code: string | null;
  prozorro_keywords: string[];
  market_avg_price: number | null;
  market_min_price: number | null;
  market_price_updated_at: string | null;
  created_at: string;
  updated_at: string;
  warehouses?: {
    id: string;
    name: string;
  } | null;
};
