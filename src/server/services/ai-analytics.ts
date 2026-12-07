import { createClient } from "@/lib/supabase/server";
import { getDashboardData } from "@/server/services/dashboard";
import { getSystemSettings } from "@/server/services/settings";
import { getWarehousesWithUsage } from "@/server/services/warehouses";
import { buildLevel1ForecastSnapshot } from "@/server/services/forecasting";
import { generateGlobalAuditWithGemini } from "@/server/services/ai/analytics-advisor";
import {
  applyDeterministicSafetyClamps,
  formatCorrectionPrompt,
  validateAiAuditPlan,
  type HardConstraintsContext,
  type ValidatorAnimalConstraint,
  type ValidatorItemConstraint,
  type ValidatorSubstituteRule,
  type ValidatorWarehouseConstraint,
} from "@/server/services/ai/hard-constraints-validator";
import type {
  AiAuditRun,
  AiAuditRunWithStats,
  AiRecommendation,
  AiRecommendationStatus,
  AnimalCareGuidelines,
  ValidationReport,
} from "@/shared/schemas";

export interface DashboardAiSummary {
  latestRun: AiAuditRun | null;
  newCount: number;
  criticalNewCount: number;
  acceptedCount: number;
  topRecommendations: AiRecommendation[];
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PRIORITY_RANK: Record<AiRecommendation["priority"], number> = {
  critical: 0,
  high: 1,
  medium: 2,
};

function normalizeRegion(region: string | null | undefined): string {
  if (!region) return "";
  return region
    .toLowerCase()
    .replace(/область|обл\.|м\./g, "")
    .trim();
}

function isLocalRegion(
  supplierRegion: string | null | undefined,
  zooRegion: string
): boolean {
  const s = normalizeRegion(supplierRegion);
  const z = normalizeRegion(zooRegion);
  if (!s || !z) return false;

  if (s === z || s.includes(z) || z.includes(s)) return true;

  // м. Київ та Київська область вважаються одним локальним регіоном для логістики
  const isKyivSupplier = s.startsWith("київ");
  const isKyivZoo = z.startsWith("київ");
  return isKyivSupplier && isKyivZoo;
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

export async function getAuditRunsWithStats(
  limit = 30
): Promise<AiAuditRunWithStats[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("ai_audit_runs")
    .select(
      "*, animals(id, name, inventory_number), ai_recommendations(id, status, priority)"
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(`Помилка завантаження списку аудитів: ${error.message}`);
  }

  type RawRun = AiAuditRun & {
    animals?: { id: string; name: string; inventory_number: string } | null;
    ai_recommendations?: Array<{
      id: string;
      status: AiRecommendationStatus;
      priority: AiRecommendation["priority"];
    }>;
  };

  return ((data ?? []) as unknown as RawRun[]).map(row => {
    const recs = row.ai_recommendations ?? [];
    const newCount = recs.filter(r => r.status === "new").length;
    const acceptedCount = recs.filter(r => r.status === "accepted").length;
    const deferredCount = recs.filter(r => r.status === "deferred").length;
    const dismissedCount = recs.filter(r => r.status === "dismissed").length;
    const resolvedCount = recs.filter(r => r.status === "resolved").length;
    const criticalNewCount = recs.filter(
      r => r.status === "new" && r.priority === "critical"
    ).length;

    const { ai_recommendations: _ignored, ...runFields } = row;

    return {
      ...runFields,
      stats: {
        total: recs.length,
        newCount,
        acceptedCount,
        deferredCount,
        dismissedCount,
        resolvedCount,
        reviewedCount: recs.length - newCount,
        criticalNewCount,
      },
    };
  });
}

export async function getAuditRunById(runId: string): Promise<{
  run: AiAuditRun & {
    animals?: { id: string; name: string; inventory_number: string } | null;
  };
  recommendations: AiRecommendation[];
} | null> {
  if (!UUID_REGEX.test(runId)) {
    return null;
  }

  const supabase = await createClient();

  const [runRes, recsRes] = await Promise.all([
    supabase
      .from("ai_audit_runs")
      .select("*, animals(id, name, inventory_number)")
      .eq("id", runId)
      .maybeSingle(),
    supabase
      .from("ai_recommendations")
      .select(
        "*, animals(id, name, inventory_number), inventory_items(id, name, unit), expenses(id, vendor, invoice_number)"
      )
      .eq("run_id", runId)
      .order("created_at", { ascending: true }),
  ]);

  if (runRes.error) {
    throw new Error(`Помилка завантаження аудиту: ${runRes.error.message}`);
  }
  if (!runRes.data) {
    return null;
  }
  if (recsRes.error) {
    throw new Error(`Помилка завантаження порад: ${recsRes.error.message}`);
  }

  const recommendations = (
    (recsRes.data ?? []) as unknown as AiRecommendation[]
  ).sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);

  return {
    run: runRes.data as unknown as AiAuditRun & {
      animals?: { id: string; name: string; inventory_number: string } | null;
    },
    recommendations,
  };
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

  const topRecommendations = [...newItems]
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority])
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

  const [
    settings,
    dashboardData,
    warehouses,
    level1Forecast,
    animalsRes,
    substitutesRawRes,
    priorDecisionsRes,
  ] = await Promise.all([
    getSystemSettings(),
    getDashboardData(),
    getWarehousesWithUsage(),
    buildLevel1ForecastSnapshot(6),
    supabase
      .from("animals")
      .select(
        "id, name, species, inventory_number, status, bcs_score, care_guidelines, notes"
      )
      .order("inventory_number"),
    supabase
      .from("feed_substitutes")
      .select(
        "id, primary_item_id, substitute_item_id, conversion_ratio, transition_days, notes"
      ),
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
    bcs_score: number | null;
    care_guidelines: AnimalCareGuidelines | null;
    notes: string | null;
  }>;

  const substitutesRaw = (substitutesRawRes.data ?? []) as Array<{
    id: string;
    primary_item_id: string;
    substitute_item_id: string;
    conversion_ratio: number;
    transition_days: number | null;
    notes: string | null;
  }>;

  const substituteIdsById = new Map(
    substitutesRaw.map(s => [
      s.id,
      {
        primary_item_id: s.primary_item_id,
        substitute_item_id: s.substitute_item_id,
      },
    ])
  );

  const warehouseMap = new Map(warehouses.map(w => [w.id, w]));

  const urgentThresholdDays = settings.critical_stock_days + 3;
  const urgentStock = dashboardData.stockRunway.filter(
    item => item.daysRemaining <= urgentThresholdDays
  );

  // Підбір постачальників із урахуванням області зоопарку
  const urgentItemIds = urgentStock.map(s => s.item.id);
  type SupplierRef = {
    supplier_name: string | null;
    supplier_region: string | null;
    unit_price: number;
    contract_date: string;
  };

  const localSuppliersByItem = new Map<string, SupplierRef[]>();
  const otherRegionCheapestByItem = new Map<string, SupplierRef>();

  if (urgentItemIds.length > 0) {
    const { data: benchmarkRows } = await supabase
      .from("market_benchmarks")
      .select(
        "inventory_item_id, supplier_name, supplier_region, unit_price, contract_date"
      )
      .in("inventory_item_id", urgentItemIds)
      .order("unit_price", { ascending: true })
      .limit(200);

    for (const row of benchmarkRows ?? []) {
      const itemId = row.inventory_item_id as string;
      const supplier: SupplierRef = {
        supplier_name: row.supplier_name as string | null,
        supplier_region: row.supplier_region as string | null,
        unit_price: Number(row.unit_price),
        contract_date: row.contract_date as string,
      };

      if (isLocalRegion(supplier.supplier_region, settings.region)) {
        const list = localSuppliersByItem.get(itemId) ?? [];
        const duplicate = list.some(
          s => s.supplier_name === supplier.supplier_name
        );
        if (!duplicate && list.length < 2) {
          list.push(supplier);
          localSuppliersByItem.set(itemId, list);
        }
      } else if (!otherRegionCheapestByItem.has(itemId)) {
        otherRegionCheapestByItem.set(itemId, supplier);
      }
    }
  }

  // Формуємо контекст Рівня 1 + операційних даних для Рівня 2 (Gemini)
  const contextPayload = {
    generatedAt: new Date().toISOString().slice(0, 10),
    zooLocation: {
      zooName: settings.zoo_name,
      region: settings.region,
      city: settings.city,
    },
    thresholds: {
      criticalStockDays: settings.critical_stock_days,
      targetStockDays: settings.target_stock_days,
      warningOverpayPercent: settings.warning_overpay_percent,
      criticalOverpayPercent: settings.critical_overpay_percent,
    },
    kpis: dashboardData.kpis,
    level1Forecast,
    warehouses: warehouses.map(w => ({
      name: w.name,
      zoneType: w.zone_type,
      capacityM3: w.capacity_m3,
      usedVolumeM3: w.usedVolumeM3,
      freeVolumeM3: w.freeVolumeM3,
      occupancyPercent: w.occupancyPercent,
      monthlyOperatingCostUah: w.monthly_operating_cost,
    })),
    urgentStockItems: urgentStock.map(s => {
      const wh = s.item.warehouse_id
        ? warehouseMap.get(s.item.warehouse_id)
        : null;
      const density =
        Number(s.item.density_kg_m3) > 0 ? Number(s.item.density_kg_m3) : 500;
      const maxExtraQtyByWarehouse = wh
        ? Math.floor(wh.freeVolumeM3 * density)
        : null;
      const maxQtyByShelfLife = s.item.shelf_life_days
        ? Math.max(
            0,
            Math.floor(
              s.dailyDemand * s.item.shelf_life_days -
                Number(s.item.current_stock)
            )
          )
        : null;

      return {
        inventory_item_id: s.item.id,
        name: s.item.name,
        unit: s.item.unit,
        currentStock: Number(s.item.current_stock),
        dailyDemand: s.dailyDemand,
        daysRemaining: s.daysRemaining,
        severity: s.severity,
        warehouseName: wh?.name ?? null,
        warehouseFreeVolumeM3: wh?.freeVolumeM3 ?? null,
        maxExtraQtyByWarehouse,
        shelfLifeDays: s.item.shelf_life_days ?? null,
        maxQtyByShelfLife,
        marketAvgPriceUah: s.item.market_avg_price,
        recommendedOrderQty: s.recommendedOrderQty,
        estimatedOrderCostUah: s.estimatedOrderCost,
        localProzorroSuppliers: localSuppliersByItem.get(s.item.id) ?? [],
        otherRegionCheapestSupplier:
          otherRegionCheapestByItem.get(s.item.id) ?? null,
      };
    }),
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
      .map(s => {
        const pair = substituteIdsById.get(s.id);
        return {
          primary_item_id: pair?.primary_item_id ?? null,
          substitute_item_id: pair?.substitute_item_id ?? null,
          primaryName: s.primaryName,
          substituteName: s.substituteName,
          conversionRatio: s.conversionRatio,
          transitionDays: s.transitionDays,
          primaryDaysRemaining: s.primaryDaysRemaining,
          hasTransitionBuffer: s.hasTransitionBuffer,
          primaryPriceUah: s.primaryPrice,
          effectiveSubstitutePriceUah: s.effectiveSubstitutePrice,
          monthlySavingsUah: s.monthlySavings,
          notes: s.notes,
        };
      }),
    animalsNeedingAttention: animals
      .filter(
        a =>
          a.status !== "healthy" ||
          (a.bcs_score !== null && (a.bcs_score <= 4 || a.bcs_score >= 7))
      )
      .map(a => ({
        animal_id: a.id,
        name: a.name,
        species: a.species,
        inventoryNumber: a.inventory_number,
        status: a.status,
        bcsScore: a.bcs_score,
        forbiddenFoods: a.care_guidelines?.forbidden_foods ?? [],
        notes: a.notes,
      })),
    unfedAnimalsToday: dashboardData.unfedAnimalsToday.map(a => ({
      animal_id: a.id,
      name: a.name,
      species: a.species,
    })),
    previousHumanDecisions: priorDecisionsRes.data ?? [],
  };

  // Контекст детермінованих обмежень для Рівня 3 (Hard Constraints Validator)
  const itemsById = new Map<string, ValidatorItemConstraint>();
  for (const s of dashboardData.stockRunway) {
    const wh = s.item.warehouse_id
      ? warehouseMap.get(s.item.warehouse_id)
      : null;
    const density =
      Number(s.item.density_kg_m3) > 0 ? Number(s.item.density_kg_m3) : 500;
    const maxExtraQtyByWarehouse = wh
      ? Math.floor(wh.freeVolumeM3 * density)
      : null;
    const maxQtyByShelfLife = s.item.shelf_life_days
      ? Math.max(
          0,
          Math.floor(
            s.dailyDemand * s.item.shelf_life_days -
              Number(s.item.current_stock)
          )
        )
      : null;

    itemsById.set(s.item.id, {
      id: s.item.id,
      name: s.item.name,
      unit: s.item.unit,
      currentStock: Number(s.item.current_stock),
      dailyDemand: s.dailyDemand,
      daysRemaining: s.daysRemaining,
      densityKgM3: density,
      shelfLifeDays: s.item.shelf_life_days ?? null,
      warehouseId: wh?.id ?? null,
      warehouseName: wh?.name ?? null,
      warehouseFreeVolumeM3: wh?.freeVolumeM3 ?? null,
      maxExtraQtyByWarehouse,
      maxQtyByShelfLife,
      marketAvgPrice:
        s.item.market_avg_price !== null
          ? Number(s.item.market_avg_price)
          : null,
    });
  }

  const warehousesById = new Map<string, ValidatorWarehouseConstraint>(
    warehouses.map(w => [
      w.id,
      {
        id: w.id,
        name: w.name,
        freeVolumeM3: w.freeVolumeM3,
        capacityM3: w.capacity_m3,
      },
    ])
  );

  const substituteRules: ValidatorSubstituteRule[] =
    dashboardData.substituteOpportunities
      .map(s => {
        const pair = substituteIdsById.get(s.id);
        if (!pair) return null;
        return {
          primaryItemId: pair.primary_item_id,
          primaryName: s.primaryName,
          substituteItemId: pair.substitute_item_id,
          substituteName: s.substituteName,
          transitionDays: s.transitionDays,
          primaryDaysRemaining: s.primaryDaysRemaining,
        };
      })
      .filter((r): r is ValidatorSubstituteRule => r !== null);

  const animalsById = new Map<string, ValidatorAnimalConstraint>(
    animals.map(a => [
      a.id,
      {
        id: a.id,
        name: a.name,
        forbiddenFoods: a.care_guidelines?.forbidden_foods ?? [],
      },
    ])
  );

  const constraintsCtx: HardConstraintsContext = {
    itemsById,
    warehousesById,
    substituteRules,
    animalsById,
    maxAnnualFeedBudgetUah:
      dashboardData.kpis.projectedMonthlyFeedCost > 0
        ? dashboardData.kpis.projectedMonthlyFeedCost * 12
        : undefined,
  };

  // Рівень 2 (генерація) + Рівень 3 (валідація й автоматичний цикл коригування)
  let { audit, modelUsed } =
    await generateGlobalAuditWithGemini(contextPayload);
  let attempts = 1;

  const initialValidation = validateAiAuditPlan(audit, constraintsCtx);
  let finalValidation = initialValidation;
  let autoCorrected = false;
  let clampedAdjustments: string[] = [];

  if (!initialValidation.passed) {
    const correctionPrompt = formatCorrectionPrompt(
      initialValidation.allViolations
    );
    const retryRes = await generateGlobalAuditWithGemini(contextPayload, {
      previousAudit: audit,
      correctionPrompt,
    });
    audit = retryRes.audit;
    modelUsed = retryRes.modelUsed;
    attempts = 2;
    autoCorrected = true;

    finalValidation = validateAiAuditPlan(audit, constraintsCtx);

    if (!finalValidation.passed) {
      const clamped = applyDeterministicSafetyClamps(audit, constraintsCtx);
      audit = clamped.sanitizedAudit;
      clampedAdjustments = clamped.clampedAdjustments;
      finalValidation = validateAiAuditPlan(audit, constraintsCtx);
    }
  }

  const validationReport: ValidationReport = {
    passed: finalValidation.passed,
    attempts,
    autoCorrected,
    checksPerformed: finalValidation.checksPerformed,
    initialViolations: initialValidation.allViolations,
    remainingViolations: finalValidation.allViolations,
    clampedAdjustments,
    validatedAt: new Date().toISOString(),
  };

  const validAnimalIds = new Set(animals.map(a => a.id));
  const validInventoryIds = new Set<string>([
    ...dashboardData.stockRunway.map(s => s.item.id),
    ...substitutesRaw.map(s => s.primary_item_id),
    ...substitutesRaw.map(s => s.substitute_item_id),
  ]);
  const validExpenseIds = new Set(dashboardData.pendingInvoices.map(i => i.id));

  const { data: runRow, error: runError } = await supabase
    .from("ai_audit_runs")
    .insert({
      scope: "global",
      model_used: modelUsed,
      executive_summary: audit.executive_summary,
      estimated_savings_uah: Number(audit.estimated_savings_uah.toFixed(2)),
      recommendations_count: audit.recommendations.length,
      validation_report: validationReport,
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
    recommended_quantity:
      typeof rec.recommended_quantity === "number" &&
      Number.isFinite(rec.recommended_quantity) &&
      rec.recommended_quantity >= 0
        ? Number(rec.recommended_quantity.toFixed(2))
        : null,
    planned_transition_days:
      typeof rec.planned_transition_days === "number" &&
      Number.isInteger(rec.planned_transition_days) &&
      rec.planned_transition_days >= 0
        ? rec.planned_transition_days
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
