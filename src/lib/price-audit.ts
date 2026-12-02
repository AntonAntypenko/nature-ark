import type { InventoryItem } from "@/shared/schemas/inventory";

export type PriceAuditStatus =
  | "overpay"
  | "warning"
  | "ok"
  | "below_market"
  | "no_data";

export interface PriceAuditThresholds {
  warningPercent?: number;
  overpayPercent?: number;
}

export interface ItemPriceAudit {
  status: PriceAuditStatus;
  marketAvgPrice: number | null;
  marketMinPrice: number | null;
  diffPercent: number | null;
  diffPerUnit: number | null;
  overpaymentAmount: number;
}

export interface ExpenseAuditSummary {
  auditedCount: number;
  overpayCount: number;
  warningCount: number;
  totalOverpayment: number;
}

export const OVERPAY_THRESHOLD_PERCENT = 15;
export const WARNING_THRESHOLD_PERCENT = 5;

export function evaluateItemPrice(
  unitPriceRaw: unknown,
  quantityRaw: unknown,
  inventoryItem?: Pick<
    InventoryItem,
    "market_avg_price" | "market_min_price"
  > | null,
  thresholds?: PriceAuditThresholds
): ItemPriceAudit {
  const unitPrice = Number(unitPriceRaw);
  const quantity = Number(quantityRaw);
  const marketAvgPrice =
    inventoryItem?.market_avg_price !== null &&
    inventoryItem?.market_avg_price !== undefined
      ? Number(inventoryItem.market_avg_price)
      : null;
  const marketMinPrice =
    inventoryItem?.market_min_price !== null &&
    inventoryItem?.market_min_price !== undefined
      ? Number(inventoryItem.market_min_price)
      : null;

  if (
    !marketAvgPrice ||
    marketAvgPrice <= 0 ||
    !Number.isFinite(unitPrice) ||
    unitPrice <= 0
  ) {
    return {
      status: "no_data",
      marketAvgPrice,
      marketMinPrice,
      diffPercent: null,
      diffPerUnit: null,
      overpaymentAmount: 0,
    };
  }

  const warningThreshold =
    thresholds?.warningPercent ?? WARNING_THRESHOLD_PERCENT;
  const overpayThreshold =
    thresholds?.overpayPercent ?? OVERPAY_THRESHOLD_PERCENT;

  const diffPerUnit = Number((unitPrice - marketAvgPrice).toFixed(2));
  const diffPercent = Number(((diffPerUnit / marketAvgPrice) * 100).toFixed(1));
  const validQty = Number.isFinite(quantity) && quantity > 0 ? quantity : 0;
  const overpaymentAmount =
    diffPerUnit > 0 ? Number((diffPerUnit * validQty).toFixed(2)) : 0;

  let status: PriceAuditStatus = "ok";
  if (diffPercent > overpayThreshold) {
    status = "overpay";
  } else if (diffPercent > warningThreshold) {
    status = "warning";
  } else if (diffPercent < -warningThreshold) {
    status = "below_market";
  }

  return {
    status,
    marketAvgPrice,
    marketMinPrice,
    diffPercent,
    diffPerUnit,
    overpaymentAmount,
  };
}

export function summarizeExpenseAudit(
  items: Array<{
    inventory_item_id?: string | null;
    unit_price?: unknown;
    quantity?: unknown;
  }>,
  inventoryMap: Map<string, InventoryItem>,
  thresholds?: PriceAuditThresholds
): ExpenseAuditSummary {
  let auditedCount = 0;
  let overpayCount = 0;
  let warningCount = 0;
  let totalOverpayment = 0;

  for (const item of items) {
    if (!item.inventory_item_id) continue;
    const inv = inventoryMap.get(item.inventory_item_id);
    const audit = evaluateItemPrice(
      item.unit_price,
      item.quantity,
      inv,
      thresholds
    );

    if (audit.status === "no_data") continue;

    auditedCount++;
    if (audit.status === "overpay") {
      overpayCount++;
      totalOverpayment += audit.overpaymentAmount;
    } else if (audit.status === "warning") {
      warningCount++;
      totalOverpayment += audit.overpaymentAmount;
    }
  }

  return {
    auditedCount,
    overpayCount,
    warningCount,
    totalOverpayment: Number(totalOverpayment.toFixed(2)),
  };
}
