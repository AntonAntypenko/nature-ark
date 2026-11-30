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

export const inventoryFormSchema = z.object({
  name: z.string().min(1),
  category: inventoryCategorySchema,
  unit: inventoryUnitSchema,
  target_stock: z.coerce.number().nonnegative(),
  current_stock: z.coerce.number().nonnegative(),
  cpv_code: z.string().trim().max(20).nullable().optional(),
  prozorro_keywords: z.array(z.string().trim().min(1)).optional(),
});

export type InventoryCategory = z.infer<typeof inventoryCategorySchema>;
export type InventoryUnit = z.infer<typeof inventoryUnitSchema>;
export type InventoryFormValues = z.infer<typeof inventoryFormSchema>;

export type InventoryItem = Omit<
  InventoryFormValues,
  "cpv_code" | "prozorro_keywords"
> & {
  id: string;
  cpv_code: string | null;
  prozorro_keywords: string[];
  market_avg_price: number | null;
  market_min_price: number | null;
  market_price_updated_at: string | null;
  created_at: string;
  updated_at: string;
};
