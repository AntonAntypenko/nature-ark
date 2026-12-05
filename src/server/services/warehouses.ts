import { createClient } from "@/lib/supabase/server";
import type {
  Warehouse,
  WarehouseStoredItem,
  WarehouseWithUsage,
} from "@/shared/schemas/warehouse";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function round(val: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

type RawWarehouseRow = Warehouse & {
  inventory_items?: Array<{
    id: string;
    name: string;
    unit: string;
    current_stock: number;
    density_kg_m3: number | null;
    shelf_life_days: number | null;
  }>;
};

function mapWarehouseUsage(row: RawWarehouseRow): WarehouseWithUsage {
  const capacity = Number(row.capacity_m3);

  const items: WarehouseStoredItem[] = (row.inventory_items ?? [])
    .map(item => {
      const stock = Number(item.current_stock);
      const density =
        Number(item.density_kg_m3) > 0 ? Number(item.density_kg_m3) : 500;
      const volume = stock > 0 ? round(stock / density, 3) : 0;

      return {
        id: item.id,
        name: item.name,
        unit: item.unit,
        current_stock: stock,
        density_kg_m3: density,
        shelf_life_days: item.shelf_life_days,
        volume_m3: volume,
      };
    })
    .sort((a, b) => b.volume_m3 - a.volume_m3);

  const usedVolumeM3 = round(
    items.reduce((sum, item) => sum + item.volume_m3, 0),
    2
  );
  const freeVolumeM3 = round(Math.max(capacity - usedVolumeM3, 0), 2);
  const occupancyPercent =
    capacity > 0 ? round((usedVolumeM3 / capacity) * 100, 1) : 0;

  const { inventory_items: _ignored, ...warehouse } = row;

  return {
    ...warehouse,
    capacity_m3: capacity,
    temperature_min:
      warehouse.temperature_min !== null &&
      warehouse.temperature_min !== undefined
        ? Number(warehouse.temperature_min)
        : null,
    temperature_max:
      warehouse.temperature_max !== null &&
      warehouse.temperature_max !== undefined
        ? Number(warehouse.temperature_max)
        : null,
    monthly_operating_cost: Number(warehouse.monthly_operating_cost),
    usedVolumeM3,
    freeVolumeM3,
    occupancyPercent,
    itemsCount: items.length,
    items,
  };
}

export async function getWarehouses(): Promise<Warehouse[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("warehouses")
    .select("*")
    .order("name", { ascending: true });

  if (error) {
    throw new Error(`Помилка завантаження складів: ${error.message}`);
  }

  return (data ?? []) as Warehouse[];
}

export async function getWarehousesWithUsage(): Promise<WarehouseWithUsage[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("warehouses")
    .select(
      "*, inventory_items(id, name, unit, current_stock, density_kg_m3, shelf_life_days)"
    )
    .order("name", { ascending: true });

  if (error) {
    throw new Error(`Помилка завантаження складів: ${error.message}`);
  }

  return ((data ?? []) as unknown as RawWarehouseRow[]).map(mapWarehouseUsage);
}

export async function getWarehouseById(
  id: string
): Promise<WarehouseWithUsage | null> {
  if (!UUID_REGEX.test(id)) {
    return null;
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("warehouses")
    .select(
      "*, inventory_items(id, name, unit, current_stock, density_kg_m3, shelf_life_days)"
    )
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw new Error(`Помилка завантаження складу: ${error.message}`);
  }

  if (!data) {
    return null;
  }

  return mapWarehouseUsage(data as unknown as RawWarehouseRow);
}
