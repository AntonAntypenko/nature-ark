"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  BookmarkCheck,
  CheckCircle2,
  Loader2,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Warehouse,
} from "lucide-react";
import {
  reconcileForecastActualsAction,
  saveForecastSnapshotAction,
} from "@/server/actions/forecasting";
import type {
  ForwardBuyOpportunity,
  ItemForecastSummary,
  LiveForecastReport,
} from "@/shared/schemas";
import type { ForecastModelMode } from "@/lib/forecasting/holt-winters";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Button } from "@/components/ui/button";

interface Props {
  report: LiveForecastReport;
}

const UK_MONTHS = [
  "Січ",
  "Лют",
  "Бер",
  "Кві",
  "Тра",
  "Чер",
  "Лип",
  "Сер",
  "Вер",
  "Жов",
  "Лис",
  "Гру",
];

const MODEL_MODE_LABELS: Record<ForecastModelMode, string> = {
  multiplicative_hw: "Хольт–Вінтерс (сезонний, m=12)",
  holt_linear_fallback: "Лінійний Хольт (короткий ряд)",
  naive_fallback: "Базова середня (< 4 міс.)",
};

const LIMITING_FACTOR_LABELS: Record<
  ForwardBuyOpportunity["limitingFactor"],
  string
> = {
  warehouse_volume: "Ліміт складу (Vmax)",
  shelf_life: "Термін зберігання",
  horizon_demand: "Потреба горизонту",
  none: "—",
};

const budgetChartConfig = {
  hwTotal: {
    label: "Хольт–Вінтерс (сезонний)",
    color: "#0f766e",
  },
  smaTotal: {
    label: "Ковзне середнє (SMA-3)",
    color: "#94a3b8",
  },
} satisfies ChartConfig;

const priceChartConfig = {
  actualPrice: {
    label: "Історична ціна",
    color: "#2563eb",
  },
  hwForecast: {
    label: "Прогноз Хольта–Вінтерса",
    color: "#0f766e",
  },
  smaForecast: {
    label: "Класичний SMA-3",
    color: "#94a3b8",
  },
  upperBound: {
    label: "Верхня межа (80%)",
    color: "#14b8a6",
  },
  lowerBound: {
    label: "Нижня межа (80%)",
    color: "#14b8a6",
  },
} satisfies ChartConfig;

