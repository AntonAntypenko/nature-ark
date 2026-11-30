import { z } from "zod";

export const marketDataSourceSchema = z.enum([
  "prozorro",
  "price_list",
  "manual",
]);

export const marketSyncStatusSchema = z.enum([
  "running",
  "completed",
  "failed",
]);

export const marketBenchmarkInsertSchema = z.object({
  inventory_item_id: z.string().uuid(),
  source: marketDataSourceSchema,
  external_contract_id: z.string().max(100).nullable().optional(),
  tender_number: z.string().max(100).nullable().optional(),
  tender_url: z.string().url().nullable().optional(),
  unit_price: z.coerce.number().positive(),
  quantity: z.coerce.number().positive().nullable().optional(),
  currency: z.string().max(10).optional(),
  contract_date: z.string().min(1),
  supplier_name: z.string().max(255).nullable().optional(),
  supplier_edrpou: z.string().max(20).nullable().optional(),
  supplier_region: z.string().max(150).nullable().optional(),
  raw_metadata: z.record(z.string(), z.unknown()).optional(),
});

export type MarketDataSource = z.infer<typeof marketDataSourceSchema>;
export type MarketSyncStatus = z.infer<typeof marketSyncStatusSchema>;
export type MarketBenchmarkInsert = z.infer<typeof marketBenchmarkInsertSchema>;

export type MarketBenchmark = {
  id: string;
  inventory_item_id: string;
  source: MarketDataSource;
  external_contract_id: string | null;
  tender_number: string | null;
  tender_url: string | null;
  unit_price: number;
  quantity: number | null;
  currency: string;
  contract_date: string;
  supplier_name: string | null;
  supplier_edrpou: string | null;
  supplier_region: string | null;
  raw_metadata: Record<string, unknown>;
  created_at: string;
};

export type MarketSyncLog = {
  id: string;
  source: MarketDataSource;
  status: MarketSyncStatus;
  pages_scanned: number;
  records_added: number;
  items_updated: number;
  error_message: string | null;
  started_at: string;
  finished_at: string | null;
};

export type InventoryMarketStats = {
  inventory_item_id: string;
  sample_size: number;
  avg_price: number;
  median_price: number;
  min_price: number;
  max_price: number;
  latest_contract_date: string;
};

export type MarketSyncResult = {
  logId: string;
  status: MarketSyncStatus;
  pagesScanned: number;
  recordsAdded: number;
  itemsUpdated: number;
  skippedByCooldown?: boolean;
  nextAllowedAt?: string;
};
