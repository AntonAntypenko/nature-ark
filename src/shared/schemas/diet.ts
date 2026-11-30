import { z } from "zod";

export const dietFormSchema = z.object({
  animal_id: z.string().uuid(),
  inventory_item_id: z.string().uuid(),
  daily_norm_quantity: z.coerce.number().positive(),
  is_active: z.boolean().optional(),
  notes: z.string().nullable().optional(),
});

export type DietFormValues = z.infer<typeof dietFormSchema>;

export type DietNorm = Omit<DietFormValues, "is_active" | "notes"> & {
  id: string;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
  animals?: { name: string; species: string } | null;
  inventory_items?: { name: string; unit: string } | null;
};

export const feedSubstituteFormSchema = z
  .object({
    primary_item_id: z.string().uuid(),
    substitute_item_id: z.string().uuid(),
    conversion_ratio: z.coerce.number().positive(),
    notes: z.string().nullable().optional(),
  })
  .refine(data => data.primary_item_id !== data.substitute_item_id, {
    message: "Основний корм та замінник не можуть збігатися",
    path: ["substitute_item_id"],
  });

export type FeedSubstituteFormValues = z.infer<typeof feedSubstituteFormSchema>;

export type FeedSubstitute = Omit<FeedSubstituteFormValues, "notes"> & {
  id: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  primary_item?: {
    name: string;
    unit: string;
    market_avg_price?: number | null;
  } | null;
  substitute_item?: {
    name: string;
    unit: string;
    market_avg_price?: number | null;
  } | null;
};
