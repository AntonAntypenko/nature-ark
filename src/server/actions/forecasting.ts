"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  createForecastRunSchema,
  type CreateForecastRunInput,
  type ForecastRunRecord,
} from "@/shared/schemas/forecast";
import {
  reconcileForecastActuals,
  saveForecastRun,
} from "@/server/services/forecasting";

type ActionResponse<T> =
  | { success: true; data: T }
  | { success: false; error: string };

export async function saveForecastSnapshotAction(
  input: CreateForecastRunInput
): Promise<ActionResponse<ForecastRunRecord>> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: "Необхідна авторизація" };
    }

    const parsed = createForecastRunSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ?? "Некоректні параметри прогнозу",
      };
    }

    const run = await saveForecastRun(
      parsed.data.horizon_months,
      parsed.data.notes ?? null
    );

    revalidatePath("/dashboard/forecast");
    return { success: true, data: run };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error ? err.message : "Не вдалося зберегти прогноз.",
    };
  }
}

export async function reconcileForecastActualsAction(): Promise<
  ActionResponse<{ updatedCount: number }>
> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: "Необхідна авторизація" };
    }

    const result = await reconcileForecastActuals();
    revalidatePath("/dashboard/forecast");
    return { success: true, data: result };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Помилка звірки прогнозів із фактичними чеками.",
    };
  }
}
