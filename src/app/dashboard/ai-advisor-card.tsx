"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Sparkles } from "lucide-react";
import { runGlobalAiAuditAction } from "@/server/actions/ai-analytics";
import type { DashboardAiSummary } from "@/server/services/ai-analytics";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface Props {
  summary: DashboardAiSummary;
}

const PRIORITY_DOT: Record<string, string> = {
  critical: "bg-red-500",
  high: "bg-amber-500",
  medium: "bg-blue-500",
};

export function AiAdvisorCard({ summary }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleGenerate() {
    setError(null);
    startTransition(async () => {
      const res = await runGlobalAiAuditAction();
      if (!res.success) {
        setError(res.error);
        return;
      }
      router.push(`/dashboard/analytics/${res.data.run.id}`);
    });
  }

  return (
    <Card className="border-primary/25 bg-primary/[0.02] flex h-full flex-col">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="bg-primary/10 text-primary flex h-8 w-8 items-center justify-center rounded-md">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-base">ШІ-радник закупівель</CardTitle>
              <CardDescription>
                {summary.newCount > 0
                  ? `${summary.newCount} нових порад (${summary.criticalNewCount} крит.)`
                  : "Нових нерозглянутих порад немає"}
              </CardDescription>
            </div>
          </div>

          <Button
            asChild
            variant="ghost"
            size="sm"
            className="h-8 px-2 text-xs"
          >
            <Link href="/dashboard/analytics">
              Усі <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col justify-between gap-4">
        <div className="space-y-3">
          {error && (
            <div className="rounded border border-red-200 bg-red-50 p-2 text-xs text-red-700">
              {error}
            </div>
          )}

          {summary.latestRun ? (
            <p className="text-muted-foreground line-clamp-3 text-xs leading-relaxed">
              {summary.latestRun.executive_summary}
            </p>
          ) : (
            <p className="text-muted-foreground text-xs">
              Запустіть перший ШІ-аудит, щоб отримати пріоритетний план
              закупівель, перевірку переплат і пропозиції заміни кормів.
            </p>
          )}

          {summary.topRecommendations.length > 0 && (
            <div className="space-y-2">
              {summary.topRecommendations.map(rec => (
                <Link
                  key={rec.id}
                  href={`/dashboard/analytics/${rec.run_id}`}
                  className="bg-background hover:bg-muted/50 block rounded-md border p-2.5 text-xs transition-colors"
                >
                  <div className="flex items-start gap-2">
                    <span
                      className={`mt-1 h-2 w-2 shrink-0 rounded-full ${PRIORITY_DOT[rec.priority] ?? "bg-gray-400"}`}
                    />
                    <div className="min-w-0">
                      <div className="text-foreground font-medium">
                        {rec.title}
                      </div>
                      <div className="text-muted-foreground mt-0.5 line-clamp-1">
                        {rec.action_step}
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <Button
          type="button"
          onClick={handleGenerate}
          disabled={isPending}
          className="w-full"
        >
          {isPending ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Аналізую дані...
            </>
          ) : (
            <>
              <Sparkles className="mr-2 h-4 w-4" />
              {summary.latestRun ? "Оновити ШІ-аудит" : "Запустити ШІ-аудит"}
            </>
          )}
        </Button>
      </CardContent>
    </Card>
  );
}
