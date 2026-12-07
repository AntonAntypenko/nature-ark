import type {
  AiGeneratedAudit,
  ConstraintViolation,
} from "@/shared/schemas/ai-analytics";

export interface ValidatorItemConstraint {
  id: string;
  name: string;
  unit: string;
  currentStock: number;
  dailyDemand: number;
  daysRemaining: number;
  densityKgM3: number;
  shelfLifeDays: number | null;
  warehouseId: string | null;
  warehouseName: string | null;
  warehouseFreeVolumeM3: number | null;
  maxExtraQtyByWarehouse: number | null;
  maxQtyByShelfLife: number | null;
  marketAvgPrice: number | null;
}

export interface ValidatorWarehouseConstraint {
  id: string;
  name: string;
  freeVolumeM3: number;
  capacityM3: number;
}

export interface ValidatorSubstituteRule {
  primaryItemId: string;
  primaryName: string;
  substituteItemId: string;
  substituteName: string;
  transitionDays: number;
  primaryDaysRemaining: number;
}

export interface ValidatorAnimalConstraint {
  id: string;
  name: string;
  forbiddenFoods: string[];
}

export interface HardConstraintsContext {
  itemsById: Map<string, ValidatorItemConstraint>;
  warehousesById: Map<string, ValidatorWarehouseConstraint>;
  substituteRules: ValidatorSubstituteRule[];
  animalsById: Map<string, ValidatorAnimalConstraint>;
  maxAnnualFeedBudgetUah?: number;
}

export interface ValidationOutcome {
  passed: boolean;
  hardViolations: ConstraintViolation[];
  warnings: ConstraintViolation[];
  allViolations: ConstraintViolation[];
  checksPerformed: string[];
}

