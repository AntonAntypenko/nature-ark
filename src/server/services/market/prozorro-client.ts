import type { InventoryUnit, MarketBenchmarkInsert } from "@/shared/schemas";

const API_BASE = "https://public-api.prozorro.gov.ua/api/2.5";

export interface ProzorroCatalogItem {
  id: string;
  name: string;
  unit: InventoryUnit;
  cpv_code: string;
  prozorro_keywords: string[];
}

export interface ProzorroScanOptions {
  maxPages?: number;
  batchSize?: number;
  maxResultsPerItem?: number;
}

export interface ProzorroScanResult {
  benchmarks: MarketBenchmarkInsert[];
  pagesScanned: number;
}

interface ContractFeedItem {
  id: string;
  status?: string;
}

interface ContractItem {
  description?: string;
  quantity?: number;
  classification?: { id?: string };
  unit?: {
    code?: string;
    name?: string;
    value?: { amount?: number; currency?: string };
  };
}

interface ContractSupplier {
  name?: string;
  identifier?: { id?: string };
  address?: {
    region?: string;
    locality?: string;
    streetAddress?: string;
  };
  contactPoint?: {
    name?: string;
    telephone?: string;
    email?: string;
  };
}

interface ContractDetails {
  id: string;
  tender_id: string;
  status: string;
  dateSigned?: string;
  date?: string;
  period?: { startDate?: string };
  value?: { amount?: number; currency?: string };
  items?: ContractItem[];
  suppliers?: ContractSupplier[];
}

const PRICE_BOUNDS: Record<InventoryUnit, [number, number]> = {
  kg: [2, 1500],
  liter: [5, 500],
  piece: [0.5, 100],
  dose: [1, 5000],
  kwh: [0.5, 50],
};

function truncate(
  value: string | undefined | null,
  maxLength: number
): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

function matchesUnit(item: ContractItem, targetUnit: InventoryUnit): boolean {
  const code = item.unit?.code?.toUpperCase() ?? "";
  const name = (item.unit?.name ?? "").toLowerCase();

  switch (targetUnit) {
    case "kg":
      return (
        code === "KGM" ||
        name.includes("кілограм") ||
        /(^|\s)кг(\.|\s|$)/.test(name)
      );
    case "liter":
      return (
        code === "LTR" || name.includes("літр") || /(^|\s)л(\.|\s|$)/.test(name)
      );
    case "piece":
      return (
        ["H87", "C62", "EA"].includes(code) ||
        name.includes("штук") ||
        /(^|\s)шт(\.|\s|$)/.test(name)
      );
    default:
      return false;
  }
}

function matchInventoryItem(
  contractItem: ContractItem,
  catalog: ProzorroCatalogItem[]
): ProzorroCatalogItem | null {
  const contractCpv = contractItem.classification?.id ?? "";
  const desc = (contractItem.description ?? "").toLowerCase();

  if (!contractCpv || !desc) return null;

  let bestMatch: ProzorroCatalogItem | null = null;
  let bestScore = 0;

  for (const inv of catalog) {
    if (!matchesUnit(contractItem, inv.unit)) continue;

    const invPrefix4 = inv.cpv_code.slice(0, 4);
    if (!contractCpv.startsWith(invPrefix4)) continue;

    const keywords = inv.prozorro_keywords ?? [];
    const matchedKeyword = keywords.some(kw => desc.includes(kw.toLowerCase()));
    const isExactCpv = contractCpv === inv.cpv_code;
    const isSpecificCpv = !inv.cpv_code.includes("0000-");

    if (
      keywords.length > 0 &&
      !matchedKeyword &&
      !(isExactCpv && isSpecificCpv)
    ) {
      continue;
    }

    let score = 1;
    if (isExactCpv && isSpecificCpv) score += 3;
    if (matchedKeyword) score += 2;
    if (desc.includes("печінк") && keywords.includes("печінк")) score += 2;

    if (score > bestScore) {
      bestScore = score;
      bestMatch = inv;
    }
  }

  return bestMatch;
}

