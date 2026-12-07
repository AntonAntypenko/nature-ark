export interface MonthlyPricePoint {
  month: string; // формат "YYYY-MM"
  price: number;
  interpolated?: boolean;
}

export interface ErrorMetrics {
  mape: number; // середня абсолютна відсоткова похибка, %
  mae: number; // середня абсолютна похибка, грн
  rmse: number; // корінь із середньоквадратичної похибки, грн
}

export interface HoltWintersParams {
  alpha: number;
  beta: number;
  gamma: number;
}

export type ForecastModelMode =
  | "multiplicative_hw"
  | "holt_linear_fallback"
  | "naive_fallback";

export interface ForecastStep {
  month: string;
  stepAhead: number;
  hwPrice: number;
  smaPrice: number;
  lowerBound: number;
  upperBound: number;
}

export interface BacktestPoint {
  month: string;
  actual: number;
  hwPredicted: number;
  smaPredicted: number;
}

export interface SeriesForecastResult {
  mode: ForecastModelMode;
  params: HoltWintersParams;
  history: MonthlyPricePoint[];
  interpolatedCount: number;
  fitted: Array<{ month: string; fitted: number }>;
  forecast: ForecastStep[];
  backtest: {
    points: BacktestPoint[];
    hwMetrics: ErrorMetrics | null;
    smaMetrics: ErrorMetrics | null;
    improvementPercent: number | null;
  };
  volatilityKvol: number;
  expectedChangePercent: number;
}

const SEASON_LENGTH = 12;
const ALPHA_GRID = [0.1, 0.25, 0.4, 0.6, 0.8];
const BETA_GRID = [0.02, 0.08, 0.15, 0.25];
const GAMMA_GRID = [0.1, 0.3, 0.5, 0.7];

function round(val: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(val, min), max);
}

function parseYearMonth(ym: string): { year: number; month: number } {
  const [y, m] = ym.split("-").map(Number);
  return { year: y, month: m };
}

function formatYearMonth(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function addMonths(ym: string, offset: number): string {
  const { year, month } = parseYearMonth(ym);
  const total = year * 12 + (month - 1) + offset;
  const nextYear = Math.floor(total / 12);
  const nextMonth = (total % 12) + 1;
  return formatYearMonth(nextYear, nextMonth);
}

function monthDiff(startYm: string, endYm: string): number {
  const a = parseYearMonth(startYm);
  const b = parseYearMonth(endYm);
  return (b.year - a.year) * 12 + (b.month - a.month);
}

/**
 * Заповнює пропущені місяці в розрідженому ряді закупівель лінійною інтерполяцією.
 */
export function fillMissingMonths(rawPoints: MonthlyPricePoint[]): {
  series: MonthlyPricePoint[];
  interpolatedCount: number;
} {
  const valid = rawPoints
    .filter(p => Number.isFinite(p.price) && p.price > 0)
    .sort((a, b) => a.month.localeCompare(b.month));

  if (valid.length <= 1) {
    return {
      series: valid.map(p => ({ ...p, interpolated: false })),
      interpolatedCount: 0,
    };
  }

  // Дедуплікація на випадок повторів одного місяця (беремо середнє)
  const dedupedMap = new Map<string, number[]>();
  for (const p of valid) {
    const list = dedupedMap.get(p.month) ?? [];
    list.push(p.price);
    dedupedMap.set(p.month, list);
  }

  const deduped: MonthlyPricePoint[] = Array.from(dedupedMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, prices]) => ({
      month,
      price: round(prices.reduce((s, v) => s + v, 0) / prices.length, 2),
      interpolated: false,
    }));

  const series: MonthlyPricePoint[] = [];
  let interpolatedCount = 0;

  for (let i = 0; i < deduped.length; i++) {
    const current = deduped[i];
    series.push(current);

    if (i < deduped.length - 1) {
      const next = deduped[i + 1];
      const gap = monthDiff(current.month, next.month);

      for (let step = 1; step < gap; step++) {
        const ratio = step / gap;
        const interpolatedPrice = round(
          current.price + (next.price - current.price) * ratio,
          2
        );
        series.push({
          month: addMonths(current.month, step),
          price: Math.max(0.01, interpolatedPrice),
          interpolated: true,
        });
        interpolatedCount++;
      }
    }
  }

  return { series, interpolatedCount };
}

