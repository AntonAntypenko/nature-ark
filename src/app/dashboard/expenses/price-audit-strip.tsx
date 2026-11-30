"use client";

import { evaluateItemPrice } from "@/lib/price-audit";
import { MarketDetailsDialog } from "@/app/dashboard/inventory/market-details-dialog";
import type { InventoryItem } from "@/shared/schemas/inventory";

interface Props {
  inventoryItem?: InventoryItem;
  unitPrice: unknown;
  quantity: unknown;
}

export function PriceAuditStrip({ inventoryItem, unitPrice, quantity }: Props) {
  if (!inventoryItem) return null;

  const audit = evaluateItemPrice(unitPrice, quantity, inventoryItem);

  if (audit.status === "no_data") {
    if (inventoryItem.market_avg_price === null) {
      return (
        <div className="mt-2 flex items-center justify-between border-t pt-2 text-xs text-gray-400">
          <span>
            No Prozorro market benchmark for &ldquo;{inventoryItem.name}&rdquo;
            yet.
          </span>
        </div>
      );
    }
    return null;
  }

  const badgeStyles: Record<typeof audit.status, string> = {
    overpay: "bg-red-100 text-red-800 border-red-200",
    warning: "bg-amber-100 text-amber-800 border-amber-200",
    ok: "bg-gray-100 text-gray-700 border-gray-200",
    below_market: "bg-green-100 text-green-800 border-green-200",
  };

  const sign = audit.diffPercent !== null && audit.diffPercent > 0 ? "+" : "";

  const label =
    audit.status === "overpay"
      ? `Overpayment ${sign}${audit.diffPercent}%`
      : audit.status === "warning"
        ? `Above market ${sign}${audit.diffPercent}%`
        : audit.status === "below_market"
          ? `Below market ${audit.diffPercent}%`
          : `Market price (${sign}${audit.diffPercent}%)`;

  return (
    <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t pt-2 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center rounded border px-2 py-0.5 font-semibold ${badgeStyles[audit.status]}`}
        >
          {label}
        </span>

        {audit.overpaymentAmount > 0 && (
          <span className="font-medium text-red-700">
            Estimated overpayment: +{audit.overpaymentAmount.toFixed(2)} UAH
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <span className="text-gray-500">Prozorro benchmark:</span>
        <MarketDetailsDialog item={inventoryItem} />
      </div>
    </div>
  );
}
