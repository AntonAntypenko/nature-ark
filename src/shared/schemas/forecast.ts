import { z } from "zod";
import type {
  ErrorMetrics,
  ForecastModelMode,
  HoltWintersParams,
  SeriesForecastResult,
} from "@/lib/forecasting/holt-winters";

export const createForecastRunSchema = z.object({
  horizon_months: z.coerce.number().int().min(1).max(6).default(6),
  notes: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional()
    .transform(val => (val === "" ? null : val)),
});

export type CreateForecastRunInput = z.infer<typeof createForecastRunSchema>;

export interface ForecastRunRecord {
  id: string;
  horizon_months: number;
  method: string;
  total_baseline_cost_uah: number;
  total_optimized_cost_uah: number | null;
  avg_hw_mape: number | null;
  avg_sma_mape: number | null;
  avg_hw_mae: number | null;
  avg_hw_rmse: number | null;
  items_forecasted: number;
  notes: string | null;
  created_at: string;
}

export interface ForecastPointRecord {
  id: string;
  run_id: string;
  inventory_item_id: string;
  target_month: string;
  step_ahead: number;
  predicted_price_hw: number;
  predicted_price_sma: number | null;
  predicted_price_ai: number | null;
  actual_price: number | null;
  predicted_demand_qty: number;
  predicted_cost_uah: number;
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
  model_mode: string;
  backtest_mape: number | null;
  created_at: string;
}

export interface ForwardBuyOpportunity {
  eligible: boolean;
  reason: string;
  currentPrice: number;
  peakForecastPrice: number;
  peakMonth: string;
  expectedIncreasePercent: number;
  recommendedPrepurchaseQty: number;
  limitingFactor: "warehouse_volume" | "shelf_life" | "horizon_demand" | "none";
  estimatedSavingsUah: number;
}

export interface ItemForecastSummary {
  inventoryItemId: string;
  name: string;
  unit: string;
  dailyDemand: number;
  monthlyDemand: number;
  currentStock: number;
  daysRemaining: number;
  currentPrice: number;
  warehouseId: string | null;
  warehouseName: string | null;
  warehouseFreeVolumeM3: number | null;
  densityKgM3: number;
  shelfLifeDays: number | null;
  dryMatterPercent: number;
  maxExtraQtyByWarehouse: number | null;
  maxQtyByShelfLife: number | null;
  totalHorizonCostHw: number;
  totalHorizonCostSma: number;
  forwardBuy: ForwardBuyOpportunity;
  series: SeriesForecastResult;
}

export interface MonthlyBudgetPoint {
  month: string; // "YYYY-MM"
  feedCostHw: number;
  feedCostSma: number;
  warehouseOperatingCost: number;
  totalCostHw: number;
  totalCostSma: number;
  lowerBoundTotal: number;
  upperBoundTotal: number;
}

export interface LiveForecastReport {
  generatedAt: string;
  horizonMonths: number;
  monthlyWarehouseOperatingCost: number;
  totalFeedCostHw: number;
  totalFeedCostSma: number;
  totalWarehouseCost: number;
  totalBudgetHw: number;
  totalBudgetSma: number;
  totalForwardBuySavings: number;
  totalOptimizedBudget: number;
  monthlyBudget: MonthlyBudgetPoint[];
  items: ItemForecastSummary[];
  aggregateBacktest: {
    evaluatedItemsCount: number;
    avgHwMape: number | null;
    avgSmaMape: number | null;
    avgHwMae: number | null;
    avgSmaMae: number | null;
    avgHwRmse: number | null;
    avgSmaRmse: number | null;
    mapeImprovementPercent: number | null;
  };
  recentRuns: ForecastRunRecord[];
  reconciledAccuracy: {
    pointsCompared: number;
    realizedMetrics: ErrorMetrics | null;
  };
}

/**
 * Компактний знімок Рівня 1 для передачі у контекст Рівня 2 (Gemini) та Рівня 3 (Валідатор).
 */
export interface Level1ForecastSnapshot {
  horizonMonths: number;
  totalBudgetHwUah: number;
  totalPotentialForwardSavingsUah: number;
  avgBacktestHwMapePercent: number | null;
  realizedFeedbackMapePercent: number | null;
  highVolatilityAlerts: Array<{
    inventory_item_id: string;
    name: string;
    unit: string;
    currentPriceUah: number;
    peakForecastPriceUah: number;
    peakMonth: string;
    expectedIncreasePercent: number;
    volatilityKvol: number;
    recommendedPrepurchaseQty: number;
    limitingFactor: ForwardBuyOpportunity["limitingFactor"];
    warehouseName: string | null;
    estimatedSavingsUah: number;
    modelMode: ForecastModelMode;
    params: HoltWintersParams;
  }>;
}
