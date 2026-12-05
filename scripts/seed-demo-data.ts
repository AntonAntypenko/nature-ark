import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env"
  );
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const SHOULD_RESET = process.argv.includes("--reset");
const EMPTY_UUID = "00000000-0000-0000-0000-000000000000";

interface InventoryRow {
  id: string;
  name: string;
  category: "feed" | "veterinary" | "utilities" | "logistics" | "maintenance";
  unit: "kg" | "liter" | "dose" | "piece" | "kwh";
  market_avg_price: number | null;
}

interface AnimalRow {
  id: string;
  name: string;
  status: "healthy" | "sick" | "quarantine" | "recovery";
  diet_type: "carnivore" | "herbivore" | "omnivore" | "piscivore";
}

interface DietNormRow {
  animal_id: string;
  inventory_item_id: string;
  daily_norm_quantity: number;
}

const FALLBACK_PRICES: Record<string, number> = {
  "Яловичина на кістці": 195,
  "Яловича печінка": 125,
  "Курятина (тушка)": 92,
  Конина: 170,
  "Риба морожена (хек / минтай)": 145,
  "Риба морожена дрібна (мойва / салака)": 78,
  "Морква свіжа": 22,
  "Капуста білокачанна": 18,
  "Буряк столовий": 17,
  Картопля: 20,
  Гарбуз: 16,
  "Яблука свіжі": 32,
  Банани: 68,
  Апельсини: 74,
  "Сіно лугове": 9,
  "Овес фуражний": 12,
  "Пшениця фуражна": 11,
  "Комбікорм гранульований": 24,
  "Насіння соняшнику": 46,
  "Сир кисломолочний": 135,
  "Яйця курячі": 5.5,
  "Молоко пастеризоване": 38,
  "Вітамінно-мінеральний премікс": 280,
  "Вакцина комплексна ветеринарна": 420,
  "Тирса для підстилки": 6,
  "Електроенергія (обігрів вольєрів)": 7.8,
  "Оселедець / скумбрія морожена": 135,
  "Сіно люцернове": 13,
  "Зелень листова (салат / шпинат)": 120,
  "Огірки свіжі": 65,
};

// Цільовий залишок у днях споживання (для реалістичних алертів на дашборді)
const TARGET_DAYS_REMAINING: Record<string, number> = {
  "Яловичина на кістці": 2.5,
  "Морква свіжа": 2.2,
  "Риба морожена (хек / минтай)": 3.0,
  "Курятина (тушка)": 5.5,
  "Яблука свіжі": 6.0,
  Банани: 5.0,
};

const round = (val: number, decimals = 2) =>
  Math.round(val * 10 ** decimals) / 10 ** decimals;

function daysAgoDate(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function daysAgoTimestamp(days: number, hourUtc = 8): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(hourUtc, 30, 0, 0);
  return d.toISOString();
}

function getBasePrice(item: InventoryRow): number {
  return item.market_avg_price && Number(item.market_avg_price) > 0
    ? Number(item.market_avg_price)
    : (FALLBACK_PRICES[item.name] ?? 50);
}

async function resetTransactions() {
  console.log("Очищення транзакцій (feeding_logs, expenses, expense_items)...");

  for (const table of ["feeding_logs", "expense_items", "expenses"]) {
    const { error } = await supabase.from(table).delete().neq("id", EMPTY_UUID);
    if (error) throw new Error(`Помилка очищення ${table}: ${error.message}`);
  }

  const { error } = await supabase
    .from("inventory_items")
    .update({ current_stock: 0 })
    .neq("id", EMPTY_UUID);

  if (error) throw new Error(`Помилка обнулення залишків: ${error.message}`);
}

