"use client";

import { useRef, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  InventoryItem,
  inventoryFormSchema,
  InventoryFormValues,
} from "@/shared/schemas/inventory";
import type { Warehouse } from "@/shared/schemas/warehouse";
import { updateInventoryAction } from "@/server/actions/inventory";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface Props {
  item: InventoryItem;
  warehouses?: Pick<Warehouse, "id" | "name">[];
}

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

const parseNullableNumber = (value: unknown) => {
  if (value === "" || value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isNaN(num) ? null : num;
};

export function InventoryEditDialog({ item, warehouses = [] }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isPending, startTransition] = useTransition();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<InventoryFormValues>({
    resolver: zodResolver(inventoryFormSchema),
    defaultValues: {
      name: item.name,
      category: item.category,
      unit: item.unit,
      target_stock: item.target_stock,
      current_stock: item.current_stock,
      warehouse_id: item.warehouse_id ?? "",
      dry_matter_percent: item.dry_matter_percent ?? 85,
      density_kg_m3: item.density_kg_m3 ?? 500,
      shelf_life_days: item.shelf_life_days ?? null,
    },
  });

  const onSubmit = (data: InventoryFormValues) => {
    startTransition(async () => {
      await updateInventoryAction(item.id, data);
      dialogRef.current?.close();
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className="mr-2 text-blue-600 hover:underline"
      >
        Редагувати
      </button>

      <dialog
        ref={dialogRef}
        className="bg-background text-foreground w-full max-w-lg rounded-lg border p-6 shadow-lg backdrop:bg-black/50"
      >
        <h3 className="mb-4 text-lg font-bold">Редагування: {item.name}</h3>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={`name-${item.id}`}>Назва позиції *</Label>
            <Input id={`name-${item.id}`} {...register("name")} />
            {errors.name && (
              <p className="text-xs text-red-600">{errors.name.message}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor={`category-${item.id}`}>Категорія</Label>
              <select
                id={`category-${item.id}`}
                {...register("category")}
                className={SELECT_CLASS}
              >
                <option value="feed">Корми</option>
                <option value="veterinary">Ветеринарія</option>
                <option value="utilities">Комунальні</option>
                <option value="logistics">Логістика</option>
                <option value="maintenance">Обслуговування</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`unit-${item.id}`}>Одиниця виміру</Label>
              <select
                id={`unit-${item.id}`}
                {...register("unit")}
                className={SELECT_CLASS}
              >
                <option value="kg">кг</option>
                <option value="liter">л</option>
                <option value="dose">доза</option>
                <option value="piece">шт</option>
                <option value="kwh">кВт·год</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor={`current-${item.id}`}>Поточний залишок</Label>
              <Input
                id={`current-${item.id}`}
                type="number"
                step="0.1"
                {...register("current_stock")}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`target-${item.id}`}>Цільовий запас</Label>
              <Input
                id={`target-${item.id}`}
                type="number"
                step="0.1"
                {...register("target_stock")}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`warehouse-${item.id}`}>Склад зберігання</Label>
            <select
              id={`warehouse-${item.id}`}
              {...register("warehouse_id")}
              className={SELECT_CLASS}
            >
              <option value="">Без прив&apos;язки до складу</option>
              {warehouses.map(w => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor={`dm-${item.id}`}>Суха реч. (%)</Label>
              <Input
                id={`dm-${item.id}`}
                type="number"
                step="0.5"
                {...register("dry_matter_percent")}
              />
              {errors.dry_matter_percent && (
                <p className="text-xs text-red-600">
                  {errors.dry_matter_percent.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`density-${item.id}`}>Щільність (од./м³)</Label>
              <Input
                id={`density-${item.id}`}
                type="number"
                step="10"
                {...register("density_kg_m3")}
              />
              {errors.density_kg_m3 && (
                <p className="text-xs text-red-600">
                  {errors.density_kg_m3.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`shelf-${item.id}`}>Термін (днів)</Label>
              <Input
                id={`shelf-${item.id}`}
                type="number"
                step="1"
                {...register("shelf_life_days", {
                  setValueAs: parseNullableNumber,
                })}
                placeholder="напр. 90"
              />
              {errors.shelf_life_days && (
                <p className="text-xs text-red-600">
                  {errors.shelf_life_days.message}
                </p>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => dialogRef.current?.close()}
              disabled={isPending}
            >
              Скасувати
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Збереження..." : "Зберегти"}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
