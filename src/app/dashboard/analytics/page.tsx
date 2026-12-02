import { getAuditRunsWithStats } from "@/server/services/ai-analytics";
import { getSystemSettings } from "@/server/services/settings";
import { RunsTable } from "./runs-table";

export const maxDuration = 60;

export default async function AnalyticsPage() {
  const [runs, settings] = await Promise.all([
    getAuditRunsWithStats(30),
    getSystemSettings(),
  ]);

  return (
    <div className="p-6">
      <RunsTable runs={runs} currentRegion={settings.region} />
    </div>
  );
}
