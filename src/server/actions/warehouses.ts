"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  warehouseFormSchema,
  type WarehouseFormValues,
} from "@/shared/schemas/warehouse";

type WarehouseActionResult =
  | { success: true; id?: string }
  | { success: false; error: string };

export async function createWarehouseAction(
  values: WarehouseFormValues
): Promise<WarehouseActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Необхідна авторизація" };
  }

  const parsed = warehouseFormSchema.safeParse(values);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Некоректні дані форми",
    };
  }

  const { data, error } = await supabase
    .from("warehouses")
    .insert(parsed.data)
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return { success: false, error: "Склад із такою назвою вже існує" };
    }
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard/warehouses", "layout");
  revalidatePath("/dashboard/inventory");

  return { success: true, id: data.id as string };
}

export async function updateWarehouseAction(
  id: string,
  values: WarehouseFormValues
): Promise<WarehouseActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Необхідна авторизація" };
  }

  const parsed = warehouseFormSchema.safeParse(values);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Некоректні дані форми",
    };
  }

  const { error } = await supabase
    .from("warehouses")
    .update({
      ...parsed.data,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) {
    if (error.code === "23505") {
      return { success: false, error: "Склад із такою назвою вже існує" };
    }
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard/warehouses", "layout");
  revalidatePath("/dashboard/inventory");

  return { success: true, id };
}

export async function deleteWarehouseAction(id: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Необхідна авторизація");
  }

  const { error } = await supabase.from("warehouses").delete().eq("id", id);

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/dashboard/warehouses", "layout");
  revalidatePath("/dashboard/inventory");
}
