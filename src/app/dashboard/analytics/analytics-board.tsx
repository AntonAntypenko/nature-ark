"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FileText,
  Package,
  PawPrint,
  Sparkles,
  Check,
  Loader2,
} from "lucide-react";
import {
  runGlobalAiAuditAction,
  updateRecommendationDecisionAction,
} from "@/server/actions/ai-analytics";
import type {
  AiAuditRun,
  AiRecommendation,
  AiRecommendationCategory,
  AiRecommendationPriority,
  AiRecommendationStatus,
} from "@/shared/schemas";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface Props {
  latestRun: AiAuditRun | null;
  initialRecommendations: AiRecommendation[];
}

const PRIORITY_LABELS: Record<AiRecommendationPriority, string> = {
  critical: "Критично",
  high: "Високий",
  medium: "Середній",
};

const PRIORITY_STYLES: Record<AiRecommendationPriority, string> = {
  critical: "bg-red-100 text-red-800 border-red-200",
  high: "bg-amber-100 text-amber-800 border-amber-200",
  medium: "bg-blue-100 text-blue-800 border-blue-200",
};

const CATEGORY_LABELS: Record<AiRecommendationCategory, string> = {
  procurement: "Закупівлі",
  overpayment: "Переплата",
  substitution: "Заміна корму",
  nutrition: "Раціон",
  operations: "Утримання",
};

const STATUS_LABELS: Record<AiRecommendationStatus, string> = {
  new: "На розгляді",
  accepted: "Прийнято в роботу",
  deferred: "Відкладено",
  dismissed: "Відхилено",
  resolved: "Виконано",
};

const STATUS_STYLES: Record<AiRecommendationStatus, string> = {
  new: "bg-violet-100 text-violet-800 border-violet-200",
  accepted: "bg-blue-100 text-blue-800 border-blue-200",
  deferred: "bg-amber-100 text-amber-800 border-amber-200",
  dismissed: "bg-gray-100 text-gray-600 border-gray-200",
  resolved: "bg-emerald-100 text-emerald-800 border-emerald-200",
};

function formatUah(amount: number): string {
  return `${Math.round(amount).toLocaleString("uk-UA")} ₴`;
}

