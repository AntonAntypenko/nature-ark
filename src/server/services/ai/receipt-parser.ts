import { google } from "@ai-sdk/google";
import { generateText, Output } from "ai";
import {
  parsedReceiptSchema,
  ParsedReceipt,
} from "@/shared/schemas/ai-receipt";

const CANDIDATE_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-2.0-flash",
];

export async function parseReceiptWithGemini(input: {
  imageBase64?: string;
  mimeType?: string;
  text?: string;
  inventoryCatalog?: string;
}): Promise<ParsedReceipt> {
  const systemPrompt = `
You are a financial assistant and analyst for the "NatureArk" zoo.
Your task is to analyze the provided receipt, invoice, or order text and extract accurate accounting data from it.

Category classification rules:
- "feed" - any nutrition, feed, hay, meat, fish, vitamin supplements.
- "veterinary" - vaccines, medications, veterinary services.
- "utilities" - electricity, gas, heating, water supply expenses.
- "logistics" - animal delivery, freight transportation.
- "maintenance" - repair of fences, cages, inventory.

UNIT & PACKAGING NORMALIZATION RULES (CRITICAL):
1. When a line item matches a catalog item, normalize "quantity" and "unit_price" to that catalog item's base unit (usually "kg", "liter", or "piece").
2. Convert weight units automatically into kilograms (kg):
   - Metric tons ("т", "тонн") -> multiply quantity by 1000, divide unit_price by 1000.
   - Grams ("г", "гр") -> divide quantity by 1000, multiply unit_price by 1000.
   - Packaged goods with explicit weight per package (e.g., "Комбікорм 4 мішки по 25 кг", "Сіно 10 тюків по 20 кг", "Риба ящик 15 кг") -> compute total weight in kg (e.g., 4 * 25 = 100 kg) as "quantity", and compute the normalized price per 1 kg as "unit_price = total_price / quantity".
3. Always ensure mathematical consistency: quantity * unit_price ≈ total_price (rounded to 2 decimal places).
4. Return dates strictly in YYYY-MM-DD format. If the receipt number is missing, leave it empty or omit it.
${
  input.inventoryCatalog
    ? `
Here is our current inventory catalog in JSON format:
${input.inventoryCatalog}

Your task for the inventory_item_id field: for each item in the receipt, try to find the best semantic match in the catalog above.
Pay attention to synonyms (for example, "Яловичина 1 гатунку" and "Яловичина на кістці").
If a match is found, insert the corresponding 'id' into the 'inventory_item_id' field and normalize quantity/unit_price to that item's 'unit'.
If there are no good matches or it is a new service (for example, delivery), be sure to return null for 'inventory_item_id'.`
    : ""
}
`;

  const messages: any[] = [];

  if (input.imageBase64 && input.mimeType) {
    if (input.mimeType.startsWith("image/")) {
      messages.push({
        role: "user",
        content: [
          {
            type: "text",
            text: "Extract and normalize all accounting data from this receipt / invoice image.",
          },
          {
            type: "image",
            image: input.imageBase64,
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
            text: "Extract and normalize all accounting data from this receipt / invoice document.",
          },
          {
            type: "file",
            data: input.imageBase64,
            mediaType: input.mimeType,
          },
        ],
      });
    }
  } else if (input.text) {
    messages.push({
      role: "user",
      content: `Extract and normalize structured data from the following text:\n\n${input.text}`,
    });
  } else {
    throw new Error("Missing payload");
  }

  let lastError: unknown = null;

  for (const modelId of CANDIDATE_MODELS) {
    try {
      const { output } = await generateText({
        model: google(modelId),
        system: systemPrompt,
        messages,
        output: Output.object({
          schema: parsedReceiptSchema,
        }),
        maxRetries: 1,
      });

      return output;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error("All available Gemini models are overloaded.");
}
