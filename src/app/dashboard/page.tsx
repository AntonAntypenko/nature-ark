import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  PawPrint,
  ShieldAlert,
  TrendingDown,
  Utensils,
  Wallet,
} from "lucide-react";
import { getDashboardData } from "@/server/services/dashboard";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MarketDetailsDialog } from "./inventory/market-details-dialog";
import { ExpensesCharts } from "./expenses-charts";
import { AiAdvisorPlaceholder } from "./ai-advisor-placeholder";

function formatUah(amount: number): string {
  return `${Math.round(amount).toLocaleString("uk-UA")} ₴`;
}

const EXPENSE_STATUS_LABELS: Record<string, string> = {
  draft: "Чернетка",
  ai_parsed: "Розпізнано ШІ",
  verified: "Перевірено",
  stocked: "На складі",
};

export default async function DashboardPage() {
  const data = await getDashboardData();
  const {
    kpis,
    unfedAnimalsToday,
    stockRunway,
    pendingInvoices,
    substituteOpportunities,
    weeklySpend,
    categorySpend,
    latestMarketSyncAt,
  } = data;

  const criticalItems = stockRunway.filter(s => s.severity === "critical");
  const profitableSubstitutes = substituteOpportunities.filter(
    s => s.monthlySavings > 0
  );
  const feedingProgress =
    kpis.animalsWithDietCount > 0
      ? Math.round((kpis.fedTodayCount / kpis.animalsWithDietCount) * 100)
      : 0;

  return (
    <div className="space-y-6 p-6">
      {/* Заголовок та швидкі дії */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Операційний дашборд
          </h1>
          <p className="text-muted-foreground text-sm">
            Стан запасів, аудит закупівель Prozorro та щоденне утримання тварин
            {latestMarketSyncAt
              ? ` · Ціни оновлено ${new Date(latestMarketSyncAt).toLocaleDateString("uk-UA")}`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/inventory">Склад і Prozorro</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/dashboard/expenses/new">+ Нова накладна</Link>
          </Button>
        </div>
      </div>

      {/* Ряд 1: KPI-картки */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Витрати за 30 днів
            </CardTitle>
            <Wallet className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatUah(kpis.spendLast30Days)}
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              Прогноз на корми (30 дн.):{" "}
              <span className="text-foreground font-medium">
                {kpis.projectedMonthlyFeedCost > 0
                  ? formatUah(kpis.projectedMonthlyFeedCost)
                  : "очікує цін Prozorro"}
              </span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Годування сьогодні
            </CardTitle>
            <Utensils className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {kpis.fedTodayCount} / {kpis.animalsWithDietCount}
            </div>
            <div className="bg-muted mt-2 h-2 w-full overflow-hidden rounded-full">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all"
                style={{ width: `${feedingProgress}%` }}
              />
            </div>
            <p className="text-muted-foreground mt-1.5 text-xs">
              {unfedAnimalsToday.length > 0
                ? `Ще очікують: ${unfedAnimalsToday
                    .slice(0, 2)
                    .map(a => a.name)
                    .join(", ")}${
                    unfedAnimalsToday.length > 2
                      ? ` (+${unfedAnimalsToday.length - 2})`
                      : ""
                  }`
                : "Усіх тварин нагодовано"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Тварини в обліку
            </CardTitle>
            <PawPrint className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.totalAnimals}</div>
            <p className="text-muted-foreground mt-1 text-xs">
              {kpis.attentionAnimals > 0 ? (
                <span className="font-medium text-amber-700">
                  {kpis.attentionAnimals} потребують уваги (карантин /
                  відновлення)
                </span>
              ) : (
                "Усі тварини здорові"
              )}
            </p>
          </CardContent>
        </Card>

        <Card
          className={
            kpis.pendingOverpaymentTotal > 0
              ? "border-red-200 bg-red-50/40"
              : ""
          }
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Аудит переплат (активні чеки)
            </CardTitle>
            <ShieldAlert
              className={`h-4 w-4 ${
                kpis.pendingOverpaymentTotal > 0
                  ? "text-red-600"
                  : "text-muted-foreground"
              }`}
            />
          </CardHeader>
          <CardContent>
            <div
              className={`text-2xl font-bold ${
                kpis.pendingOverpaymentTotal > 0 ? "text-red-700" : ""
              }`}
            >
              {kpis.pendingOverpaymentTotal > 0
                ? `+${formatUah(kpis.pendingOverpaymentTotal)}`
                : "0 ₴"}
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              {kpis.flaggedInvoicesCount > 0
                ? `Виявлено відхилення у ${kpis.flaggedInvoicesCount} накладних`
                : "Неоприбуткованих переплат немає"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Ряд 2: Запас ходу складу + Заглушка ШІ-радника */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Прогноз запасу кормів (дні ходу)
              </CardTitle>
              <CardDescription>
                Розрахунок на основі поточних залишків та активних раціонів
                (топ-8 найкритичніших)
              </CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard/inventory">
                Весь склад <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {stockRunway.length === 0 ? (
              <p className="text-muted-foreground py-8 text-center text-sm">
                Додайте активні раціони тварин, щоб бачити прогноз запасу ходу.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="text-muted-foreground border-b text-xs">
                      <th className="pb-2 font-medium">Корм</th>
                      <th className="pb-2 font-medium">Залишок / Добова</th>
                      <th className="pb-2 font-medium">Запас ходу</th>
                      <th className="pb-2 font-medium">Ціна Prozorro</th>
                      <th className="pb-2 text-right font-medium">
                        Дозакупити (14 дн.)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {stockRunway.slice(0, 8).map(row => {
                      const barPercent = Math.min(
                        Math.round((row.daysRemaining / 14) * 100),
                        100
                      );
                      const badgeClass =
                        row.severity === "critical"
                          ? "bg-red-100 text-red-800"
                          : row.severity === "warning"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-emerald-100 text-emerald-800";
                      const barClass =
                        row.severity === "critical"
                          ? "bg-red-500"
                          : row.severity === "warning"
                            ? "bg-amber-500"
                            : "bg-emerald-500";

                      return (
                        <tr key={row.item.id} className="hover:bg-muted/40">
                          <td className="py-2.5 pr-3 font-medium">
                            {row.item.name}
                          </td>
                          <td className="text-muted-foreground py-2.5 pr-3 text-xs whitespace-nowrap">
                            <span className="text-foreground font-medium">
                              {Number(row.item.current_stock).toFixed(1)}{" "}
                              {row.item.unit}
                            </span>{" "}
                            / {row.dailyDemand} {row.item.unit}
                          </td>
                          <td className="py-2.5 pr-3">
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-flex min-w-16 justify-center rounded px-1.5 py-0.5 text-xs font-semibold ${badgeClass}`}
                              >
                                {row.daysRemaining} дн.
                              </span>
                              <div className="bg-muted hidden h-1.5 w-16 overflow-hidden rounded-full sm:block">
                                <div
                                  className={`h-full rounded-full ${barClass}`}
                                  style={{
                                    width: `${Math.max(barPercent, 5)}%`,
                                  }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 pr-3">
                            <MarketDetailsDialog item={row.item} />
                          </td>
                          <td className="py-2.5 text-right text-xs whitespace-nowrap">
                            {row.recommendedOrderQty > 0 ? (
                              <div>
                                <div className="font-medium">
                                  +{row.recommendedOrderQty} {row.item.unit}
                                </div>
                                {row.estimatedOrderCost && (
                                  <div className="text-muted-foreground">
                                    ~{formatUah(row.estimatedOrderCost)}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-muted-foreground">
                                Достатньо
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <AiAdvisorPlaceholder
          criticalStockCount={criticalItems.length}
          flaggedInvoicesCount={kpis.flaggedInvoicesCount}
          profitableSubstitutesCount={profitableSubstitutes.length}
        />
      </div>

      {/* Ряд 3: Графіки витрат */}
      <ExpensesCharts weeklySpend={weeklySpend} categorySpend={categorySpend} />

      {/* Ряд 4: Чеки на перевірці + Потенційна економія на заміні кормів */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                Накладні, що очікують оприбуткування
              </CardTitle>
              <CardDescription>
                Оперативний аудит цін перед зарахуванням на склад
              </CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard/expenses">
                Усі чеки <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {pendingInvoices.length === 0 ? (
              <p className="text-muted-foreground py-8 text-center text-sm">
                Немає неоприбуткованих накладних.
              </p>
            ) : (
              <div className="space-y-3">
                {pendingInvoices.map(inv => (
                  <Link
                    key={inv.id}
                    href={`/dashboard/expenses/${inv.id}`}
                    className="hover:bg-muted/50 flex items-center justify-between gap-3 rounded-lg border p-3 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-medium">
                          {inv.vendor}
                        </span>
                        <span className="bg-muted rounded px-1.5 py-0.5 text-[11px] font-medium">
                          {EXPENSE_STATUS_LABELS[inv.status] ?? inv.status}
                        </span>
                      </div>
                      <div className="text-muted-foreground mt-0.5 text-xs">
                        {inv.invoiceNumber ? `№ ${inv.invoiceNumber} · ` : ""}
                        {inv.spentAt} · {formatUah(inv.totalAmount)}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      {inv.overpayCount > 0 ? (
                        <div className="rounded border border-red-200 bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">
                          Переплата +{formatUah(inv.totalOverpayment)}
                        </div>
                      ) : inv.warningCount > 0 ? (
                        <div className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700">
                          Вище ринку (+{formatUah(inv.totalOverpayment)})
                        </div>
                      ) : (
                        <div className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">
                          У межах ринку
                        </div>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingDown className="h-4 w-4 text-emerald-600" />
              Оптимізація раціону (взаємозамінність кормів)
            </CardTitle>
            <CardDescription>
              Розрахунок економії за 30 днів із урахуванням коефіцієнта
              поживності та цін Prozorro
            </CardDescription>
          </CardHeader>
          <CardContent>
            {substituteOpportunities.length === 0 ? (
              <p className="text-muted-foreground py-8 text-center text-sm">
                Синхронізуйте ціни Prozorro на сторінці складу, щоб побачити
                розрахунок економії замін.
              </p>
            ) : (
              <div className="space-y-3">
                {substituteOpportunities.map(sub => {
                  const isProfitable = sub.monthlySavings > 0;
                  return (
                    <div key={sub.id} className="rounded-lg border p-3 text-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="font-medium">
                            {sub.primaryName} → {sub.substituteName}
                          </div>
                          <div className="text-muted-foreground mt-0.5 text-xs">
                            Коеф. заміни: ×{sub.conversionRatio} · Попит:{" "}
                            {sub.dailyDemand} {sub.unit}/день
                          </div>
                          <div className="text-muted-foreground mt-0.5 text-xs">
                            {sub.primaryPrice.toFixed(2)} ₴ vs еквівалент{" "}
                            {sub.effectiveSubstitutePrice.toFixed(2)} ₴/
                            {sub.unit}
                          </div>
                        </div>

                        <div
                          className={`shrink-0 rounded px-2 py-1 text-xs font-semibold ${
                            isProfitable
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {isProfitable
                            ? `Економія ${formatUah(sub.monthlySavings)}/міс`
                            : "Зараз невигідно"}
                        </div>
                      </div>

                      {sub.notes && (
                        <p className="text-muted-foreground mt-1.5 text-xs">
                          {sub.notes}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
