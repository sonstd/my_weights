import { toDay } from "./date";
import {
  fitPolynomial,
  tCritical,
  tTwoSidedP,
  type PolynomialFit,
} from "./stats";

export type WeightEntry = { date: string; weightKg: number };

export const MA_DAYS = 7;
/** 7일 창 안에 기록이 이보다 적으면 평균을 내지 않는다. */
export const MA_MIN_ENTRIES = 4;
/** 다항회귀에 쓰는 최근 기간 */
export const FIT_DAYS = 28;
export const FIT_MIN_ENTRIES = 8;
const MAX_DEGREE = 3;
const ALPHA = 0.05;
/** 체중계 눈금 수준의 최소 노이즈. 값이 모두 같을 때 오차가 0이 되는 것을 막는다. */
const MIN_SIGMA = 0.05;

export type Verdict = "decrease" | "increase" | "unclear";

export type Comparison = {
  daysAgo: number;
  /** 과거 이동평균. 기록이 부족하면 null */
  average: number | null;
  /** 현재 이동평균 − 과거 이동평균 */
  diff: number | null;
  /** 노이즈만으로 생길 수 있는 차이(95%) */
  margin: number | null;
  verdict: Verdict | null;
};

export type SeriesPoint = {
  day: number;
  weight: number;
  average: number | null;
  /** 회귀 기간 안에서만 값이 있다. */
  trend: number | null;
};

export type Regression = {
  degree: number;
  count: number;
  /** 하루 노이즈의 표준편차 */
  sigma: number;
  /** 최근 기록일의 추세 체중 */
  fitted: number;
  residual: number;
  /** 평소 노이즈의 몇 배인지(스튜던트화 잔차) */
  residualScore: number;
  /** 추세선의 현재 기울기(kg/주) */
  weeklySlope: number;
  curve: { day: number; value: number }[];
  forecast: {
    day: number;
    value: number;
    range80: [number, number];
    range95: [number, number];
    /** 다음 날 체중까지 넣은 7일 이동평균의 예측. 기록이 부족하면 null */
    average: AverageForecast | null;
  };
};

export type AverageForecast = {
  value: number;
  range80: [number, number];
  range95: [number, number];
  /** 7일 중 이미 기록된 날 수 */
  knownCount: number;
};

export type Analysis = {
  latest: SeriesPoint;
  windowCount: number;
  /** 1·2·3일 전 이동평균과의 비교 */
  recent: Comparison[];
  /** 7일 전, 즉 기록이 겹치지 않는 직전 한 주와의 비교 */
  weekly: Comparison;
  regression: Regression | null;
  series: SeriesPoint[];
};

type Point = { day: number; weight: number };

const inWindow = (points: Point[], end: number, length: number) =>
  points.filter((p) => p.day > end - length && p.day <= end);

const mean = (values: number[]) =>
  values.reduce((s, v) => s + v, 0) / values.length;

function movingAverage(points: Point[], end: number): number | null {
  const w = inWindow(points, end, MA_DAYS);
  return w.length >= MA_MIN_ENTRIES ? mean(w.map((p) => p.weight)) : null;
}

/** AICc로 1~3차 중 데이터가 뒷받침하는 차수를 고른다. */
function selectFit(points: Point[]): PolynomialFit | null {
  if (points.length < FIT_MIN_ENTRIES) return null;
  const xs = points.map((p) => p.day);
  const ys = points.map((p) => p.weight);
  let best: PolynomialFit | null = null;
  for (let degree = 1; degree <= MAX_DEGREE; degree++) {
    if (points.length < degree + 6) break;
    const fit = fitPolynomial(xs, ys, degree);
    if (!best || fit.aicc < best.aicc) best = fit;
  }
  return best;
}

/** 수분 노이즈는 며칠씩 이어지므로 연속한 날의 잔차 상관을 구해 반영한다. */
function lagOneCorrelation(points: Point[], residuals: number[]): number {
  const products: number[] = [];
  for (let i = 1; i < points.length; i++)
    if (points[i].day - points[i - 1].day === 1)
      products.push(residuals[i] * residuals[i - 1]);
  const variance = mean(residuals.map((e) => e * e));
  if (products.length < 5 || variance === 0) return 0;
  return Math.min(0.7, Math.max(0, mean(products) / variance));
}

