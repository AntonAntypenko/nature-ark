import { createClient } from "@/lib/supabase/server";
import {
  calculateErrorMetrics,
  forecastPriceSeries,
  type MonthlyPricePoint,
} from "@/lib/forecasting/holt-winters";
import { getWarehousesWithUsage } from "@/server/services/warehouses";
import type {
  ForecastRunRecord,
  ForwardBuyOpportunity,
  InventoryItem,
  ItemForecastSummary,
  Level1ForecastSnapshot,
  LiveForecastReport,
  MonthlyBudgetPoint,
} from "@/shared/schemas";

function round(val: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

function evaluateForwardBuy(params: {
  currentPrice: number;
  dailyDemand: number;
  daysRemaining: number;
  horizonMonths: number;
  shelfLifeDays: number | null;
  maxExtraQtyByWarehouse: number | null;
  forecast: ItemForecastSummary["series"]["forecast"];
}): ForwardBuyOpportunity {
  const {
    currentPrice,
    dailyDemand,
    daysRemaining,
    horizonMonths,
    shelfLifeDays,
    maxExtraQtyByWarehouse,
    forecast,
  } = params;

  if (forecast.length === 0 || currentPrice <= 0 || dailyDemand <= 0) {
    return {
      eligible: false,
      reason: "Недостатньо даних про попит або історію цін.",
      currentPrice,
      peakForecastPrice: currentPrice,
      peakMonth: "",
      expectedIncreasePercent: 0,
      recommendedPrepurchaseQty: 0,
      limitingFactor: "none",
      estimatedSavingsUah: 0,
    };
  }

  let peakStep = forecast[0];
  for (const step of forecast) {
    if (step.hwPrice > peakStep.hwPrice) {
      peakStep = step;
    }
  }

  const expectedIncreasePercent = round(
    ((peakStep.hwPrice - currentPrice) / currentPrice) * 100,
    1
  );

  const avgFuturePrice =
    forecast.reduce((sum, f) => sum + f.hwPrice, 0) / forecast.length;

  // Якщо ціна не зростає суттєво (< 8%) або падає — форвардна закупівля недоцільна
  if (expectedIncreasePercent < 8 || avgFuturePrice <= currentPrice) {
    return {
      eligible: false,
      reason:
        expectedIncreasePercent < 0
          ? "Очікується сезонне зниження ціни — вигідніше працювати спотово."
          : "Прогнозоване коливання ціни помірне (< 8%) — доцільна планова закупівля.",
      currentPrice,
      peakForecastPrice: peakStep.hwPrice,
      peakMonth: peakStep.month,
      expectedIncreasePercent,
      recommendedPrepurchaseQty: 0,
      limitingFactor: "none",
      estimatedSavingsUah: 0,
    };
  }

  // Швидкопсувні продукти (< 35 днів) не можна закладати на тривале зберігання
  if (shelfLifeDays !== null && shelfLifeDays < 35) {
    return {
      eligible: false,
      reason: `Короткий термін зберігання (${shelfLifeDays} дн.) унеможливлює завчасну оптову закупівлю.`,
      currentPrice,
      peakForecastPrice: peakStep.hwPrice,
      peakMonth: peakStep.month,
      expectedIncreasePercent,
      recommendedPrepurchaseQty: 0,
      limitingFactor: "shelf_life",
      estimatedSavingsUah: 0,
    };
  }

  // Розрахунок максимально безпечної партії за 3 жорсткими обмеженнями
  const horizonDemand = Math.floor(
    dailyDemand * 30 * Math.min(horizonMonths, 4)
  );
  const maxByShelfLife =
    shelfLifeDays !== null
      ? Math.max(0, Math.floor(dailyDemand * (shelfLifeDays - daysRemaining)))
      : Number.POSITIVE_INFINITY;
  const maxByWarehouse =
    maxExtraQtyByWarehouse !== null
      ? Math.max(0, maxExtraQtyByWarehouse)
      : Number.POSITIVE_INFINITY;

  const recommendedQty = Math.min(
    horizonDemand,
    maxByShelfLife,
    maxByWarehouse
  );

  let limitingFactor: ForwardBuyOpportunity["limitingFactor"] =
    "horizon_demand";
  if (recommendedQty === maxByWarehouse && maxByWarehouse < horizonDemand) {
    limitingFactor = "warehouse_volume";
  } else if (
    recommendedQty === maxByShelfLife &&
    maxByShelfLife < horizonDemand
  ) {
    limitingFactor = "shelf_life";
  }

  if (recommendedQty <= 0) {
    return {
      eligible: false,
      reason:
        limitingFactor === "warehouse_volume"
          ? "На відповідному складі немає вільного об'єму (м³) для додаткової партії."
          : "Поточний запас уже наближений до ліміту терміну зберігання.",
      currentPrice,
      peakForecastPrice: peakStep.hwPrice,
      peakMonth: peakStep.month,
      expectedIncreasePercent,
      recommendedPrepurchaseQty: 0,
      limitingFactor,
      estimatedSavingsUah: 0,
    };
  }

  // Очікувана економія від фіксації ціни зараз замість купівлі за прогнозованою середньою ціною
  const priceAdvantage = Math.max(0, avgFuturePrice - currentPrice);
  const estimatedSavingsUah = round(priceAdvantage * recommendedQty, 2);

  return {
    eligible: estimatedSavingsUah >= 100,
    reason:
      limitingFactor === "warehouse_volume"
        ? "Вигідна завчасна закупівля; обсяг обмежено вільною місткістю складу (Vmax)."
        : limitingFactor === "shelf_life"
          ? "Вигідна завчасна закупівля; обсяг обмежено терміном придатності корму."
          : "Вигідна завчасна закупівля перед сезонним піком ціни.",
    currentPrice,
    peakForecastPrice: peakStep.hwPrice,
    peakMonth: peakStep.month,
    expectedIncreasePercent,
    recommendedPrepurchaseQty: recommendedQty,
    limitingFactor,
    estimatedSavingsUah,
  };
}

/**
 * Основний розрахунок Рівня 1: живий сезонний прогноз Хольта–Вінтерса + бектестинг + бюджет.
 */
export async function generateLiveForecastReport(
  horizonMonths = 6
): Promise<LiveForecastReport> {
  const safeHorizon = Math.min(Math.max(Math.round(horizonMonths), 1), 6);
  const supabase = await createClient();

  const [
    inventoryRes,
    dietNormsRes,
    benchmarksRes,
    actualExpensesRes,
    warehouses,
    recentRunsRes,
    reconciledPointsRes,
  ] = await Promise.all([
    supabase
      .from("inventory_items")
      .select("*")
      .eq("category", "feed")
      .order("name"),
    supabase
      .from("diet_norms")
      .select("inventory_item_id, daily_norm_quantity")
      .eq("is_active", true),
    supabase
      .from("market_benchmarks")
      .select("inventory_item_id, unit_price, contract_date")
      .order("contract_date", { ascending: true })
      .limit(5000),
    supabase
      .from("expenses")
      .select("spent_at, status, expense_items(inventory_item_id, unit_price)")
      .in("status", ["stocked", "verified"])
      .order("spent_at", { ascending: true }),
    getWarehousesWithUsage(),
    supabase
      .from("forecast_runs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("forecast_points")
      .select("predicted_price_hw, actual_price")
      .not("actual_price", "is", null)
      .limit(500),
  ]);

  const inventory = (inventoryRes.data ?? []) as InventoryItem[];
  const dietNorms = (dietNormsRes.data ?? []) as Array<{
    inventory_item_id: string;
    daily_norm_quantity: number;
  }>;
  const benchmarks = (benchmarksRes.data ?? []) as Array<{
    inventory_item_id: string;
    unit_price: number;
    contract_date: string;
  }>;
  const actualExpenses = (actualExpensesRes.data ?? []) as unknown as Array<{
    spent_at: string;
    status: string;
    expense_items: Array<{
      inventory_item_id: string | null;
      unit_price: number;
    }>;
  }>;

  const warehouseMap = new Map(warehouses.map(w => [w.id, w]));

  // 1. Сумарний добовий попит по кожному корму з активних раціонів
  const dailyDemandByItem = new Map<string, number>();
  for (const norm of dietNorms) {
    const qty = Number(norm.daily_norm_quantity);
    if (qty <= 0) continue;
    dailyDemandByItem.set(
      norm.inventory_item_id,
      round((dailyDemandByItem.get(norm.inventory_item_id) ?? 0) + qty, 3)
    );
  }

  // 2. Помісячні цінові ряди: Prozorro benchmarks (медіана за місяць)
  const benchmarkPricesByItemMonth = new Map<string, Map<string, number[]>>();
  for (const b of benchmarks) {
    const price = Number(b.unit_price);
    if (!Number.isFinite(price) || price <= 0 || !b.contract_date) continue;
    const ym = b.contract_date.slice(0, 7);

    let monthMap = benchmarkPricesByItemMonth.get(b.inventory_item_id);
    if (!monthMap) {
      monthMap = new Map();
      benchmarkPricesByItemMonth.set(b.inventory_item_id, monthMap);
    }
    const arr = monthMap.get(ym) ?? [];
    arr.push(price);
    monthMap.set(ym, arr);
  }

  // 3. Фактичні закупівельні ціни із власних накладних зоопарку
  const actualPricesByItemMonth = new Map<string, Map<string, number[]>>();
  for (const exp of actualExpenses) {
    if (!exp.spent_at) continue;
    const ym = exp.spent_at.slice(0, 7);
    for (const line of exp.expense_items ?? []) {
      if (!line.inventory_item_id) continue;
      const price = Number(line.unit_price);
      if (!Number.isFinite(price) || price <= 0) continue;

      let monthMap = actualPricesByItemMonth.get(line.inventory_item_id);
      if (!monthMap) {
        monthMap = new Map();
        actualPricesByItemMonth.set(line.inventory_item_id, monthMap);
      }
      const arr = monthMap.get(ym) ?? [];
      arr.push(price);
      monthMap.set(ym, arr);
    }
  }

  // 4. Прогноз для кожного корму, який бере участь у раціонах (або має історію цін)
  const items: ItemForecastSummary[] = [];
  const monthlyBudgetAccumulator = new Map<
    string,
    {
      feedCostHw: number;
      feedCostSma: number;
      lowerBoundFeed: number;
      upperBoundFeed: number;
    }
  >();

  for (const item of inventory) {
    const dailyDemand = dailyDemandByItem.get(item.id) ?? 0;
    const benchMap = benchmarkPricesByItemMonth.get(item.id);
    const actualMap = actualPricesByItemMonth.get(item.id);

    // Пропускаємо корми без активного попиту та без цінової історії
    if (dailyDemand <= 0 && (!benchMap || benchMap.size === 0)) continue;

    // Об'єднуємо місяці: якщо за місяць є реальний чек зоопарку, беремо 70% факт + 30% ринок (або 100% факт)
    const allMonths = new Set<string>([
      ...(benchMap ? benchMap.keys() : []),
      ...(actualMap ? actualMap.keys() : []),
    ]);

    const rawSeries: MonthlyPricePoint[] = [];
    for (const ym of Array.from(allMonths).sort()) {
      const benchList = benchMap?.get(ym);
      const actualList = actualMap?.get(ym);

      if (
        actualList &&
        actualList.length > 0 &&
        benchList &&
        benchList.length > 0
      ) {
        const blended = round(
          median(actualList) * 0.7 + median(benchList) * 0.3,
          2
        );
        rawSeries.push({ month: ym, price: blended });
      } else if (actualList && actualList.length > 0) {
        rawSeries.push({ month: ym, price: round(median(actualList), 2) });
      } else if (benchList && benchList.length > 0) {
        rawSeries.push({ month: ym, price: round(median(benchList), 2) });
      }
    }

    // Якщо історії ще немає, але є поточна market_avg_price — створюємо стартову точку
    if (
      rawSeries.length === 0 &&
      item.market_avg_price !== null &&
      Number(item.market_avg_price) > 0
    ) {
      rawSeries.push({
        month: new Date().toISOString().slice(0, 7),
        price: Number(item.market_avg_price),
      });
    }

    if (rawSeries.length === 0) continue;

    const series = forecastPriceSeries(rawSeries, safeHorizon, 3);
    const currentPrice =
      series.history.length > 0
        ? series.history[series.history.length - 1].price
        : Number(item.market_avg_price ?? 0);

    const monthlyDemand = round(dailyDemand * 30, 2);
    const currentStock = Number(item.current_stock);
    const daysRemaining =
      dailyDemand > 0 ? round(currentStock / dailyDemand, 1) : 999;

    const wh = item.warehouse_id ? warehouseMap.get(item.warehouse_id) : null;
    const density =
      Number(item.density_kg_m3) > 0 ? Number(item.density_kg_m3) : 500;
    const maxExtraQtyByWarehouse = wh
      ? Math.floor(wh.freeVolumeM3 * density)
      : null;
    const maxQtyByShelfLife =
      item.shelf_life_days && dailyDemand > 0
        ? Math.floor(dailyDemand * item.shelf_life_days)
        : null;

    let totalHorizonCostHw = 0;
    let totalHorizonCostSma = 0;

    if (monthlyDemand > 0) {
      for (const step of series.forecast) {
        const hwCost = round(step.hwPrice * monthlyDemand, 2);
        const smaCost = round(step.smaPrice * monthlyDemand, 2);
        const lowCost = round(step.lowerBound * monthlyDemand, 2);
        const highCost = round(step.upperBound * monthlyDemand, 2);

        totalHorizonCostHw += hwCost;
        totalHorizonCostSma += smaCost;

        const bucket = monthlyBudgetAccumulator.get(step.month) ?? {
          feedCostHw: 0,
          feedCostSma: 0,
          lowerBoundFeed: 0,
          upperBoundFeed: 0,
        };
        bucket.feedCostHw = round(bucket.feedCostHw + hwCost, 2);
        bucket.feedCostSma = round(bucket.feedCostSma + smaCost, 2);
        bucket.lowerBoundFeed = round(bucket.lowerBoundFeed + lowCost, 2);
        bucket.upperBoundFeed = round(bucket.upperBoundFeed + highCost, 2);
        monthlyBudgetAccumulator.set(step.month, bucket);
      }
    }

    const forwardBuy = evaluateForwardBuy({
      currentPrice,
      dailyDemand,
      daysRemaining,
      horizonMonths: safeHorizon,
      shelfLifeDays: item.shelf_life_days ?? null,
      maxExtraQtyByWarehouse,
      forecast: series.forecast,
    });

    items.push({
      inventoryItemId: item.id,
      name: item.name,
      unit: item.unit,
      dailyDemand,
      monthlyDemand,
      currentStock,
      daysRemaining,
      currentPrice,
      warehouseId: wh?.id ?? null,
      warehouseName: wh?.name ?? null,
      warehouseFreeVolumeM3: wh?.freeVolumeM3 ?? null,
      densityKgM3: density,
      shelfLifeDays: item.shelf_life_days ?? null,
      dryMatterPercent: Number(item.dry_matter_percent ?? 85),
      maxExtraQtyByWarehouse,
      maxQtyByShelfLife,
      totalHorizonCostHw: round(totalHorizonCostHw, 2),
      totalHorizonCostSma: round(totalHorizonCostSma, 2),
      forwardBuy,
      series,
    });
  }

  // Сортуємо за сумою прогнозованих витрат (найвпливовіші позиції бюджету — зверху)
  items.sort((a, b) => b.totalHorizonCostHw - a.totalHorizonCostHw);

  // 5. Зведений помісячний бюджет (Корми + експлуатаційні витрати складів S_{i,t})
  const monthlyWarehouseOperatingCost = round(
    warehouses.reduce((sum, w) => sum + Number(w.monthly_operating_cost), 0),
    2
  );

  const monthlyBudget: MonthlyBudgetPoint[] = Array.from(
    monthlyBudgetAccumulator.entries()
  )
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, safeHorizon)
    .map(([month, vals]) => ({
      month,
      feedCostHw: vals.feedCostHw,
      feedCostSma: vals.feedCostSma,
      warehouseOperatingCost: monthlyWarehouseOperatingCost,
      totalCostHw: round(vals.feedCostHw + monthlyWarehouseOperatingCost, 2),
      totalCostSma: round(vals.feedCostSma + monthlyWarehouseOperatingCost, 2),
      lowerBoundTotal: round(
        vals.lowerBoundFeed + monthlyWarehouseOperatingCost,
        2
      ),
      upperBoundTotal: round(
        vals.upperBoundFeed + monthlyWarehouseOperatingCost,
        2
      ),
    }));

  const totalFeedCostHw = round(
    monthlyBudget.reduce((s, m) => s + m.feedCostHw, 0),
    2
  );
  const totalFeedCostSma = round(
    monthlyBudget.reduce((s, m) => s + m.feedCostSma, 0),
    2
  );
  const totalWarehouseCost = round(
    monthlyWarehouseOperatingCost * monthlyBudget.length,
    2
  );
  const totalBudgetHw = round(totalFeedCostHw + totalWarehouseCost, 2);
  const totalBudgetSma = round(totalFeedCostSma + totalWarehouseCost, 2);

  const totalForwardBuySavings = round(
    items
      .filter(i => i.forwardBuy.eligible)
      .reduce((s, i) => s + i.forwardBuy.estimatedSavingsUah, 0),
    2
  );
  const totalOptimizedBudget = round(
    Math.max(0, totalBudgetHw - totalForwardBuySavings),
    2
  );

  // 6. Зведені метрики бектестингу (Хольт–Вінтерс vs SMA-3)
  const evaluated = items.filter(
    i => i.series.backtest.hwMetrics && i.series.backtest.smaMetrics
  );

  const avg = (nums: number[]) =>
    nums.length > 0
      ? round(nums.reduce((s, v) => s + v, 0) / nums.length, 2)
      : null;

  const avgHwMape = avg(evaluated.map(i => i.series.backtest.hwMetrics!.mape));
  const avgSmaMape = avg(
    evaluated.map(i => i.series.backtest.smaMetrics!.mape)
  );
  const avgHwMae = avg(evaluated.map(i => i.series.backtest.hwMetrics!.mae));
  const avgSmaMae = avg(evaluated.map(i => i.series.backtest.smaMetrics!.mae));
  const avgHwRmse = avg(evaluated.map(i => i.series.backtest.hwMetrics!.rmse));
  const avgSmaRmse = avg(
    evaluated.map(i => i.series.backtest.smaMetrics!.rmse)
  );

  const mapeImprovementPercent =
    avgHwMape !== null && avgSmaMape !== null && avgSmaMape > 0
      ? round(((avgSmaMape - avgHwMape) / avgSmaMape) * 100, 1)
      : null;

  // 7. Контур зворотного зв'язку: фактичні vs зафіксовані раніше прогнози
  const reconciledRows = (reconciledPointsRes.data ?? []) as Array<{
    predicted_price_hw: number;
    actual_price: number;
  }>;
  const realizedMetrics =
    reconciledRows.length > 0
      ? calculateErrorMetrics(
          reconciledRows.map(r => Number(r.actual_price)),
          reconciledRows.map(r => Number(r.predicted_price_hw))
        )
      : null;

  return {
    generatedAt: new Date().toISOString(),
    horizonMonths: safeHorizon,
    monthlyWarehouseOperatingCost,
    totalFeedCostHw,
    totalFeedCostSma,
    totalWarehouseCost,
    totalBudgetHw,
    totalBudgetSma,
    totalForwardBuySavings,
    totalOptimizedBudget,
    monthlyBudget,
    items,
    aggregateBacktest: {
      evaluatedItemsCount: evaluated.length,
      avgHwMape,
      avgSmaMape,
      avgHwMae,
      avgSmaMae,
      avgHwRmse,
      avgSmaRmse,
      mapeImprovementPercent,
    },
    recentRuns: (recentRunsRes.data ?? []) as ForecastRunRecord[],
    reconciledAccuracy: {
      pointsCompared: reconciledRows.length,
      realizedMetrics,
    },
  };
}

/**
 * Фіксує поточний розрахунок Рівня 1 у БД (forecast_runs + forecast_points)
 * для подальшого аудиту точності "Прогноз vs Факт".
 */
export async function saveForecastRun(
  horizonMonths = 6,
  notes: string | null = null
): Promise<ForecastRunRecord> {
  const supabase = await createClient();
  const report = await generateLiveForecastReport(horizonMonths);

  const { data: runRow, error: runError } = await supabase
    .from("forecast_runs")
    .insert({
      horizon_months: report.horizonMonths,
      method: "holt_winters",
      total_baseline_cost_uah: report.totalBudgetHw,
      total_optimized_cost_uah: report.totalOptimizedBudget,
      avg_hw_mape: report.aggregateBacktest.avgHwMape,
      avg_sma_mape: report.aggregateBacktest.avgSmaMape,
      avg_hw_mae: report.aggregateBacktest.avgHwMae,
      avg_hw_rmse: report.aggregateBacktest.avgHwRmse,
      items_forecasted: report.items.length,
      notes,
    })
    .select("*")
    .single();

  if (runError || !runRow) {
    throw new Error(`Помилка збереження прогнозу: ${runError?.message}`);
  }

  const pointsPayload = report.items.flatMap(item =>
    item.series.forecast.map(step => ({
      run_id: runRow.id as string,
      inventory_item_id: item.inventoryItemId,
      target_month: `${step.month}-01`,
      step_ahead: step.stepAhead,
      predicted_price_hw: step.hwPrice,
      predicted_price_sma: step.smaPrice,
      predicted_demand_qty: item.monthlyDemand,
      predicted_cost_uah: round(step.hwPrice * item.monthlyDemand, 2),
      alpha: item.series.params.alpha,
      beta: item.series.params.beta,
      gamma: item.series.params.gamma,
      model_mode: item.series.mode,
      backtest_mape: item.series.backtest.hwMetrics?.mape ?? null,
    }))
  );

  if (pointsPayload.length > 0) {
    const { error: pointsError } = await supabase
      .from("forecast_points")
      .insert(pointsPayload);

    if (pointsError) {
      throw new Error(
        `Помилка збереження точок прогнозу: ${pointsError.message}`
      );
    }
  }

  return runRow as ForecastRunRecord;
}

/**
 * Контур зворотного зв'язку (п. 2.4): звіряє раніше зафіксовані forecast_points
 * із фактичними оприбуткованими цінами в expenses та оновлює actual_price.
 */
export async function reconcileForecastActuals(): Promise<{
  updatedCount: number;
}> {
  const supabase = await createClient();

  const [pendingPointsRes, expensesRes] = await Promise.all([
    supabase
      .from("forecast_points")
      .select("id, inventory_item_id, target_month")
      .is("actual_price", null)
      .limit(1000),
    supabase
      .from("expenses")
      .select("spent_at, expense_items(inventory_item_id, unit_price)")
      .in("status", ["stocked", "verified"]),
  ]);

  const pendingPoints = (pendingPointsRes.data ?? []) as Array<{
    id: string;
    inventory_item_id: string;
    target_month: string;
  }>;

  if (pendingPoints.length === 0) {
    return { updatedCount: 0 };
  }

  const expenses = (expensesRes.data ?? []) as unknown as Array<{
    spent_at: string;
    expense_items: Array<{
      inventory_item_id: string | null;
      unit_price: number;
    }>;
  }>;

  const actualByKey = new Map<string, number[]>();
  for (const exp of expenses) {
    if (!exp.spent_at) continue;
    const ym = exp.spent_at.slice(0, 7);
    for (const line of exp.expense_items ?? []) {
      if (!line.inventory_item_id) continue;
      const price = Number(line.unit_price);
      if (!Number.isFinite(price) || price <= 0) continue;
      const key = `${line.inventory_item_id}:${ym}`;
      const list = actualByKey.get(key) ?? [];
      list.push(price);
      actualByKey.set(key, list);
    }
  }

  let updatedCount = 0;

  for (const pt of pendingPoints) {
    const ym = pt.target_month.slice(0, 7);
    const prices = actualByKey.get(`${pt.inventory_item_id}:${ym}`);
    if (!prices || prices.length === 0) continue;

    const actualMedian = round(median(prices), 2);
    const { error } = await supabase
      .from("forecast_points")
      .update({ actual_price: actualMedian })
      .eq("id", pt.id);

    if (!error) {
      updatedCount++;
    }
  }

  return { updatedCount };
}

/**
 * Компактний знімок Рівня 1 для інтеграції з Рівнем 2 (Gemini) і Рівнем 3 (Валідатор).
 */
export async function buildLevel1ForecastSnapshot(
  horizonMonths = 6
): Promise<Level1ForecastSnapshot> {
  const report = await generateLiveForecastReport(horizonMonths);

  const highVolatilityAlerts = report.items
    .filter(
      i =>
        i.dailyDemand > 0 &&
        (i.forwardBuy.eligible ||
          Math.abs(i.forwardBuy.expectedIncreasePercent) >= 10 ||
          i.series.volatilityKvol >= 1.5)
    )
    .slice(0, 8)
    .map(i => ({
      inventory_item_id: i.inventoryItemId,
      name: i.name,
      unit: i.unit,
      currentPriceUah: i.currentPrice,
      peakForecastPriceUah: i.forwardBuy.peakForecastPrice,
      peakMonth: i.forwardBuy.peakMonth,
      expectedIncreasePercent: i.forwardBuy.expectedIncreasePercent,
      volatilityKvol: i.series.volatilityKvol,
      recommendedPrepurchaseQty: i.forwardBuy.recommendedPrepurchaseQty,
      limitingFactor: i.forwardBuy.limitingFactor,
      warehouseName: i.warehouseName,
      estimatedSavingsUah: i.forwardBuy.estimatedSavingsUah,
      modelMode: i.series.mode,
      params: i.series.params,
    }));

  return {
    horizonMonths: report.horizonMonths,
    totalBudgetHwUah: report.totalBudgetHw,
    totalPotentialForwardSavingsUah: report.totalForwardBuySavings,
    avgBacktestHwMapePercent: report.aggregateBacktest.avgHwMape,
    realizedFeedbackMapePercent:
      report.reconciledAccuracy.realizedMetrics?.mape ?? null,
    highVolatilityAlerts,
  };
}