function round(val: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/[«»"'.,;:!?()]/g, " ");
}

/**
 * Витягує ключові корені слів заборонених продуктів (довжина >= 4 символи)
 * для детермінованої перевірки біологічної безпеки EAZA.
 */
function extractForbiddenTokens(forbiddenList: string[]): Array<{
  original: string;
  stems: string[];
}> {
  const stopWords = new Set([
    "продукти",
    "корми",
    "їжа",
    "заборонено",
    "небажано",
    "обмежити",
    "велика",
    "кількість",
    "високий",
    "вміст",
    "надлишок",
  ]);

  return forbiddenList
    .map(original => {
      const words = normalizeText(original)
        .split(/\s+/)
        .filter(w => w.length >= 4 && !stopWords.has(w));
      const stems = words.map(w => (w.length >= 6 ? w.slice(0, 5) : w));
      return { original, stems };
    })
    .filter(entry => entry.stems.length > 0);
}

/**
 * Перевіряє, чи містить рекомендація позитивну пропозицію додати заборонений продукт
 * (ігнорує формулювання із запереченням на кшталт "виключити", "прибрати", "заборонено").
 */
function textProposesForbiddenFood(
  actionText: string,
  forbiddenEntry: { original: string; stems: string[] }
): boolean {
  const normalized = normalizeText(actionText);
  const matchedStem = forbiddenEntry.stems.find(stem =>
    normalized.includes(stem)
  );
  if (!matchedStem) return false;

  const negationMarkers = [
    "не давати",
    "не згодовувати",
    "не додавати",
    "виключ",
    "прибра",
    "заборон",
    "уника",
    "обмеж",
    "зменш",
    "скорот",
    "відмов",
    "замінити ",
  ];

  // Якщо у тексті дії йдеться про виключення або зменшення — це коректна порада
  const hasNegation = negationMarkers.some(marker =>
    normalized.includes(marker)
  );
  if (hasNegation) return false;

  const positiveFeedMarkers = [
    "додати",
    "ввести",
    "закупити",
    "годувати",
    "давати",
    "перейти на",
    "замінити на",
  ];

  return positiveFeedMarkers.some(marker => normalized.includes(marker));
}

export function validateAiAuditPlan(
  audit: AiGeneratedAudit,
  ctx: HardConstraintsContext
): ValidationOutcome {
  const violations: ConstraintViolation[] = [];
  const checksPerformed: string[] = [
    "Фізична місткість складів (Vmax, м³) та сумарне навантаження",
    "Ліміти терміну придатності та біохімічної стабільності кормів",
    "Матриця допустимих замін та буфер поступової адаптації (D_адапт)",
    "Біологічна безпека EAZA (перевірка заборонених продуктів) і бюджетні межі",
  ];

  // Акумулятор сумарного об'єму покупок по кожному складу (перевірка Vmax сукупно)
  const cumulativeVolumeByWarehouse = new Map<
    string,
    { totalAddedM3: number; recIndices: number[]; itemNames: string[] }
  >();

  audit.recommendations.forEach((rec, index) => {
    const item = rec.inventory_item_id
      ? ctx.itemsById.get(rec.inventory_item_id)
      : undefined;

    // 1. Перевірка складських і термінових лімітів для закупівель
    if (
      rec.category === "procurement" &&
      item &&
      typeof rec.recommended_quantity === "number" &&
      rec.recommended_quantity > 0
    ) {
      const qty = rec.recommended_quantity;
      const addedVolumeM3 = round(qty / item.densityKgM3, 3);

      // 1a. Індивідуальний ліміт вільної місткості складу
      if (
        item.maxExtraQtyByWarehouse !== null &&
        qty > item.maxExtraQtyByWarehouse
      ) {
        violations.push({
          recommendationIndex: index,
          recommendationTitle: rec.title,
          code: "WAREHOUSE_CAPACITY_EXCEEDED",
          severity: "hard",
          message: `Закупівля ${qty} ${item.unit} «${item.name}» (${addedVolumeM3} м³) перевищує вільний об'єм складу «${item.warehouseName}» (${item.warehouseFreeVolumeM3} м³, макс. ${item.maxExtraQtyByWarehouse} ${item.unit}).`,
          suggestedFix: `Зменшіть recommended_quantity до не більше ніж ${item.maxExtraQtyByWarehouse} ${item.unit} або розбийте поставку на кілька етапів.`,
        });
      }

      // 1b. Накопичуємо об'єм для сумарної перевірки по складу
      if (item.warehouseId) {
        const acc = cumulativeVolumeByWarehouse.get(item.warehouseId) ?? {
          totalAddedM3: 0,
          recIndices: [],
          itemNames: [],
        };
        acc.totalAddedM3 = round(acc.totalAddedM3 + addedVolumeM3, 3);
        acc.recIndices.push(index);
        acc.itemNames.push(item.name);
        cumulativeVolumeByWarehouse.set(item.warehouseId, acc);
      }

      // 1c. Перевірка терміну придатності (біохімічна стабільність)
      if (item.shelfLifeDays !== null && item.dailyDemand > 0) {
        const totalStockAfter = item.currentStock + qty;
        const daysAfterOrder = round(totalStockAfter / item.dailyDemand, 1);

        if (daysAfterOrder > item.shelfLifeDays) {
          const maxSafeOrder = Math.max(
            0,
            Math.floor(
              item.dailyDemand * item.shelfLifeDays - item.currentStock
            )
          );
          violations.push({
            recommendationIndex: index,
            recommendationTitle: rec.title,
            code: "SHELF_LIFE_EXCEEDED",
            severity: "hard",
            message: `Після закупівлі ${qty} ${item.unit} «${item.name}» запас становитиме ${daysAfterOrder} дн., що перевищує термін придатності (${item.shelfLifeDays} дн.).`,
            suggestedFix: `Обмежте recommended_quantity до максимум ${maxSafeOrder} ${item.unit}, щоб уникнути псування продукції.`,
          });
        }
      }
    }

    // 2. Перевірка матриці замін і часового буфера адаптації (D_адапт)
    if (rec.category === "substitution") {
      const matchingRule = ctx.substituteRules.find(rule => {
        if (rec.inventory_item_id && rec.proposed_substitute_item_id) {
          return (
            rule.primaryItemId === rec.inventory_item_id &&
            rule.substituteItemId === rec.proposed_substitute_item_id
          );
        }
        if (rec.inventory_item_id) {
          return rule.primaryItemId === rec.inventory_item_id;
        }
        return false;
      });

      if (rec.proposed_substitute_item_id && !matchingRule) {
        violations.push({
          recommendationIndex: index,
          recommendationTitle: rec.title,
          code: "UNAUTHORIZED_SUBSTITUTION",
          severity: "hard",
          message: `Запропонована заміна (substitute_id=${rec.proposed_substitute_item_id}) відсутня у затвердженій матриці безпечних замінників feed_substitutes.`,
          suggestedFix:
            "Використовуйте виключно пари замінників із наданого списку profitableSubstitutes / safeSubstitutes або видаліть цю рекомендацію.",
        });
      }

      if (matchingRule) {
        if (
          typeof rec.planned_transition_days === "number" &&
          rec.planned_transition_days < matchingRule.transitionDays
        ) {
          violations.push({
            recommendationIndex: index,
            recommendationTitle: rec.title,
            code: "TRANSITION_BUFFER_TOO_SHORT",
            severity: "hard",
            message: `Запропонований період переходу (${rec.planned_transition_days} дн.) для заміни «${matchingRule.primaryName}» → «${matchingRule.substituteName}» менший за регламентований буфер адаптації D_адапт (${matchingRule.transitionDays} дн.).`,
            suggestedFix: `Встановіть planned_transition_days не менше ${matchingRule.transitionDays} дн. та опишіть поступовий перехід у action_step.`,
          });
        }

        // Якщо залишок основного корму коротший за D_адапт — перевіряємо, чи згадано перехідну партію
        if (
          matchingRule.primaryDaysRemaining > 0 &&
          matchingRule.primaryDaysRemaining < matchingRule.transitionDays
        ) {
          const combined = normalizeText(
            `${rec.explanation} ${rec.action_step}`
          );
          const mentionsBridge =
            combined.includes("перехід") ||
            combined.includes("буфер") ||
            combined.includes("поступов") ||
            combined.includes("дозакуп") ||
            combined.includes("адапт");

          if (!mentionsBridge) {
            violations.push({
              recommendationIndex: index,
              recommendationTitle: rec.title,
              code: "MISSING_BRIDGE_ORDER_WARNING",
              severity: "warning",
              message: `Залишок «${matchingRule.primaryName}» (${matchingRule.primaryDaysRemaining} дн.) менший за період адаптації (${matchingRule.transitionDays} дн.), але порада не попереджає про необхідність перехідної партії.`,
              suggestedFix:
                "Додайте в action_step застереження про закупівлю невеликої перехідної партії базового корму для плавної адаптації.",
            });
          }
        }
      }
    }

    // 3. Біологічна безпека: перевірка заборонених продуктів із EAZA care_guidelines
    if (rec.animal_id) {
      const animal = ctx.animalsById.get(rec.animal_id);
      if (animal && animal.forbiddenFoods.length > 0) {
        const forbiddenEntries = extractForbiddenTokens(animal.forbiddenFoods);

        // Перевіряємо назву запропонованого замінника
        const proposedSubItem = rec.proposed_substitute_item_id
          ? ctx.itemsById.get(rec.proposed_substitute_item_id)
          : undefined;

        for (const entry of forbiddenEntries) {
          const subMatchesForbidden =
            proposedSubItem &&
            entry.stems.some(s =>
              normalizeText(proposedSubItem.name).includes(s)
            );

          if (
            subMatchesForbidden ||
            textProposesForbiddenFood(rec.action_step, entry)
          ) {
            violations.push({
              recommendationIndex: index,
              recommendationTitle: rec.title,
              code: "FORBIDDEN_FOOD_RECOMMENDED",
              severity: "hard",
              message: `Рекомендація для тварини «${animal.name}» суперечить обмеженню EAZA care_guidelines: заборонений продукт «${entry.original}».`,
              suggestedFix: `Виключіть пропозицію щодо «${entry.original}» для тварини «${animal.name}» відповідно до завантаженого регламенту EAZA.`,
            });
            break;
          }
        }
      }
    }

    // 4. Адекватність фінансової оцінки економії
    if (
      typeof rec.potential_impact_uah === "number" &&
      ctx.maxAnnualFeedBudgetUah &&
      ctx.maxAnnualFeedBudgetUah > 0 &&
      rec.potential_impact_uah > ctx.maxAnnualFeedBudgetUah
    ) {
      violations.push({
        recommendationIndex: index,
        recommendationTitle: rec.title,
        code: "UNREALISTIC_SAVINGS_ESTIMATE",
        severity: "warning",
        message: `Заявлена економія (${rec.potential_impact_uah} ₴) перевищує річний розрахунковий кормовий бюджет (${ctx.maxAnnualFeedBudgetUah} ₴).`,
        suggestedFix:
          "Перерахуйте potential_impact_uah на основі точних чисел із наданого контексту.",
      });
    }
  });

  // 1d. Перевірка сумарного об'єму закупівель на один і той самий склад
  for (const [whId, acc] of cumulativeVolumeByWarehouse.entries()) {
    if (acc.recIndices.length < 2) continue;
    const wh = ctx.warehousesById.get(whId);
    if (!wh) continue;

    if (acc.totalAddedM3 > wh.freeVolumeM3) {
      const lastIdx = acc.recIndices[acc.recIndices.length - 1];
      violations.push({
        recommendationIndex: lastIdx,
        recommendationTitle:
          audit.recommendations[lastIdx]?.title ?? "Сумарна закупівля",
        code: "CUMULATIVE_WAREHOUSE_CAPACITY_EXCEEDED",
        severity: "hard",
        message: `Сумарний об'єм рекомендованих закупівель на склад «${wh.name}» (${acc.itemNames.join(", ")}) становить ${acc.totalAddedM3} м³, що перевищує доступні ${wh.freeVolumeM3} м³.`,
        suggestedFix: `Скоригуйте recommended_quantity позицій для складу «${wh.name}» так, щоб їхній сумарний об'єм не перевищував ${wh.freeVolumeM3} м³.`,
      });
    }
  }

  const hardViolations = violations.filter(v => v.severity === "hard");
  const warnings = violations.filter(v => v.severity === "warning");

  return {
    passed: hardViolations.length === 0,
    hardViolations,
    warnings,
    allViolations: violations,
    checksPerformed,
  };
}

/**
 * Формує структурований зворотний зв'язок для автоматичного циклу коригування в Gemini.
 */
export function formatCorrectionPrompt(
  violations: ConstraintViolation[]
): string {
  const lines = violations.map(
    (v, idx) =>
      `${idx + 1}. [${v.code}] Рекомендація «${v.recommendationTitle}»: ${v.message}\n   Як виправити: ${v.suggestedFix}`
  );

  return [
    "Рівень 3 (Детермінований валідатор жорстких обмежень) заблокував попередній варіант рекомендацій через такі порушення:",
    ...lines,
    "",
    "Будь ласка, згенеруйте виправлений JSON-план, у якому ВСІ зазначені порушення усунуто, зберігаючи той самий ввічливий дорадчий тон українською мовою.",
  ].join("\n");
}

/**
 * Остання детермінована лінія захисту: якщо навіть після повторної генерації
 * залишились hard-порушення обсягів або небезпечні заміни, система примусово
 * приводить їх до безпечних меж перед збереженням у БД.
 */
export function applyDeterministicSafetyClamps(
  audit: AiGeneratedAudit,
  ctx: HardConstraintsContext
): {
  sanitizedAudit: AiGeneratedAudit;
  clampedAdjustments: string[];
} {
  const clampedAdjustments: string[] = [];
  const remainingFreeByWarehouse = new Map<string, number>();
  for (const [id, wh] of ctx.warehousesById.entries()) {
    remainingFreeByWarehouse.set(id, wh.freeVolumeM3);
  }

  const sanitizedRecs = audit.recommendations.map(rec => {
    const copy = { ...rec };
    const item = copy.inventory_item_id
      ? ctx.itemsById.get(copy.inventory_item_id)
      : undefined;

    // 1. Детерміноване обмеження обсягу закупівлі за складом (Vmax) та терміном зберігання
    if (
      copy.category === "procurement" &&
      item &&
      typeof copy.recommended_quantity === "number" &&
      copy.recommended_quantity > 0
    ) {
      let safeQty = copy.recommended_quantity;

      if (item.shelfLifeDays !== null && item.dailyDemand > 0) {
        const maxByShelf = Math.max(
          0,
          Math.floor(item.dailyDemand * item.shelfLifeDays - item.currentStock)
        );
        if (safeQty > maxByShelf) {
          safeQty = maxByShelf;
        }
      }

      if (item.warehouseId) {
        const freeM3 = remainingFreeByWarehouse.get(item.warehouseId) ?? 0;
        const maxByWh = Math.max(0, Math.floor(freeM3 * item.densityKgM3));
        if (safeQty > maxByWh) {
          safeQty = maxByWh;
        }
        const usedM3 = round(safeQty / item.densityKgM3, 3);
        remainingFreeByWarehouse.set(
          item.warehouseId,
          round(Math.max(0, freeM3 - usedM3), 3)
        );
      }

      if (safeQty < copy.recommended_quantity) {
        clampedAdjustments.push(
          `«${item.name}»: обсяг закупівлі автоматично обмежено з ${copy.recommended_quantity} до ${safeQty} ${item.unit} за лімітом складу / терміну придатності.`
        );
        copy.recommended_quantity = safeQty;
        copy.action_step = `${copy.action_step} [Валідатор Рівня 3: безпечний ліміт одноразової партії обмежено до ${safeQty} ${item.unit}.]`;
      }
    }

    // 2. Детерміноване коригування періоду адаптації D_адапт
    if (copy.category === "substitution" && copy.inventory_item_id) {
      const rule = ctx.substituteRules.find(
        r =>
          r.primaryItemId === copy.inventory_item_id &&
          (!copy.proposed_substitute_item_id ||
            r.substituteItemId === copy.proposed_substitute_item_id)
      );
      if (
        rule &&
        typeof copy.planned_transition_days === "number" &&
        copy.planned_transition_days < rule.transitionDays
      ) {
        clampedAdjustments.push(
          `«${rule.primaryName}»: період адаптації підвищено з ${copy.planned_transition_days} до регламентних ${rule.transitionDays} дн.`
        );
        copy.planned_transition_days = rule.transitionDays;
      }
    }

    return copy;
  });

  return {
    sanitizedAudit: {
      ...audit,
      recommendations: sanitizedRecs,
    },
    clampedAdjustments,
  };
}
