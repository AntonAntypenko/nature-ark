import Link from "next/link";
import { Box, Thermometer, Wallet } from "lucide-react";
import { getWarehousesWithUsage } from "@/server/services/warehouses";
import { deleteWarehouseAction } from "@/server/actions/warehouses";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { StorageZoneType } from "@/shared/schemas/warehouse";

const ZONE_LABELS: Record<StorageZoneType, string> = {
  dry: "Сухий склад",
  refrigerated: "Холодильник",
  freezer: "Морозильна камера",
  ambient: "Навіс / відкритий",
};

const ZONE_STYLES: Record<StorageZoneType, string> = {
  dry: "bg-amber-100 text-amber-800",
  refrigerated: "bg-sky-100 text-sky-800",
  freezer: "bg-indigo-100 text-indigo-800",
  ambient: "bg-emerald-100 text-emerald-800",
};

function formatTemp(
  min: number | null | undefined,
  max: number | null | undefined
) {
  if (min == null && max == null) return "Не задано";
  if (min != null && max != null) return `${min}°C … ${max}°C`;
  if (min != null) return `від ${min}°C`;
  return `до ${max}°C`;
}

export default async function WarehousesPage() {
  const warehouses = await getWarehousesWithUsage();

  const totalCapacity = warehouses.reduce((s, w) => s + w.capacity_m3, 0);
  const totalUsed = warehouses.reduce((s, w) => s + w.usedVolumeM3, 0);
  const totalOperatingCost = warehouses.reduce(
    (s, w) => s + w.monthly_operating_cost,
    0
  );
  const overallPercent =
    totalCapacity > 0 ? Math.round((totalUsed / totalCapacity) * 100) : 0;

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Склади та зони зберігання
          </h1>
          <p className="text-muted-foreground text-sm">
            Облік фізичної місткості (м³), температурних режимів і заповненості
            запасами
          </p>
        </div>

        <Button asChild>
          <Link href="/dashboard/warehouses/new">+ Додати склад</Link>
        </Button>
      </div>

      {/* Зведення по всіх складах */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Загальна місткість
            </CardTitle>
            <Box className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {totalCapacity.toFixed(1)} м³
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              Активних приміщень: {warehouses.length}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Зайнятий об&apos;єм
            </CardTitle>
            <Box className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {totalUsed.toFixed(2)} м³ ({overallPercent}%)
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              Вільно: {Math.max(totalCapacity - totalUsed, 0).toFixed(2)} м³
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Утримання складів
            </CardTitle>
            <Wallet className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {Math.round(totalOperatingCost).toLocaleString("uk-UA")} ₴/міс
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              Електроенергія, охолодження та вентиляція
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Картки складів */}
      {warehouses.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground py-12 text-center text-sm">
            Складів ще не додано. Натисніть «+ Додати склад», щоб створити перше
            приміщення.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {warehouses.map(w => {
            const barColor =
              w.occupancyPercent >= 90
                ? "bg-red-500"
                : w.occupancyPercent >= 75
                  ? "bg-amber-500"
                  : "bg-emerald-600";

            return (
              <Card key={w.id} className="flex flex-col justify-between">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">
                        <Link
                          href={`/dashboard/warehouses/${w.id}`}
                          className="hover:underline"
                        >
                          {w.name}
                        </Link>
                      </CardTitle>
                      <CardDescription className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`inline-flex rounded px-2 py-0.5 font-medium ${ZONE_STYLES[w.zone_type]}`}
                        >
                          {ZONE_LABELS[w.zone_type]}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Thermometer className="h-3.5 w-3.5" />
                          {formatTemp(w.temperature_min, w.temperature_max)}
                        </span>
                        <span>
                          ·{" "}
                          {Math.round(w.monthly_operating_cost).toLocaleString(
                            "uk-UA"
                          )}{" "}
                          ₴/міс
                        </span>
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Прогрес заповненості в м³ */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">
                        Зайнято {w.usedVolumeM3.toFixed(2)} з{" "}
                        {w.capacity_m3.toFixed(1)} м³
                      </span>
                      <span
                        className={`font-semibold ${
                          w.occupancyPercent >= 90
                            ? "text-red-700"
                            : w.occupancyPercent >= 75
                              ? "text-amber-700"
                              : "text-emerald-700"
                        }`}
                      >
                        {w.occupancyPercent}% (вільно{" "}
                        {w.freeVolumeM3.toFixed(2)} м³)
                      </span>
                    </div>
                    <div className="bg-muted h-2.5 w-full overflow-hidden rounded-full">
                      <div
                        className={`h-full rounded-full transition-all ${barColor}`}
                        style={{
                          width: `${Math.min(Math.max(w.occupancyPercent, 2), 100)}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Позиції на складі */}
                  <div className="bg-muted/20 rounded-md border p-3 text-xs">
                    <div className="text-muted-foreground mb-1.5 font-medium">
                      Прив&apos;язані позиції ({w.itemsCount}):
                    </div>
                    {w.items.length === 0 ? (
                      <p className="text-muted-foreground">
                        Товарів до цього складу ще не прив&apos;язано.
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {w.items.slice(0, 5).map(item => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="truncate">{item.name}</span>
                            <span className="text-muted-foreground shrink-0">
                              {item.current_stock.toFixed(1)} {item.unit} (
                              {item.volume_m3.toFixed(2)} м³)
                            </span>
                          </div>
                        ))}
                        {w.items.length > 5 && (
                          <div className="text-muted-foreground pt-1">
                            + ще {w.items.length - 5} позицій
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Дії */}
                  <div className="flex items-center justify-between border-t pt-3">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/dashboard/warehouses/${w.id}`}>
                        Відкрити / Редагувати
                      </Link>
                    </Button>

                    <form
                      action={async () => {
                        "use server";
                        await deleteWarehouseAction(w.id);
                      }}
                    >
                      <button
                        type="submit"
                        className="text-xs text-red-600 hover:underline"
                      >
                        Видалити
                      </button>
                    </form>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
