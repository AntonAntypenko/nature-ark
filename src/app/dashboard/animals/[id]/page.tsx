import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Utensils, Wallet } from "lucide-react";
import { getAnimalProfile } from "@/server/services/animals";
import { getEnclosures } from "@/server/services/enclosures";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { MarketDetailsDialog } from "@/app/dashboard/inventory/market-details-dialog";
import { AnimalForm } from "../animal-form";
import type { AnimalStatus, FeedingStatus } from "@/shared/schemas";
import { getAnimalAuditRuns } from "@/server/services/animal-ai";
import { AnimalCareAiPanel } from "../animal-care-ai-panel";

interface Props {
  params: Promise<{ id: string }>;
}

const STATUS_LABELS: Record<AnimalStatus, string> = {
  healthy: "Здорова",
  sick: "Хвора",
  quarantine: "Карантин",
  recovery: "Відновлення",
};

const STATUS_STYLES: Record<AnimalStatus, string> = {
  healthy: "bg-emerald-100 text-emerald-800",
  sick: "bg-red-100 text-red-800",
  quarantine: "bg-amber-100 text-amber-800",
  recovery: "bg-blue-100 text-blue-800",
};

const FEEDING_STATUS_LABELS: Record<FeedingStatus, string> = {
  fed: "Нагодовано",
  partial: "Частково",
  skipped: "Пропущено",
};

const FEEDING_STATUS_STYLES: Record<FeedingStatus, string> = {
  fed: "bg-emerald-100 text-emerald-800",
  partial: "bg-amber-100 text-amber-800",
  skipped: "bg-gray-100 text-gray-700",
};

function formatUah(amount: number): string {
  return `${amount.toLocaleString("uk-UA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ₴`;
}

export const maxDuration = 60;