function formatYm(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${UK_MONTHS[m - 1]} ${String(y).slice(-2)}`;
}

function formatUah(amount: number): string {
  return `${Math.round(amount).toLocaleString("uk-UA")} ₴`;
}

export function ForecastBoard({ report }: Props) {
  const router = useRouter();
  const [selectedItemId, setSelectedItemId] = useState<string>(
    report.items[0]?.inventoryItemId ?? ""
  );
  const [isSaving, startSaving] = useTransition();
  const [isReconciling, startReconciling] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const selectedItem: ItemForecastSummary | null = useMemo(() => {
    if (report.items.length === 0) return null;
    return (
      report.items.find(i => i.inventoryItemId === selectedItemId) ??
      report.items[0]
    );
  }, [report.items, selectedItemId]);

  const budgetChartData = useMemo(
    () =>
      report.monthlyBudget.map(m => ({
        monthLabel: formatYm(m.month),
        hwTotal: Math.round(m.totalCostHw),
        smaTotal: Math.round(m.totalCostSma),
      })),
    [report.monthlyBudget]
  );

  const itemPriceChartData = useMemo(() => {
    if (!selectedItem) return [];

    const history = selectedItem.series.history;
    const forecast = selectedItem.series.forecast;
    const lastHistIdx = history.length - 1;

    const historyPoints = history.map((pt, idx) => ({
      month: pt.month,
      monthLabel: formatYm(pt.month),
      actualPrice: pt.price,
      hwForecast: idx === lastHistIdx ? pt.price : null,
      smaForecast: idx === lastHistIdx ? pt.price : null,
      lowerBound: idx === lastHistIdx ? pt.price : null,
      upperBound: idx === lastHistIdx ? pt.price : null,
    }));

    const forecastPoints = forecast.map(st => ({
      month: st.month,
      monthLabel: formatYm(st.month),
      actualPrice: null,
      hwForecast: st.hwPrice,
      smaForecast: st.smaPrice,
      lowerBound: st.lowerBound,
      upperBound: st.upperBound,
    }));

    return [...historyPoints, ...forecastPoints];
  }, [selectedItem]);

  const splitMonthLabel = useMemo(() => {
    if (!selectedItem || selectedItem.series.history.length === 0) return null;
    const last =
      selectedItem.series.history[selectedItem.series.history.length - 1];
    return formatYm(last.month);
  }, [selectedItem]);

  function handleHorizonChange(months: number) {
    router.push(`/dashboard/forecast?horizon=${months}`);
  }

  function handleSaveSnapshot() {
    setFeedback(null);
    startSaving(async () => {
      const res = await saveForecastSnapshotAction({
        horizon_months: report.horizonMonths,
        notes: `Автоматичний знімок Рівня 1 (горизонт ${report.horizonMonths} міс.)`,
      });
      if (!res.success) {
        setFeedback({ type: "error", message: res.error });
        return;
      }
      setFeedback({
        type: "success",
        message: `Знімок прогнозу збережено (позицій: ${res.data.items_forecasted}). Його можна звіряти з новими накладними.`,
      });
      router.refresh();
    });
  }

  function handleReconcile() {
    setFeedback(null);
    startReconciling(async () => {
      const res = await reconcileForecastActualsAction();
      if (!res.success) {
        setFeedback({ type: "error", message: res.error });
        return;
      }
      setFeedback({
        type: "success",
        message:
          res.data.updatedCount > 0
            ? `Звірено ${res.data.updatedCount} прогнозних точок із фактичними цінами накладних.`
            : "Нових збігів між збереженими прогнозами та оприбуткованими чеками поки не знайдено.",
      });
      router.refresh();
    });
  }

  const bt = report.aggregateBacktest;
  const eligibleForwardCount = report.items.filter(
    i => i.forwardBuy.eligible
  ).length;

  return (
    <div className="space-y-6">
      {/* Шапка та керування */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Прогноз цін та кормового бюджету (Рівень 1)
          </h1>
          <p className="text-muted-foreground text-sm">
            Детерміноване сезонне згладжування Хольта–Вінтерса з
            автокалібруванням (α, β, γ), перевіркою місткості складів і
            бектестингом
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="bg-muted/40 inline-flex rounded-md border p-0.5">
            {[1, 3, 6].map(h => (
              <button
                key={h}
                type="button"
                onClick={() => handleHorizonChange(h)}
                className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
                  report.horizonMonths === h
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {h} міс.
              </button>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleReconcile}
            disabled={isReconciling || isSaving}
          >
            {isReconciling ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            )}
            Звірити з фактом
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={handleSaveSnapshot}
            disabled={isSaving || isReconciling || report.items.length === 0}
          >
            {isSaving ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <BookmarkCheck className="mr-1.5 h-3.5 w-3.5" />
            )}
            Зберегти знімок
          </Button>
        </div>
      </div>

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

      {/* KPI картки */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Прогноз бюджету ({report.horizonMonths} міс.)
            </CardTitle>
            <TrendingUp className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatUah(report.totalBudgetHw)}
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              Корми: {formatUah(report.totalFeedCostHw)} · Склади:{" "}
              {formatUah(report.totalWarehouseCost)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Форвардна економія
            </CardTitle>
            <TrendingDown className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-700">
              {report.totalForwardBuySavings > 0
                ? `~${formatUah(report.totalForwardBuySavings)}`
                : "0 ₴"}
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              Позицій для завчасної закупівлі: {eligibleForwardCount} · Бюджет
              після оптим.: {formatUah(report.totalOptimizedBudget)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Точність (Backtest MAPE)
            </CardTitle>
            <Activity className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {bt.avgHwMape !== null ? `${bt.avgHwMape}%` : "—"}
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              SMA-3: {bt.avgSmaMape !== null ? `${bt.avgSmaMape}%` : "—"}
              {bt.mapeImprovementPercent !== null && (
                <span
                  className={`ml-1.5 font-semibold ${
                    bt.mapeImprovementPercent >= 0
                      ? "text-emerald-700"
                      : "text-amber-700"
                  }`}
                >
                  ({bt.mapeImprovementPercent >= 0 ? "краще на " : "гірше на "}
                  {Math.abs(bt.mapeImprovementPercent)}%)
                </span>
              )}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Звірка «Прогноз vs Факт»
            </CardTitle>
            <CheckCircle2 className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {report.reconciledAccuracy.realizedMetrics
                ? `${report.reconciledAccuracy.realizedMetrics.mape}%`
                : `${report.reconciledAccuracy.pointsCompared} точ.`}
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              {report.reconciledAccuracy.pointsCompared > 0
                ? `Фактично звірено ${report.reconciledAccuracy.pointsCompared} точок (MAE ${report.reconciledAccuracy.realizedMetrics?.mae} ₴)`
                : "Збережіть знімок, щоб порівнювати його з новими чеками"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Графік 1: Помісячний бюджет (shadcn BarChart) + бектестинг */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">
              Помісячний прогноз сукупних витрат (Хольт–Вінтерс vs SMA-3)
            </CardTitle>
            <CardDescription>
              Включає прогнозовану вартість кормів за активними раціонами та
              експлуатаційні витрати складів (
              {formatUah(report.monthlyWarehouseOperatingCost)}/міс)
            </CardDescription>
          </CardHeader>
          <CardContent>
            {budgetChartData.length === 0 ? (
              <div className="text-muted-foreground py-12 text-center text-sm">
                Недостатньо даних для побудови бюджету.
              </div>
            ) : (
              <ChartContainer
                config={budgetChartConfig}
                className="h-72 w-full"
              >
                <BarChart accessibilityLayer data={budgetChartData}>
                  <CartesianGrid vertical={false} />
                  <XAxis
                    dataKey="monthLabel"
                    tickLine={false}
                    tickMargin={10}
                    axisLine={false}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={v => `${Math.round(Number(v) / 1000)}k`}
                  />
                  <ChartTooltip
                    cursor={false}
                    content={
                      <ChartTooltipContent
                        indicator="dashed"
                        formatter={(value, name) => {
                          const key = String(
                            name
                          ) as keyof typeof budgetChartConfig;
                          const cfg = budgetChartConfig[key];
                          return (
                            <div className="flex w-full items-center justify-between gap-4">
                              <span className="text-muted-foreground">
                                {cfg?.label ?? name}
                              </span>
                              <span className="text-foreground font-mono font-medium tabular-nums">
                                {formatUah(Number(value))}
                              </span>
                            </div>
                          );
                        }}
                      />
                    }
                  />
                  <ChartLegend content={<ChartLegendContent />} />
                  <Bar
                    dataKey="hwTotal"
                    fill="var(--color-hwTotal)"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="smaTotal"
                    fill="var(--color-smaTotal)"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Метрики бектестингу (Hold-out 3 міс.)
            </CardTitle>
            <CardDescription>
              Порівняння точності на {bt.evaluatedItemsCount} кормових позиціях
              без витоку тестових даних
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-muted-foreground border-b">
                    <th className="py-2 font-medium">Метрика</th>
                    <th className="py-2 text-right font-medium">SMA-3</th>
                    <th className="py-2 text-right font-medium">
                      Хольт–Вінтерс
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  <tr>
                    <td className="py-2 font-medium">MAPE (%)</td>
                    <td className="text-muted-foreground py-2 text-right">
                      {bt.avgSmaMape !== null ? `${bt.avgSmaMape}%` : "—"}
                    </td>
                    <td className="py-2 text-right font-semibold text-emerald-700">
                      {bt.avgHwMape !== null ? `${bt.avgHwMape}%` : "—"}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 font-medium">MAE (₴/од.)</td>
                    <td className="text-muted-foreground py-2 text-right">
                      {bt.avgSmaMae !== null ? `${bt.avgSmaMae} ₴` : "—"}
                    </td>
                    <td className="py-2 text-right font-semibold text-emerald-700">
                      {bt.avgHwMae !== null ? `${bt.avgHwMae} ₴` : "—"}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 font-medium">RMSE (₴/од.)</td>
                    <td className="text-muted-foreground py-2 text-right">
                      {bt.avgSmaRmse !== null ? `${bt.avgSmaRmse} ₴` : "—"}
                    </td>
                    <td className="py-2 text-right font-semibold text-emerald-700">
                      {bt.avgHwRmse !== null ? `${bt.avgHwRmse} ₴` : "—"}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="bg-muted/30 text-muted-foreground rounded-md border p-3 text-xs leading-relaxed">
              Модель автоматично підбирає оптимальні параметри згладжування{" "}
              <strong className="text-foreground">(α, β, γ)</strong> через Grid
              Search окремо для кожної позиції, мінімізуючи похибку прогнозу на
              історичному ряді.
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Графік 2: Детальна динаміка обраного корму (shadcn LineChart) */}
      {selectedItem && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <CardTitle className="text-base">
                  Детальний часовий ряд та прогноз: {selectedItem.name}
                </CardTitle>
                <CardDescription className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span>{MODEL_MODE_LABELS[selectedItem.series.mode]}</span>
                  <span>·</span>
                  <span>
                    α={selectedItem.series.params.alpha}, β=
                    {selectedItem.series.params.beta}, γ=
                    {selectedItem.series.params.gamma}
                  </span>
                  <span>·</span>
                  <span>
                    Kvol ={" "}
                    <strong className="text-foreground">
                      {selectedItem.series.volatilityKvol}
                    </strong>
                  </span>
                  {selectedItem.warehouseName && (
                    <>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Warehouse className="h-3.5 w-3.5" />
                        {selectedItem.warehouseName} (вільно{" "}
                        {selectedItem.warehouseFreeVolumeM3?.toFixed(2)} м³)
                      </span>
                    </>
                  )}
                </CardDescription>
              </div>

              <select
                value={selectedItem.inventoryItemId}
                onChange={e => setSelectedItemId(e.target.value)}
                className="border-input bg-background focus-visible:ring-ring h-9 rounded-md border px-3 text-sm focus-visible:ring-1 focus-visible:outline-none"
              >
                {report.items.map(item => (
                  <option
                    key={item.inventoryItemId}
                    value={item.inventoryItemId}
                  >
                    {item.name} (Kvol={item.series.volatilityKvol})
                  </option>
                ))}
              </select>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <ChartContainer config={priceChartConfig} className="h-80 w-full">
              <LineChart
                accessibilityLayer
                data={itemPriceChartData}
                margin={{ left: 8, right: 12, top: 8 }}
              >
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="monthLabel"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  interval="preserveStartEnd"
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={v => `${v} ₴`}
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      formatter={(value, name) => {
                        if (value === null || value === undefined) return null;
                        const key = String(
                          name
                        ) as keyof typeof priceChartConfig;
                        const cfg = priceChartConfig[key];
                        return (
                          <div className="flex w-full items-center justify-between gap-4">
                            <span className="text-muted-foreground">
                              {cfg?.label ?? name}
                            </span>
                            <span className="text-foreground font-mono font-medium tabular-nums">
                              {Number(value).toFixed(2)} ₴/{selectedItem.unit}
                            </span>
                          </div>
                        );
                      }}
                    />
                  }
                />
                <ChartLegend content={<ChartLegendContent />} />
                {splitMonthLabel && (
                  <ReferenceLine
                    x={splitMonthLabel}
                    stroke="#64748b"
                    strokeDasharray="4 4"
                    label={{
                      value: "Межа прогнозу",
                      position: "insideTopRight",
                      fontSize: 11,
                      fill: "#64748b",
                    }}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="actualPrice"
                  stroke="var(--color-actualPrice)"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="hwForecast"
                  stroke="var(--color-hwForecast)"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="smaForecast"
                  stroke="var(--color-smaForecast)"
                  strokeWidth={1.75}
                  strokeDasharray="5 5"
                  dot={false}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="upperBound"
                  stroke="var(--color-upperBound)"
                  strokeWidth={1}
                  strokeDasharray="2 3"
                  dot={false}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="lowerBound"
                  stroke="var(--color-lowerBound)"
                  strokeWidth={1}
                  strokeDasharray="2 3"
                  dot={false}
                  connectNulls={false}
                />
              </LineChart>
            </ChartContainer>

            {/* Міні-таблиця бектестингу для обраного корму */}
            {selectedItem.series.backtest.points.length > 0 && (
              <div className="bg-muted/20 rounded-md border p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-foreground font-semibold">
                    Hold-out бектестинг обраного корму (останні 3 місяці
                    історії)
                  </span>
                  <span className="text-muted-foreground">
                    MAPE Хольт–Вінтерс:{" "}
                    <strong className="text-emerald-700">
                      {selectedItem.series.backtest.hwMetrics?.mape}%
                    </strong>{" "}
                    vs SMA-3:{" "}
                    <strong>
                      {selectedItem.series.backtest.smaMetrics?.mape}%
                    </strong>
                  </span>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {selectedItem.series.backtest.points.map(pt => (
                    <div
                      key={pt.month}
                      className="bg-background rounded border px-2.5 py-2 text-xs"
                    >
                      <div className="text-foreground font-medium">
                        {formatYm(pt.month)}
                      </div>
                      <div className="text-muted-foreground mt-1 space-y-0.5">
                        <div>
                          Факт:{" "}
                          <strong className="text-foreground">
                            {pt.actual.toFixed(2)} ₴
                          </strong>
                        </div>
                        <div>
                          Хольт–Вінтерс:{" "}
                          <strong className="text-emerald-700">
                            {pt.hwPredicted.toFixed(2)} ₴
                          </strong>
                        </div>
                        <div>SMA-3: {pt.smaPredicted.toFixed(2)} ₴</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Таблиця всіх кормів та вікон завчасної закупівлі */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Прогноз цін по каталогу та вікна форвардної закупівлі
          </CardTitle>
          <CardDescription>
            Натисніть на рядок корму, щоб переглянути його часовий ряд на
            графіку вище. Обсяг завчасної закупівлі обмежено місткістю складу
            (Vmax) і терміном придатності
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-muted/40 text-muted-foreground border-b">
                  <th className="p-3 font-medium">Корм / Склад</th>
                  <th className="p-3 text-right font-medium">Попит/міс</th>
                  <th className="p-3 text-right font-medium">Поточна → Пік</th>
                  <th className="p-3 text-right font-medium">Kvol</th>
                  <th className="p-3 text-right font-medium">
                    Бюджет ({report.horizonMonths} міс.)
                  </th>
                  <th className="p-3 text-right font-medium">
                    MAPE (HW / SMA)
                  </th>
                  <th className="p-3 font-medium">Форвардна стратегія</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {report.items.map(item => {
                  const isSelected =
                    selectedItem?.inventoryItemId === item.inventoryItemId;
                  const fb = item.forwardBuy;

                  return (
                    <tr
                      key={item.inventoryItemId}
                      onClick={() => setSelectedItemId(item.inventoryItemId)}
                      className={`hover:bg-muted/40 cursor-pointer transition-colors ${
                        isSelected ? "bg-primary/[0.04]" : ""
                      }`}
                    >
                      <td className="p-3">
                        <div className="text-foreground font-medium">
                          {item.name}
                        </div>
                        <div className="text-muted-foreground text-[11px]">
                          {item.warehouseName ?? "Склад не призначено"}
                          {item.shelfLifeDays
                            ? ` · термін ${item.shelfLifeDays} дн.`
                            : ""}
                        </div>
                      </td>

                      <td className="p-3 text-right whitespace-nowrap">
                        {item.monthlyDemand > 0
                          ? `${item.monthlyDemand.toLocaleString("uk-UA")} ${item.unit}`
                          : "—"}
                      </td>

                      <td className="p-3 text-right whitespace-nowrap">
                        <div>
                          {item.currentPrice.toFixed(2)} →{" "}
                          <strong>{fb.peakForecastPrice.toFixed(2)} ₴</strong>
                        </div>
                        <div
                          className={`text-[11px] font-medium ${
                            fb.expectedIncreasePercent >= 10
                              ? "text-red-600"
                              : fb.expectedIncreasePercent < 0
                                ? "text-emerald-700"
                                : "text-muted-foreground"
                          }`}
                        >
                          {fb.expectedIncreasePercent > 0 ? "+" : ""}
                          {fb.expectedIncreasePercent}%{" "}
                          {fb.peakMonth ? `(${formatYm(fb.peakMonth)})` : ""}
                        </div>
                      </td>

                      <td className="p-3 text-right font-medium whitespace-nowrap">
                        <span
                          className={
                            item.series.volatilityKvol >= 1.5
                              ? "rounded bg-amber-100 px-1.5 py-0.5 text-amber-800"
                              : "text-muted-foreground"
                          }
                        >
                          {item.series.volatilityKvol}
                        </span>
                      </td>

                      <td className="p-3 text-right font-semibold whitespace-nowrap">
                        {item.totalHorizonCostHw > 0
                          ? formatUah(item.totalHorizonCostHw)
                          : "—"}
                      </td>

                      <td className="p-3 text-right whitespace-nowrap">
                        {item.series.backtest.hwMetrics ? (
                          <span>
                            <strong className="text-emerald-700">
                              {item.series.backtest.hwMetrics.mape}%
                            </strong>{" "}
                            /{" "}
                            <span className="text-muted-foreground">
                              {item.series.backtest.smaMetrics?.mape ?? "—"}%
                            </span>
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>

                      <td className="max-w-xs p-3">
                        {fb.eligible ? (
                          <div className="space-y-0.5">
                            <div className="font-semibold text-emerald-700">
                              Купити завчасно:{" "}
                              {fb.recommendedPrepurchaseQty.toLocaleString(
                                "uk-UA"
                              )}{" "}
                              {item.unit} (~{formatUah(fb.estimatedSavingsUah)})
                            </div>
                            <div className="text-muted-foreground text-[11px]">
                              Обмежувач:{" "}
                              {LIMITING_FACTOR_LABELS[fb.limitingFactor]}
                            </div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-[11px]">
                            {fb.reason}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Журнал збережених знімків прогнозів */}
      {report.recentRuns.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Історія зафіксованих прогнозів (forecast_runs)
            </CardTitle>
            <CardDescription>
              Окреме сховище прогнозованих показників для подальшого аудиту
              точності «Прогноз vs Факт»
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-muted/40 text-muted-foreground border-b">
                    <th className="p-3 font-medium">Дата фіксації</th>
                    <th className="p-3 font-medium">Горизонт</th>
                    <th className="p-3 text-right font-medium">
                      Базовий бюджет (HW)
                    </th>
                    <th className="p-3 text-right font-medium">
                      Після оптимізації
                    </th>
                    <th className="p-3 text-right font-medium">
                      Backtest MAPE (HW / SMA)
                    </th>
                    <th className="p-3 font-medium">Примітка</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {report.recentRuns.map(run => (
                    <tr key={run.id}>
                      <td
                        className="text-muted-foreground p-3 whitespace-nowrap"
                        suppressHydrationWarning
                      >
                        {new Date(run.created_at).toLocaleString("uk-UA", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="p-3 font-medium">
                        {run.horizon_months} міс. ({run.items_forecasted} поз.)
                      </td>
                      <td className="p-3 text-right font-medium">
                        {formatUah(Number(run.total_baseline_cost_uah))}
                      </td>
                      <td className="p-3 text-right font-semibold text-emerald-700">
                        {run.total_optimized_cost_uah !== null
                          ? formatUah(Number(run.total_optimized_cost_uah))
                          : "—"}
                      </td>
                      <td className="p-3 text-right">
                        {run.avg_hw_mape !== null ? `${run.avg_hw_mape}%` : "—"}{" "}
                        /{" "}
                        {run.avg_sma_mape !== null
                          ? `${run.avg_sma_mape}%`
                          : "—"}
                      </td>
                      <td className="text-muted-foreground p-3">
                        {run.notes ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
