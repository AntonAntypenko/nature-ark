import { createClient } from "@/lib/supabase/server";
import { getDashboardData } from "@/server/services/dashboard";
import { generateGlobalAuditWithGemini } from "@/server/services/ai/analytics-advisor";
import type {
  AiAuditRun,
  AiRecommendation,
  AiRecommendationStatus,
} from "@/shared/schemas";

export interface DashboardAiSummary {
  latestRun: AiAuditRun | null;
  newCount: number;
  criticalNewCount: number;
  acceptedCount: number;
  topRecommendations: AiRecommendation[];
}

export async function getLatestAuditRun(
  scope: "global" | "animal" = "global"
): Promise<AiAuditRun | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("ai_audit_runs")
    .select("*")
    .eq("scope", scope)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Помилка завантаження останнього аудиту: ${error.message}`);
  }

  return (data as AiAuditRun | null) ?? null;
}

export async function getAiRecommendations(
  limit = 100
): Promise<AiRecommendation[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("ai_recommendations")
    .select(
      "*, animals(id, name, inventory_number), inventory_items(id, name, unit), expenses(id, vendor, invoice_number)"
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(`Помилка завантаження рекомендацій: ${error.message}`);
  }

  return (data ?? []) as unknown as AiRecommendation[];
}

export async function getDashboardAiSummary(): Promise<DashboardAiSummary> {
  const [latestRun, recentRecommendations] = await Promise.all([
    getLatestAuditRun("global"),
    getAiRecommendations(50),
  ]);

  const newItems = recentRecommendations.filter(r => r.status === "new");
  const acceptedCount = recentRecommendations.filter(
    r => r.status === "accepted"
  ).length;
  const criticalNewCount = newItems.filter(
    r => r.priority === "critical"
  ).length;

  const priorityRank: Record<AiRecommendation["priority"], number> = {
    critical: 0,
    high: 1,
    medium: 2,
  };

  const topRecommendations = [...newItems]
    .sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority])
    .slice(0, 3);

  return {
    latestRun,
    newCount: newItems.length,
    criticalNewCount,
    acceptedCount,
    topRecommendations,
  };
}

export async function runGlobalAiAudit(): Promise<{
  run: AiAuditRun;
  recommendations: AiRecommendation[];
}> {
  const supabase = await createClient();

  const [dashboardData, animalsRes, priorDecisionsRes] = await Promise.all([
    getDashboardData(),
    supabase
      .from("animals")
      .select("id, name, species, inventory_number, status, notes")
      .order("inventory_number"),
    supabase
      .from("ai_recommendations")
      .select("title, status, decision_note, category, decided_at")
      .in("status", ["dismissed", "deferred", "accepted"])
      .order("updated_at", { ascending: false })
      .limit(15),
  ]);

  const animals = (animalsRes.data ?? []) as Array<{
    id: string;
    name: string;
    species: string;
    inventory_number: string;
    status: string;
    notes: string | null;
  }>;

  const urgentStock = dashboardData.stockRunway.filter(
    item => item.daysRemaining <= 7
  );

  // Підтягуємо найдешевших постачальників Prozorro для критичних/попереджувальних кормів
  const urgentItemIds = urgentStock.map(s => s.item.id);
  const suppliersByItemId = new Map<
    string,
    Array<{
      supplier_name: string | null;
      supplier_region: string | null;
      unit_price: number;
      contract_date: string;
    }>
  >();

  if (urgentItemIds.length > 0) {
    const { data: benchmarkRows } = await supabase
      .from("market_benchmarks")
      .select(
        "inventory_item_id, supplier_name, supplier_region, unit_price, contract_date"
      )
      .in("inventory_item_id", urgentItemIds)
      .order("unit_price", { ascending: true })
      .limit(40);

    for (const row of benchmarkRows ?? []) {
      const itemId = row.inventory_item_id as string;
      const list = suppliersByItemId.get(itemId) ?? [];
      if (list.length < 2) {
        list.push({
          supplier_name: row.supplier_name as string | null,
          supplier_region: row.supplier_region as string | null,
          unit_price: Number(row.unit_price),
          contract_date: row.contract_date as string,
        });
        suppliersByItemId.set(itemId, list);
      }
    }
  }

  const contextPayload = {
    generatedAt: new Date().toISOString().slice(0, 10),
    kpis: dashboardData.kpis,
    urgentStockItems: urgentStock.map(s => ({
      inventory_item_id: s.item.id,
      name: s.item.name,
      unit: s.item.unit,
      currentStock: Number(s.item.current_stock),
      dailyDemand: s.dailyDemand,
      daysRemaining: s.daysRemaining,
      severity: s.severity,
      marketAvgPriceUah: s.item.market_avg_price,
      recommendedOrderQty14d: s.recommendedOrderQty,
      estimatedOrderCostUah: s.estimatedOrderCost,
      cheapestProzorroSuppliers: suppliersByItemId.get(s.item.id) ?? [],
    })),
    pendingInvoices: dashboardData.pendingInvoices.map(inv => ({
      expense_id: inv.id,
      vendor: inv.vendor,
      invoiceNumber: inv.invoiceNumber,
      spentAt: inv.spentAt,
      status: inv.status,
      totalAmountUah: inv.totalAmount,
      overpayItemsCount: inv.overpayCount,
      warningItemsCount: inv.warningCount,
      totalOverpaymentUah: inv.totalOverpayment,
    })),
    profitableSubstitutes: dashboardData.substituteOpportunities
      .filter(s => s.monthlySavings > 0)
      .map(s => ({
        primaryName: s.primaryName,
        substituteName: s.substituteName,
        conversionRatio: s.conversionRatio,
        primaryPriceUah: s.primaryPrice,
        effectiveSubstitutePriceUah: s.effectiveSubstitutePrice,
        monthlySavingsUah: s.monthlySavings,
        notes: s.notes,
      })),
    animalsNeedingAttention: animals
      .filter(a => a.status !== "healthy")
      .map(a => ({
        animal_id: a.id,
        name: a.name,
        species: a.species,
        inventoryNumber: a.inventory_number,
        status: a.status,
        notes: a.notes,
      })),
    unfedAnimalsToday: dashboardData.unfedAnimalsToday.map(a => ({
      animal_id: a.id,
      name: a.name,
      species: a.species,
    })),
    previousHumanDecisions: priorDecisionsRes.data ?? [],
  };

  const { audit, modelUsed } =
    await generateGlobalAuditWithGemini(contextPayload);

  // Множини реальних UUID для безпечної валідації посилань від LLM
  const validAnimalIds = new Set(animals.map(a => a.id));
  const validInventoryIds = new Set(
    dashboardData.stockRunway.map(s => s.item.id)
  );
  const validExpenseIds = new Set(dashboardData.pendingInvoices.map(i => i.id));

  const { data: runRow, error: runError } = await supabase
    .from("ai_audit_runs")
    .insert({
      scope: "global",
      model_used: modelUsed,
      executive_summary: audit.executive_summary,
      estimated_savings_uah: Number(audit.estimated_savings_uah.toFixed(2)),
      recommendations_count: audit.recommendations.length,
    })
    .select("*")
    .single();

  if (runError || !runRow) {
    throw new Error(`Помилка збереження запуску аудиту: ${runError?.message}`);
  }

  const recommendationsPayload = audit.recommendations.map(rec => ({
    run_id: runRow.id as string,
    priority: rec.priority,
    category: rec.category,
    status: "new" as const,
    title: rec.title.slice(0, 200),
    explanation: rec.explanation,
    action_step: rec.action_step,
    potential_impact_uah:
      typeof rec.potential_impact_uah === "number" &&
      Number.isFinite(rec.potential_impact_uah)
        ? Number(rec.potential_impact_uah.toFixed(2))
        : null,
    animal_id:
      rec.animal_id && validAnimalIds.has(rec.animal_id) ? rec.animal_id : null,
    inventory_item_id:
      rec.inventory_item_id && validInventoryIds.has(rec.inventory_item_id)
        ? rec.inventory_item_id
        : null,
    expense_id:
      rec.expense_id && validExpenseIds.has(rec.expense_id)
        ? rec.expense_id
        : null,
  }));

  const { data: insertedRecs, error: recError } = await supabase
    .from("ai_recommendations")
    .insert(recommendationsPayload)
    .select(
      "*, animals(id, name, inventory_number), inventory_items(id, name, unit), expenses(id, vendor, invoice_number)"
    );

  if (recError) {
    throw new Error(`Помилка збереження рекомендацій: ${recError.message}`);
  }

  return {
    run: runRow as AiAuditRun,
    recommendations: (insertedRecs ?? []) as unknown as AiRecommendation[],
  };
}

export async function updateRecommendationDecision(
  id: string,
  status: AiRecommendationStatus,
  decisionNote: string | null
): Promise<void> {
  const supabase = await createClient();
  const now = new Date().toISOString();

  const { error } = await supabase
    .from("ai_recommendations")
    .update({
      status,
      decision_note: decisionNote,
      decided_at: status === "new" ? null : now,
      updated_at: now,
    })
    .eq("id", id);

  if (error) {
    throw new Error(`Помилка оновлення рішення: ${error.message}`);
  }
}
