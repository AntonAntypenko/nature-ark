"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Animal,
  animalFormSchema,
  AnimalFormValues,
} from "@/shared/schemas/animal";
import type { Enclosure } from "@/shared/schemas/enclosure";
import {
  createAnimalAction,
  updateAnimalAction,
} from "@/server/actions/animals";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Props {
  enclosures: Enclosure[];
  animal?: Animal;
}

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

const parseNullableNumber = (value: unknown) => {
  if (value === "" || value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isNaN(num) ? null : num;
};

export function AnimalForm({ enclosures, animal }: Props) {
  const router = useRouter();
  const isEdit = Boolean(animal);
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "error" | "success";
    message: string;
  } | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<AnimalFormValues>({
    resolver: zodResolver(animalFormSchema),
    defaultValues: {
      name: animal?.name ?? "",
      species: animal?.species ?? "",
      scientific_name: animal?.scientific_name ?? "",
      inventory_number: animal?.inventory_number ?? "",
      gender: animal?.gender ?? "unknown",
      birth_date: animal?.birth_date ? animal.birth_date.slice(0, 10) : "",
      enclosure_id: animal?.enclosure_id ?? "",
      status: animal?.status ?? "healthy",
      diet_type: animal?.diet_type ?? "carnivore",
      weight_kg: animal?.weight_kg ?? ("" as unknown as number),
      bcs_score: animal?.bcs_score ?? null,
      daily_food_norm_kg:
        animal?.daily_food_norm_kg ?? ("" as unknown as number),
      estimated_daily_cost:
        animal?.estimated_daily_cost ?? ("" as unknown as number),
      is_winter_heating_required: animal?.is_winter_heating_required ?? false,
      notes: animal?.notes ?? "",
    },
  });

  const onSubmit = (data: AnimalFormValues) => {
    setFeedback(null);

    startTransition(async () => {
      if (isEdit && animal) {
        const res = await updateAnimalAction(animal.id, data);
        if (!res.success) {
          setFeedback({ type: "error", message: res.error });
          return;
        }
        setFeedback({ type: "success", message: "Зміни успішно збережено." });
        router.refresh();
      } else {
        const res = await createAnimalAction(data);
        if (!res.success) {
          setFeedback({ type: "error", message: res.error });
          return;
        }
        router.push(
          res.id ? `/dashboard/animals/${res.id}` : "/dashboard/animals"
        );
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {isEdit
            ? "Основні дані та параметри утримання"
            : "Картка нової тварини"}
        </CardTitle>
        <CardDescription>
          {isEdit
            ? "Оновіть біологічні параметри, статус здоров'я або власні примітки доглядача"
            : "Заповніть обов'язкові поля, щоб додати тварину до обліку зоопарку"}
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          {feedback && (
            <div
              className={`rounded-md border px-3 py-2 text-sm ${
                feedback.type === "error"
                  ? "border-red-200 bg-red-50 text-red-700"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              }`}
            >
              {feedback.message}
            </div>
          )}

          {/* Ідентифікація */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="name">Ім&apos;я тварини *</Label>
              <Input
                id="name"
                {...register("name")}
                placeholder="Наприклад, Сімба"
              />
              {errors.name && (
                <p className="text-xs text-red-600">{errors.name.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="inventory_number">Інвентарний номер *</Label>
              <Input
                id="inventory_number"
                {...register("inventory_number")}
                placeholder="Наприклад, NA-011"
              />
              {errors.inventory_number && (
                <p className="text-xs text-red-600">
                  {errors.inventory_number.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="species">Вид тварини *</Label>
              <Input
                id="species"
                {...register("species")}
                placeholder="Наприклад, Африканський лев"
              />
              {errors.species && (
                <p className="text-xs text-red-600">{errors.species.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="scientific_name">Латинська назва</Label>
              <Input
                id="scientific_name"
                {...register("scientific_name")}
                placeholder="Наприклад, Panthera leo"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gender">Стать</Label>
              <select
                id="gender"
                {...register("gender")}
                className={SELECT_CLASS}
              >
                <option value="unknown">Невідомо</option>
                <option value="male">Самець</option>
                <option value="female">Самка</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="birth_date">Дата народження</Label>
              <Input id="birth_date" type="date" {...register("birth_date")} />
            </div>
          </div>

          {/* Утримання та стан */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="enclosure_id">Вольєр</Label>
              <select
                id="enclosure_id"
                {...register("enclosure_id")}
                className={SELECT_CLASS}
              >
                <option value="">Без вольєра</option>
                {enclosures.map(e => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="status">Стан здоров&apos;я *</Label>
              <select
                id="status"
                {...register("status")}
                className={SELECT_CLASS}
              >
                <option value="healthy">Здорова</option>
                <option value="sick">Хвора</option>
                <option value="quarantine">Карантин</option>
                <option value="recovery">Відновлення</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="diet_type">Тип харчування *</Label>
              <select
                id="diet_type"
                {...register("diet_type")}
                className={SELECT_CLASS}
              >
                <option value="carnivore">Хижак</option>
                <option value="herbivore">Травоїдна</option>
                <option value="omnivore">Всеїдна</option>
                <option value="piscivore">Рибоїдна</option>
              </select>
            </div>
          </div>

          {/* Кількісні показники */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="weight_kg">Вага (кг) *</Label>
              <Input
                id="weight_kg"
                type="number"
                step="0.1"
                {...register("weight_kg")}
              />
              {errors.weight_kg && (
                <p className="text-xs text-red-600">
                  {errors.weight_kg.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="daily_food_norm_kg">
                Добова норма корму (кг) *
              </Label>
              <Input
                id="daily_food_norm_kg"
                type="number"
                step="0.01"
                {...register("daily_food_norm_kg")}
              />
              {errors.daily_food_norm_kg && (
                <p className="text-xs text-red-600">
                  {errors.daily_food_norm_kg.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="estimated_daily_cost">
                Оціночна вартість / день (₴) *
              </Label>
              <Input
                id="estimated_daily_cost"
                type="number"
                step="0.01"
                {...register("estimated_daily_cost")}
              />
              {errors.estimated_daily_cost && (
                <p className="text-xs text-red-600">
                  {errors.estimated_daily_cost.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bcs_score">Індекс вгодованості BCS (1–10)</Label>
              <Input
                id="bcs_score"
                type="number"
                min={1}
                max={10}
                step={1}
                placeholder="5 — норма"
                {...register("bcs_score", { setValueAs: parseNullableNumber })}
              />
              {errors.bcs_score && (
                <p className="text-xs text-red-600">
                  {errors.bcs_score.message}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              id="is_winter_heating_required"
              type="checkbox"
              {...register("is_winter_heating_required")}
              className="h-4 w-4 rounded border-gray-300"
            />
            <Label
              htmlFor="is_winter_heating_required"
              className="cursor-pointer font-normal"
            >
              Потребує зимового обігріву вольєра
            </Label>
          </div>

          {/* Примітки користувача */}
          <div className="space-y-1.5">
            <Label htmlFor="notes">Коментарі та примітки щодо догляду</Label>
            <textarea
              id="notes"
              rows={4}
              {...register("notes")}
              placeholder="Особливості поведінки, ветеринарні рекомендації, примітки доглядача..."
              className="border-input placeholder:text-muted-foreground focus-visible:ring-ring flex w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs focus-visible:ring-1 focus-visible:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push("/dashboard/animals")}
              disabled={isPending}
            >
              {isEdit ? "До списку" : "Скасувати"}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending
                ? "Збереження..."
                : isEdit
                  ? "Зберегти зміни"
                  : "Створити тварину"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