export default async function AnimalDetailPage({ params }: Props) {
  const { id } = await params;

  const [profile, enclosures, recentAudits] = await Promise.all([
    getAnimalProfile(id),
    getEnclosures(),
    getAnimalAuditRuns(id, 5),
  ]);

  if (!profile) {
    notFound();
  }

  const { animal, dietItems, recentFeedings, dietSummary } = profile;
  const manualDailyCost = Number(animal.estimated_daily_cost);
  const costDiff =
    dietSummary.pricedItemsCount > 0
      ? dietSummary.dailyMarketCost - manualDailyCost
      : null;

  return (
    <div className="space-y-6 p-6">
      {/* Заголовок профілю */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard/animals">
              <ArrowLeft className="mr-1 h-4 w-4" />
              Каталог
            </Link>
          </Button>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">
                {animal.name}
              </h1>
              <span className="bg-muted text-muted-foreground rounded px-2 py-0.5 font-mono text-xs">
                {animal.inventory_number}
              </span>
              <span
                className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[animal.status]}`}
              >
                {STATUS_LABELS[animal.status]}
              </span>
            </div>
            <p className="text-muted-foreground text-sm">
              {animal.species}
              {animal.scientific_name ? ` (${animal.scientific_name})` : ""}
              {animal.enclosures?.name ? ` · ${animal.enclosures.name}` : ""}
            </p>
          </div>
        </div>

        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard/diets">Керувати раціонами</Link>
        </Button>
      </div>

      {/* Основна двоколонкова сітка */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Ліва колонка: форма редагування + останні годування */}
        <div className="space-y-6 lg:col-span-2">
          <AnimalForm enclosures={enclosures} animal={animal} />

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Utensils className="text-muted-foreground h-4 w-4" />
                Останні записи годувань
              </CardTitle>
              <CardDescription>
                10 останніх записів фактичного списання кормів для цієї тварини
              </CardDescription>
            </CardHeader>
            <CardContent>
              {recentFeedings.length === 0 ? (
                <p className="text-muted-foreground py-6 text-center text-sm">
                  Записів годувань ще немає.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="text-muted-foreground border-b text-xs">
                        <th className="pb-2 font-medium">Дата</th>
                        <th className="pb-2 font-medium">Корм</th>
                        <th className="pb-2 font-medium">Кількість</th>
                        <th className="pb-2 font-medium">Статус</th>
                        <th className="pb-2 font-medium">Примітка</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {recentFeedings.map(log => (
                        <tr key={log.id}>
                          <td className="text-muted-foreground py-2 pr-3 text-xs whitespace-nowrap">
                            {new Date(log.fed_at).toLocaleDateString("uk-UA")}
                          </td>
                          <td className="py-2 pr-3 font-medium">
                            {log.inventory_items?.name ?? "—"}
                          </td>
                          <td className="py-2 pr-3 whitespace-nowrap">
                            {log.quantity} {log.inventory_items?.unit ?? ""}
                          </td>
                          <td className="py-2 pr-3">
                            <span
                              className={`inline-flex rounded px-1.5 py-0.5 text-xs font-medium ${FEEDING_STATUS_STYLES[log.status]}`}
                            >
                              {FEEDING_STATUS_LABELS[log.status]}
                            </span>
                          </td>
                          <td className="text-muted-foreground py-2 text-xs">
                            {log.notes || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Права колонка: ринкова вартість раціону (Prozorro) + ШІ-заглушка */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Wallet className="h-4 w-4 text-emerald-600" />
                Актуальний раціон і вартість за Prozorro
              </CardTitle>
              <CardDescription>
                Автоматичний перерахунок активних норм за ринковими цінами
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {dietSummary.dailyDmiKg > 0 && (
                  <div className="bg-muted/20 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs">
                    <div>
                      <span className="text-muted-foreground">
                        Суха речовина (DMI):{" "}
                      </span>
                      <strong className="text-foreground">
                        {dietSummary.dailyDmiKg} кг/добу
                      </strong>
                      {dietSummary.dmiPercentOfBodyWeight !== null && (
                        <span className="text-muted-foreground">
                          {" "}
                          ({dietSummary.dmiPercentOfBodyWeight}% маси тіла)
                        </span>
                      )}
                    </div>
                    <div className="text-muted-foreground">
                      Фізична маса: {dietSummary.dailyPhysicalKg} кг
                      {animal.bcs_score ? ` · BCS: ${animal.bcs_score}/10` : ""}
                    </div>
                  </div>
                )}

                <div className="bg-muted/30 rounded-md border p-3">
                  <div className="text-muted-foreground text-xs">
                    За Prozorro / день
                  </div>
                  <div className="mt-0.5 text-lg font-bold">
                    {dietSummary.pricedItemsCount > 0
                      ? formatUah(dietSummary.dailyMarketCost)
                      : "—"}
                  </div>
                  <div className="text-muted-foreground text-[11px]">
                    ~{formatUah(dietSummary.monthlyMarketCost)} / міс
                  </div>
                </div>

                <div className="bg-muted/30 rounded-md border p-3">
                  <div className="text-muted-foreground text-xs">
                    Оціночно (ручна) / день
                  </div>
                  <div className="mt-0.5 text-lg font-bold">
                    {formatUah(manualDailyCost)}
                  </div>
                  {costDiff !== null && (
                    <div
                      className={`text-[11px] font-medium ${
                        costDiff > 0 ? "text-amber-700" : "text-emerald-700"
                      }`}
                    >
                      {costDiff > 0 ? "+" : ""}
                      {formatUah(costDiff)} до ручної
                    </div>
                  )}
                </div>
              </div>

              {dietSummary.totalItemsCount > 0 &&
                dietSummary.pricedItemsCount < dietSummary.totalItemsCount && (
                  <p className="text-xs text-amber-700">
                    Ціни Prozorro знайдено для {dietSummary.pricedItemsCount} з{" "}
                    {dietSummary.totalItemsCount} позицій раціону.
                  </p>
                )}

              {dietItems.length === 0 ? (
                <p className="text-muted-foreground py-4 text-center text-sm">
                  Активних норм раціону для цієї тварини ще не задано.
                </p>
              ) : (
                <div className="divide-y rounded-md border">
                  {dietItems.map(row => (
                    <div
                      key={row.id}
                      className="flex items-start justify-between gap-2 p-2.5 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium">
                          {row.inventory_item.name}
                        </div>
                        <div className="text-muted-foreground text-xs">
                          {row.daily_norm_quantity} {row.inventory_item.unit} /
                          день
                          {row.notes ? ` · ${row.notes}` : ""}
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <MarketDetailsDialog item={row.inventory_item} />
                        {row.dailyMarketCost !== null && (
                          <div className="text-foreground text-[11px] font-medium">
                            = {formatUah(row.dailyMarketCost)}/д
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <AnimalCareAiPanel
            animalId={animal.id}
            animalName={animal.name}
            guidelines={animal.care_guidelines ?? null}
            recentAudits={recentAudits}
          />
        </div>
      </div>
    </div>
  );
}