async function main() {
  const { count: existingExpenses } = await supabase
    .from("expenses")
    .select("id", { count: "exact", head: true });

  if ((existingExpenses ?? 0) > 0 && !SHOULD_RESET) {
    console.log(
      `У базі вже є ${existingExpenses} накладних. Для перезапису транзакцій запусти:\n  npx tsx scripts/seed-demo-data.ts --reset`
    );
    return;
  }

  if (SHOULD_RESET) {
    await resetTransactions();
  }

  // 1. Читаємо статичні дані з БД (заповнені SQL-міграціями)
  const [invRes, encRes, animRes, dietRes] = await Promise.all([
    supabase
      .from("inventory_items")
      .select("id, name, category, unit, market_avg_price"),
    supabase.from("enclosures").select("id, name"),
    supabase
      .from("animals")
      .select("id, name, status, diet_type")
      .order("inventory_number"),
    supabase
      .from("diet_norms")
      .select("animal_id, inventory_item_id, daily_norm_quantity")
      .eq("is_active", true),
  ]);

  const inventory = (invRes.data ?? []) as InventoryRow[];
  const enclosures = (encRes.data ?? []) as Array<{ id: string; name: string }>;
  const animals = (animRes.data ?? []) as AnimalRow[];
  const dietNorms = (dietRes.data ?? []) as DietNormRow[];

  if (!inventory.length || !animals.length || !dietNorms.length) {
    console.error(
      "Не вистачає статичних даних. Спочатку застосуй SQL-міграції inventory та static_zoo_data."
    );
    process.exit(1);
  }

  const invByName = new Map(inventory.map(i => [i.name, i]));
  const invById = new Map(inventory.map(i => [i.id, i]));
  const encByName = new Map(enclosures.map(e => [e.name, e.id]));

  const requireItem = (name: string) => {
    const item = invByName.get(name);
    if (!item)
      throw new Error(`Не знайдено позицію "${name}" у inventory_items.`);
    return item;
  };

  // Групуємо раціони по тваринах і рахуємо добовий попит по кормах
  const dietsByAnimal = new Map<string, DietNormRow[]>();
  const dailyDemandByItemId = new Map<string, number>();

  for (const norm of dietNorms) {
    const list = dietsByAnimal.get(norm.animal_id) ?? [];
    list.push(norm);
    dietsByAnimal.set(norm.animal_id, list);

    const qty = Number(norm.daily_norm_quantity);
    dailyDemandByItemId.set(
      norm.inventory_item_id,
      round((dailyDemandByItemId.get(norm.inventory_item_id) ?? 0) + qty, 3)
    );
  }

  // 2. Генеруємо feeding_logs за останні 30 днів + частково за сьогодні (6 з 10 тварин)
  const feedingLogs: Array<{
    animal_id: string;
    inventory_item_id: string;
    quantity: number;
    status: "fed" | "partial" | "skipped";
    fed_at: string;
    notes: string | null;
  }> = [];

  const consumedByItemId = new Map<string, number>();

  for (let dayOffset = 30; dayOffset >= 0; dayOffset--) {
    animals.forEach((animal, idx) => {
      if (dayOffset === 0 && idx >= 6) return;

      for (const norm of dietsByAnimal.get(animal.id) ?? []) {
        const inv = invById.get(norm.inventory_item_id);
        if (!inv) continue;

        let status: "fed" | "partial" | "skipped" = "fed";
        let qty = Number(norm.daily_norm_quantity);
        let notes: string | null = null;

        if (
          animal.diet_type === "carnivore" &&
          dayOffset > 0 &&
          dayOffset % 7 === 0 &&
          inv.name === "Яловичина на кістці"
        ) {
          status = "skipped";
          qty = 0;
          notes = "Плановий розвантажувальний день для хижаків";
        } else if (
          (animal.status === "recovery" || animal.status === "quarantine") &&
          dayOffset % 4 === 0
        ) {
          status = "partial";
          qty = round(qty * 0.75, 3);
          notes = "Знижений апетит, залишок прибрано";
        }

        feedingLogs.push({
          animal_id: animal.id,
          inventory_item_id: inv.id,
          quantity: qty,
          status,
          fed_at: daysAgoTimestamp(dayOffset, 8 + (idx % 3)),
          notes,
        });

        consumedByItemId.set(
          inv.id,
          round((consumedByItemId.get(inv.id) ?? 0) + qty, 3)
        );
      }
    });
  }

  for (let i = 0; i < feedingLogs.length; i += 200) {
    const { error } = await supabase
      .from("feeding_logs")
      .insert(feedingLogs.slice(i, i + 200));
    if (error) throw new Error(`Помилка запису feeding_logs: ${error.message}`);
  }
  console.log(`Створено записів годувань: ${feedingLogs.length}`);

  // 3. Розраховуємо обсяг приходу (stocked), щоб вийти на цільові залишки
  const qtyShare = (itemName: string, share: number): number => {
    const inv = requireItem(itemName);
    const consumed = consumedByItemId.get(inv.id) ?? 0;
    const dailyDemand = dailyDemandByItemId.get(inv.id) ?? 0;
    const targetDays = TARGET_DAYS_REMAINING[itemName] ?? 14;
    const plannedTotal = consumed + dailyDemand * targetDays;
    return round(Math.max(plannedTotal * share, 1), 3);
  };

  interface ExpenseDraft {
    vendor: string;
    invoice_number: string;
    spent_at: string;
    category: InventoryRow["category"];
    status: "draft" | "ai_parsed" | "verified" | "stocked";
    notes: string;
    items: Array<{
      itemName: string;
      rawName?: string;
      quantity: number;
      priceMultiplier: number;
      enclosureName?: string;
    }>;
  }

  const expenseDrafts: ExpenseDraft[] = [
    {
      vendor: "ТОВ «АгроМ'ясо Постач»",
      invoice_number: "ВН-2026-0412",
      spent_at: daysAgoDate(40),
      category: "feed",
      status: "stocked",
      notes: "Планова оптова поставка м'яса (перша партія).",
      items: [
        {
          itemName: "Яловичина на кістці",
          quantity: qtyShare("Яловичина на кістці", 0.55),
          priceMultiplier: 0.98,
        },
        {
          itemName: "Яловича печінка",
          quantity: qtyShare("Яловича печінка", 0.5),
          priceMultiplier: 1.01,
        },
        {
          itemName: "Курятина (тушка)",
          quantity: qtyShare("Курятина (тушка)", 0.55),
          priceMultiplier: 0.96,
        },
        {
          itemName: "Конина",
          quantity: qtyShare("Конина", 1.0),
          priceMultiplier: 0.99,
        },
      ],
    },
    {
      vendor: "ТОВ «АгроМ'ясо Постач»",
      invoice_number: "ВН-2026-0519",
      spent_at: daysAgoDate(16),
      category: "feed",
      status: "stocked",
      notes: "Повторна поставка м'яса на другу половину місяця.",
      items: [
        {
          itemName: "Яловичина на кістці",
          quantity: qtyShare("Яловичина на кістці", 0.45),
          priceMultiplier: 1.03,
        },
        {
          itemName: "Яловича печінка",
          quantity: qtyShare("Яловича печінка", 0.5),
          priceMultiplier: 0.99,
        },
        {
          itemName: "Курятина (тушка)",
          quantity: qtyShare("Курятина (тушка)", 0.45),
          priceMultiplier: 1.02,
        },
      ],
    },
    {
      vendor: "ТОВ «Океан-Трейд Україна»",
      invoice_number: "РН-8821",
      spent_at: daysAgoDate(34),
      category: "feed",
      status: "stocked",
      notes: "Заморожена морська риба для аквакомплексу та ведмедів.",
      items: [
        {
          itemName: "Риба морожена (хек / минтай)",
          quantity: qtyShare("Риба морожена (хек / минтай)", 0.6),
          priceMultiplier: 0.97,
        },
        {
          itemName: "Риба морожена дрібна (мойва / салака)",
          quantity: qtyShare("Риба морожена дрібна (мойва / салака)", 0.55),
          priceMultiplier: 1.0,
        },
        {
          itemName: "Оселедець / скумбрія морожена",
          quantity: qtyShare("Оселедець / скумбрія морожена", 0.55),
          priceMultiplier: 0.98,
        },
      ],
    },
    {
      vendor: "ТОВ «Океан-Трейд Україна»",
      invoice_number: "РН-9104",
      spent_at: daysAgoDate(12),
      category: "feed",
      status: "stocked",
      notes: "Дозакупівля риби мороженої.",
      items: [
        {
          itemName: "Риба морожена (хек / минтай)",
          quantity: qtyShare("Риба морожена (хек / минтай)", 0.4),
          priceMultiplier: 1.04,
        },
        {
          itemName: "Риба морожена дрібна (мойва / салака)",
          quantity: qtyShare("Риба морожена дрібна (мойва / салака)", 0.45),
          priceMultiplier: 0.98,
        },
      ],
    },
    {
      vendor: "ФГ «Подільський Врожай»",
      invoice_number: "ФГ-118",
      spent_at: daysAgoDate(36),
      category: "feed",
      status: "stocked",
      notes: "Овочі та фрукти нового врожаю (партія 1).",
      items: [
        {
          itemName: "Морква свіжа",
          quantity: qtyShare("Морква свіжа", 0.55),
          priceMultiplier: 0.95,
        },
        {
          itemName: "Капуста білокачанна",
          quantity: qtyShare("Капуста білокачанна", 0.5),
          priceMultiplier: 1.0,
        },
        {
          itemName: "Буряк столовий",
          quantity: qtyShare("Буряк столовий", 0.5),
          priceMultiplier: 0.98,
        },
        {
          itemName: "Гарбуз",
          quantity: qtyShare("Гарбуз", 0.6),
          priceMultiplier: 0.94,
        },
        {
          itemName: "Яблука свіжі",
          quantity: qtyShare("Яблука свіжі", 0.55),
          priceMultiplier: 1.01,
        },
        { itemName: "Картопля", quantity: 80, priceMultiplier: 0.97 },
      ],
    },
    {
      vendor: "ФГ «Подільський Врожай»",
      invoice_number: "ФГ-164",
      spent_at: daysAgoDate(14),
      category: "feed",
      status: "stocked",
      notes: "Поповнення овочесховища.",
      items: [
        {
          itemName: "Морква свіжа",
          quantity: qtyShare("Морква свіжа", 0.45),
          priceMultiplier: 1.02,
        },
        {
          itemName: "Капуста білокачанна",
          quantity: qtyShare("Капуста білокачанна", 0.5),
          priceMultiplier: 1.03,
        },
        {
          itemName: "Буряк столовий",
          quantity: qtyShare("Буряк столовий", 0.5),
          priceMultiplier: 1.01,
        },
        {
          itemName: "Гарбуз",
          quantity: qtyShare("Гарбуз", 0.4),
          priceMultiplier: 1.0,
        },
        {
          itemName: "Яблука свіжі",
          quantity: qtyShare("Яблука свіжі", 0.45),
          priceMultiplier: 0.99,
        },
        {
          itemName: "Зелень листова (салат / шпинат)",
          quantity: qtyShare("Зелень листова (салат / шпинат)", 1.0),
          priceMultiplier: 1.01,
        },
        {
          itemName: "Огірки свіжі",
          quantity: qtyShare("Огірки свіжі", 1.0),
          priceMultiplier: 0.97,
        },
      ],
    },
    {
      vendor: "ТОВ «Тропік-Імпорт»",
      invoice_number: "ТІ-3029",
      spent_at: daysAgoDate(20),
      category: "feed",
      status: "stocked",
      notes: "Фрукти та насіння для павільйону приматів.",
      items: [
        {
          itemName: "Банани",
          quantity: qtyShare("Банани", 1.0),
          priceMultiplier: 1.02,
        },
        {
          itemName: "Апельсини",
          quantity: qtyShare("Апельсини", 1.0),
          priceMultiplier: 0.98,
        },
        {
          itemName: "Насіння соняшнику",
          quantity: qtyShare("Насіння соняшнику", 1.0),
          priceMultiplier: 1.0,
        },
      ],
    },
    {
      vendor: "ПрАТ «Світанок-Агрокорм»",
      invoice_number: "АК-774",
      spent_at: daysAgoDate(32),
      category: "feed",
      status: "stocked",
      notes: "Закупівля сіна, зерна та комбікорму.",
      items: [
        {
          itemName: "Сіно лугове",
          quantity: qtyShare("Сіно лугове", 1.0),
          priceMultiplier: 0.97,
        },
        {
          itemName: "Овес фуражний",
          quantity: qtyShare("Овес фуражний", 1.0),
          priceMultiplier: 1.0,
        },
        {
          itemName: "Комбікорм гранульований",
          quantity: qtyShare("Комбікорм гранульований", 1.0),
          priceMultiplier: 1.01,
        },
        { itemName: "Пшениця фуражна", quantity: 120, priceMultiplier: 0.98 },
        {
          itemName: "Сіно люцернове",
          quantity: qtyShare("Сіно люцернове", 1.0),
          priceMultiplier: 0.99,
        },
      ],
    },
    {
      vendor: "ТОВ «Молочна Долина»",
      invoice_number: "МД-551",
      spent_at: daysAgoDate(18),
      category: "feed",
      status: "stocked",
      notes: "Молочна продукція та яйця.",
      items: [
        {
          itemName: "Сир кисломолочний",
          quantity: qtyShare("Сир кисломолочний", 1.0),
          priceMultiplier: 1.01,
        },
        {
          itemName: "Молоко пастеризоване",
          quantity: qtyShare("Молоко пастеризоване", 1.0),
          priceMultiplier: 0.99,
        },
        {
          itemName: "Яйця курячі",
          quantity: qtyShare("Яйця курячі", 1.0),
          priceMultiplier: 1.02,
        },
      ],
    },
    {
      vendor: "ТОВ «ВетФарм Україна»",
      invoice_number: "ВФ-209",
      spent_at: daysAgoDate(25),
      category: "veterinary",
      status: "stocked",
      notes: "Сезонна вакцинація та премікси.",
      items: [
        {
          itemName: "Вітамінно-мінеральний премікс",
          quantity: 25,
          priceMultiplier: 1.0,
        },
        {
          itemName: "Вакцина комплексна ветеринарна",
          quantity: 40,
          priceMultiplier: 1.0,
        },
      ],
    },
    {
      vendor: "КП «МіськЕнергоЗбут»",
      invoice_number: "ЕЕ-11-2026",
      spent_at: daysAgoDate(10),
      category: "utilities",
      status: "stocked",
      notes: "Обігрів зимових вольєрів та тропічного павільйону.",
      items: [
        {
          itemName: "Електроенергія (обігрів вольєрів)",
          quantity: 2450,
          priceMultiplier: 1.0,
          enclosureName: "Тропічний павільйон «Джунглі»",
        },
      ],
    },
    {
      vendor: "ФОП Мельник С.В.",
      invoice_number: "Т-089",
      spent_at: daysAgoDate(15),
      category: "maintenance",
      status: "stocked",
      notes: "Деревна тирса для підстилки.",
      items: [
        {
          itemName: "Тирса для підстилки",
          quantity: 450,
          priceMultiplier: 1.0,
          enclosureName: "Слоновник «Азійський простір»",
        },
      ],
    },

    // Свіжі неоприбутковані накладні для демо аудиту переплат
    {
      vendor: "ТОВ «Преміум Фуд Постач»",
      invoice_number: "ПФ-9041",
      spent_at: daysAgoDate(1),
      category: "feed",
      status: "ai_parsed",
      notes:
        "Розпізнано через Gemini AI. Потребує перевірки переплат перед погодженням.",
      items: [
        {
          itemName: "Яловичина на кістці",
          rawName: "Яловичина фермерська н/к охол.",
          quantity: 80,
          priceMultiplier: 1.28,
        },
        {
          itemName: "Морква свіжа",
          rawName: "Морква мита 1 гатунок",
          quantity: 120,
          priceMultiplier: 1.32,
        },
        {
          itemName: "Яблука свіжі",
          rawName: "Яблуко Голден відбірне",
          quantity: 60,
          priceMultiplier: 1.19,
        },
      ],
    },
    {
      vendor: "ФОП Коваленко О.М.",
      invoice_number: "КВ-331",
      spent_at: daysAgoDate(0),
      category: "feed",
      status: "verified",
      notes: "Перевірено бухгалтером. Готово до оприбуткування на склад.",
      items: [
        {
          itemName: "Риба морожена (хек / минтай)",
          rawName: "Хек с/м тушка без голови",
          quantity: 65,
          priceMultiplier: 1.09,
        },
        {
          itemName: "Курятина (тушка)",
          rawName: "Тушка курчат-бройлерів охол.",
          quantity: 50,
          priceMultiplier: 0.93,
        },
      ],
    },
  ];

  // 4. Записуємо накладні та рахуємо сумарний прихід зі stocked-чеків
  const stockedInByItemId = new Map<string, number>();

  for (const draft of expenseDrafts) {
    const builtItems = draft.items.map(row => {
      const inv = requireItem(row.itemName);
      const unitPrice = round(getBasePrice(inv) * row.priceMultiplier, 2);

      if (draft.status === "stocked") {
        stockedInByItemId.set(
          inv.id,
          round((stockedInByItemId.get(inv.id) ?? 0) + row.quantity, 3)
        );
      }

      return {
        inventory_item_id: inv.id,
        animal_id: null,
        enclosure_id: row.enclosureName
          ? (encByName.get(row.enclosureName) ?? null)
          : null,
        raw_item_name: row.rawName ?? inv.name,
        quantity: row.quantity,
        unit_price: unitPrice,
        total_price: round(unitPrice * row.quantity, 2),
        category: inv.category,
      };
    });

    const totalAmount = round(
      builtItems.reduce((sum, i) => sum + i.total_price, 0),
      2
    );

    const { data: expense, error: expError } = await supabase
      .from("expenses")
      .insert({
        vendor: draft.vendor,
        invoice_number: draft.invoice_number,
        total_amount: totalAmount,
        category: draft.category,
        spent_at: draft.spent_at,
        status: draft.status,
        notes: draft.notes,
      })
      .select("id")
      .single();

    if (expError || !expense) {
      throw new Error(
        `Помилка створення ${draft.invoice_number}: ${expError?.message}`
      );
    }

    const { error: itemsError } = await supabase
      .from("expense_items")
      .insert(builtItems.map(item => ({ ...item, expense_id: expense.id })));

    if (itemsError) {
      throw new Error(
        `Помилка позицій ${draft.invoice_number}: ${itemsError.message}`
      );
    }
  }
  console.log(`Створено накладних: ${expenseDrafts.length}`);

  // 5. Зводимо залишки на складі (прихід - списання) та виводимо перевірку
  const summary = [];

  for (const inv of inventory) {
    const stockedIn = stockedInByItemId.get(inv.id) ?? 0;
    const consumed = consumedByItemId.get(inv.id) ?? 0;
    const finalStock = round(Math.max(stockedIn - consumed, 0), 3);

    const { error } = await supabase
      .from("inventory_items")
      .update({ current_stock: finalStock })
      .eq("id", inv.id);

    if (error)
      throw new Error(
        `Помилка оновлення залишку ${inv.name}: ${error.message}`
      );

    const dailyDemand = dailyDemandByItemId.get(inv.id) ?? 0;
    if (dailyDemand > 0) {
      summary.push({
        Товар: inv.name,
        Од: inv.unit,
        Прихід: stockedIn,
        Списано: consumed,
        Залишок: finalStock,
        "Запас (днів)": (finalStock / dailyDemand).toFixed(1),
      });
    }
  }

  summary.sort((a, b) => Number(a["Запас (днів)"]) - Number(b["Запас (днів)"]));
  console.log("\n=== Баланс кормів після наповнення ===");
  console.table(summary);
}

main().catch(err => {
  console.error("Помилка seed-скрипта:", err);
  process.exit(1);
});
