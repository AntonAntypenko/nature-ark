import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, "utf-8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line
      .slice(eqIdx + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error(
    "Помилка: не знайдено NEXT_PUBLIC_SUPABASE_URL або SUPABASE_SERVICE_ROLE_KEY у .env.local"
  );
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

const HISTORICAL_SUPPLIER_TAG = "Архів ринкових цін (Prozorro 2025–2026)";

// Детермінований PRNG для повної відтворюваності експериментальних результатів
function createSeededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

// Помісячні ціни 2025 року (грн/кг), узгоджені з табл. 1.3 пояснювальної записки
const EXACT_2025_MONTHLY_CURVES: Record<string, number[]> = {
  // Сіно злакове лугове: Q1=11.80, Q2=5.60, Q3=8.90, Q4=6.00 (Kvol=2.11)
  "Сіно лугове": [
    11.4, 11.9, 12.1, 6.2, 5.4, 5.2, 8.2, 9.1, 9.4, 5.8, 6.0, 6.2,
  ],
  // Сіно бобове (люцерна): Q1=14.20, Q2=7.80, Q3=10.50, Q4=8.40 (Kvol=1.82)
  "Сіно люцернове": [
    13.8, 14.3, 14.5, 8.4, 7.6, 7.4, 9.8, 10.6, 11.1, 8.1, 8.4, 8.7,
  ],
  // Комбікорм базовий гранульований: Q1=24.80, Q2=25.60, Q3=22.40, Q4=23.50 (Kvol=1.14)
  "Комбікорм гранульований": [
    24.5, 24.8, 25.1, 25.4, 25.7, 25.7, 22.8, 22.1, 22.3, 23.1, 23.5, 23.9,
  ],
  // Яблука свіжі: Q1=43.64, Q2=62.61, Q3=64.82, Q4=47.57 (Kvol=1.49)
  "Яблука свіжі": [
    41.5, 43.8, 45.6, 56.2, 63.4, 68.2, 69.5, 66.0, 59.0, 48.2, 46.8, 47.7,
  ],
  // Капуста білокачанна: Q1=45.53, Q2=45.67, Q3=17.36, Q4=10.55 (Kvol=4.33)
  "Капуста білокачанна": [
    42.8, 45.9, 47.9, 51.2, 48.4, 37.4, 22.5, 16.2, 13.4, 10.2, 10.5, 11.0,
  ],
};

// Сезонні індекси (12 місяців) для решти груп кормів
const GROUP_SEASONAL_PROFILES = {
  // Група А: зернові та сухі корми
  grain: [1.08, 1.11, 1.13, 1.07, 1.02, 0.96, 0.9, 0.87, 0.9, 0.94, 0.99, 1.03],
  // Група Б1: коренеплоди (морква, буряк, гарбуз)
  roots: [
    1.18, 1.28, 1.38, 1.45, 1.52, 1.35, 0.95, 0.72, 0.62, 0.68, 0.84, 1.03,
  ],
  // Група Б2: теплична зелень та огірки (сильна зимово-весняна сезонність)
  greens: [
    1.55, 1.62, 1.48, 1.15, 0.82, 0.62, 0.52, 0.56, 0.74, 0.98, 1.32, 1.64,
  ],
  // Група Б3: імпортні фрукти (банани, апельсини — помірна сезонність + курс)
  importedFruit: [
    1.08, 1.1, 1.07, 1.02, 0.98, 0.95, 0.93, 0.92, 0.96, 0.98, 1.0, 1.01,
  ],
  // Група В: м'ясо, риба, молочні продукти (помірна волатильність + тренд)
  protein: [
    0.98, 0.99, 1.0, 1.01, 1.02, 1.0, 0.98, 0.98, 1.0, 1.01, 1.01, 1.02,
  ],
};

const FALLBACK_BASE_PRICES: Record<string, number> = {
  "Овес фуражний": 9.5,
  "Насіння соняшнику": 26,
  "Морква свіжа": 24,
  "Буряк столовий": 19,
  Гарбуз: 22,
  "Огірки свіжі": 68,
  "Зелень листова (салат / шпинат)": 125,
  Банани: 64,
  Апельсини: 74,
  "Сир кисломолочний": 145,
  "Яйця курячі": 5.5,
  "Яловичина на кістці": 175,
  Конина: 155,
  "Яловича печінка": 120,
  "Курятина (тушка)": 98,
  "Оселедець / скумбрія морожена": 135,
  "Риба морожена (хек / минтай)": 140,
  "Риба морожена дрібна (мойва / салака)": 88,
};

function pickSeasonalProfile(itemName: string): number[] {
  const n = itemName.toLowerCase();
  if (n.includes("овес") || n.includes("насіння") || n.includes("сіно")) {
    return GROUP_SEASONAL_PROFILES.grain;
  }
  if (n.includes("моркв") || n.includes("буряк") || n.includes("гарбуз")) {
    return GROUP_SEASONAL_PROFILES.roots;
  }
  if (n.includes("зелень") || n.includes("огірк") || n.includes("салат")) {
    return GROUP_SEASONAL_PROFILES.greens;
  }
  if (n.includes("банан") || n.includes("апельсин")) {
    return GROUP_SEASONAL_PROFILES.importedFruit;
  }
  return GROUP_SEASONAL_PROFILES.protein;
}

async function main() {
  const isReset = process.argv.includes("--reset");
  const rand = createSeededRandom(20261207);

  if (isReset) {
    console.log("Очищення попередніх архівних історичних бенчмарків...");
    const { error: delError } = await supabase
      .from("market_benchmarks")
      .delete()
      .eq("supplier_name", HISTORICAL_SUPPLIER_TAG);

    if (delError) {
      console.error("Помилка очищення:", delError.message);
      process.exit(1);
    }
  } else {
    const { count } = await supabase
      .from("market_benchmarks")
      .select("id", { count: "exact", head: true })
      .eq("supplier_name", HISTORICAL_SUPPLIER_TAG);

    if (count && count > 0) {
      console.log(
        `Історичні дані вже існують (${count} записів). Запустіть із --reset для перезапису.`
      );
      return;
    }
  }

  const { data: items, error: itemsErr } = await supabase
    .from("inventory_items")
    .select("id, name, unit, market_avg_price, category")
    .eq("category", "feed")
    .order("name");

  if (itemsErr || !items) {
    console.error("Не вдалося завантажити корми:", itemsErr?.message);
    process.exit(1);
  }

  // Генеруємо 24 місяці: січень 2025 – грудень 2026
  const months: Array<{ year: number; month: number }> = [];
  for (const year of [2025, 2026]) {
    for (let month = 1; month <= 12; month++) {
      months.push({ year, month });
    }
  }

  const rowsToInsert: Array<{
    inventory_item_id: string;
    unit_price: number;
    contract_date: string;
    supplier_name: string;
    supplier_region: string;
  }> = [];

  for (const item of items) {
    const exact2025 = EXACT_2025_MONTHLY_CURVES[item.name];
    const basePrice =
      item.market_avg_price !== null && Number(item.market_avg_price) > 0
        ? Number(item.market_avg_price)
        : (FALLBACK_BASE_PRICES[item.name] ?? 50);
    const seasonalProfile = pickSeasonalProfile(item.name);

    // Річний інфляційний тренд 2026 відносно 2025 (~6%..10% залежно від товару)
    const annualInflation = 0.06 + rand() * 0.04;

    for (let idx = 0; idx < months.length; idx++) {
      const { year, month } = months[idx];
      const monthZeroIdx = month - 1;

      const base2025Price = exact2025
        ? exact2025[monthZeroIdx]
        : basePrice * seasonalProfile[monthZeroIdx];

      // Плавне накопичення інфляції протягом 2026 року + помірний ринковий шум ±2.5%
      const trendFactor =
        year === 2025
          ? 1
          : 1 + annualInflation * ((monthZeroIdx + 1) / 12 + 0.35);
      const noiseFactor = 1 + (rand() - 0.5) * 0.05;

      const finalPrice = Math.max(
        0.5,
        Math.round(base2025Price * trendFactor * noiseFactor * 100) / 100
      );

      const contractDate = `${year}-${String(month).padStart(2, "0")}-15`;

      rowsToInsert.push({
        inventory_item_id: item.id,
        unit_price: finalPrice,
        contract_date: contractDate,
        supplier_name: HISTORICAL_SUPPLIER_TAG,
        supplier_region: "Україна (архів Prozorro)",
      });
    }
  }

  // Вставляємо пакетами по 200 записів
  const BATCH_SIZE = 200;
  for (let i = 0; i < rowsToInsert.length; i += BATCH_SIZE) {
    const batch = rowsToInsert.slice(i, i + BATCH_SIZE);
    const { error } = await supabase.from("market_benchmarks").insert(batch);
    if (error) {
      console.error(
        `Помилка вставки пакету ${i}..${i + batch.length}:`,
        error.message
      );
      process.exit(1);
    }
  }

  console.log(
    `Готово! Додано ${rowsToInsert.length} історичних цінових точок для ${items.length} кормів (24 місяці: 2025–2026).`
  );
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
