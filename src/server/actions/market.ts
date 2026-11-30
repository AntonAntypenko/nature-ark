"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  getInventoryMarketDetails,
  syncMarketPrices,
} from "@/server/services/market";
import type {
  InventoryMarketStats,
  MarketBenchmark,
  MarketSyncResult,
} from "@/shared/schemas";

type ActionResponse<T> =
  | { success: true; data: T }
  | { success: false; error: string };

export async function syncMarketPricesAction(options?: {
  force?: boolean;
}): Promise<ActionResponse<MarketSyncResult>> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: "Необхідна авторизація" };
    }

    const result = await syncMarketPrices({ force: options?.force });

    revalidatePath("/dashboard/inventory");

    return { success: true, data: result };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error ? err.message : "Помилка оновлення ринкових цін",
    };
  }
}

export async function getInventoryMarketDetailsAction(
  inventoryItemId: string
): Promise<
  ActionResponse<{
    stats: InventoryMarketStats | null;
    benchmarks: MarketBenchmark[];
  }>
> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: "Необхідна авторизація" };
    }

    const data = await getInventoryMarketDetails(inventoryItemId);
    return { success: true, data };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Помилка завантаження деталей ринку",
    };
  }
}