function extractUnitPrice(
  contract: ContractDetails,
  item: ContractItem
): number | null {
  const unitCurrency = item.unit?.value?.currency;
  if (unitCurrency && unitCurrency !== "UAH") return null;

  const directPrice = item.unit?.value?.amount;
  if (typeof directPrice === "number" && directPrice > 0) {
    return Number(directPrice.toFixed(2));
  }

  const isMonoContract = (contract.items?.length ?? 0) === 1;
  const totalAmount = contract.value?.amount;
  const contractCurrency = contract.value?.currency;
  const qty = item.quantity;

  if (
    isMonoContract &&
    (!contractCurrency || contractCurrency === "UAH") &&
    typeof totalAmount === "number" &&
    typeof qty === "number" &&
    qty > 0
  ) {
    return Number((totalAmount / qty).toFixed(2));
  }

  return null;
}

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchProzorroBenchmarks(
  catalog: ProzorroCatalogItem[],
  options: ProzorroScanOptions = {}
): Promise<ProzorroScanResult> {
  const { maxPages = 20, batchSize = 10, maxResultsPerItem = 5 } = options;

  if (catalog.length === 0) {
    return { benchmarks: [], pagesScanned: 0 };
  }

  const benchmarks: MarketBenchmarkInsert[] = [];
  const countByItem = new Map<string, number>();
  const tenderNumberCache = new Map<string, string>();
  const seenContractItemPairs = new Set<string>();

  async function getTenderNumber(tenderUuid: string): Promise<string> {
    const cached = tenderNumberCache.get(tenderUuid);
    if (cached) return cached;

    const json = await fetchJson<{ data?: { tenderID?: string } }>(
      `${API_BASE}/tenders/${tenderUuid}`
    );
    const number = json?.data?.tenderID ?? tenderUuid;
    tenderNumberCache.set(tenderUuid, number);
    return number;
  }

  let nextUrl = `${API_BASE}/contracts?descending=1&limit=50&opt_fields=status`;
  let pagesScanned = 0;

  for (let page = 1; page <= maxPages; page++) {
    const allFilled = catalog.every(
      item => (countByItem.get(item.id) ?? 0) >= maxResultsPerItem
    );
    if (allFilled) break;

    const feed = await fetchJson<{
      data: ContractFeedItem[];
      next_page?: { uri: string };
    }>(nextUrl);

    if (!feed?.data?.length) break;
    pagesScanned++;

    const activeContracts = feed.data.filter(c => c.status === "active");

    for (let i = 0; i < activeContracts.length; i += batchSize) {
      const batch = activeContracts.slice(i, i + batchSize);

      const detailsList = await Promise.all(
        batch.map(c =>
          fetchJson<{ data: ContractDetails }>(`${API_BASE}/contracts/${c.id}`)
        )
      );

      for (const entry of detailsList) {
        const contract = entry?.data;
        if (!contract?.items?.length) continue;

        const rawDate =
          contract.dateSigned ?? contract.date ?? contract.period?.startDate;
        if (!rawDate) continue;

        for (const cItem of contract.items) {
          const matchedInv = matchInventoryItem(cItem, catalog);
          if (!matchedInv) continue;

          const currentCount = countByItem.get(matchedInv.id) ?? 0;
          if (currentCount >= maxResultsPerItem) continue;

          const dedupKey = `${contract.id}:${matchedInv.id}`;
          if (seenContractItemPairs.has(dedupKey)) continue;

          const unitPrice = extractUnitPrice(contract, cItem);
          const [minBound, maxBound] = PRICE_BOUNDS[matchedInv.unit];
          if (!unitPrice || unitPrice < minBound || unitPrice > maxBound)
            continue;

          seenContractItemPairs.add(dedupKey);
          const tenderNumber = await getTenderNumber(contract.tender_id);
          const supplier = contract.suppliers?.[0];
          const quantity =
            typeof cItem.quantity === "number" && cItem.quantity > 0
              ? Number(cItem.quantity.toFixed(3))
              : null;

          benchmarks.push({
            inventory_item_id: matchedInv.id,
            source: "prozorro",
            external_contract_id: truncate(contract.id, 100),
            tender_number: truncate(tenderNumber, 100),
            tender_url: `https://prozorro.gov.ua/tender/${tenderNumber}`,
            unit_price: unitPrice,
            quantity,
            currency: "UAH",
            contract_date: rawDate.slice(0, 10),
            supplier_name: truncate(supplier?.name, 255),
            supplier_edrpou: truncate(supplier?.identifier?.id, 20),
            supplier_region: truncate(supplier?.address?.region, 150),
            raw_metadata: {
              description: cItem.description?.trim() ?? null,
              cpv_code: cItem.classification?.id ?? null,
              unit_name: cItem.unit?.name ?? null,
              supplier_locality: supplier?.address?.locality ?? null,
              contact_name: supplier?.contactPoint?.name ?? null,
              contact_phone: supplier?.contactPoint?.telephone ?? null,
              contact_email: supplier?.contactPoint?.email ?? null,
            },
          });

          countByItem.set(matchedInv.id, currentCount + 1);
        }
      }
    }

    if (!feed.next_page?.uri) break;
    nextUrl = feed.next_page.uri;
  }

  return { benchmarks, pagesScanned };
}
