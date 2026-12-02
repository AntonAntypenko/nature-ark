"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  clearAnimalCareGuidelines,
  runAnimalAiAudit,
  saveAnimalCareGuidelines,
} from "@/server/services/animal-ai";
import type {
  AiAuditRun,
  AiRecommendation,
  AnimalCareGuidelines,
} from "@/shared/schemas";

type ActionResponse<T = undefined> =
  | { success: true; data: T }
  | { success: false; error: string };

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 МБ

export async function extractAnimalCareGuidelinesAction(
  animalId: string,
  formData: FormData
): Promise<ActionResponse<AnimalCareGuidelines>> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: "Необхідна авторизація" };
    }

    const file = formData.get("care_file") as File | null;
    const manualText = (formData.get("care_text") as string | null)?.trim();

    if (file && file.size > 0) {
      if (file.size > MAX_FILE_SIZE_BYTES) {
        return {
          success: false,
          error: "Файл занадто великий (максимум 10 МБ).",
        };
      }

      const mime = file.type || "";
      const lowerName = file.name.toLowerCase();

      // Текстові файли читаємо напряму як UTF-8
      if (
        mime.startsWith("text/") ||
        lowerName.endsWith(".txt") ||
        lowerName.endsWith(".md")
      ) {
        const textContent = (await file.text()).trim();
        if (!textContent) {
          return { success: false, error: "Текстовий файл порожній." };
        }

        const saved = await saveAnimalCareGuidelines(animalId, {
          text: textContent,
          fileName: file.name,
        });

        revalidatePath(`/dashboard/animals/${animalId}`);
        return { success: true, data: saved };
      }

      // PDF та зображення передаємо в Gemini як base64
      if (mime === "application/pdf" || mime.startsWith("image/")) {
        const bytes = await file.arrayBuffer();
        const base64 = Buffer.from(bytes).toString("base64");

        const saved = await saveAnimalCareGuidelines(animalId, {
          fileBase64: base64,
          mimeType: mime,
          fileName: file.name,
        });

        revalidatePath(`/dashboard/animals/${animalId}`);
        return { success: true, data: saved };
      }

      return {
        success: false,
        error:
          "Підтримуються формати PDF, TXT, MD або зображення (JPG/PNG). Для DOCX скопіюйте текст у поле нижче.",
      };
    }

    if (manualText && manualText.length >= 10) {
      const saved = await saveAnimalCareGuidelines(animalId, {
        text: manualText,
        fileName: "Вставлений текст",
      });

      revalidatePath(`/dashboard/animals/${animalId}`);
      return { success: true, data: saved };
    }

    return {
      success: false,
      error: "Завантажте файл (PDF, TXT, фото) або вставте текст інструкції.",
    };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Помилка обробки файлу догляду через ШІ.",
    };
  }
}

export async function clearAnimalCareGuidelinesAction(
  animalId: string
): Promise<ActionResponse<null>> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: "Необхідна авторизація" };
    }

    await clearAnimalCareGuidelines(animalId);
    revalidatePath(`/dashboard/animals/${animalId}`);
    return { success: true, data: null };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Помилка видалення пам'ятки.",
    };
  }
}

export async function runAnimalAiAuditAction(
  animalId: string
): Promise<
  ActionResponse<{ run: AiAuditRun; recommendations: AiRecommendation[] }>
> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: "Необхідна авторизація" };
    }

    const result = await runAnimalAiAudit(animalId);

    revalidatePath(`/dashboard/animals/${animalId}`);
    revalidatePath("/dashboard/analytics", "layout");
    revalidatePath("/dashboard");

    return { success: true, data: result };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Не вдалося виконати ШІ-аудит тварини.",
    };
  }
}
