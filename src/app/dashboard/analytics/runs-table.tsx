"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, MapPin, Sparkles } from "lucide-react";
import { runGlobalAiAuditAction } from "@/server/actions/ai-analytics";
import type { AiAuditRunWithStats } from "@/shared/schemas";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface Props {
  runs: AiAuditRunWithStats[];
  currentRegion: string;
}

function formatUah(amount: number): string {
  return `${Math.round(amount).toLocaleString("uk-UA")} ₴`;
}

export function RunsTable({ runs, currentRegion }: Props) {
  const router = useRouter();
  const isMountedRef = useRef(true);
  const [isGenerating, startGenerate] = useTransition();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const totalUnreviewed = runs.reduce((sum, r) => sum + r.stats.newCount, 0);

  function handleRunAudit() {
    setError(null);
    startGenerate(async () => {
      const res = await runGlobalAiAuditAction();
      if (!isMountedRef.current) return;

      if (!res.success) {
        setError(res.error);
        return;
      }
      router.push(`/dashboard/analytics/${res.data.run.id}`);
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            ШІ-аналітика та історія аудитів
          </h1>
          <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-3 text-sm">
            <span>Усього аудитів: {runs.length}</span>
            <span>·</span>
            <span>
              Порад на розгляді:{" "}
              <strong className="text-foreground">{totalUnreviewed}</strong>
            </span>
            <span>·</span>
            <Link
              href="/dashboard/settings"
              className="hover:text-foreground inline-flex items-center gap-1 hover:underline"
            >
              <MapPin className="h-3.5 w-3.5" />
              {currentRegion}
            </Link>
          </div>
        </div>

        <Button onClick={handleRunAudit} disabled={isGenerating}>
          {isGenerating ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Формую аналіз через Gemini...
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

      <Card>
        <CardContent className="p-0">
          {runs.length === 0 ? (
            <div className="text-muted-foreground py-12 text-center text-sm">
              Аудитів ще не проводилося. Натисніть «Запустити ШІ-аудит», щоб
              створити перший комплексний аналіз.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="bg-muted/40 text-muted-foreground border-b text-xs">
                    <th className="p-3 font-medium">Дата</th>
                    <th className="p-3 font-medium">Тип аудиту</th>
                    <th className="p-3 font-medium">Короткий підсумок</th>
                    <th className="p-3 font-medium">Рекомендації</th>
                    <th className="p-3 font-medium">Потенц. економія</th>
                    <th className="p-3 text-right font-medium">Дії</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {runs.map(run => (
                    <tr key={run.id} className="hover:bg-muted/30">
                      <td
                        className="text-muted-foreground p-3 text-xs whitespace-nowrap"
                        suppressHydrationWarning
                      >
                        <div className="text-foreground font-medium">
                          {new Date(run.created_at).toLocaleDateString("uk-UA")}
                        </div>
                        <div>
                          {new Date(run.created_at).toLocaleTimeString(
                            "uk-UA",
                            {
                              hour: "2-digit",
                              minute: "2-digit",
                            }
                          )}
                        </div>
                      </td>

                      <td className="p-3 whitespace-nowrap">
                        <div>
                          {run.scope === "animal" && run.animals ? (
                            <span className="inline-flex rounded bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800">
                              Тварина: {run.animals.name}
                            </span>
                          ) : (
                            <span className="bg-muted text-foreground inline-flex rounded px-2 py-0.5 text-xs font-medium">
                              Загальний аудит
                            </span>
                          )}
                        </div>
                        {run.validation_report && (
                          <div className="mt-1">
                            <span
                              className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                run.validation_report.autoCorrected
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              {run.validation_report.autoCorrected
                                ? "Рівень 3: автокорекція"
                                : "Рівень 3: перевірено"}
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="max-w-md p-3">
                        <p className="text-muted-foreground line-clamp-2 text-xs leading-relaxed">
                          {run.executive_summary}
                        </p>
                      </td>

                      <td className="p-3 text-xs whitespace-nowrap">
                        <div className="text-foreground font-medium">
                          {run.stats.total} порад
                        </div>
                        <div className="mt-0.5 flex flex-wrap gap-1.5">
                          {run.stats.newCount > 0 ? (
                            <span className="rounded bg-violet-100 px-1.5 py-0.5 font-medium text-violet-800">
                              {run.stats.newCount} на розгляді
                            </span>
                          ) : (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-medium text-emerald-800">
                              Усі розглянуто
                            </span>
                          )}
                          {run.stats.criticalNewCount > 0 && (
                            <span className="rounded bg-red-100 px-1.5 py-0.5 font-medium text-red-800">
                              {run.stats.criticalNewCount} крит.
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="p-3 font-semibold whitespace-nowrap text-emerald-700">
                        {Number(run.estimated_savings_uah) > 0
                          ? `~${formatUah(Number(run.estimated_savings_uah))}`
                          : "—"}
                      </td>

                      <td className="p-3 text-right whitespace-nowrap">
                        <Button asChild variant="outline" size="sm">
                          <Link href={`/dashboard/analytics/${run.id}`}>
                            Відкрити
                            <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                          </Link>
                        </Button>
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
  );
}
