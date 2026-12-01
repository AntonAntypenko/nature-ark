"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { animalFormSchema, AnimalFormValues } from "@/shared/schemas/animal";

type AnimalActionResult =
  | { success: true; id?: string }
  | { success: false; error: string };

export async function createAnimalAction(
  data: AnimalFormValues
): Promise<AnimalActionResult> {
  const supabase = await createClient();
  const parsed = animalFormSchema.safeParse(data);

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Некоректні дані форми",
    };
  }

  const { data: created, error } = await supabase
    .from("animals")
    .insert(parsed.data)
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return {
        success: false,
        error: "Тварина з таким інвентарним номером уже існує",
      };
    }
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard/animals");
  revalidatePath("/dashboard");

  return { success: true, id: created.id as string };
}

export async function updateAnimalAction(
  id: string,
  data: AnimalFormValues
): Promise<AnimalActionResult> {
  const supabase = await createClient();
  const parsed = animalFormSchema.safeParse(data);

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Некоректні дані форми",
    };
  }

  const { error } = await supabase
    .from("animals")
    .update({
      ...parsed.data,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) {
    if (error.code === "23505") {
      return {
        success: false,
        error: "Тварина з таким інвентарним номером уже існує",
      };
    }
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard/animals");
  revalidatePath(`/dashboard/animals/${id}`);
  revalidatePath("/dashboard");

  return { success: true, id };
}

export async function deleteAnimalAction(id: string) {
  const supabase = await createClient();

  const { error } = await supabase.from("animals").delete().eq("id", id);

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/dashboard/animals");
  revalidatePath("/dashboard");
}
