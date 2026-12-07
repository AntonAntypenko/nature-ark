import { google } from "@ai-sdk/google";
import { generateText, Output } from "ai";
import {
  extractedCareGuidelinesSchema,
  type ExtractedCareGuidelines,
} from "@/shared/schemas/animal";
import {
  aiGeneratedAuditSchema,
  type AiGeneratedAudit,
} from "@/shared/schemas/ai-analytics";
import type { AuditCorrectionFeedback } from "@/server/services/ai/analytics-advisor";

const CANDIDATE_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-2.0-flash",
];

export async function extractCareGuidelinesWithGemini(input: {
  animalName: string;
  species: string;
  fileBase64?: string;
  mimeType?: string;
  text?: string;
}): Promise<{ guidelines: ExtractedCareGuidelines; modelUsed: string }> {
  const systemPrompt = `
You are a veterinary and zoo care assistant for the "NatureArk" zoo ERP system.
Your task is to read the provided care guide, veterinary memo, or feeding instruction for the animal "${input.animalName}" (${input.species}) and extract a concise, structured Ukrainian care summary.

RULES:
1. Write ALL output fields strictly in Ukrainian.
2. Extract ONLY facts present in the document. If a section is not mentioned in the source, state briefly "У документі не вказано" (or return an empty array for lists).
3. Pay special attention to: recommended foods and portions, forbidden or dangerous foods, fasting days, seasonal changes, temperature/heating requirements, and health precautions.
4. Keep bullet items short, concrete, and practical for zookeepers and future AI ration audits.
`;

  const messages: any[] = [];

  if (input.text) {
    messages.push({
      role: "user",
      content: `Витягни структуровану пам'ятку догляду з цього тексту:\n\n${input.text}`,
    });
  } else if (input.fileBase64 && input.mimeType) {
    if (input.mimeType.startsWith("image/")) {
      messages.push({
        role: "user",
        content: [
          {
            type: "text",
            text: "Проаналізуй це зображення інструкції з догляду та витягни структуровану пам'ятку.",
          },
          {
            type: "image",
            image: input.fileBase64,
            mimeType: input.mimeType,
          },
        ],
      });
    } else {
      messages.push({
        role: "user",
        content: [
          {
            type: "text",
            text: "Проаналізуй цей документ з рекомендаціями щодо догляду за твариною та витягни структуровану пам'ятку.",
          },
          {
            type: "file",
            data: input.fileBase64,
            mediaType: input.mimeType,
          },
        ],
      });
    }
  } else {
    throw new Error("Не передано файл або текст для аналізу.");
  }

  let lastError: unknown = null;

  for (const modelId of CANDIDATE_MODELS) {
    try {
      const { output } = await generateText({
        model: google(modelId),
        system: systemPrompt,
        messages,
        output: Output.object({
          schema: extractedCareGuidelinesSchema,
        }),
        maxRetries: 1,
      });

      return { guidelines: output, modelUsed: modelId };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error("Усі моделі Gemini тимчасово перевантажені.");
}

export async function generateAnimalAuditWithGemini(
  contextPayload: Record<string, unknown>,
  correctionFeedback?: AuditCorrectionFeedback
): Promise<{ audit: AiGeneratedAudit; modelUsed: string }> {
  const systemPrompt = `
You are a thoughtful zoo nutritionist and animal welfare advisor for the "NatureArk" zoo ERP system.
Analyze the provided JSON profile of ONE specific animal: its biological parameters, enclosure conditions, active diet norms, 30-day actual feeding logs (plan vs fact), uploaded care guidelines (if available), keeper notes, and safe feed substitution options.

TONE & STYLE (VERY IMPORTANT):
- Write ALL Ukrainian text (executive_summary, title, explanation, action_step) in a polite, collegial, advisory tone — never commanding or alarmist.
- The zookeeper or veterinarian always makes the final decision. Use phrasing like "Варто звернути увагу...", "Бажано узгодити з ветеринаром...", "Можливо, є сенс переглянути...".

WHAT TO CHECK:
1. Care guidelines compliance (if "careGuidelines" is present): compare active "dietNorms" and enclosure conditions against recommended/forbidden foods, fasting days, and housing requirements from the document.
2. Plan vs Fact feeding compliance: review "feedingCompliance30d" — highlight frequent "partial" or "skipped" feedings, significant underfeeding/overfeeding, or recurring appetite notes (especially if animal status is "sick", "quarantine", or "recovery").
3. Housing & welfare: check whether "isWinterHeatingRequired" matches "enclosure.hasHeatingSystem" and check any keeper "notes".
4. Cost & safe substitution: compare Prozorro ration cost vs manual "estimatedDailyCost", and suggest a substitution ONLY from "safeSubstitutes" AND ONLY if it does not contradict "careGuidelines.forbidden_foods" or animal health status.
5. Body condition (BCS 1-10) & Dry Matter Intake (DMI): check "animal.bcsScore" (5 is optimal; <=4 indicates underweight, >=7 indicates overweight) together with "animal.dailyDmiKg" and "animal.dmiPercentOfBodyWeight". When suggesting a substitute from "safeSubstitutes", always respect the required gradual adaptation buffer ("transitionDays" days).

STRICT ACCURACY & LEVEL 3 VALIDATION RULES:
1. NEVER invent numbers, feed items, medical diagnoses, or guidelines not present in the JSON context.
2. Set "animal_id" to the exact UUID from "animal.id" for every recommendation.
3. If a recommendation concerns a specific feed item, copy its exact UUID into "inventory_item_id"; otherwise set to null. Always set "expense_id" to null.
4. For every "substitution" recommendation: set "inventory_item_id" to "primaryItemId", "proposed_substitute_item_id" to the exact "substituteItemId" from "safeSubstitutes", and "planned_transition_days" to at least "transitionDays"; otherwise set both to null.
5. For any "procurement" recommendation: set "recommended_quantity" to a positive number within warehouse and shelf-life limits; otherwise set to null.
6. Respect "previousHumanDecisions" (do not repeat explicitly dismissed suggestions unless conditions worsened).
7. Produce 2 to 5 focused, practical recommendations sorted from highest priority to lowest.
`;

  const userPrompt = `Here is the detailed 30-day operational profile for this animal:\n\n${JSON.stringify(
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
