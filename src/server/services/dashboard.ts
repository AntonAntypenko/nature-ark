import { createClient } from "@/lib/supabase/server";
import { summarizeExpenseAudit } from "@/lib/price-audit";
import { getSystemSettings } from "@/server/services/settings";
import type { Expense, ExpenseCategory, InventoryItem } from "@/shared/schemas";

export interface StockRunwayItem {
  item: InventoryItem;
  dailyDemand: number;
  daysRemaining: number;
  recommendedOrderQty: number;
  estimatedOrderCost: number | null;
  severity: "critical" | "warning" | "ok";
}

export interface PendingAuditInvoice {
  id: string;
  vendor: string;
  invoiceNumber: string | null;
  spentAt: string;
  status: Expense["status"];
  totalAmount: number;
  overpayCount: number;
  warningCount: number;
  totalOverpayment: number;
}

export interface SubstituteOpportunity {
  id: string;
  primaryName: string;
  substituteName: string;
  unit: string;
  conversionRatio: number;
  transitionDays: number;
  primaryDaysRemaining: number;
  hasTransitionBuffer: boolean;
  primaryPrice: number;
  substitutePrice: number;
  effectiveSubstitutePrice: number;
  dailyDemand: number;
  monthlySavings: number;
  notes: string | null;
}

export interface WeeklySpendPoint {
  label: string;
  rangeLabel: string;
  amount: number;
}

export interface CategorySpendPoint {
  category: ExpenseCategory;
  amount: number;
  sharePercent: number;
}

export interface DashboardData {
  kpis: {
    totalAnimals: number;
    attentionAnimals: number;
    fedTodayCount: number;
    animalsWithDietCount: number;
    spendLast30Days: number;
    projectedMonthlyFeedCost: number;
    pendingOverpaymentTotal: number;
    flaggedInvoicesCount: number;
  };
  unfedAnimalsToday: Array<{ id: string; name: string; species: string }>;
  stockRunway: StockRunwayItem[];
  pendingInvoices: PendingAuditInvoice[];
  substituteOpportunities: SubstituteOpportunity[];
  weeklySpend: WeeklySpendPoint[];
  categorySpend: CategorySpendPoint[];
  latestMarketSyncAt: string | null;
}

