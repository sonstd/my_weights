import { toDay } from "./date";
import {
  fitPolynomial,
  tCritical,
  type PolynomialFit,
} from "./stats";

export type WeightEntry = { date: string; weightKg: number };

export const MA_DAYS = 7;
/** 7일 창 안에 기록이 이보다 적으면 평균을 내지 않는다. */
export const MA_MIN_ENTRIES = 4;
/** 다항회귀에 쓰는 최근 기간 */
export const FIT_DAYS = 28;
export const FIT_MIN_ENTRIES = 8;
/** 차수별 최소 기록 수. 기록이 적을 때 고차식은 우연한 모양을 따라가 크게 빗나간다. */
const DEGREE_MIN_ENTRIES = [
  { degree: 1, entries: FIT_MIN_ENTRIES },
  { degree: 2, entries: 14 },
  { degree: 3, entries: 21 },
];
const ALPHA = 0.05;
/** 체중계 눈금 수준의 최소 노이즈. 값이 모두 같을 때 오차가 0이 되는 것을 막는다. */
const MIN_SIGMA = 0.05;
/** 기록이 걸친 기간이 이보다 짧으면 초기 추정으로 본다. */
const EARLY_DAYS = 14;
/** 변화 속도의 95% 범위가 모두 이 안(kg/주)이면 유지로 본다. */
const STABLE_WEEKLY_KG = 0.3;

export type Verdict = "decrease" | "increase" | "stable" | "unclear";

/** 최근 한 주가 전반적인 추세를 따르는지 */
export type Momentum =
  | "steady" // 같은 방향이 이어짐
  | "faster" // 추세보다 유의하게 빠름
  | "slower" // 추세보다 유의하게 느림
  | "reversed" // 유의하게 반대 방향
  | "tooEarly" // 주춤해 보이지만 한 주로는 구분되지 않음
  // 아래 둘은 전반적인 방향이 없을 때, 최근 한 주만 유의하게 움직인 경우
  | "weekDown"
  | "weekUp";

export type Trend = {
  verdict: Verdict;
  /** 평균 변화 속도(kg/주)와 95% 범위 */
  weeklySlope: number;
  range95: [number, number];
  /** 첫 기록부터 마지막 기록까지의 일수(최대 28) */
  spanDays: number;
  count: number;
  early: boolean;
  momentum: Momentum | null;
};

