import { google } from "@ai-sdk/google";
import { generateText, Output } from "ai";
import {
  aiGeneratedAuditSchema,
  type AiGeneratedAudit,
} from "@/shared/schemas/ai-analytics";

const CANDIDATE_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-2.0-flash",
];

export interface AuditCorrectionFeedback {
  previousAudit: AiGeneratedAudit;
  correctionPrompt: string;
}

export async function generateGlobalAuditWithGemini(
  contextPayload: Record<string, unknown>,
  correctionFeedback?: AuditCorrectionFeedback
): Promise<{ audit: AiGeneratedAudit; modelUsed: string }> {
  const systemPrompt = `
You are a calm, thoughtful operations and procurement advisor for the zoo ERP system.
Analyze the provided JSON snapshot of the zoo's location, settings, inventory runway, warehouse capacity (m³), Level 1 seasonal price forecasts (Holt-Winters), pending invoices, Prozorro benchmarks, feed substitutes, and animal statuses.

TONE & STYLE (VERY IMPORTANT):
- Write ALL Ukrainian text (executive_summary, title, explanation, action_step) in a polite, collegial, advisory tone — never commanding or alarmist.
- The human manager always makes the final decision. Avoid imperative commands like "Терміново купіть", "Негайно відхиліть", "Зупиніть".
- Prefer helpful, grounded phrasing such as:
  • "У нас залишилося моркви орієнтовно на 2.2 дні. Бажано звернутися до ТОВ «...» (Київська область) та обговорити умови поставки — за даними Prozorro, можливо, вдасться заощадити близько 1 200 ₴."
  • "У накладній ПФ-9041 ціна на яловичину перевищує середньоринкову на 28%. Варто уточнити умови у постачальника або розглянути альтернативні пропозиції перед погодженням."

GEOGRAPHY & SUPPLIERS RULES:
- Pay close attention to "zooLocation.region" (and city).
- Always prioritize suppliers from "localProzorroSuppliers" (same region) when suggesting who to contact.
- Only mention "otherRegionCheapestSupplier" if no local suppliers are available OR if the price difference is substantial — and always explicitly mention their region and advise checking delivery/logistics costs before deciding.

ACCURACY, FORECASTING & HARD CONSTRAINTS RULES:
1. NEVER invent numbers, prices, suppliers, invoice numbers, or animal names. Use ONLY facts present in the JSON context.
2. Suggest feed substitutions ONLY from the provided "profitableSubstitutes" list. Never invent dietary replacements on your own.
3. Connect cross-module facts when relevant (low stock + Level 1 seasonal price surge in "level1Forecast.highVolatilityAlerts" + overpaid pending invoice + local Prozorro supplier or substitute).
4. Respect "previousHumanDecisions" (dismissed or deferred recommendations and team notes). Do not repeat explicitly dismissed suggestions unless the situation became critical.
5. Copy the exact UUID into animal_id, inventory_item_id, or expense_id when a recommendation relates to a specific entity; otherwise set to null.
6. Produce 3 to 6 non-redundant recommendations sorted from highest priority to lowest.
7. Respect warehouse and shelf-life limits: NEVER recommend ordering more than "maxExtraQtyByWarehouse" or "maxQtyByShelfLife" when those limits are provided. Ensure that multiple procurement recommendations sharing the same warehouse do not exceed its "freeVolumeM3" in total. Mention the target warehouse name where relevant.
8. Respect feed transition buffers: if suggesting a feed substitution where "hasTransitionBuffer" is false (primaryDaysRemaining < transitionDays), explicitly warn that remaining stock is shorter than the required gradual adaptation period and advise ordering a small bridge batch of the primary feed first.
9. STRUCTURED VALIDATION FIELDS (CRITICAL FOR LEVEL 3 VALIDATOR):
   - For every "procurement" recommendation: set "recommended_quantity" to the exact numeric order quantity in the item's base unit (must stay within warehouse & shelf-life limits); otherwise set to null.
   - For every "substitution" recommendation: set "inventory_item_id" to "primary_item_id", "proposed_substitute_item_id" to the exact "substitute_item_id" from "profitableSubstitutes", and "planned_transition_days" to at least "transitionDays"; otherwise set both to null.
   - Never recommend adding any food listed in an animal's "forbiddenFoods" (if provided).
`;

  const userPrompt = `Here is the current operational snapshot of the zoo:\n\n${JSON.stringify(
    contextPayload,
    null,
    2
  )}`;

  const messages: Array<{ role: "user" | "assistant"; content: string }> = [
    { role: "user", content: userPrompt },
  ];

  if (correctionFeedback) {
    messages.push(
      {
        role: "assistant",
        content: JSON.stringify(correctionFeedback.previousAudit),
      },
      {
        role: "user",
        content: correctionFeedback.correctionPrompt,
      }
    );
  }

  let lastError: unknown = null;

  for (const modelId of CANDIDATE_MODELS) {
    try {
      const { output } = await generateText({
        model: google(modelId),
        system: systemPrompt,
        messages,
        output: Output.object({
          schema: aiGeneratedAuditSchema,
        }),
        maxRetries: 1,
      });

      return { audit: output, modelUsed: modelId };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error("Усі моделі Gemini тимчасово перевантажені.");
}
