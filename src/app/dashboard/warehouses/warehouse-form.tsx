"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  warehouseFormSchema,
  type Warehouse,
  type WarehouseFormValues,
} from "@/shared/schemas/warehouse";
import {
  createWarehouseAction,
  updateWarehouseAction,
} from "@/server/actions/warehouses";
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
  warehouse?: Warehouse;
}

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

const parseNullableNumber = (value: unknown) => {
  if (value === "" || value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isNaN(num) ? null : num;
};

export function WarehouseForm({ warehouse }: Props) {
  const router = useRouter();
  const isEdit = Boolean(warehouse);
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<WarehouseFormValues>({
    resolver: zodResolver(warehouseFormSchema),
    defaultValues: {
      name: warehouse?.name ?? "",
      zone_type: warehouse?.zone_type ?? "dry",
      capacity_m3: warehouse?.capacity_m3 ?? ("" as unknown as number),
      temperature_min: warehouse?.temperature_min ?? null,
      temperature_max: warehouse?.temperature_max ?? null,
      monthly_operating_cost: warehouse?.monthly_operating_cost ?? 0,
      notes: warehouse?.notes ?? "",
    },
  });

  const onSubmit = (data: WarehouseFormValues) => {
    setFeedback(null);
    startTransition(async () => {
      if (isEdit && warehouse) {
        const res = await updateWarehouseAction(warehouse.id, data);
        if (!res.success) {
          setFeedback({ type: "error", message: res.error });
          return;
        }
        setFeedback({
          type: "success",
          message: "Параметри складу збережено.",
        });
        router.refresh();
      } else {
        const res = await createWarehouseAction(data);
        if (!res.success) {
          setFeedback({ type: "error", message: res.error });
          return;
        }
        router.push(
          res.id ? `/dashboard/warehouses/${res.id}` : "/dashboard/warehouses"
        );
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {isEdit ? "Параметри складського приміщення" : "Новий склад"}
        </CardTitle>
        <CardDescription>
          Місткість у м³ використовується для контролю заповненості та перевірки
          допустимих обсягів закупівлі
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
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

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="name">Назва складу *</Label>
              <Input
                id="name"
                {...register("name")}
                placeholder="Наприклад, Сухий ангар №2"
              />
              {errors.name && (
                <p className="text-xs text-red-600">{errors.name.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="zone_type">Тип зони зберігання *</Label>
              <select
                id="zone_type"
                {...register("zone_type")}
                className={SELECT_CLASS}
              >
                <option value="dry">Сухий склад / ангар</option>
                <option value="refrigerated">Холодильна камера</option>
                <option value="freezer">Морозильна камера</option>
                <option value="ambient">Відкритий / навіс</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="capacity_m3">Корисна місткість (м³) *</Label>
              <Input
                id="capacity_m3"
                type="number"
                step="0.1"
                {...register("capacity_m3")}
                placeholder="Наприклад, 30"
              />
              {errors.capacity_m3 && (
                <p className="text-xs text-red-600">
                  {errors.capacity_m3.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="monthly_operating_cost">
                Витрати на утримання / мікроклімат (₴/міс)
              </Label>
              <Input
                id="monthly_operating_cost"
                type="number"
                step="10"
                {...register("monthly_operating_cost")}
              />
              {errors.monthly_operating_cost && (
                <p className="text-xs text-red-600">
                  {errors.monthly_operating_cost.message}
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="temperature_min">
                Мін. температура (°C, опціонально)
              </Label>
              <Input
                id="temperature_min"
                type="number"
                step="0.5"
                {...register("temperature_min", {
                  setValueAs: parseNullableNumber,
                })}
                placeholder="Наприклад, +2 або -20"
              />
              {errors.temperature_min && (
                <p className="text-xs text-red-600">
                  {errors.temperature_min.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="temperature_max">
                Макс. температура (°C, опціонально)
              </Label>
              <Input
                id="temperature_max"
                type="number"
                step="0.5"
                {...register("temperature_max", {
                  setValueAs: parseNullableNumber,
                })}
                placeholder="Наприклад, +6 або -18"
              />
              {errors.temperature_max && (
                <p className="text-xs text-red-600">
                  {errors.temperature_max.message}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="notes">Примітки та вимоги зберігання</Label>
            <textarea
              id="notes"
              rows={3}
              {...register("notes")}
              placeholder="Вентиляція, вологість, особливості завантаження..."
              className="border-input placeholder:text-muted-foreground focus-visible:ring-ring flex w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs focus-visible:ring-1 focus-visible:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push("/dashboard/warehouses")}
              disabled={isPending}
            >
              {isEdit ? "До списку" : "Скасувати"}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending
                ? "Збереження..."
                : isEdit
                  ? "Зберегти зміни"
                  : "Створити склад"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
