import { generateLiveForecastReport } from "@/server/services/forecasting";
import { ForecastBoard } from "./forecast-board";

interface Props {
  searchParams: Promise<{ horizon?: string }>;
}

export default async function ForecastPage({ searchParams }: Props) {
  const params = await searchParams;
  const parsedHorizon = Number(params.horizon);
  const horizonMonths =
    Number.isInteger(parsedHorizon) && parsedHorizon >= 1 && parsedHorizon <= 6
      ? parsedHorizon
      : 6;

  const report = await generateLiveForecastReport(horizonMonths);

  return (
    <div className="p-6">
      <ForecastBoard report={report} />
    </div>
  );
}