export type Comparison = {
  daysAgo: number;
  /** 과거 이동평균. 기록이 부족하면 null */
  average: number | null;
  /** 현재 이동평균 − 과거 이동평균 */
  diff: number | null;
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
  /** 판정에 쓰는 전반적인 추세. 기록이 부족하면 null */
  trend: Trend | null;
  /** 추세를 계산하려면 더 필요한 기록 일수 */
  entriesNeeded: number;
  /** 1·2·3·7일 전 이동평균과의 차이(참고용) */
  comparisons: Comparison[];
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

/** 교차검증 MSE가 가장 작은 차수를 고른다. */
function selectFit(points: Point[]): PolynomialFit | null {
  const xs = points.map((p) => p.day);
  const ys = points.map((p) => p.weight);
  let best: PolynomialFit | null = null;
  for (const { degree, entries } of DEGREE_MIN_ENTRIES) {
    if (points.length < entries) break;
    const fit = fitPolynomial(xs, ys, degree);
    // 사실상 같은 오차라면 낮은 차수를 쓴다.
    if (!best || fit.cvMse < best.cvMse - 1e-6) best = fit;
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

function compare(points: Point[], end: number, daysAgo: number): Comparison {
  const current = movingAverage(points, end);
  const average = movingAverage(points, end - daysAgo);
  return {
    daysAgo,
    average,
    diff: current === null || average === null ? null : current - average,
  };
}

/**
 * 최근 최대 28일의 평균 변화 속도로 전반적인 방향을 판정한다.
 * 기울기와 주간 변화는 모두 일일 체중의 가중합이므로, 노이즈의 상관을 반영한
 * 분산을 같은 방법으로 구할 수 있다.
 */
function buildTrend(points: Point[], curve: PolynomialFit): Trend {
  const end = points[points.length - 1].day;
  const spanDays = end - points[0].day + 1;
  const xs = points.map((p) => p.day);
  const line = fitPolynomial(
    xs,
    points.map((p) => p.weight),
    1,
  );

  const estimate = (weights: number[], fit: PolynomialFit) => {
    const rho = lagOneCorrelation(points, fit.residuals);
    const scale =
      tCritical(1 - ALPHA, fit.df) * Math.max(fit.sigma, MIN_SIGMA);
    let value = 0;
    let variance = 0;
    weights.forEach((wi, i) => {
      value += wi * points[i].weight;
      weights.forEach((wj, j) => {
        variance += wi * wj * rho ** Math.abs(xs[i] - xs[j]);
      });
    });
    return { value, margin: scale * Math.sqrt(Math.max(variance, 0)) };
  };

  const center = mean(xs);
  const sxx = xs.reduce((s, x) => s + (x - center) ** 2, 0);
  const slopeWeights = xs.map((x) => (7 * (x - center)) / sxx);
  const slope = estimate(slopeWeights, line);
  const low = slope.value - slope.margin;
  const high = slope.value + slope.margin;
  const verdict: Verdict =
    high < 0
      ? "decrease"
      : low > 0
        ? "increase"
        : low > -STABLE_WEEKLY_KG && high < STABLE_WEEKLY_KG
          ? "stable"
          : "unclear";
  const early = spanDays < EARLY_DAYS;

  let momentum: Momentum | null = null;
  const now = inWindow(points, end, MA_DAYS);
  const past = inWindow(points, end - MA_DAYS, MA_DAYS);
  if (
    !early &&
    now.length >= MA_MIN_ENTRIES &&
    past.length >= MA_MIN_ENTRIES
  ) {
    const weekWeights = points.map((p) =>
      now.includes(p)
        ? 1 / now.length
        : past.includes(p)
          ? -1 / past.length
          : 0,
    );
    // 추세가 꺾이면 직선에서 벗어난 몫까지 노이즈로 잡히므로 곡선의 잔차를 쓴다.
    const week = estimate(weekWeights, curve);
    const gap = estimate(
      weekWeights.map((w, i) => w - slopeWeights[i]),
      curve,
    );
    // 추세 방향을 양수로 맞춰 비교한다.
    const sign = Math.sign(slope.value);
    if (verdict === "stable" || verdict === "unclear") {
      if (week.value < -week.margin) momentum = "weekDown";
      else if (week.value > week.margin) momentum = "weekUp";
    } else if (sign * week.value < -week.margin) momentum = "reversed";
    else if (sign * gap.value < -gap.margin) momentum = "slower";
    else if (sign * gap.value > gap.margin) momentum = "faster";
    else if (week.value / slope.value >= 0.5) momentum = "steady";
    else momentum = "tooEarly";
  }

  return {
    verdict,
    weeklySlope: slope.value,
    range95: [low, high],
    spanDays,
    count: points.length,
    early,
    momentum,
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
  const series = points.map((p) => ({
    ...p,
    average: movingAverage(points, p.day),
    trend: fit && p.day > end - FIT_DAYS ? fit.predict(p.day) : null,
  }));

  return {
    latest: series[series.length - 1],
    windowCount: inWindow(points, end, MA_DAYS).length,
    trend: fit && buildTrend(fitPoints, fit),
    entriesNeeded: Math.max(0, FIT_MIN_ENTRIES - fitPoints.length),
    comparisons: [1, 2, 3, 7].map((d) => compare(points, end, d)),
    regression: fit && buildRegression(fitPoints, fit),
    series,
  };
}
