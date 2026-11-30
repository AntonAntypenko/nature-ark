"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { getInventoryMarketDetailsAction } from "@/server/actions/market";
import type {
  InventoryItem,
  InventoryMarketStats,
  MarketBenchmark,
} from "@/shared/schemas";

interface Props {
  item: InventoryItem;
}

type SortBy = "date" | "price";

function getMetadataString(
  metadata: Record<string, unknown>,
  key: string
): string | null {
  const value = metadata?.[key];
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

export function MarketDetailsDialog({ item }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isPending, startTransition] = useTransition();

  const [stats, setStats] = useState<InventoryMarketStats | null>(null);
  const [benchmarks, setBenchmarks] = useState<MarketBenchmark[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortBy>("date");

  const regions = useMemo(() => {
    const unique = new Set<string>();
    for (const b of benchmarks) {
      if (b.supplier_region) unique.add(b.supplier_region);
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b, "uk"));
  }, [benchmarks]);

  const filteredBenchmarks = useMemo(() => {
    const list =
      selectedRegion === "all"
        ? benchmarks
        : benchmarks.filter(b => b.supplier_region === selectedRegion);

    return [...list].sort((a, b) => {
      if (sortBy === "price") {
        return Number(a.unit_price) - Number(b.unit_price);
      }
      return b.contract_date.localeCompare(a.contract_date);
    });
  }, [benchmarks, selectedRegion, sortBy]);

  if (item.market_avg_price === null) {
    return (
      <span className="text-sm text-gray-400">
        {item.cpv_code ? "Not synced" : "No CPV"}
      </span>
    );
  }

  function handleOpen() {
    setError(null);
    setSelectedRegion("all");
    dialogRef.current?.showModal();

    startTransition(async () => {
      const response = await getInventoryMarketDetailsAction(item.id);
      if (!response.success) {
        setError(response.error);
        return;
      }
      setStats(response.data.stats);
      setBenchmarks(response.data.benchmarks);
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="group text-left"
        title="View Prozorro contracts & suppliers"
      >
        <div className="font-medium text-blue-600 group-hover:underline">
          {Number(item.market_avg_price).toFixed(2)} UAH
        </div>
        {item.market_min_price !== null && (
          <div className="text-xs text-gray-500">
            min: {Number(item.market_min_price).toFixed(2)} UAH
          </div>
        )}
      </button>

      <dialog
        ref={dialogRef}
        onClick={e => {
          if (e.target === dialogRef.current) {
            dialogRef.current?.close();
          }
        }}
        className="m-auto w-full max-w-4xl rounded border bg-white p-6 shadow-lg backdrop:bg-black/50"
      >
        <div className="mb-4 flex items-start justify-between gap-4 border-b pb-3">
          <div>
            <h3 className="text-lg font-bold">{item.name}</h3>
            <p className="text-xs text-gray-500">
              Unit: {item.unit}
              {item.cpv_code ? ` · CPV: ${item.cpv_code}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="rounded px-2 py-1 text-sm text-gray-500 hover:bg-gray-100 hover:text-black"
          >
            ✕
          </button>
        </div>

        {isPending ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-gray-500">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-gray-800" />
            <span>Loading Prozorro benchmarks...</span>
          </div>
        ) : error ? (
          <div className="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        ) : (
          <div className="space-y-4">
            {stats && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div className="rounded border bg-gray-50 p-3">
                  <div className="text-xs text-gray-500">Median (30d)</div>
                  <div className="font-semibold">
                    {Number(stats.median_price).toFixed(2)} UAH
                  </div>
                </div>
                <div className="rounded border bg-gray-50 p-3">
                  <div className="text-xs text-gray-500">Average</div>
                  <div className="font-semibold">
                    {Number(stats.avg_price).toFixed(2)} UAH
                  </div>
                </div>
                <div className="rounded border bg-gray-50 p-3">
                  <div className="text-xs text-gray-500">Min</div>
                  <div className="font-semibold text-green-700">
                    {Number(stats.min_price).toFixed(2)} UAH
                  </div>
                </div>
                <div className="rounded border bg-gray-50 p-3">
                  <div className="text-xs text-gray-500">Max</div>
                  <div className="font-semibold text-amber-700">
                    {Number(stats.max_price).toFixed(2)} UAH
                  </div>
                </div>
                <div className="rounded border bg-gray-50 p-3">
                  <div className="text-xs text-gray-500">Contracts</div>
                  <div className="font-semibold">{stats.sample_size}</div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <select
                  value={selectedRegion}
                  onChange={e => setSelectedRegion(e.target.value)}
                  className="rounded border px-2.5 py-1.5 text-sm"
                >
                  <option value="all">All regions ({benchmarks.length})</option>
                  {regions.map(region => (
                    <option key={region} value={region}>
                      {region}
                    </option>
                  ))}
                </select>

                <select
                  value={sortBy}
                  onChange={e => setSortBy(e.target.value as SortBy)}
                  className="rounded border px-2.5 py-1.5 text-sm"
                >
                  <option value="date">Sort: Newest first</option>
                  <option value="price">Sort: Lowest price</option>
                </select>
              </div>

              <span className="text-xs text-gray-500">
                Showing {filteredBenchmarks.length} of {benchmarks.length}{" "}
                records
              </span>
            </div>

            {filteredBenchmarks.length === 0 ? (
              <p className="py-8 text-center text-sm text-gray-500">
                No contracts found for this filter.
              </p>
            ) : (
              <div className="max-h-[50vh] overflow-y-auto rounded border">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="sticky top-0 bg-gray-50">
                    <tr>
                      <th className="border-b p-2.5">Date</th>
                      <th className="border-b p-2.5">Price</th>
                      <th className="border-b p-2.5">Qty</th>
                      <th className="border-b p-2.5">Supplier</th>
                      <th className="border-b p-2.5">Tender</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBenchmarks.map(b => {
                      const phone = getMetadataString(
                        b.raw_metadata,
                        "contact_phone"
                      );
                      const email = getMetadataString(
                        b.raw_metadata,
                        "contact_email"
                      );
                      const description = getMetadataString(
                        b.raw_metadata,
                        "description"
                      );

                      return (
                        <tr
                          key={b.id}
                          className="border-b last:border-b-0 hover:bg-gray-50"
                        >
                          <td className="p-2.5 align-top whitespace-nowrap text-gray-700">
                            {b.contract_date}
                          </td>
                          <td className="p-2.5 align-top font-semibold whitespace-nowrap">
                            {Number(b.unit_price).toFixed(2)} {b.currency}
                          </td>
                          <td className="p-2.5 align-top whitespace-nowrap text-gray-600">
                            {b.quantity !== null
                              ? `${b.quantity} ${item.unit}`
                              : "—"}
                          </td>
                          <td className="p-2.5 align-top">
                            <div className="font-medium text-gray-900">
                              {b.supplier_name || "Unknown supplier"}
                            </div>
                            <div className="text-xs text-gray-500">
                              {b.supplier_edrpou
                                ? `EDRPOU: ${b.supplier_edrpou}`
                                : ""}
                              {b.supplier_edrpou && b.supplier_region
                                ? " · "
                                : ""}
                              {b.supplier_region || ""}
                            </div>
                            {(phone || email) && (
                              <div className="mt-0.5 text-xs text-gray-600">
                                {[phone, email].filter(Boolean).join(" · ")}
                              </div>
                            )}
                            {description && (
                              <div className="mt-1 text-xs text-gray-400">
                                {description}
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 align-top whitespace-nowrap">
                            {b.tender_url && b.tender_number ? (
                              <a
                                href={b.tender_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-600 hover:underline"
                              >
                                {b.tender_number} ↗
                              </a>
                            ) : (
                              <span className="text-gray-400">
                                {b.tender_number || "—"}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="rounded bg-gray-200 px-4 py-2 text-sm hover:bg-gray-300"
          >
            Close
          </button>
        </div>
      </dialog>
    </>
  );
}
