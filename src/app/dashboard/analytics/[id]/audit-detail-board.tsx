"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Package,
  PawPrint,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { updateRecommendationDecisionAction } from "@/server/actions/ai-analytics";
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
  run: AiAuditRun & {
    animals?: { id: string; name: string; inventory_number: string } | null;
  };
  recommendations: AiRecommendation[];
}

const PRIORITY_LABELS: Record<AiRecommendationPriority, string> = {
  critical: "Важливо зараз",
  high: "Високий пріоритет",
  medium: "Оптимізація",
};

const PRIORITY_STYLES: Record<AiRecommendationPriority, string> = {
  critical: "bg-red-100 text-red-800 border-red-200",
  high: "bg-amber-100 text-amber-800 border-amber-200",
  medium: "bg-blue-100 text-blue-800 border-blue-200",
};

const CATEGORY_LABELS: Record<AiRecommendationCategory, string> = {
  procurement: "Закупівлі",
  overpayment: "Аудит ціни",
  substitution: "Заміна корму",
  nutrition: "Раціон",
  operations: "Утримання",
};

const STATUS_LABELS: Record<AiRecommendationStatus, string> = {
  new: "На розгляді",
  accepted: "Прийнято в роботу",
  deferred: "Відкладено",
  dismissed: "Не актуально",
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

export function AuditDetailBoard({ run, recommendations }: Props) {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [error, setError] = useState<string | null>(null);
  const [showValidationDetails, setShowValidationDetails] = useState(false);

  const [drafts, setDrafts] = useState<
    Record<string, { status: AiRecommendationStatus; note: string }>
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const reviewedCount = useMemo(
    () => recommendations.filter(r => r.status !== "new").length,
    [recommendations]
  );

  const filtered = useMemo(() => {
    if (statusFilter === "all") return recommendations;
    return recommendations.filter(r => r.status === statusFilter);
  }, [recommendations, statusFilter]);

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

  const vr = run.validation_report ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard/analytics">
              <ArrowLeft className="mr-1 h-4 w-4" />
              До списку аудитів
            </Link>
          </Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              {run.scope === "animal" && run.animals
                ? `ШІ-аудит: ${run.animals.name}`
                : "Загальний ШІ-аудит зоопарку"}
            </h1>
            <p
              className="text-muted-foreground text-xs"
              suppressHydrationWarning
            >
              Сформовано{" "}
              {new Date(run.created_at).toLocaleString("uk-UA", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}{" "}
              · {run.model_used} · Опрацьовано {reviewedCount} з{" "}
              {recommendations.length}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <Card className="border-primary/20 bg-primary/[0.02]">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="text-primary h-4 w-4" />
            Підсумок аналізу
          </CardTitle>
          <CardDescription>
            Орієнтовний потенціал економії:{" "}
            <strong className="text-foreground">
              {Number(run.estimated_savings_uah) > 0
                ? formatUah(Number(run.estimated_savings_uah))
                : "операційне покращення"}
            </strong>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm leading-relaxed">{run.executive_summary}</p>
        </CardContent>
      </Card>

      {/* Картка верифікації жорстких обмежень (Рівень 3) */}
      {vr && (
        <Card
          className={
            vr.passed
              ? "border-emerald-200 bg-emerald-50/30"
              : "border-amber-200 bg-amber-50/30"
          }
        >
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {vr.passed ? (
                  <ShieldCheck className="h-4 w-4 text-emerald-700" />
                ) : (
                  <ShieldAlert className="h-4 w-4 text-amber-700" />
                )}
                <CardTitle className="text-sm font-semibold">
                  Верифікація жорстких обмежень (Рівень 3)
                </CardTitle>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {vr.passed && !vr.autoCorrected && (
                  <span className="rounded-full border border-emerald-200 bg-emerald-100 px-2.5 py-0.5 font-medium text-emerald-800">
                    Підтверджено з 1-ї спроби
                  </span>
                )}
                {vr.passed && vr.autoCorrected && (
                  <span className="rounded-full border border-emerald-200 bg-emerald-100 px-2.5 py-0.5 font-medium text-emerald-800">
                    Автокориговано та підтверджено ({vr.attempts} спроби)
                  </span>
                )}
                {!vr.passed && (
                  <span className="rounded-full border border-amber-200 bg-amber-100 px-2.5 py-0.5 font-medium text-amber-800">
                    Застосовано детерміновані ліміти ({vr.attempts} спроби)
                  </span>
                )}

                {(vr.initialViolations.length > 0 ||
                  vr.clampedAdjustments.length > 0) && (
                  <button
                    type="button"
                    onClick={() => setShowValidationDetails(prev => !prev)}
                    className="bg-background text-foreground hover:bg-muted inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium"
                  >
                    {showValidationDetails ? (
                      <>
                        Сховати журнал
                        <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        Журнал перевірки ({vr.initialViolations.length})
                        <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-3 text-xs">
            <div className="grid gap-1.5 sm:grid-cols-2">
              {vr.checksPerformed.map((check, idx) => (
                <div
                  key={idx}
                  className="text-muted-foreground flex items-center gap-1.5"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{check}</span>
                </div>
              ))}
            </div>

            {showValidationDetails &&
              (vr.initialViolations.length > 0 ||
                vr.clampedAdjustments.length > 0) && (
                <div className="space-y-2 border-t pt-2.5">
                  {vr.initialViolations.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-foreground font-semibold">
                        Виявлено під час первинної перевірки (автоматично
                        передано на корекцію):
                      </div>
                      <ul className="text-muted-foreground list-disc space-y-1 pl-4">
                        {vr.initialViolations.map((v, idx) => (
                          <li key={idx}>
                            <span className="text-foreground font-mono text-[11px] font-semibold">
                              [{v.code}]
                            </span>{" "}
                            {v.message}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {vr.clampedAdjustments.length > 0 && (
                    <div className="space-y-1">
                      <div className="font-semibold text-amber-900">
                        Примусові детерміновані обмежувачі:
                      </div>
                      <ul className="list-disc space-y-1 pl-4 text-amber-800">
                        {vr.clampedAdjustments.map((adj, idx) => (
                          <li key={idx}>{adj}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ["all", `Усі (${recommendations.length})`],
            [
              "new",
              `На розгляді (${recommendations.filter(r => r.status === "new").length})`,
            ],
            [
              "accepted",
              `Прийнято (${recommendations.filter(r => r.status === "accepted").length})`,
            ],
            [
              "deferred",
              `Відкладено (${recommendations.filter(r => r.status === "deferred").length})`,
            ],
            [
              "resolved",
              `Виконано (${recommendations.filter(r => r.status === "resolved").length})`,
            ],
            [
              "dismissed",
              `Не актуально (${recommendations.filter(r => r.status === "dismissed").length})`,
            ],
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
            {label}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {filtered.length === 0 ? (
          <Card>
            <CardContent className="text-muted-foreground py-10 text-center text-sm">
              За обраним статусом рекомендацій у цьому аудиті немає.
            </CardContent>
          </Card>
        ) : (
          filtered.map(rec => {
            const draft = getRowDraft(rec);
            const isDirty =
              draft.status !== rec.status ||
              draft.note !== (rec.decision_note ?? "");
            const isSaving = savingId === rec.id;

            const hasRecommendedQty =
              rec.recommended_quantity !== null &&
              rec.recommended_quantity !== undefined &&
              Number(rec.recommended_quantity) > 0;

            const hasTransitionDays =
              rec.planned_transition_days !== null &&
              rec.planned_transition_days !== undefined &&
              Number(rec.planned_transition_days) > 0;

            return (
              <Card key={rec.id}>
                <CardContent className="grid gap-4 p-5 lg:grid-cols-3">
                  <div className="space-y-2.5 lg:col-span-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex rounded border px-2 py-0.5 text-xs font-semibold ${PRIORITY_STYLES[rec.priority]}`}
                      >
                        {PRIORITY_LABELS[rec.priority]}
                      </span>
                      <span className="bg-muted text-muted-foreground rounded px-2 py-0.5 text-xs">
                        {CATEGORY_LABELS[rec.category]}
                      </span>
                      {rec.potential_impact_uah !== null &&
                        Number(rec.potential_impact_uah) > 0 && (
                          <span className="rounded bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                            Можлива економія ~
                            {formatUah(Number(rec.potential_impact_uah))}
                          </span>
                        )}
                      {hasRecommendedQty && (
                        <span className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800">
                          <Scale className="h-3 w-3" />
                          Обсяг: {Number(rec.recommended_quantity)}{" "}
                          {rec.inventory_items?.unit ?? "од."}
                        </span>
                      )}
                      {hasTransitionDays && (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                          <Clock className="h-3 w-3" />
                          Перехід D_адапт: {Number(
                            rec.planned_transition_days
                          )}{" "}
                          дн.
                        </span>
                      )}
                    </div>

                    <h3 className="text-base font-semibold">{rec.title}</h3>

                    <p className="text-muted-foreground text-sm leading-relaxed">
                      {rec.explanation}
                    </p>

                    <div className="bg-muted/50 rounded-md px-3 py-2 text-sm">
                      <span className="font-medium">Пропонований крок: </span>
                      {rec.action_step}
                    </div>

                    {(rec.animals || rec.expenses || rec.inventory_items) && (
                      <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                        {rec.animals && (
                          <Link
                            href={`/dashboard/animals/${rec.animals.id}`}
                            className="inline-flex items-center gap-1.5 text-blue-600 hover:underline"
                          >
                            <PawPrint className="h-3.5 w-3.5" />
                            {rec.animals.name} ({rec.animals.inventory_number})
                          </Link>
                        )}
                        {rec.expenses && (
                          <Link
                            href={`/dashboard/expenses/${rec.expenses.id}`}
                            className="inline-flex items-center gap-1.5 text-blue-600 hover:underline"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            {rec.expenses.invoice_number
                              ? `Накладна № ${rec.expenses.invoice_number}`
                              : rec.expenses.vendor}
                          </Link>
                        )}
                        {rec.inventory_items && (
                          <Link
                            href="/dashboard/inventory"
                            className="inline-flex items-center gap-1.5 text-blue-600 hover:underline"
                          >
                            <Package className="h-3.5 w-3.5" />
                            {rec.inventory_items.name}
                          </Link>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col justify-between gap-3 border-t pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4">
                    <div className="space-y-2.5">
                      <div className="text-muted-foreground text-xs font-medium">
                        Рішення команди
                      </div>

                      <select
                        value={draft.status}
                        onChange={e =>
                          updateRowDraft(rec, {
                            status: e.target.value as AiRecommendationStatus,
                          })
                        }
                        className={`w-full rounded-md border px-2.5 py-1.5 text-xs font-medium ${STATUS_STYLES[draft.status]}`}
                      >
                        {(
                          Object.keys(STATUS_LABELS) as AiRecommendationStatus[]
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
                        rows={3}
                        value={draft.note}
                        onChange={e =>
                          updateRowDraft(rec, { note: e.target.value })
                        }
                        placeholder="Коментар для колег та майбутніх ШІ-аудитів..."
                        className="bg-background placeholder:text-muted-foreground focus-visible:ring-ring w-full rounded-md border px-2.5 py-1.5 text-xs focus-visible:ring-1 focus-visible:outline-none"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      {savedId === rec.id && !isDirty ? (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
                          <Check className="h-3.5 w-3.5" />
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
                      >
                        {isSaving ? "Збереження..." : "Зберегти рішення"}
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