export function calculateErrorMetrics(
  actuals: number[],
  predicted: number[]
): ErrorMetrics | null {
  const n = Math.min(actuals.length, predicted.length);
  if (n === 0) return null;

  let absErrSum = 0;
  let sqErrSum = 0;
  let pctErrSum = 0;
  let validPctCount = 0;

  for (let i = 0; i < n; i++) {
    const actual = actuals[i];
    const pred = predicted[i];
    const err = Math.abs(actual - pred);
    absErrSum += err;
    sqErrSum += err * err;

    if (actual > 0) {
      pctErrSum += err / actual;
      validPctCount++;
    }
  }

  return {
    mape: validPctCount > 0 ? round((pctErrSum / validPctCount) * 100, 2) : 0,
    mae: round(absErrSum / n, 2),
    rmse: round(Math.sqrt(sqErrSum / n), 2),
  };
}

/**
 * Просте ковзне середнє (SMA-3) — базовий класичний орієнтир для порівняння.
 */
export function forecastSma(
  values: number[],
  horizon: number,
  windowSize = 3
): number[] {
  if (values.length === 0) {
    return Array.from({ length: horizon }, () => 0);
  }
  const slice = values.slice(-Math.min(windowSize, values.length));
  const avg = round(slice.reduce((s, v) => s + v, 0) / slice.length, 2);
  return Array.from({ length: horizon }, () => Math.max(0.01, avg));
}

interface InternalFitResult {
  fitted: number[]; // one-step прогнози для індексів 0..n-1
  forecast: number[]; // прогнози на 1..horizon
  residualStd: number;
  inSampleMape: number;
}

/**
 * Мультиплікативна модель Хольта–Вінтерса (m = 12).
 * Потребує щонайменше m + 2 = 14 точок (дозволяє робити 3-місячний hold-out на 24-місячних рядах).
 */
function runMultiplicativeHW(
  values: number[],
  horizon: number,
  params: HoltWintersParams,
  m = SEASON_LENGTH
): InternalFitResult {
  const n = values.length;
  const { alpha, beta, gamma } = params;

  // 1. Ініціалізація базового рівня L0 за перший повний сезон
  const firstSeasonMean = values.slice(0, m).reduce((sum, v) => sum + v, 0) / m;
  let level = Math.max(0.01, firstSeasonMean);

  // 2. Ініціалізація тренду T0 за перекриттям першого і другого сезонів
  const overlapPairs = Math.min(m, n - m);
  let trendSum = 0;
  for (let i = 0; i < overlapPairs; i++) {
    trendSum += (values[m + i] - values[i]) / m;
  }
  let trend = overlapPairs > 0 ? trendSum / overlapPairs : 0;
  trend = clamp(trend, -level * 0.04, level * 0.04);

  // 3. Ініціалізація сезонних індексів S_0 .. S_{m-1}
  const seasonals = new Array<number>(m);
  for (let i = 0; i < m; i++) {
    seasonals[i] = clamp(values[i] / level, 0.15, 5.0);
  }
  const seasonalMean = seasonals.reduce((s, v) => s + v, 0) / m;
  for (let i = 0; i < m; i++) {
    seasonals[i] = seasonals[i] / seasonalMean;
  }

  // 4. Рекурентне оновлення для t = m .. n - 1
  const fitted: number[] = values.slice(0, m).map(v => round(v, 2));
  const residuals: number[] = [];
  let pctErrSum = 0;

  for (let t = m; t < n; t++) {
    const sIdx = t % m;
    const prevSeasonal = seasonals[sIdx];
    const oneStepPred = Math.max(0.01, (level + trend) * prevSeasonal);
    fitted.push(round(oneStepPred, 2));

    const actual = values[t];
    residuals.push(actual - oneStepPred);
    if (actual > 0) {
      pctErrSum += Math.abs(actual - oneStepPred) / actual;
    }

    const newLevel = Math.max(
      0.01,
      alpha * (actual / prevSeasonal) + (1 - alpha) * (level + trend)
    );
    const rawTrend = beta * (newLevel - level) + (1 - beta) * trend;
    const newTrend = clamp(rawTrend, -newLevel * 0.04, newLevel * 0.04);
    const newSeasonal = clamp(
      gamma * (actual / newLevel) + (1 - gamma) * prevSeasonal,
      0.15,
      5.0
    );

    level = newLevel;
    trend = newTrend;
    seasonals[sIdx] = newSeasonal;
  }

  // 5. Прогноз на h = 1 .. horizon
  const forecast: number[] = [];
  for (let h = 1; h <= horizon; h++) {
    const sIdx = (n - 1 + h) % m;
    const pred = Math.max(0.01, (level + h * trend) * seasonals[sIdx]);
    forecast.push(round(pred, 2));
  }

  const evalCount = Math.max(1, n - m);
  const variance =
    residuals.reduce((sum, r) => sum + r * r, 0) /
    Math.max(1, residuals.length);

  return {
    fitted,
    forecast,
    residualStd: Math.sqrt(variance),
    inSampleMape: (pctErrSum / evalCount) * 100,
  };
}

