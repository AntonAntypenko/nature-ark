import { z } from "zod";

export const UKRAINE_REGIONS: string[] = [
  "Автономна Республіка Крим",
  "Вінницька область",
  "Волинська область",
  "Дніпропетровська область",
  "Донецька область",
  "Житомирська область",
  "Закарпатська область",
  "Запорізька область",
  "Івано-Франківська область",
  "Київська область",
  "Кіровоградська область",
  "Луганська область",
  "Львівська область",
  "Миколаївська область",
  "Одеська область",
  "Полтавська область",
  "Рівненська область",
  "Сумська область",
  "Тернопільська область",
  "Харківська область",
  "Херсонська область",
  "Хмельницька область",
  "Черкаська область",
  "Чернівецька область",
  "Чернігівська область",
] as const;

export const systemSettingsFormSchema = z
  .object({
    zoo_name: z.string().trim().min(1, "Вкажіть назву закладу").max(200),
    region: z.string().trim().min(1, "Оберіть область").max(100),
    city: z
      .string()
      .trim()
      .max(100)
      .nullable()
      .optional()
      .transform(val => (val === "" ? null : (val ?? null))),
    warning_overpay_percent: z.coerce
      .number()
      .min(0, "Не може бути від'ємним")
      .max(100),
    critical_overpay_percent: z.coerce
      .number()
      .min(1, "Має бути не менше 1%")
      .max(200),
    critical_stock_days: z.coerce
      .number()
      .int("Вкажіть ціле число днів")
      .min(1)
      .max(30),
    target_stock_days: z.coerce
      .number()
      .int("Вкажіть ціле число днів")
      .min(2)
      .max(90),
  })
  .refine(
    data => data.critical_overpay_percent > data.warning_overpay_percent,
    {
      message: "Критичний поріг переплати має бути більшим за попереджувальний",
      path: ["critical_overpay_percent"],
    }
  )
  .refine(data => data.target_stock_days > data.critical_stock_days, {
    message: "Цільовий запас у днях має бути більшим за критичний поріг",
    path: ["target_stock_days"],
  });

export type SystemSettingsFormValues = z.infer<typeof systemSettingsFormSchema>;

export type SystemSettings = SystemSettingsFormValues & {
  id: number;
  updated_at: string;
};

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  id: 1,
  zoo_name: "NatureArk Zoo",
  region: "Київська область",
  city: "Київ",
  warning_overpay_percent: 5,
  critical_overpay_percent: 15,
  critical_stock_days: 4,
  target_stock_days: 14,
  updated_at: new Date(0).toISOString(),
};
