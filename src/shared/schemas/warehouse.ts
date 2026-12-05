import { z } from "zod";

export const storageZoneTypeSchema = z.enum([
  "dry",
  "refrigerated",
  "freezer",
  "ambient",
]);

const optionalText = z
  .string()
  .trim()
  .max(1000)
  .nullable()
  .optional()
  .transform(val => (val === "" ? null : (val ?? null)));

export const warehouseFormSchema = z
  .object({
    name: z.string().trim().min(1, "Вкажіть назву складу").max(150),
    zone_type: storageZoneTypeSchema,
    capacity_m3: z.coerce
      .number()
      .positive("Місткість має бути більшою за 0 м³"),
    temperature_min: z
      .number()
      .min(-50, "Мінімум -50°C")
      .max(50, "Максимум +50°C")
      .nullable()
      .optional(),
    temperature_max: z
      .number()
      .min(-50, "Мінімум -50°C")
      .max(50, "Максимум +50°C")
      .nullable()
      .optional(),
    monthly_operating_cost: z.coerce
      .number()
      .nonnegative("Витрати не можуть бути від'ємними"),
    notes: optionalText,
  })
  .refine(
    data =>
      data.temperature_min == null ||
      data.temperature_max == null ||
      data.temperature_max >= data.temperature_min,
    {
      message: "Максимальна температура не може бути нижчою за мінімальну",
      path: ["temperature_max"],
    }
  );

export type StorageZoneType = z.infer<typeof storageZoneTypeSchema>;
export type WarehouseFormValues = z.infer<typeof warehouseFormSchema>;

export type Warehouse = WarehouseFormValues & {
  id: string;
  created_at: string;
  updated_at: string;
};

export interface WarehouseStoredItem {
  id: string;
  name: string;
  unit: string;
  current_stock: number;
  density_kg_m3: number;
  shelf_life_days: number | null;
  volume_m3: number;
}

export interface WarehouseWithUsage extends Warehouse {
  usedVolumeM3: number;
  freeVolumeM3: number;
  occupancyPercent: number;
  itemsCount: number;
  items: WarehouseStoredItem[];
}
