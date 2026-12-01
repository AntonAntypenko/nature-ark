"use client";

import { Clock, FileText, Sparkles, Upload } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface Props {
  animalName: string;
}

export function AnimalCareAiPlaceholder({ animalName }: Props) {
  return (
    <Card className="border-primary/40 bg-primary/[0.02] border-dashed">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="bg-primary/10 text-primary flex h-8 w-8 items-center justify-center rounded-md">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-base">
                ШІ-пам&apos;ятка догляду
              </CardTitle>
              <CardDescription>
                Вижимка з файлу догляду · Gemini AI
              </CardDescription>
            </div>
          </div>

          <span className="bg-muted text-muted-foreground inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium">
            <Clock className="h-3 w-3" />
            Скоро
          </span>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="bg-background flex flex-col items-center justify-center rounded-lg border border-dashed p-5 text-center">
          <Upload className="text-muted-foreground mb-2 h-6 w-6" />
          <p className="text-sm font-medium">
            Завантажте файл із рекомендаціями для «{animalName}»
          </p>
          <p className="text-muted-foreground mt-1 text-xs">
            PDF, DOCX, TXT або фото ветеринарної інструкції
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled
            className="mt-3"
          >
            <FileText className="mr-2 h-3.5 w-3.5" />
            Розібрати файл через ШІ (заглушка)
          </Button>
        </div>

        <div className="bg-background space-y-2 rounded-md border p-3 text-xs">
          <div className="text-muted-foreground font-semibold tracking-wide uppercase">
            Що ШІ витягуватиме для контексту аналітики:
          </div>
          <ul className="text-muted-foreground list-disc space-y-1 pl-4">
            <li>Рекомендовані та заборонені продукти в раціоні</li>
            <li>Сезонні норми годування та розвантажувальні дні</li>
            <li>Температурний режим і особливі вимоги утримання</li>
            <li>Ветеринарні обмеження для перевірки плану vs факту</li>
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}
