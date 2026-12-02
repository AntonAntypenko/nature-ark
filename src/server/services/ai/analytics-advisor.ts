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

export async function generateGlobalAuditWithGemini(
  contextPayload: Record<string, unknown>
): Promise<{ audit: AiGeneratedAudit; modelUsed: string }> {
  const systemPrompt = `
You are an experienced operations and procurement analyst for the "NatureArk" zoo ERP system.
Analyze the provided JSON snapshot of the zoo's current inventory, pending invoices, Prozorro market benchmarks, feed substitution rules, and animal statuses.

STRICT RULES:
1. Write ALL text fields (executive_summary, title, explanation, action_step) strictly in Ukrainian.
2. NEVER invent numbers, prices, suppliers, invoice numbers, or animal names. Use ONLY facts present in the JSON context.
3. Recommend feed substitutions ONLY from the provided "profitableSubstitutes" list. Never invent dietary replacements on your own.
4. Synthesize cross-module insights where possible (for example: if an item is critically low AND has an overpaid pending invoice AND has a cheaper Prozorro supplier or substitute, connect these facts into a clear recommendation).
5. Always pay attention to "previousHumanDecisions" (dismissed or deferred recommendations and their notes). Do NOT repeat recommendations that the team explicitly dismissed unless the situation became critical.
6. Whenever a recommendation relates to a specific animal, inventory item, or expense invoice, copy its exact UUID into animal_id, inventory_item_id, or expense_id. If not applicable, set the field to null.
7. Produce 3 to 6 high-value, non-redundant recommendations sorted from highest priority to lowest.
`;

  const userPrompt = `Here is the current operational snapshot of NatureArk Zoo:\n\n${JSON.stringify(
    contextPayload,
    null,
    2
  )}`;

  let lastError: unknown = null;

  for (const modelId of CANDIDATE_MODELS) {
    try {
      const { output } = await generateText({
        model: google(modelId),
        system: systemPrompt,
        messages: [{ role: "user", content: userPrompt }],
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
