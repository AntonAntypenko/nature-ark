import { createClient } from "@/lib/supabase/server";
import { getWarehousesWithUsage } from "@/server/services/warehouses";
import {
  extractCareGuidelinesWithGemini,
  generateAnimalAuditWithGemini,
} from "@/server/services/ai/animal-advisor";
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
  AiRecommendation,
  AnimalCareGuidelines,
  FeedingStatus,
  InventoryItem,
  ValidationReport,
} from "@/shared/schemas";

function round(val: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

export async function saveAnimalCareGuidelines(
  animalId: string,
  input: {
    fileBase64?: string;
    mimeType?: string;
    fileName?: string | null;
    text?: string;
  }
): Promise<AnimalCareGuidelines> {
  const supabase = await createClient();

  const { data: animal, error: animalError } = await supabase
    .from("animals")
    .select("id, name, species")
    .eq("id", animalId)
    .maybeSingle();

  if (animalError || !animal) {
    throw new Error("Тварину не знайдено.");
  }

  const { guidelines } = await extractCareGuidelinesWithGemini({
    animalName: animal.name as string,
    species: animal.species as string,
    fileBase64: input.fileBase64,
    mimeType: input.mimeType,
    text: input.text,
  });

  const payload: AnimalCareGuidelines = {
    ...guidelines,
    source_file_name: input.fileName ?? null,
    extracted_at: new Date().toISOString(),
  };

  const { error: updateError } = await supabase
    .from("animals")
    .update({
      care_guidelines: payload,
      updated_at: new Date().toISOString(),
    })
    .eq("id", animalId);

  if (updateError) {
    throw new Error(
      `Помилка збереження пам'ятки догляду: ${updateError.message}`
    );
  }

  return payload;
}

export async function clearAnimalCareGuidelines(
  animalId: string
): Promise<void> {
  const supabase = await createClient();

  const { error } = await supabase
    .from("animals")
    .update({
      care_guidelines: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", animalId);

  if (error) {
    throw new Error(`Помилка очищення пам'ятки: ${error.message}`);
  }
}

export async function getAnimalAuditRuns(
  animalId: string,
  limit = 5
): Promise<AiAuditRun[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("ai_audit_runs")
    .select("*")
    .eq("scope", "animal")
    .eq("animal_id", animalId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(`Помилка завантаження аудитів тварини: ${error.message}`);
  }

  return (data ?? []) as AiAuditRun[];
}

export async function runAnimalAiAudit(animalId: string): Promise<{
  run: AiAuditRun;
  recommendations: AiRecommendation[];
}> {
  const supabase = await createClient();

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setUTCDate(thirtyDaysAgo.getUTCDate() - 30);
  const thirtyDaysAgoIso = thirtyDaysAgo.toISOString();

  const [
    animalRes,
    dietRes,
    feedingsRes,
    substitutesRes,
    inventoryRes,
    warehouses,
    priorDecisionsRes,
  ] = await Promise.all([
    supabase
      .from("animals")
      .select("*, enclosures(id, name, type, has_heating_system, notes)")
      .eq("id", animalId)
      .maybeSingle(),
    supabase
      .from("diet_norms")
      .select("id, daily_norm_quantity, notes, inventory_items(*)")
      .eq("animal_id", animalId)
      .eq("is_active", true),
    supabase
      .from("feeding_logs")
      .select("inventory_item_id, quantity, status, fed_at, notes")
      .eq("animal_id", animalId)
      .gte("fed_at", thirtyDaysAgoIso)
      .order("fed_at", { ascending: false }),
    supabase
      .from("feed_substitutes")
      .select(
        "primary_item_id, substitute_item_id, conversion_ratio, transition_days, notes"
      ),
    supabase
      .from("inventory_items")
      .select(
        "id, name, unit, current_stock, market_avg_price, warehouse_id, density_kg_m3, shelf_life_days"
      ),
    getWarehousesWithUsage(),
    supabase
      .from("ai_recommendations")
      .select("title, status, decision_note, category, decided_at")
      .eq("animal_id", animalId)
      .in("status", ["dismissed", "deferred", "accepted"])
      .order("updated_at", { ascending: false })
      .limit(10),
  ]);

  if (animalRes.error || !animalRes.data) {
    throw new Error("Тварину не знайдено.");
  }

  const animal = animalRes.data as Record<string, any>;
  const dietRows = (dietRes.data ?? []) as unknown as Array<{
    id: string;
    daily_norm_quantity: number;
    notes: string | null;
    inventory_items: InventoryItem | null;
  }>;
  const feedingLogs = (feedingsRes.data ?? []) as Array<{
    inventory_item_id: string;
    quantity: number;
    status: FeedingStatus;
    fed_at: string;
    notes: string | null;
  }>;
  const allSubstitutes = (substitutesRes.data ?? []) as Array<{
    primary_item_id: string;
    substitute_item_id: string;
    conversion_ratio: number;
    transition_days: number | null;
    notes: string | null;
  }>;
  const inventoryList = (inventoryRes.data ?? []) as Array<
    Pick<
      InventoryItem,
      | "id"
      | "name"
      | "unit"
      | "current_stock"
      | "market_avg_price"
      | "warehouse_id"
      | "density_kg_m3"
      | "shelf_life_days"
    >
  >;

  const inventoryMap = new Map(inventoryList.map(i => [i.id, i]));
  const warehouseMap = new Map(warehouses.map(w => [w.id, w]));

  // 1. Агрегуємо фактичні годування за 30 днів по кожному корму (план vs факт)
  const logsByItem = new Map<
    string,
    {
      totalActualQty: number;
      daysCount: number;
      fedCount: number;
      partialCount: number;
      skippedCount: number;
      recentNotes: string[];
    }
  >();

  for (const log of feedingLogs) {
    const entry = logsByItem.get(log.inventory_item_id) ?? {
      totalActualQty: 0,
      daysCount: 0,
      fedCount: 0,
      partialCount: 0,
      skippedCount: 0,
      recentNotes: [],
    };

    entry.totalActualQty = round(
      entry.totalActualQty + Number(log.quantity),
      3
    );
    entry.daysCount += 1;
    if (log.status === "fed") entry.fedCount += 1;
    else if (log.status === "partial") entry.partialCount += 1;
    else if (log.status === "skipped") entry.skippedCount += 1;

    if (log.notes && entry.recentNotes.length < 3) {
      entry.recentNotes.push(`${log.fed_at.slice(0, 10)}: ${log.notes}`);
    }

    logsByItem.set(log.inventory_item_id, entry);
  }

  let dailyProzorroCost = 0;
  let dailyPhysicalFeedKg = 0;
  let dailyDmiKg = 0;
  const dietItemIds = new Set<string>();
  const dailyDemandByItemForAnimal = new Map<string, number>();

  const dietNormsSummary = dietRows
    .filter(r => r.inventory_items !== null)
    .map(row => {
      const inv = row.inventory_items!;
      dietItemIds.add(inv.id);

      const dailyNorm = Number(row.daily_norm_quantity);
      dailyDemandByItemForAnimal.set(inv.id, dailyNorm);

      const marketPrice =
        inv.market_avg_price !== null ? Number(inv.market_avg_price) : null;
      const dailyCost =
        marketPrice && marketPrice > 0
          ? round(dailyNorm * marketPrice, 2)
          : null;

      if (dailyCost) {
        dailyProzorroCost += dailyCost;
      }

      const dmPercent = Number(inv.dry_matter_percent ?? 85);
      const itemDmiKg =
        inv.unit === "kg" ? round(dailyNorm * (dmPercent / 100), 3) : null;

      if (itemDmiKg !== null) {
        dailyPhysicalFeedKg += dailyNorm;
        dailyDmiKg += itemDmiKg;
      }

      const stats = logsByItem.get(inv.id);
      const plannedForLoggedDays = stats
        ? round(dailyNorm * stats.daysCount, 2)
        : 0;
      const compliancePercent =
        plannedForLoggedDays > 0 && stats
          ? round((stats.totalActualQty / plannedForLoggedDays) * 100, 1)
          : null;

      return {
        inventory_item_id: inv.id,
        itemName: inv.name,
        unit: inv.unit,
        dailyNormQty: dailyNorm,
        dryMatterPercent: dmPercent,
        dailyDmiKg: itemDmiKg,
        shelfLifeDays: inv.shelf_life_days ?? null,
        dietNote: row.notes,
        marketAvgPriceUah: marketPrice,
        dailyMarketCostUah: dailyCost,
        currentStockInZoo: Number(inv.current_stock),
        feedingLast30d: stats
          ? {
              recordsCount: stats.daysCount,
              plannedQty: plannedForLoggedDays,
              actualQty: stats.totalActualQty,
              compliancePercent,
              fedCount: stats.fedCount,
              partialCount: stats.partialCount,
              skippedCount: stats.skippedCount,
              recentNotes: stats.recentNotes,
            }
          : null,
      };
    });

  // 2. Безпечні замінники саме для кормів із раціону цієї тварини
  const safeSubstitutes = [];
  const validatorSubstituteRules: ValidatorSubstituteRule[] = [];

  for (const sub of allSubstitutes) {
    if (!dietItemIds.has(sub.primary_item_id)) continue;

    const primary = inventoryMap.get(sub.primary_item_id);
    const substitute = inventoryMap.get(sub.substitute_item_id);
    const dietEntry = dietNormsSummary.find(
      d => d.inventory_item_id === sub.primary_item_id
    );

    if (!primary || !substitute || !dietEntry) continue;

    const transitionDays = Number(sub.transition_days ?? 14);
    const primaryDaysRemaining =
      dietEntry.dailyNormQty > 0
        ? round(Number(primary.current_stock) / dietEntry.dailyNormQty, 1)
        : 0;

    validatorSubstituteRules.push({
      primaryItemId: primary.id,
      primaryName: primary.name,
      substituteItemId: substitute.id,
      substituteName: substitute.name,
      transitionDays,
      primaryDaysRemaining,
    });

    const primaryPrice =
      primary.market_avg_price !== null
        ? Number(primary.market_avg_price)
        : null;
    const subPrice =
      substitute.market_avg_price !== null
        ? Number(substitute.market_avg_price)
        : null;

    if (!primaryPrice || !subPrice) continue;

    const ratio = Number(sub.conversion_ratio);
    const effectiveSubPrice = round(subPrice * ratio, 2);
    const monthlySavings = round(
      (primaryPrice - effectiveSubPrice) * dietEntry.dailyNormQty * 30,
      2
    );

    if (monthlySavings > 0) {
      safeSubstitutes.push({
        primaryItemId: primary.id,
        substituteItemId: substitute.id,
        primaryName: primary.name,
        substituteName: substitute.name,
        conversionRatio: ratio,
        transitionDays,
        primaryPriceUah: primaryPrice,
        effectiveSubstitutePriceUah: effectiveSubPrice,
        estimatedMonthlySavingsForThisAnimalUah: monthlySavings,
        notes: sub.notes,
      });
    }
  }

  const weightKg = Number(animal.weight_kg);
  const roundedDmiKg = round(dailyDmiKg, 2);

  const contextPayload = {
    generatedAt: new Date().toISOString().slice(0, 10),
    animal: {
      id: animal.id,
      name: animal.name,
      species: animal.species,
      scientificName: animal.scientific_name,
      inventoryNumber: animal.inventory_number,
      gender: animal.gender,
      birthDate: animal.birth_date,
      status: animal.status,
      weightKg,
      bcsScore: animal.bcs_score ?? null,
      dietType: animal.diet_type,
      declaredDailyFoodNormKg: Number(animal.daily_food_norm_kg),
      dailyPhysicalFeedKg: round(dailyPhysicalFeedKg, 2),
      dailyDmiKg: roundedDmiKg,
      dmiPercentOfBodyWeight:
        weightKg > 0 && roundedDmiKg > 0
          ? round((roundedDmiKg / weightKg) * 100, 2)
          : null,
      manualEstimatedDailyCostUah: Number(animal.estimated_daily_cost),
      prozorroDailyRationCostUah: round(dailyProzorroCost, 2),
      isWinterHeatingRequired: Boolean(animal.is_winter_heating_required),
      keeperNotes: animal.notes,
    },
    enclosure: animal.enclosures ?? null,
    careGuidelines: animal.care_guidelines ?? null,
    dietNormsAndFeedingCompliance30d: dietNormsSummary,
    safeSubstitutes,
    previousHumanDecisions: priorDecisionsRes.data ?? [],
  };

  // Контекст обмежень Рівня 3 для перевірки біологічної безпеки й складів
  const itemsById = new Map<string, ValidatorItemConstraint>();
  for (const inv of inventoryList) {
    const wh = inv.warehouse_id ? warehouseMap.get(inv.warehouse_id) : null;
    const density =
      Number(inv.density_kg_m3) > 0 ? Number(inv.density_kg_m3) : 500;
    const dailyDemand = dailyDemandByItemForAnimal.get(inv.id) ?? 0;
    const daysRemaining =
      dailyDemand > 0 ? round(Number(inv.current_stock) / dailyDemand, 1) : 0;

    itemsById.set(inv.id, {
      id: inv.id,
      name: inv.name,
      unit: inv.unit,
      currentStock: Number(inv.current_stock),
      dailyDemand,
      daysRemaining,
      densityKgM3: density,
      shelfLifeDays: inv.shelf_life_days ?? null,
      warehouseId: wh?.id ?? null,
      warehouseName: wh?.name ?? null,
      warehouseFreeVolumeM3: wh?.freeVolumeM3 ?? null,
      maxExtraQtyByWarehouse: wh ? Math.floor(wh.freeVolumeM3 * density) : null,
      maxQtyByShelfLife:
        inv.shelf_life_days && dailyDemand > 0
          ? Math.max(
              0,
              Math.floor(
                dailyDemand * inv.shelf_life_days - Number(inv.current_stock)
              )
            )
          : null,
      marketAvgPrice:
        inv.market_avg_price !== null ? Number(inv.market_avg_price) : null,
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

  const careGuidelines = animal.care_guidelines as AnimalCareGuidelines | null;
  const animalsById = new Map<string, ValidatorAnimalConstraint>([
    [
      animal.id as string,
      {
        id: animal.id as string,
        name: animal.name as string,
        forbiddenFoods: careGuidelines?.forbidden_foods ?? [],
      },
    ],
  ]);

  const constraintsCtx: HardConstraintsContext = {
    itemsById,
    warehousesById,
    substituteRules: validatorSubstituteRules,
    animalsById,
    maxAnnualFeedBudgetUah:
      dailyProzorroCost > 0 ? round(dailyProzorroCost * 365, 2) : undefined,
  };

  // Рівень 2 (генерація) + Рівень 3 (валідація й автоматичний цикл коригування)
  let { audit, modelUsed } =
    await generateAnimalAuditWithGemini(contextPayload);
  let attempts = 1;

  const initialValidation = validateAiAuditPlan(audit, constraintsCtx);
  let finalValidation = initialValidation;
  let autoCorrected = false;
  let clampedAdjustments: string[] = [];

  if (!initialValidation.passed) {
    const correctionPrompt = formatCorrectionPrompt(
      initialValidation.allViolations
    );
    const retryRes = await generateAnimalAuditWithGemini(contextPayload, {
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

  const validInventoryIds = new Set(inventoryList.map(i => i.id));

  const { data: runRow, error: runError } = await supabase
    .from("ai_audit_runs")
    .insert({
      scope: "animal",
      animal_id: animalId,
      model_used: modelUsed,
      executive_summary: audit.executive_summary,
      estimated_savings_uah: Number(audit.estimated_savings_uah.toFixed(2)),
      recommendations_count: audit.recommendations.length,
      validation_report: validationReport,
    })
    .select("*")
    .single();

  if (runError || !runRow) {
    throw new Error(`Помилка збереження аудиту тварини: ${runError?.message}`);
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
    animal_id: animalId,
    inventory_item_id:
      rec.inventory_item_id && validInventoryIds.has(rec.inventory_item_id)
        ? rec.inventory_item_id
        : null,
    expense_id: null,
  }));

  const { data: insertedRecs, error: recError } = await supabase
    .from("ai_recommendations")
    .insert(recommendationsPayload)
    .select(
      "*, animals(id, name, inventory_number), inventory_items(id, name, unit), expenses(id, vendor, invoice_number)"
    );

  if (recError) {
    throw new Error(
      `Помилка збереження рекомендацій по тварині: ${recError.message}`
    );
  }

  return {
    run: runRow as AiAuditRun,
    recommendations: (insertedRecs ?? []) as unknown as AiRecommendation[],
  };
}
