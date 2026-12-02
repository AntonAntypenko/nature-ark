"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  clearAnimalCareGuidelinesAction,
  extractAnimalCareGuidelinesAction,
  runAnimalAiAuditAction,
} from "@/server/actions/animal-ai";
import type { AiAuditRun, AnimalCareGuidelines } from "@/shared/schemas";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

interface Props {
  animalId: string;
  animalName: string;
  guidelines: AnimalCareGuidelines | null;
  recentAudits: AiAuditRun[];
}

export function AnimalCareAiPanel({
  animalId,
  animalName,
  guidelines,
  recentAudits,
}: Props) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isExtracting, startExtract] = useTransition();
  const [isClearing, startClear] = useTransition();
  const [isAuditing, startAudit] = useTransition();

  const [showUploadForm, setShowUploadForm] = useState(!guidelines);
  const [file, setFile] = useState<File | null>(null);
  const [manualText, setManualText] = useState("");
  const [guidelineError, setGuidelineError] = useState<string | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  function handleExtractSubmit(e: React.FormEvent) {
    e.preventDefault();
    setGuidelineError(null);

    const formData = new FormData();
    if (file) {
      formData.append("care_file", file);
    }
    if (manualText.trim()) {
      formData.append("care_text", manualText.trim());
    }

    startExtract(async () => {
      const res = await extractAnimalCareGuidelinesAction(animalId, formData);
      if (!res.success) {
        setGuidelineError(res.error);
        return;
      }

      setFile(null);
      setManualText("");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setShowUploadForm(false);
      router.refresh();
    });
  }

  function handleClearGuidelines() {
    setGuidelineError(null);
    startClear(async () => {
      const res = await clearAnimalCareGuidelinesAction(animalId);
      if (!res.success) {
        setGuidelineError(res.error);
        return;
      }
      setShowUploadForm(true);
      router.refresh();
    });
  }

  function handleRunAudit() {
    setAuditError(null);
    startAudit(async () => {
      const res = await runAnimalAiAuditAction(animalId);
      if (!res.success) {
        setAuditError(res.error);
        return;
      }
      router.push(`/dashboard/analytics/${res.data.run.id}`);
    });
  }

  const isBusyGuidelines = isExtracting || isClearing;

  return (
    <div className="space-y-6">
      {/* Блок 1: ШІ-пам'ятка догляду */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="bg-primary/10 text-primary flex h-8 w-8 shrink-0 items-center justify-center rounded-md">
                <FileText className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base">
                  ШІ-пам&apos;ятка догляду
                </CardTitle>
                <CardDescription>
                  Вижимка з інструкції для контексту аналітики
                </CardDescription>
              </div>
            </div>

            {guidelines && !showUploadForm && (
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowUploadForm(true)}
                  disabled={isBusyGuidelines}
                  className="h-7 px-2 text-xs"
                  title="Завантажити новий файл"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleClearGuidelines}
                  disabled={isBusyGuidelines}
                  className="h-7 px-2 text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                  title="Видалити пам'ятку"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {guidelineError && (
            <div className="rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
              {guidelineError}
            </div>
          )}

          {guidelines && !showUploadForm ? (
            <div className="space-y-3 text-xs">
              <div
                className="text-muted-foreground flex flex-wrap items-center justify-between gap-1 text-[11px]"
                suppressHydrationWarning
              >
                <span className="text-foreground truncate font-medium">
                  Джерело:{" "}
                  {guidelines.source_file_name || "Завантажений документ"}
                </span>
                <span>
                  {new Date(guidelines.extracted_at).toLocaleDateString(
                    "uk-UA"
                  )}
                </span>
              </div>

              <p className="text-foreground leading-relaxed">
                {guidelines.summary}
              </p>

              {guidelines.forbidden_foods.length > 0 && (
                <div className="rounded-md border border-red-200 bg-red-50/70 p-2.5">
                  <div className="mb-1 flex items-center gap-1.5 font-semibold text-red-800">
                    <AlertOctagon className="h-3.5 w-3.5 shrink-0" />
                    Заборонені продукти / обмеження
                  </div>
                  <ul className="list-disc space-y-0.5 pl-4 text-red-900">
                    {guidelines.forbidden_foods.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {guidelines.recommended_diet.length > 0 && (
                <div className="bg-muted/30 rounded-md border p-2.5">
                  <div className="text-foreground mb-1 flex items-center gap-1.5 font-semibold">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    Рекомендований раціон
                  </div>
                  <ul className="text-muted-foreground list-disc space-y-0.5 pl-4">
                    {guidelines.recommended_diet.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="bg-background space-y-2 rounded-md border p-2.5">
                <div>
                  <span className="text-foreground font-semibold">
                    Сезонність та розвантажувальні дні:{" "}
                  </span>
                  <span className="text-muted-foreground">
                    {guidelines.seasonal_and_fasting_notes}
                  </span>
                </div>
                <div>
                  <span className="text-foreground font-semibold">
                    Утримання та здоров&apos;я:{" "}
                  </span>
                  <span className="text-muted-foreground">
                    {guidelines.housing_and_health_notes}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleExtractSubmit} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="care_file" className="text-xs">
                  Файл інструкції для «{animalName}» (PDF, TXT, MD або фото)
                </Label>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    id="care_file"
                    type="file"
                    accept=".pdf,.txt,.md,image/*"
                    onChange={e => setFile(e.target.files?.[0] ?? null)}
                    disabled={isBusyGuidelines}
                    className="bg-background file:bg-muted block w-full rounded-md border p-1.5 text-xs file:mr-2 file:rounded file:border-0 file:px-2 file:py-1 file:text-xs file:font-medium"
                  />
                </div>
              </div>

              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t" />
                <span className="text-muted-foreground mx-2 text-[11px]">
                  або вставте текст
                </span>
                <div className="flex-grow border-t" />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="care_text" className="text-xs">
                  Текст ветеринарної пам&apos;ятки / рекомендацій
                </Label>
                <textarea
                  id="care_text"
                  rows={4}
                  value={manualText}
                  onChange={e => setManualText(e.target.value)}
                  disabled={isBusyGuidelines}
                  placeholder="Наприклад: рекомендовано 6-7 кг яловичини на добу, 1 розвантажувальний день на тиждень, заборонено свинину та солодощі..."
                  className="border-input bg-background placeholder:text-muted-foreground focus-visible:ring-ring flex w-full rounded-md border px-2.5 py-2 text-xs focus-visible:ring-1 focus-visible:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                {guidelines && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowUploadForm(false)}
                    disabled={isBusyGuidelines}
                  >
                    Скасувати
                  </Button>
                )}
                <Button
                  type="submit"
                  size="sm"
                  disabled={
                    isBusyGuidelines || (!file && manualText.trim().length < 10)
                  }
                >
                  {isExtracting ? (
                    <>
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      Витягую вижимку...
                    </>
                  ) : (
                    <>
                      <Upload className="mr-1.5 h-3.5 w-3.5" />
                      Обробити через ШІ
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Блок 2: Глибокий ШІ-аудит цієї тварини */}
      <Card className="border-primary/25 bg-primary/[0.02]">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <div className="bg-primary/10 text-primary flex h-8 w-8 shrink-0 items-center justify-center rounded-md">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-base">ШІ-аудит тварини</CardTitle>
              <CardDescription>
                План vs факт (30 дн.), вольєр, Prozorro
                {guidelines ? " + пам'ятка" : ""}
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {auditError && (
            <div className="rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
              {auditError}
            </div>
          )}

          <p className="text-muted-foreground text-xs leading-relaxed">
            Gemini перевірить відповідність фактичного годування нормам
            {guidelines
              ? " і завантаженій пам'ятці догляду"
              : " (за бажанням додайте пам'ятку догляду вище для глибшої перевірки)"}
            , оцінить умови утримання та безпечні заміни кормів. Результат
            збережеться в історії аналітики.
          </p>

          <Button
            type="button"
            onClick={handleRunAudit}
            disabled={isAuditing}
            className="w-full"
          >
            {isAuditing ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Аналізую профіль тварини...
              </>
            ) : (
              <>
                <Sparkles className="mr-2 h-4 w-4" />
                Запустити ШІ-аудит для «{animalName}»
              </>
            )}
          </Button>

          {recentAudits.length > 0 && (
            <div className="space-y-2 border-t pt-3">
              <div className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                Останні аудити цієї тварини
              </div>
              <div className="space-y-2">
                {recentAudits.map(run => (
                  <Link
                    key={run.id}
                    href={`/dashboard/analytics/${run.id}`}
                    className="bg-background hover:bg-muted/50 block rounded-md border p-2.5 text-xs transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-foreground font-medium"
                        suppressHydrationWarning
                      >
                        {new Date(run.created_at).toLocaleDateString("uk-UA")} ·{" "}
                        {run.recommendations_count} порад
                      </span>
                      <ArrowRight className="text-muted-foreground h-3.5 w-3.5" />
                    </div>
                    <p className="text-muted-foreground mt-1 line-clamp-2">
                      {run.executive_summary}
                    </p>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
