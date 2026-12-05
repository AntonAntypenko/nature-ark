import { createClient } from "@/lib/supabase/server";
import type { Animal, FeedingStatus, InventoryItem } from "@/shared/schemas";

export interface AnimalDietItemDetail {
  id: string;
  daily_norm_quantity: number;
  notes: string | null;
  inventory_item: InventoryItem;
  dailyMarketCost: number | null;
  dailyDmiKg: number | null;
}

export interface AnimalFeedingLogItem {
  id: string;
  quantity: number;
  status: FeedingStatus;
  fed_at: string;
  notes: string | null;
  inventory_items: {
    name: string;
    unit: string;
  } | null;
}

export interface AnimalProfile {
  animal: Animal;
  dietItems: AnimalDietItemDetail[];
  recentFeedings: AnimalFeedingLogItem[];
  dietSummary: {
    totalItemsCount: number;
    pricedItemsCount: number;
    dailyMarketCost: number;
    monthlyMarketCost: number;
    dailyPhysicalKg: number;
    dailyDmiKg: number;
    dmiPercentOfBodyWeight: number | null;
  };
}

function round(val: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

export async function getAnimals(): Promise<Animal[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("animals")
    .select("*, enclosures(name)")
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return data as Animal[];
}

export async function getAnimalProfile(
  id: string
): Promise<AnimalProfile | null> {
  const supabase = await createClient();

  const { data: animal, error: animalError } = await supabase
    .from("animals")
    .select("*, enclosures(name)")
    .eq("id", id)
    .maybeSingle();

  if (animalError) {
    throw new Error(animalError.message);
  }

  if (!animal) {
    return null;
  }

  const [dietRes, feedingsRes] = await Promise.all([
    supabase
      .from("diet_norms")
      .select("id, daily_norm_quantity, notes, inventory_items(*)")
      .eq("animal_id", id)
      .eq("is_active", true)
      .order("created_at", { ascending: true }),
    supabase
      .from("feeding_logs")
      .select(
        "id, quantity, status, fed_at, notes, inventory_items(name, unit)"
      )
      .eq("animal_id", id)
      .order("fed_at", { ascending: false })
      .limit(10),
  ]);

  if (dietRes.error) {
    throw new Error(dietRes.error.message);
  }

  if (feedingsRes.error) {
    throw new Error(feedingsRes.error.message);
  }

  const rawDietRows = (dietRes.data ?? []) as unknown as Array<{
    id: string;
    daily_norm_quantity: number;
    notes: string | null;
    inventory_items: InventoryItem | null;
  }>;

  let pricedItemsCount = 0;
  let dailyMarketCost = 0;
  let dailyPhysicalKg = 0;
  let dailyDmiKg = 0;

  const dietItems: AnimalDietItemDetail[] = [];

  for (const row of rawDietRows) {
    if (!row.inventory_items) continue;

    const qty = Number(row.daily_norm_quantity);
    const marketPrice =
      row.inventory_items.market_avg_price !== null
        ? Number(row.inventory_items.market_avg_price)
        : null;

    const itemDailyCost =
      marketPrice !== null && marketPrice > 0
        ? round(qty * marketPrice, 2)
        : null;

    if (itemDailyCost !== null) {
      pricedItemsCount++;
      dailyMarketCost += itemDailyCost;
    }

    const dmPercent = Number(row.inventory_items.dry_matter_percent ?? 85);
    const itemDmiKg =
      row.inventory_items.unit === "kg"
        ? round(qty * (dmPercent / 100), 3)
        : null;

    if (itemDmiKg !== null) {
      dailyPhysicalKg += qty;
      dailyDmiKg += itemDmiKg;
    }

    dietItems.push({
      id: row.id,
      daily_norm_quantity: qty,
      notes: row.notes,
      inventory_item: row.inventory_items,
      dailyMarketCost: itemDailyCost,
      dailyDmiKg: itemDmiKg,
    });
  }

  const weightKg = Number(animal.weight_kg);
  const roundedDmiKg = round(dailyDmiKg, 2);

  return {
    animal: animal as Animal,
    dietItems,
    recentFeedings: (feedingsRes.data ??
      []) as unknown as AnimalFeedingLogItem[],
    dietSummary: {
      totalItemsCount: dietItems.length,
      pricedItemsCount,
      dailyMarketCost: round(dailyMarketCost, 2),
      monthlyMarketCost: round(dailyMarketCost * 30, 2),
      dailyPhysicalKg: round(dailyPhysicalKg, 2),
      dailyDmiKg: roundedDmiKg,
      dmiPercentOfBodyWeight:
        weightKg > 0 && roundedDmiKg > 0
          ? round((roundedDmiKg / weightKg) * 100, 2)
          : null,
    },
  };
}