export function AnalyticsBoard({ latestRun, initialRecommendations }: Props) {
  const router = useRouter();
  const [isGenerating, startGenerate] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  // Локальні чернетки статусу та коментарів по кожному рядку
  const [drafts, setDrafts] = useState<
    Record<string, { status: AiRecommendationStatus; note: string }>
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: initialRecommendations.length,
      new: 0,
      accepted: 0,
      deferred: 0,
      resolved: 0,
      dismissed: 0,
    };
    for (const r of initialRecommendations) {
      counts[r.status] = (counts[r.status] ?? 0) + 1;
    }
    return counts;
  }, [initialRecommendations]);

  const filtered = useMemo(() => {
    return initialRecommendations.filter(r => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (priorityFilter !== "all" && r.priority !== priorityFilter)
        return false;
      if (categoryFilter !== "all" && r.category !== categoryFilter)
        return false;
      return true;
    });
  }, [initialRecommendations, statusFilter, priorityFilter, categoryFilter]);

  function getRowDraft(rec: AiRecommendation) {
    return (
      drafts[rec.id] ?? {
        status: rec.status,
        note: rec.decision_note ?? "",
      }
    );
  }

  function updateRowDraft(
    rec: AiRecommendation,
    patch: Partial<{ status: AiRecommendationStatus; note: string }>
  ) {
    const current = getRowDraft(rec);
    setDrafts(prev => ({
      ...prev,
      [rec.id]: { ...current, ...patch },
    }));
  }

  async function handleSaveDecision(rec: AiRecommendation) {
    const draft = getRowDraft(rec);
    setSavingId(rec.id);
    setSavedId(null);
    setError(null);

    const res = await updateRecommendationDecisionAction(rec.id, {
      status: draft.status,
      decision_note: draft.note,
    });

    setSavingId(null);

    if (!res.success) {
      setError(res.error);
      return;
    }

    setSavedId(rec.id);
    router.refresh();
  }

  function handleRunAudit() {
    setError(null);
    startGenerate(async () => {
      const res = await runGlobalAiAuditAction();
      if (!res.success) {
        setError(res.error);
        return;
      }
      setStatusFilter("new");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {/* Заголовок і кнопка запуску */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            ШІ-аналітика та рекомендації
          </h1>
          <p className="text-muted-foreground text-sm">
            ШІ аналізує залишки, Prozorro, чеки та стан тварин — остаточне
            рішення завжди приймає команда
          </p>
        </div>

        <Button onClick={handleRunAudit} disabled={isGenerating}>
          {isGenerating ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Аналізую дані через Gemini...
            </>
          ) : (
            <>
              <Sparkles className="mr-2 h-4 w-4" />
              Запустити ШІ-аудит
            </>
          )}
        </Button>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Останнє зведення */}
      {latestRun && (
        <Card className="border-primary/20 bg-primary/[0.02]">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="text-primary h-4 w-4" />
                Останній аналітичний підсумок
              </CardTitle>
              <span
                className="text-muted-foreground text-xs"
                suppressHydrationWarning
              >
                {new Date(latestRun.created_at).toLocaleString("uk-UA", {
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}{" "}
                · {latestRun.model_used}
              </span>
            </div>
            <CardDescription>
              Потенційний фінансовий ефект останнього аудиту:{" "}
              <strong className="text-foreground">
                {formatUah(Number(latestRun.estimated_savings_uah))}
              </strong>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-relaxed">
              {latestRun.executive_summary}
            </p>
          </CardContent>
        </Card>
      )}

      {/* Фільтри */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", "Усі"],
              ["new", "На розгляді"],
              ["accepted", "Прийнято"],
              ["deferred", "Відкладено"],
              ["resolved", "Виконано"],
              ["dismissed", "Відхилено"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setStatusFilter(value)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background text-muted-foreground hover:bg-muted"
              }`}
            >
              {label} ({statusCounts[value] ?? 0})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={priorityFilter}
            onChange={e => setPriorityFilter(e.target.value)}
            className="bg-background h-8 rounded-md border px-2.5 text-xs"
          >
            <option value="all">Усі пріоритети</option>
            <option value="critical">Критично</option>
            <option value="high">Високий</option>
            <option value="medium">Середній</option>
          </select>

          <select
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
            className="bg-background h-8 rounded-md border px-2.5 text-xs"
          >
            <option value="all">Усі категорії</option>
            <option value="procurement">Закупівлі</option>
            <option value="overpayment">Переплата</option>
            <option value="substitution">Заміна корму</option>
            <option value="nutrition">Раціон</option>
            <option value="operations">Утримання</option>
          </select>
        </div>
      </div>

      {/* Таблиця рекомендацій */}
      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="text-muted-foreground py-12 text-center text-sm">
              {initialRecommendations.length === 0
                ? "Рекомендацій ще немає. Натисніть «Запустити ШІ-аудит», щоб сформувати перший аналіз."
                : "За обраними фільтрами рекомендацій не знайдено."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="bg-muted/40 text-muted-foreground border-b text-xs">
                    <th className="p-3 font-medium">Пріоритет / Тип</th>
                    <th className="p-3 font-medium">
                      Рекомендація та план дій
                    </th>
                    <th className="p-3 font-medium">
                      Пов&apos;язані об&apos;єкти
                    </th>
                    <th className="p-3 font-medium">Ефект</th>
                    <th className="w-72 p-3 font-medium">Рішення команди</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filtered.map(rec => {
                    const draft = getRowDraft(rec);
                    const isDirty =
                      draft.status !== rec.status ||
                      draft.note !== (rec.decision_note ?? "");
                    const isSaving = savingId === rec.id;

                    return (
                      <tr key={rec.id} className="hover:bg-muted/20 align-top">
                        <td className="p-3 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1.5">
                            <span
                              className={`inline-flex rounded border px-2 py-0.5 text-xs font-semibold ${PRIORITY_STYLES[rec.priority]}`}
                            >
                              {PRIORITY_LABELS[rec.priority]}
                            </span>
                            <span className="bg-muted text-muted-foreground rounded px-2 py-0.5 text-[11px]">
                              {CATEGORY_LABELS[rec.category]}
                            </span>
                            <span
                              className="text-muted-foreground text-[11px]"
                              suppressHydrationWarning
                            >
                              {new Date(rec.created_at).toLocaleDateString(
                                "uk-UA"
                              )}
                            </span>
                          </div>
                        </td>

                        <td className="max-w-md p-3">
                          <div className="text-foreground font-semibold">
                            {rec.title}
                          </div>
                          <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
                            {rec.explanation}
                          </p>
                          <div className="bg-muted/50 mt-2 rounded px-2.5 py-1.5 text-xs">
                            <span className="font-semibold">Крок: </span>
                            {rec.action_step}
                          </div>
                        </td>

                        <td className="p-3">
                          <div className="flex flex-col gap-1.5 text-xs">
                            {rec.animals && (
                              <Link
                                href={`/dashboard/animals/${rec.animals.id}`}
                                className="inline-flex items-center gap-1.5 text-blue-600 hover:underline"
                              >
                                <PawPrint className="h-3.5 w-3.5 shrink-0" />
                                <span>
                                  {rec.animals.name} (
                                  {rec.animals.inventory_number})
                                </span>
                              </Link>
                            )}
                            {rec.expenses && (
                              <Link
                                href={`/dashboard/expenses/${rec.expenses.id}`}
                                className="inline-flex items-center gap-1.5 text-blue-600 hover:underline"
                              >
                                <FileText className="h-3.5 w-3.5 shrink-0" />
                                <span>
                                  {rec.expenses.invoice_number
                                    ? `Чек № ${rec.expenses.invoice_number}`
                                    : rec.expenses.vendor}
                                </span>
                              </Link>
                            )}
                            {rec.inventory_items && (
                              <Link
                                href="/dashboard/inventory"
                                className="inline-flex items-center gap-1.5 text-blue-600 hover:underline"
                              >
                                <Package className="h-3.5 w-3.5 shrink-0" />
                                <span>{rec.inventory_items.name}</span>
                              </Link>
                            )}
                            {!rec.animals &&
                              !rec.expenses &&
                              !rec.inventory_items && (
                                <span className="text-muted-foreground">
                                  Загальний рівень
                                </span>
                              )}
                          </div>
                        </td>

                        <td className="p-3 whitespace-nowrap">
                          {rec.potential_impact_uah !== null &&
                          Number(rec.potential_impact_uah) > 0 ? (
                            <span className="font-semibold text-emerald-700">
                              ~{formatUah(Number(rec.potential_impact_uah))}
                            </span>
                          ) : (
                            <span className="text-muted-foreground text-xs">
                              Операційний
                            </span>
                          )}
                        </td>

                        <td className="p-3">
                          <div className="space-y-2">
                            <select
                              value={draft.status}
                              onChange={e =>
                                updateRowDraft(rec, {
                                  status: e.target
                                    .value as AiRecommendationStatus,
                                })
                              }
                              className={`w-full rounded-md border px-2.5 py-1.5 text-xs font-medium ${STATUS_STYLES[draft.status]}`}
                            >
                              {(
                                Object.keys(
                                  STATUS_LABELS
                                ) as AiRecommendationStatus[]
                              ).map(st => (
                                <option
                                  key={st}
                                  value={st}
                                  className="bg-white text-black"
                                >
                                  {STATUS_LABELS[st]}
                                </option>
                              ))}
                            </select>

                            <textarea
                              rows={2}
                              value={draft.note}
                              onChange={e =>
                                updateRowDraft(rec, { note: e.target.value })
                              }
                              placeholder="Коментар до рішення (для колег та майбутнього ШІ)..."
                              className="bg-background placeholder:text-muted-foreground focus-visible:ring-ring w-full rounded-md border px-2 py-1.5 text-xs focus-visible:ring-1 focus-visible:outline-none"
                            />

                            <div className="flex items-center justify-between gap-2">
                              {savedId === rec.id && !isDirty ? (
                                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700">
                                  <Check className="h-3 w-3" />
                                  Збережено
                                </span>
                              ) : (
                                <span />
                              )}

                              <Button
                                type="button"
                                size="sm"
                                variant={isDirty ? "default" : "outline"}
                                disabled={!isDirty || isSaving}
                                onClick={() => handleSaveDecision(rec)}
                                className="h-7 px-2.5 text-xs"
                              >
                                {isSaving
                                  ? "Збереження..."
                                  : "Зберегти рішення"}
                              </Button>
                            </div>
                          </div>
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
    </div>
  );
}
