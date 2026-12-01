import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type {
  CategorySpendPoint,
  WeeklySpendPoint,
} from "@/server/services/dashboard";
import type { ExpenseCategory } from "@/shared/schemas";

interface Props {
  weeklySpend: WeeklySpendPoint[];
  categorySpend: CategorySpendPoint[];
}

const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  feed: "Корми",
  veterinary: "Ветеринарія",
  utilities: "Комунальні / обігрів",
  maintenance: "Обслуговування",
  logistics: "Логістика",
};

const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  feed: "bg-emerald-600",
  veterinary: "bg-blue-600",
  utilities: "bg-amber-500",
  maintenance: "bg-slate-600",
  logistics: "bg-violet-600",
};

function formatUah(amount: number): string {
  return `${Math.round(amount).toLocaleString("uk-UA")} ₴`;
}

export function ExpensesCharts({ weeklySpend, categorySpend }: Props) {
  const maxWeekly = Math.max(...weeklySpend.map(w => w.amount), 1);
  const totalPeriod = categorySpend.reduce((sum, c) => sum + c.amount, 0);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Динаміка витрат по тижнях</CardTitle>
          <CardDescription>
            Оприбутковані та перевірені накладні за останні 6 тижнів
          </CardDescription>
        </CardHeader>
        <CardContent>
          {weeklySpend.every(w => w.amount === 0) ? (
            <p className="text-muted-foreground py-12 text-center text-sm">
              Недостатньо даних про витрати за останні 6 тижнів.
            </p>
          ) : (
            <div className="flex h-56 items-end justify-between gap-2 pt-6">
              {weeklySpend.map(point => {
                const heightPercent = Math.max(
                  Math.round((point.amount / maxWeekly) * 100),
                  point.amount > 0 ? 6 : 2
                );

                return (
                  <div
                    key={point.rangeLabel}
                    className="group flex h-full flex-1 flex-col items-center justify-end gap-2"
                    title={`${point.rangeLabel}: ${formatUah(point.amount)}`}
                  >
                    <span className="text-muted-foreground group-hover:text-foreground text-[11px] font-medium transition-colors">
                      {point.amount > 0 ? formatUah(point.amount) : "—"}
                    </span>

                    <div className="bg-muted/50 flex h-36 w-full max-w-14 items-end rounded-md p-1">
                      <div
                        className={`w-full rounded-sm transition-all ${
                          point.amount > 0
                            ? "bg-primary/85 group-hover:bg-primary"
                            : "bg-muted"
                        }`}
                        style={{ height: `${heightPercent}%` }}
                      />
                    </div>

                    <span className="text-muted-foreground text-[11px]">
                      {point.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Структура витрат за категоріями
          </CardTitle>
          <CardDescription>
            Усього за 6 тижнів: {formatUah(totalPeriod)}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {categorySpend.length === 0 ? (
            <p className="text-muted-foreground py-12 text-center text-sm">
              Витрат за цей період ще немає.
            </p>
          ) : (
            <div className="space-y-4">
              {categorySpend.map(item => (
                <div key={item.category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">
                      {CATEGORY_LABELS[item.category]}
                    </span>
                    <span className="text-muted-foreground">
                      <strong className="text-foreground">
                        {formatUah(item.amount)}
                      </strong>{" "}
                      ({item.sharePercent}%)
                    </span>
                  </div>
                  <div className="bg-muted h-2.5 w-full overflow-hidden rounded-full">
                    <div
                      className={`h-full rounded-full ${CATEGORY_COLORS[item.category]}`}
                      style={{ width: `${Math.max(item.sharePercent, 2)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
