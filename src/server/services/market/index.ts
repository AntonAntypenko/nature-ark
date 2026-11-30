import { createClient } from "@/lib/supabase/server";
import type {
  InventoryMarketStats,
  MarketBenchmark,
  MarketSyncLog,
  MarketSyncResult,
} from "@/shared/schemas";
import {
  fetchProzorroBenchmarks,
  type ProzorroCatalogItem,
} from "./prozorro-client";

const SYNC_COOLDOWN_MINUTES = 10;

export interface SyncMarketOptions {
  force?: boolean;
  maxPages?: number;
}

export async function getLatestMarketSyncLog(): Promise<MarketSyncLog | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("market_sync_logs")
    .select("*")
    .eq("source", "prozorro")
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Не вдалося отримати лог синхронізації: ${error.message}`);
  }

  return data as MarketSyncLog | null;
}

export async function getInventoryMarketDetails(
  inventoryItemId: string
): Promise<{
  stats: InventoryMarketStats | null;
  benchmarks: MarketBenchmark[];
}> {
  const supabase = await createClient();

  const [statsRes, benchmarksRes] = await Promise.all([
    supabase
      .from("v_inventory_market_stats")
      .select("*")
      .eq("inventory_item_id", inventoryItemId)
      .maybeSingle(),
    supabase
      .from("market_benchmarks")
      .select("*")
      .eq("inventory_item_id", inventoryItemId)
      .order("contract_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  if (statsRes.error) {
    throw new Error(
      `Помилка отримання статистики цін: ${statsRes.error.message}`
    );
  }

  if (benchmarksRes.error) {
    throw new Error(
      `Помилка отримання історії угод: ${benchmarksRes.error.message}`
    );
  }

  return {
    stats: (statsRes.data as InventoryMarketStats | null) ?? null,
    benchmarks: (benchmarksRes.data as MarketBenchmark[]) ?? [],
  };
}

export async function syncMarketPrices(
  options: SyncMarketOptions = {}
): Promise<MarketSyncResult> {
  const { force = false, maxPages = 20 } = options;
  const supabase = await createClient();

  // 1. Захист від занадто частих кліків (cooldown)
  if (!force) {
    const latestLog = await getLatestMarketSyncLog();
    if (latestLog && latestLog.status !== "failed") {
      const startedMs = new Date(latestLog.started_at).getTime();
      const cooldownMs = SYNC_COOLDOWN_MINUTES * 60 * 1000;
      const elapsedMs = Date.now() - startedMs;

      if (elapsedMs < cooldownMs) {
        return {
          logId: latestLog.id,
          status: latestLog.status,
          pagesScanned: latestLog.pages_scanned,
          recordsAdded: 0,
          itemsUpdated: 0,
          skippedByCooldown: true,
          nextAllowedAt: new Date(startedMs + cooldownMs).toISOString(),
        };
      }
    }
  }

  // 2. Створюємо запис у журналі синхронізації
  const { data: logRow, error: logInsertError } = await supabase
    .from("market_sync_logs")
    .insert({
      source: "prozorro",
      status: "running",
    })
    .select("id")
    .single();

  if (logInsertError || !logRow) {
    throw new Error(
      `Не вдалося створити запис синхронізації: ${logInsertError?.message}`
    );
  }

  const logId = logRow.id as string;

  try {
    // 3. Отримуємо всі товари складу, у яких заданий код ДК
    const { data: catalogData, error: catalogError } = await supabase
      .from("inventory_items")
      .select("id, name, unit, cpv_code, prozorro_keywords")
      .not("cpv_code", "is", null);

    if (catalogError) {
      throw new Error(`Помилка читання каталогу: ${catalogError.message}`);
    }

    const catalog = (catalogData ?? []) as ProzorroCatalogItem[];

    // 4. Скануємо Prozorro за один прохід
    const { benchmarks, pagesScanned } = await fetchProzorroBenchmarks(
      catalog,
      {
        maxPages,
      }
    );

    // 5. Зберігаємо лише нові договори (дублікати ігноруються на рівні БД)
    let recordsAdded = 0;
    if (benchmarks.length > 0) {
      const { data: insertedRows, error: upsertError } = await supabase
        .from("market_benchmarks")
        .upsert(benchmarks, {
          onConflict: "source,external_contract_id,inventory_item_id",
          ignoreDuplicates: true,
        })
        .select("id");

      if (upsertError) {
        throw new Error(
          `Помилка збереження бенчмарків: ${upsertError.message}`
        );
      }

      recordsAdded = insertedRows?.length ?? 0;
    }

    // 6. Оновлюємо кешовані ціни в inventory_items із 30-денного View
    const { data: statsRows, error: statsError } = await supabase
      .from("v_inventory_market_stats")
      .select("inventory_item_id, avg_price, median_price, min_price");

    if (statsError) {
      throw new Error(`Помилка розрахунку статистики: ${statsError.message}`);
    }

    const stats = (statsRows ?? []) as Pick<
      InventoryMarketStats,
      "inventory_item_id" | "avg_price" | "median_price" | "min_price"
    >[];

    const updatedAt = new Date().toISOString();

    await Promise.all(
      stats.map(stat =>
        supabase
          .from("inventory_items")
          .update({
            market_avg_price: stat.median_price ?? stat.avg_price,
            market_min_price: stat.min_price,
            market_price_updated_at: updatedAt,
          })
          .eq("id", stat.inventory_item_id)
      )
    );

    const itemsUpdated = stats.length;

    // 7. Завершуємо запис у журналі
    await supabase
      .from("market_sync_logs")
      .update({
        status: "completed",
        pages_scanned: pagesScanned,
        records_added: recordsAdded,
        items_updated: itemsUpdated,
        finished_at: updatedAt,
      })
      .eq("id", logId);

    return {
      logId,
      status: "completed",
      pagesScanned,
      recordsAdded,
      itemsUpdated,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Невідома помилка синхронізації";

    await supabase
      .from("market_sync_logs")
      .update({
        status: "failed",
        error_message: message,
        finished_at: new Date().toISOString(),
      })
      .eq("id", logId);

    throw err;
  }
}
