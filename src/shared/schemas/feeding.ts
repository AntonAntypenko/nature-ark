import { z } from "zod";

export const feedingStatusSchema = z.enum(["fed", "partial", "skipped"]);

export const feedingLogFormSchema = z.object({
  animal_id: z.string().uuid(),
  inventory_item_id: z.string().uuid(),
  quantity: z.coerce.number().nonnegative(),
  status: feedingStatusSchema,
  fed_at: z.string().optional(),
  notes: z.string().nullable().optional(),
});

export type FeedingStatus = z.infer<typeof feedingStatusSchema>;
export type FeedingLogFormValues = z.infer<typeof feedingLogFormSchema>;

export type FeedingLog = Omit<FeedingLogFormValues, "fed_at" | "notes"> & {
  id: string;
  fed_at: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  animals?: { name: string; species: string } | null;
  inventory_items?: { name: string; unit: string } | null;
};
