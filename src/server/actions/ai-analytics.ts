"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  runGlobalAiAudit,
  updateRecommendationDecision,
} from "@/server/services/ai-analytics";
import {
  updateRecommendationDecisionSchema,
  type AiAuditRun,
  type AiRecommendation,
  type UpdateRecommendationDecisionValues,
} from "@/shared/schemas";

type ActionResponse<T = undefined> =
  | { success: true; data: T }
  | { success: false; error: string };

export async function runGlobalAiAuditAction(): Promise<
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

    const result = await runGlobalAiAudit();

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/analytics", "layout");

    return { success: true, data: result };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Не вдалося виконати ШІ-аналітику.",
    };
  }
}

export async function updateRecommendationDecisionAction(
  id: string,
  payload: UpdateRecommendationDecisionValues
): Promise<ActionResponse<null>> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: "Необхідна авторизація" };
    }

    const parsed = updateRecommendationDecisionSchema.safeParse(payload);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Некоректні дані",
      };
    }

    await updateRecommendationDecision(
      id,
      parsed.data.status,
      parsed.data.decision_note
    );

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/analytics", "layout");

    return { success: true, data: null };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Помилка збереження рішення.",
    };
  }
}
