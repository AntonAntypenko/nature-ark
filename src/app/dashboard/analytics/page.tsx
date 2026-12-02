import {
  getAiRecommendations,
  getLatestAuditRun,
} from "@/server/services/ai-analytics";
import { AnalyticsBoard } from "./analytics-board";

export const maxDuration = 60;

export default async function AnalyticsPage() {
  const [latestRun, recommendations] = await Promise.all([
    getLatestAuditRun("global"),
    getAiRecommendations(100),
  ]);

  return (
    <div className="p-6">
      <AnalyticsBoard
        latestRun={latestRun}
        initialRecommendations={recommendations}
      />
    </div>
  );
}
