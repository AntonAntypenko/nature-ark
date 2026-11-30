"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { syncMarketPricesAction } from "@/server/actions/market";
import type { MarketSyncLog } from "@/shared/schemas";

interface MarketSyncButtonProps {
  latestSyncLog: MarketSyncLog | null;
}

type FeedbackState = {
  type: "success" | "info" | "error";
  message: string;
  canForce?: boolean;
} | null;

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("uk-UA", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function MarketSyncButton({ latestSyncLog }: MarketSyncButtonProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<FeedbackState>(null);

  function handleSync(force = false) {
    setFeedback(null);

    startTransition(async () => {
      const response = await syncMarketPricesAction({ force });

      if (!response.success) {
        setFeedback({
          type: "error",
          message: response.error,
        });
        return;
      }

      const {
        skippedByCooldown,
        nextAllowedAt,
        recordsAdded,
        itemsUpdated,
        pagesScanned,
      } = response.data;

      if (skippedByCooldown) {
        const nextTime = nextAllowedAt
          ? new Date(nextAllowedAt).toLocaleTimeString("uk-UA", {
              hour: "2-digit",
              minute: "2-digit",
            })
          : "";

        setFeedback({
          type: "info",
          message: `Synced recently. Next automatic run allowed after ${nextTime}.`,
          canForce: true,
        });
        return;
      }

      setFeedback({
        type: "success",
        message: `Done: +${recordsAdded} new contracts, ${itemsUpdated} items updated (${pagesScanned} pages scanned).`,
      });

      router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex items-center gap-3">
        {latestSyncLog?.finished_at && (
          <span className="text-xs text-gray-500" suppressHydrationWarning>
            Last sync: {formatDateTime(latestSyncLog.finished_at)}
          </span>
        )}

        <button
          type="button"
          onClick={() => handleSync(false)}
          disabled={isPending}
          className="flex items-center gap-2 rounded border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-800 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? (
            <>
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-gray-300 border-t-gray-800" />
              <span>Syncing Prozorro...</span>
            </>
          ) : (
            <span>Sync Market Prices</span>
          )}
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 text-xs ${
            feedback.type === "error"
              ? "text-red-600"
              : feedback.type === "success"
                ? "text-green-700"
                : "text-amber-700"
          }`}
        >
          <span>{feedback.message}</span>
          {feedback.canForce && !isPending && (
            <button
              type="button"
              onClick={() => handleSync(true)}
              className="font-medium underline hover:opacity-80"
            >
              Force sync
            </button>
          )}
        </div>
      )}
    </div>
  );
}