function round(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function daysAgoIsoDate(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function formatShortDate(date: Date): string {
  return date.toLocaleDateString("uk-UA", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  });
}

export async function getDashboardData(): Promise<DashboardData> {
  const supabase = await createClient();

  const todayUtcStart = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
  const fortyTwoDaysAgo = daysAgoIsoDate(42);
  const thirtyDaysAgo = daysAgoIsoDate(30);

  const [
    settings,
    animalsRes,
    inventoryRes,
    dietNormsRes,
    todayFeedingsRes,
    recentExpensesRes,
    pendingExpensesRes,
    substitutesRes,
    latestSyncRes,
  ] = await Promise.all([
    getSystemSettings(),
    supabase
      .from("animals")
      .select("id, name, species, status")
      .order("inventory_number"),
    supabase.from("inventory_items").select("*").order("name"),
    supabase
      .from("diet_norms")
      .select("animal_id, inventory_item_id, daily_norm_quantity")
      .eq("is_active", true),
    supabase
      .from("feeding_logs")
      .select("animal_id")
      .gte("fed_at", todayUtcStart),
    supabase
      .from("expenses")
      .select("id, total_amount, category, spent_at, status")
      .gte("spent_at", fortyTwoDaysAgo)
      .order("spent_at", { ascending: true }),
    supabase
      .from("expenses")
      .select("*, expense_items(*)")
      .in("status", ["draft", "ai_parsed", "verified"])
      .order("spent_at", { ascending: false }),
    supabase
      .from("feed_substitutes")
      .select(
        "id, primary_item_id, substitute_item_id, conversion_ratio, transition_days, notes"
      ),
    supabase
      .from("market_sync_logs")
      .select("finished_at")
      .eq("status", "completed")
      .order("finished_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const animals = (animalsRes.data ?? []) as Array<{
    id: string;
    name: string;
    species: string;
    status: "healthy" | "sick" | "quarantine" | "recovery";
  }>;
  const inventory = (inventoryRes.data ?? []) as InventoryItem[];
  const dietNorms = (dietNormsRes.data ?? []) as Array<{
    animal_id: string;
    inventory_item_id: string;
    daily_norm_quantity: number;
  }>;
  const todayFeedings = (todayFeedingsRes.data ?? []) as Array<{
    animal_id: string;
  }>;
  const recentExpenses = (recentExpensesRes.data ?? []) as Array<{
    id: string;
    total_amount: number;
    category: ExpenseCategory;
    spent_at: string;
    status: Expense["status"];
  }>;
  const pendingExpenses = (pendingExpensesRes.data ?? []) as Expense[];
  const substitutes = (substitutesRes.data ?? []) as Array<{
    id: string;
    primary_item_id: string;
    substitute_item_id: string;
    conversion_ratio: number;
    transition_days: number | null;
    notes: string | null;
  }>;

  const inventoryMap = new Map(inventory.map(i => [i.id, i]));

  // 1. Тварини та статус годування за сьогодні
  const animalsWithDietIds = new Set(dietNorms.map(d => d.animal_id));
  const fedTodayAnimalIds = new Set(todayFeedings.map(f => f.animal_id));

  const unfedAnimalsToday = animals
    .filter(a => animalsWithDietIds.has(a.id) && !fedTodayAnimalIds.has(a.id))
    .map(a => ({ id: a.id, name: a.name, species: a.species }));

  const attentionAnimals = animals.filter(a => a.status !== "healthy").length;

  // 2. Добовий попит кормів та запас ходу (Days of Supply)
  const dailyDemandByItemId = new Map<string, number>();
  for (const norm of dietNorms) {
    const qty = Number(norm.daily_norm_quantity);
    dailyDemandByItemId.set(
      norm.inventory_item_id,
      round((dailyDemandByItemId.get(norm.inventory_item_id) ?? 0) + qty, 3)
    );
  }

  let projectedMonthlyFeedCost = 0;
  const stockRunway: StockRunwayItem[] = [];
  const warningStockDays = settings.critical_stock_days + 3;

  for (const [itemId, dailyDemand] of dailyDemandByItemId.entries()) {
    const item = inventoryMap.get(itemId);
    if (!item || dailyDemand <= 0) continue;

    const currentStock = Number(item.current_stock);
    const daysRemaining = round(currentStock / dailyDemand, 1);
    const marketPrice =
      item.market_avg_price !== null ? Number(item.market_avg_price) : null;

    if (marketPrice && marketPrice > 0) {
      projectedMonthlyFeedCost += dailyDemand * 30 * marketPrice;
    }

    // Рекомендоване замовлення, щоб вийти на цільовий запас із налаштувань
    const desiredStock = dailyDemand * settings.target_stock_days;
    const recommendedOrderQty =
      currentStock < desiredStock ? round(desiredStock - currentStock, 1) : 0;

    const severity: StockRunwayItem["severity"] =
      daysRemaining <= settings.critical_stock_days
        ? "critical"
        : daysRemaining <= warningStockDays
          ? "warning"
          : "ok";

    stockRunway.push({
      item,
      dailyDemand,
      daysRemaining,
      recommendedOrderQty,
      estimatedOrderCost:
        marketPrice && recommendedOrderQty > 0
          ? round(recommendedOrderQty * marketPrice, 2)
          : null,
      severity,
    });
  }

  stockRunway.sort((a, b) => a.daysRemaining - b.daysRemaining);

  // 3. Аудит неоприбуткованих чеків (draft / ai_parsed / verified)
  const pendingInvoices: PendingAuditInvoice[] = pendingExpenses.map(exp => {
    const summary = summarizeExpenseAudit(
      exp.expense_items ?? [],
      inventoryMap,
      {
        warningPercent: settings.warning_overpay_percent,
        overpayPercent: settings.critical_overpay_percent,
      }
    );
    return {
      id: exp.id,
      vendor: exp.vendor,
      invoiceNumber: exp.invoice_number ?? null,
      spentAt: exp.spent_at,
      status: exp.status,
      totalAmount: Number(exp.total_amount),
      overpayCount: summary.overpayCount,
      warningCount: summary.warningCount,
      totalOverpayment: summary.totalOverpayment,
    };
  });

  const pendingOverpaymentTotal = round(
    pendingInvoices.reduce((sum, inv) => sum + inv.totalOverpayment, 0),
    2
  );
  const flaggedInvoicesCount = pendingInvoices.filter(
    inv => inv.overpayCount > 0 || inv.warningCount > 0
  ).length;

  // 4. Витрати за 30 днів + дані для графіків (6 тижнів і категорії)
  const stockedOrVerifiedRecent = recentExpenses.filter(
    e => e.status === "stocked" || e.status === "verified"
  );

  const spendLast30Days = round(
    stockedOrVerifiedRecent
      .filter(e => e.spent_at >= thirtyDaysAgo)
      .reduce((sum, e) => sum + Number(e.total_amount), 0),
    2
  );

  // Графік 1: Потижнева динаміка (6 інтервалів по 7 днів)
  const now = new Date();
  const weeklySpend: WeeklySpendPoint[] = [];

  for (let w = 5; w >= 0; w--) {
    const endDate = new Date(now);
    endDate.setUTCDate(now.getUTCDate() - w * 7);
    const startDate = new Date(endDate);
    startDate.setUTCDate(endDate.getUTCDate() - 6);

    const startIso = startDate.toISOString().slice(0, 10);
    const endIso = endDate.toISOString().slice(0, 10);

    const amount = round(
      stockedOrVerifiedRecent
        .filter(e => e.spent_at >= startIso && e.spent_at <= endIso)
        .reduce((sum, e) => sum + Number(e.total_amount), 0),
      2
    );

    weeklySpend.push({
      label: formatShortDate(startDate),
      rangeLabel: `${formatShortDate(startDate)} – ${formatShortDate(endDate)}`,
      amount,
    });
  }

  // Графік 2: Структура витрат за категоріями (останні 42 дні)
  const categoryTotals = new Map<ExpenseCategory, number>();
  for (const exp of stockedOrVerifiedRecent) {
    categoryTotals.set(
      exp.category,
      round(
        (categoryTotals.get(exp.category) ?? 0) + Number(exp.total_amount),
        2
      )
    );
  }

  const totalAllCategories = Array.from(categoryTotals.values()).reduce(
    (sum, v) => sum + v,
    0
  );

  const categorySpend: CategorySpendPoint[] = Array.from(
    categoryTotals.entries()
  )
    .map(([category, amount]) => ({
      category,
      amount,
      sharePercent:
        totalAllCategories > 0
          ? round((amount / totalAllCategories) * 100, 1)
          : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  // 5. Економія на замінниках кормів (feed_substitutes + ціни Prozorro + буфер переходу)
  const daysRemainingByItemId = new Map(
    stockRunway.map(s => [s.item.id, s.daysRemaining])
  );
  const substituteOpportunities: SubstituteOpportunity[] = [];

  for (const sub of substitutes) {
    const primary = inventoryMap.get(sub.primary_item_id);
    const substitute = inventoryMap.get(sub.substitute_item_id);
    if (!primary || !substitute) continue;

    const primaryPrice =
      primary.market_avg_price !== null
        ? Number(primary.market_avg_price)
        : null;
    const substitutePrice =
      substitute.market_avg_price !== null
        ? Number(substitute.market_avg_price)
        : null;
    const dailyDemand = dailyDemandByItemId.get(primary.id) ?? 0;

    if (!primaryPrice || !substitutePrice || dailyDemand <= 0) continue;

    const ratio = Number(sub.conversion_ratio);
    const transitionDays = Number(sub.transition_days ?? 14);
    const primaryDaysRemaining = daysRemainingByItemId.get(primary.id) ?? 0;
    const hasTransitionBuffer = primaryDaysRemaining >= transitionDays;

    const effectiveSubstitutePrice = round(substitutePrice * ratio, 2);
    const monthlySavings = round(
      (primaryPrice - effectiveSubstitutePrice) * dailyDemand * 30,
      2
    );

    substituteOpportunities.push({
      id: sub.id,
      primaryName: primary.name,
      substituteName: substitute.name,
      unit: primary.unit,
      conversionRatio: ratio,
      transitionDays,
      primaryDaysRemaining,
      hasTransitionBuffer,
      primaryPrice,
      substitutePrice,
      effectiveSubstitutePrice,
      dailyDemand,
      monthlySavings,
      notes: sub.notes,
    });
  }

  substituteOpportunities.sort((a, b) => b.monthlySavings - a.monthlySavings);

  return {
    kpis: {
      totalAnimals: animals.length,
      attentionAnimals,
      fedTodayCount: animalsWithDietIds.size - unfedAnimalsToday.length,
      animalsWithDietCount: animalsWithDietIds.size,
      spendLast30Days,
      projectedMonthlyFeedCost: round(projectedMonthlyFeedCost, 2),
      pendingOverpaymentTotal,
      flaggedInvoicesCount,
    },
    unfedAnimalsToday,
    stockRunway,
    pendingInvoices,
    substituteOpportunities,
    weeklySpend,
    categorySpend,
    latestMarketSyncAt:
      (latestSyncRes.data?.finished_at as string | null) ?? null,
  };
}