/**
 * Подвійне експоненційне згладжування Хольта (для коротких рядів 4..13 місяців).
 */
function runHoltLinear(
  values: number[],
  horizon: number,
  alpha: number,
  beta: number
): InternalFitResult {
  const n = values.length;
  let level = Math.max(0.01, values[0]);
  let trend = clamp(values[1] - values[0], -level * 0.04, level * 0.04);

  const fitted: number[] = [round(values[0], 2)];
  const residuals: number[] = [];
  let pctErrSum = 0;

  for (let t = 1; t < n; t++) {
    const oneStepPred = Math.max(0.01, level + trend);
    fitted.push(round(oneStepPred, 2));

    const actual = values[t];
    residuals.push(actual - oneStepPred);
    if (actual > 0) {
      pctErrSum += Math.abs(actual - oneStepPred) / actual;
    }

    const newLevel = Math.max(
      0.01,
      alpha * actual + (1 - alpha) * (level + trend)
    );
    const newTrend = clamp(
      beta * (newLevel - level) + (1 - beta) * trend,
      -newLevel * 0.04,
      newLevel * 0.04
    );

    level = newLevel;
    trend = newTrend;
  }

  const forecast: number[] = [];
  for (let h = 1; h <= horizon; h++) {
    forecast.push(round(Math.max(0.01, level + h * trend), 2));
  }

  const variance =
    residuals.reduce((sum, r) => sum + r * r, 0) /
    Math.max(1, residuals.length);

  return {
    fitted,
    forecast,
    residualStd: Math.sqrt(variance),
    inSampleMape: (pctErrSum / Math.max(1, n - 1)) * 100,
  };
}

/**
 * Автоматичне калібрування параметрів (Grid Search за мінімумом MAPE).
 */
function calibrateAndFit(
  values: number[],
  horizon: number
): {
  mode: ForecastModelMode;
  params: HoltWintersParams;
  result: InternalFitResult;
} {
  // Режим 1: Повний сезонний Хольт–Вінтерс
  if (values.length >= SEASON_LENGTH + 2) {
    let bestParams: HoltWintersParams = { alpha: 0.4, beta: 0.08, gamma: 0.3 };
    let bestResult: InternalFitResult | null = null;

    for (const alpha of ALPHA_GRID) {
      for (const beta of BETA_GRID) {
        for (const gamma of GAMMA_GRID) {
          const candidate = runMultiplicativeHW(values, horizon, {
            alpha,
            beta,
            gamma,
          });
          if (!bestResult || candidate.inSampleMape < bestResult.inSampleMape) {
            bestResult = candidate;
            bestParams = { alpha, beta, gamma };
          }
        }
      }
    }

    return {
      mode: "multiplicative_hw",
      params: bestParams,
      result: bestResult!,
    };
  }

  // Режим 2: Лінійний тренд Хольта для коротких рядів
  if (values.length >= 4) {
    let bestParams: HoltWintersParams = { alpha: 0.4, beta: 0.08, gamma: 0 };
    let bestResult: InternalFitResult | null = null;

    for (const alpha of ALPHA_GRID) {
      for (const beta of BETA_GRID) {
        const candidate = runHoltLinear(values, horizon, alpha, beta);
        if (!bestResult || candidate.inSampleMape < bestResult.inSampleMape) {
          bestResult = candidate;
          bestParams = { alpha, beta, gamma: 0 };
        }
      }
    }

    return {
      mode: "holt_linear_fallback",
      params: bestParams,
      result: bestResult!,
    };
  }

  // Режим 3: Мінімальна вибірка (< 4 точок)
  const avg =
    values.length > 0
      ? round(values.reduce((s, v) => s + v, 0) / values.length, 2)
      : 0;
  return {
    mode: "naive_fallback",
    params: { alpha: 1, beta: 0, gamma: 0 },
    result: {
      fitted: values.map(() => avg),
      forecast: Array.from({ length: horizon }, () => Math.max(0.01, avg)),
      residualStd: avg * 0.1,
      inSampleMape: 0,
    },
  };
}

