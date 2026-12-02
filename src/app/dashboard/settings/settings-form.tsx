"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  systemSettingsFormSchema,
  UKRAINE_REGIONS,
  type SystemSettings,
  type SystemSettingsFormValues,
} from "@/shared/schemas/settings";
import { updateSystemSettingsAction } from "@/server/actions/settings";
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
  settings: SystemSettings;
}

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

export function SettingsForm({ settings }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SystemSettingsFormValues>({
    resolver: zodResolver(systemSettingsFormSchema),
    defaultValues: {
      zoo_name: settings.zoo_name,
      region: settings.region,
      city: settings.city ?? "",
      warning_overpay_percent: settings.warning_overpay_percent,
      critical_overpay_percent: settings.critical_overpay_percent,
      critical_stock_days: settings.critical_stock_days,
      target_stock_days: settings.target_stock_days,
    },
  });

  const onSubmit = (data: SystemSettingsFormValues) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await updateSystemSettingsAction(data);
      if (!res.success) {
        setFeedback({ type: "error", message: res.error });
        return;
      }
      setFeedback({
        type: "success",
        message: "Налаштування системи збережено.",
      });
      router.refresh();
    });
  };

  return (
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

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Профіль та локація закладу
          </CardTitle>
          <CardDescription>
            Область використовується для пріоритетного підбору локальних
            постачальників Prozorro під час ШІ-аналітики
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="zoo_name">Назва закладу *</Label>
            <Input id="zoo_name" {...register("zoo_name")} />
            {errors.zoo_name && (
              <p className="text-xs text-red-600">{errors.zoo_name.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="region">Область розташування *</Label>
            <select
              id="region"
              {...register("region")}
              className={SELECT_CLASS}
            >
              {UKRAINE_REGIONS.map(region => (
                <option key={region} value={region}>
                  {region}
                </option>
              ))}
            </select>
            {errors.region && (
              <p className="text-xs text-red-600">{errors.region.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="city">Місто / населений пункт</Label>
            <Input
              id="city"
              {...register("city")}
              placeholder="Наприклад, Київ"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Пороги аудиту цін та планування складу
          </CardTitle>
          <CardDescription>
            Ці параметри впливають на підсвічування критичних залишків, обсяги
            дозакупівлі та виявлення переплат у чеках
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="warning_overpay_percent">
              Поріг попередження про переплату (%)
            </Label>
            <Input
              id="warning_overpay_percent"
              type="number"
              step="0.5"
              {...register("warning_overpay_percent")}
            />
            {errors.warning_overpay_percent && (
              <p className="text-xs text-red-600">
                {errors.warning_overpay_percent.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="critical_overpay_percent">
              Критичний поріг переплати (%)
            </Label>
            <Input
              id="critical_overpay_percent"
              type="number"
              step="0.5"
              {...register("critical_overpay_percent")}
            />
            {errors.critical_overpay_percent && (
              <p className="text-xs text-red-600">
                {errors.critical_overpay_percent.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="critical_stock_days">
              Критичний залишок корму (днів ходу)
            </Label>
            <Input
              id="critical_stock_days"
              type="number"
              {...register("critical_stock_days")}
            />
            {errors.critical_stock_days && (
              <p className="text-xs text-red-600">
                {errors.critical_stock_days.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="target_stock_days">
              Цільовий горизонт дозакупівлі (днів)
            </Label>
            <Input
              id="target_stock_days"
              type="number"
              {...register("target_stock_days")}
            />
            {errors.target_stock_days && (
              <p className="text-xs text-red-600">
                {errors.target_stock_days.message}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={isPending}>
          {isPending ? "Збереження..." : "Зберегти налаштування"}
        </Button>
      </div>
    </form>
  );
}