function compare(
  points: Point[],
  end: number,
  daysAgo: number,
  noise: { sigma: number; rho: number; df: number } | null,
): Comparison {
  const current = movingAverage(points, end);
  const average = movingAverage(points, end - daysAgo);
  if (current === null || average === null)
    return { daysAgo, average, diff: null, margin: null, verdict: null };
  const diff = current - average;
  if (!noise) return { daysAgo, average, diff, margin: null, verdict: null };

  // 두 창에 함께 들어간 기록은 상쇄되므로, 기록별 가중치로 차이의 분산을 구한다.
  const now = inWindow(points, end, MA_DAYS);
  const past = inWindow(points, end - daysAgo, MA_DAYS);
  const weights = points.map(
    (p) =>
      (now.includes(p) ? 1 / now.length : 0) -
      (past.includes(p) ? 1 / past.length : 0),
  );
  let variance = 0;
  weights.forEach((wi, i) => {
    if (wi === 0) return;
    weights.forEach((wj, j) => {
      if (wj !== 0)
        variance +=
          wi * wj * noise.rho ** Math.abs(points[i].day - points[j].day);
    });
  });
  const se = noise.sigma * Math.sqrt(Math.max(variance, 0));
  const margin = tCritical(1 - ALPHA, noise.df) * se;
  const significant = se > 0 && tTwoSidedP(diff / se, noise.df) < ALPHA;
  return {
    daysAgo,
    average,
    diff,
    margin,
    verdict: !significant ? "unclear" : diff < 0 ? "decrease" : "increase",
  };
}

function buildRegression(points: Point[], fit: PolynomialFit): Regression {
  const last = points[points.length - 1];
  const first = points[0];
  const sigma = Math.max(fit.sigma, MIN_SIGMA);
  const fitted = fit.predict(last.day);
  const residual = last.weight - fitted;

  // 오늘 값이 스스로 추세선과 오차를 끌어당긴 몫을 걷어낸다(외적 스튜던트화).
  const internal =
    residual / (sigma * Math.sqrt(Math.max(1 - fit.leverage(last.day), 1e-6)));
  const rest = Math.max(fit.df - internal ** 2, 1e-6);
  const residualScore = internal * Math.sqrt((fit.df - 1) / rest);

  const target = last.day + 1;
  const value = fit.predict(target);
  const se = sigma * Math.sqrt(1 + fit.leverage(target));
  const range = (confidence: number): [number, number] => {
    const half = tCritical(confidence, fit.df) * se;
    return [value - half, value + half];
  };
  const range80 = range(0.8);
  const range95 = range(0.95);

  // 이미 잰 날은 확정된 값이므로 다음 날 체중의 불확실성만 (기록 수 + 1)로 나뉘어 남는다.
  const known = inWindow(points, target, MA_DAYS).map((p) => p.weight);
  const averageWith = (next: number) => mean([...known, next]);
  const average: AverageForecast | null =
    known.length + 1 >= MA_MIN_ENTRIES
      ? {
          value: averageWith(value),
          range80: [averageWith(range80[0]), averageWith(range80[1])],
          range95: [averageWith(range95[0]), averageWith(range95[1])],
          knownCount: known.length,
        }
      : null;

  const curve = [];
  for (let day = first.day; day <= target; day++)
    curve.push({ day, value: fit.predict(day) });

  return {
    degree: fit.degree,
    count: points.length,
    sigma,
    fitted,
    residual,
    residualScore,
    weeklySlope:
      ((fit.predict(last.day + 0.01) - fit.predict(last.day - 0.01)) / 0.02) *
      7,
    curve,
    forecast: { day: target, value, range80, range95, average },
  };
}

/** 마지막 기록일을 기준으로 분석한다. */
export function analyze(entries: WeightEntry[]): Analysis | null {
  if (entries.length === 0) return null;
  const points = entries
    .map((e) => ({ day: toDay(e.date), weight: e.weightKg }))
    .sort((a, b) => a.day - b.day);
  const end = points[points.length - 1].day;

  const fitPoints = inWindow(points, end, FIT_DAYS);
  const fit = selectFit(fitPoints);
  const noise = fit && {
    sigma: Math.max(fit.sigma, MIN_SIGMA),
    rho: lagOneCorrelation(fitPoints, fit.residuals),
    df: fit.df,
  };

  const series = points.map((p) => ({
    ...p,
    average: movingAverage(points, p.day),
    trend: fit && p.day > end - FIT_DAYS ? fit.predict(p.day) : null,
  }));

  return {
    latest: series[series.length - 1],
    windowCount: inWindow(points, end, MA_DAYS).length,
    recent: [1, 2, 3].map((d) => compare(points, end, d, noise)),
    weekly: compare(points, end, MA_DAYS, noise),
    regression: fit && buildRegression(fitPoints, fit),
    series,
  };
}
