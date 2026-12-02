import { createClient } from "@/lib/supabase/server";
import {
  DEFAULT_SYSTEM_SETTINGS,
  type SystemSettings,
  type SystemSettingsFormValues,
} from "@/shared/schemas/settings";

export async function getSystemSettings(): Promise<SystemSettings> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("system_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  if (error || !data) {
    return DEFAULT_SYSTEM_SETTINGS;
  }

  return {
    id: Number(data.id),
    zoo_name: data.zoo_name as string,
    region: data.region as string,
    city: (data.city as string | null) ?? null,
    warning_overpay_percent: Number(data.warning_overpay_percent),
    critical_overpay_percent: Number(data.critical_overpay_percent),
    critical_stock_days: Number(data.critical_stock_days),
    target_stock_days: Number(data.target_stock_days),
    updated_at: data.updated_at as string,
  };
}

export async function updateSystemSettings(
  values: SystemSettingsFormValues
): Promise<SystemSettings> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("system_settings")
    .upsert(
      {
        id: 1,
        ...values,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    )
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Помилка збереження налаштувань: ${error?.message}`);
  }

  return {
    id: Number(data.id),
    zoo_name: data.zoo_name as string,
    region: data.region as string,
    city: (data.city as string | null) ?? null,
    warning_overpay_percent: Number(data.warning_overpay_percent),
    critical_overpay_percent: Number(data.critical_overpay_percent),
    critical_stock_days: Number(data.critical_stock_days),
    target_stock_days: Number(data.target_stock_days),
    updated_at: data.updated_at as string,
  };
}
