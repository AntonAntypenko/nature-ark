"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { updateSystemSettings } from "@/server/services/settings";
import {
  systemSettingsFormSchema,
  type SystemSettings,
  type SystemSettingsFormValues,
} from "@/shared/schemas/settings";

type SettingsActionResult =
  | { success: true; data: SystemSettings }
  | { success: false; error: string };

export async function updateSystemSettingsAction(
  values: SystemSettingsFormValues
): Promise<SettingsActionResult> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: "Необхідна авторизація" };
    }

    const parsed = systemSettingsFormSchema.safeParse(values);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Некоректні параметри",
      };
    }

    const updated = await updateSystemSettings(parsed.data);

    revalidatePath("/dashboard/settings");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/analytics", "layout");

    return { success: true, data: updated };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error ? err.message : "Помилка збереження налаштувань",
    };
  }
}
