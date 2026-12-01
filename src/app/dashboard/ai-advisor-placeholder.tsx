"use client";

import { Sparkles, CheckCircle2, Clock } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface Props {
  criticalStockCount: number;
  flaggedInvoicesCount: number;
  profitableSubstitutesCount: number;
}

export function AiAdvisorPlaceholder({
  criticalStockCount,
  flaggedInvoicesCount,
  profitableSubstitutesCount,
}: Props) {
  return (
    <Card className="border-primary/40 bg-primary/[0.02] flex h-full flex-col border-dashed">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="bg-primary/10 text-primary flex h-8 w-8 items-center justify-center rounded-md">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-base">ШІ-радник закупівель</CardTitle>
              <CardDescription>
                Gemini AI · в процесі підключення
              </CardDescription>
            </div>
          </div>
          <span className="bg-muted text-muted-foreground inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium">
            <Clock className="h-3 w-3" />
            Скоро
          </span>
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col justify-between gap-4">
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            Після підключення Gemini цей блок автоматично формуватиме
            пріоритетний план закупівель, виявлятиме аномалії та радитиме
            безпечні заміни кормів.
          </p>

          <div className="bg-background space-y-2 rounded-md border p-3">
            <div className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
              Дані готові до аналізу ШІ:
            </div>
            <ul className="text-foreground space-y-1.5 text-xs">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>
                  Критичних позицій складу (&le;4 дні):{" "}
                  <strong>{criticalStockCount}</strong>
                </span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>
                  Накладних із відхиленням ціни:{" "}
                  <strong>{flaggedInvoicesCount}</strong>
                </span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>
                  Вигідних варіантів заміни корму:{" "}
                  <strong>{profitableSubstitutesCount}</strong>
                </span>
              </li>
            </ul>
          </div>
        </div>

        <Button type="button" disabled variant="secondary" className="w-full">
          <Sparkles className="mr-2 h-4 w-4" />
          Згенерувати план дій (заглушка)
        </Button>
      </CardContent>
    </Card>
  );
}