/**
 * Головна функція Рівня 1:
 * 1) заповнює пропуски в історії;
 * 2) проводить чесний hold-out бектестинг на останніх `holdoutMonths` місяцях;
 * 3) калібрує модель на повній історії та будує прогноз на `horizonMonths` уперед.
 */
export function forecastPriceSeries(
  rawPoints: MonthlyPricePoint[],
  horizonMonths = 6,
  holdoutMonths = 3
): SeriesForecastResult {
  const { series, interpolatedCount } = fillMissingMonths(rawPoints);
  const values = series.map(p => p.price);

  if (series.length === 0) {
    return {
      mode: "naive_fallback",
      params: { alpha: 0, beta: 0, gamma: 0 },
      history: [],
      interpolatedCount: 0,
      fitted: [],
      forecast: [],
      backtest: {
        points: [],
        hwMetrics: null,
        smaMetrics: null,
        improvementPercent: null,
      },
      volatilityKvol: 1,
      expectedChangePercent: 0,
    };
  }

  // 1. Hold-out бектестинг (тільки на тренувальній частині, без витоку тестових точок)
  let backtestPoints: BacktestPoint[] = [];
  let hwMetrics: ErrorMetrics | null = null;
  let smaMetrics: ErrorMetrics | null = null;
  let improvementPercent: number | null = null;

  const canRunSeasonalBacktest =
    values.length >= SEASON_LENGTH + 2 + holdoutMonths;
  const canRunLinearBacktest = values.length >= 4 + holdoutMonths;

  if (canRunSeasonalBacktest || canRunLinearBacktest) {
    const trainValues = values.slice(0, -holdoutMonths);
    const testPoints = series.slice(-holdoutMonths);
    const testActuals = testPoints.map(p => p.price);

    const { result: btHw } = calibrateAndFit(trainValues, holdoutMonths);
    const btSma = forecastSma(trainValues, holdoutMonths, 3);

    backtestPoints = testPoints.map((pt, idx) => ({
      month: pt.month,
      actual: pt.price,
      hwPredicted: btHw.forecast[idx],
      smaPredicted: btSma[idx],
    }));

    hwMetrics = calculateErrorMetrics(testActuals, btHw.forecast);
    smaMetrics = calculateErrorMetrics(testActuals, btSma);

    if (hwMetrics && smaMetrics && smaMetrics.mape > 0) {
      improvementPercent = round(
        ((smaMetrics.mape - hwMetrics.mape) / smaMetrics.mape) * 100,
        1
      );
    }
  }

  // 2. Фінальне калібрування на повній історії та прогноз уперед
  const { mode, params, result } = calibrateAndFit(values, horizonMonths);
  const smaFuture = forecastSma(values, horizonMonths, 3);
  const lastMonth = series[series.length - 1].month;
  const lastActualPrice = values[values.length - 1];

  const forecast: ForecastStep[] = result.forecast.map((hwPrice, idx) => {
    const stepAhead = idx + 1;
    // 80% довірчий інтервал (z = 1.28), що розширюється пропорційно sqrt(h)
    const margin = 1.28 * result.residualStd * Math.sqrt(stepAhead);

    return {
      month: addMonths(lastMonth, stepAhead),
      stepAhead,
      hwPrice,
      smaPrice: smaFuture[idx],
      lowerBound: round(Math.max(0.01, hwPrice - margin), 2),
      upperBound: round(hwPrice + margin, 2),
    };
  });

  // 3. Сезонна волатильність Kvol = Pmax / Pmin за останні 12 місяців
  const last12 = values.slice(-SEASON_LENGTH);
  const minPrice = Math.min(...last12);
  const maxPrice = Math.max(...last12);
  const volatilityKvol = minPrice > 0 ? round(maxPrice / minPrice, 2) : 1;

  // Очікувана зміна ціни на піку/кінці горизонту відносно поточного місяця
  const avgFuturePrice =
    forecast.length > 0
      ? forecast.reduce((s, f) => s + f.hwPrice, 0) / forecast.length
      : lastActualPrice;
  const expectedChangePercent =
    lastActualPrice > 0
      ? round(((avgFuturePrice - lastActualPrice) / lastActualPrice) * 100, 1)
      : 0;

  return {
    mode,
    params,
    history: series,
    interpolatedCount,
    fitted: series.map((pt, idx) => ({
      month: pt.month,
      fitted: result.fitted[idx] ?? pt.price,
    })),
    forecast,
    backtest: {
      points: backtestPoints,
      hwMetrics,
      smaMetrics,
      improvementPercent,
    },
    volatilityKvol,
    expectedChangePercent,
  };
}
