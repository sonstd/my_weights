import { describe, expect, it } from "vitest";
import { analyze, type WeightEntry } from "./analysis";
import { fromDay, toDay } from "./date";
import { fitPolynomial, tCritical, tTwoSidedP } from "./stats";

const START = toDay("2026-01-01");

/** 시드가 고정된 난수(mulberry32) → 표준정규 */
function gaussian(seed: number) {
  let s = seed;
  const uniform = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () =>
    Math.sqrt(-2 * Math.log(1 - uniform())) *
    Math.cos(2 * Math.PI * uniform());
}

const make = (n: number, weight: (i: number) => number): WeightEntry[] =>
  Array.from({ length: n }, (_, i) => ({
    date: fromDay(START + i),
    weightKg: weight(i),
  }));

describe("t 분포", () => {
  it("표준 표의 임계값과 일치한다", () => {
    expect(tCritical(0.95, 1)).toBeCloseTo(12.706, 2);
    expect(tCritical(0.95, 10)).toBeCloseTo(2.2281, 3);
    expect(tCritical(0.8, 24)).toBeCloseTo(1.3178, 3);
    expect(tTwoSidedP(2.0, 60)).toBeCloseTo(0.05003, 3);
  });
});

describe("다항회귀", () => {
  it("큰 날짜 값에서도 3차식을 복원하고 외삽한다", () => {
    const f = (x: number) => 70 - 0.1 * x + 0.02 * x ** 2 - 0.001 * x ** 3;
    const xs = Array.from({ length: 28 }, (_, i) => START + i);
    const fit = fitPolynomial(xs, xs.map((x) => f(x - START)), 3);
    expect(fit.predict(START + 28)).toBeCloseTo(f(28), 6);
    expect(fit.sigma).toBeLessThan(1e-6);
  });

  it("직선의 레버리지는 알려진 공식과 같다", () => {
    const xs = [0, 1, 2, 3, 4];
    const fit = fitPolynomial(xs, [1, 3, 2, 5, 4], 1);
    expect(fit.leverage(4)).toBeCloseTo(1 / 5 + 4 / 10, 10);
    expect(fit.predict(2)).toBeCloseTo(3, 10);
    expect(fit.sigma).toBeCloseTo(Math.sqrt(3.6 / 3), 10);
  });
});

describe("analyze", () => {
  it("기록이 없거나 적으면 판정하지 않는다", () => {
    expect(analyze([])).toBeNull();
    const a = analyze(make(3, () => 70))!;
    expect(a.latest.average).toBeNull();
    expect(a.regression).toBeNull();
    expect(a.weekly.verdict).toBeNull();
  });

  it("이동평균은 기록 개수가 아니라 달력 기준 7일이다", () => {
    const entries = make(20, (i) => 60 + i).filter((_, i) => i !== 17);
    const a = analyze(entries)!;
    expect(a.windowCount).toBe(6);
    expect(a.latest.average).toBeCloseTo(
      (73 + 74 + 75 + 76 + 78 + 79) / 6,
      10,
    );
    expect(a.recent.map((c) => c.daysAgo)).toEqual([1, 2, 3]);
    expect(a.weekly.diff).toBeCloseTo(455 / 6 - 69, 10);
  });

  it("뚜렷한 감소와 증가를 구분한다", () => {
    const z = gaussian(1);
    const noise = Array.from({ length: 28 }, () => 0.3 * z());
    expect(
      analyze(make(28, (i) => 75 - 0.12 * i + noise[i]))!.weekly.verdict,
    ).toBe("decrease");
    expect(
      analyze(make(28, (i) => 75 + 0.12 * i + noise[i]))!.weekly.verdict,
    ).toBe("increase");
  });

  it("값이 모두 같아도 유한한 결과를 낸다", () => {
    const a = analyze(make(28, () => 70))!;
    expect(a.weekly.verdict).toBe("unclear");
    expect(a.regression!.residual).toBeCloseTo(0, 8);
    expect(Number.isFinite(a.regression!.residualScore)).toBe(true);
    expect(a.regression!.forecast.value).toBeCloseTo(70, 8);
  });

  it("마지막 날만 튀면 잔차가 크게 잡힌다", () => {
    const z = gaussian(3);
    const a = analyze(
      make(28, (i) => 70 - 0.05 * i + 0.3 * z() + (i === 27 ? 2 : 0)),
    )!;
    expect(a.regression!.residual).toBeGreaterThan(0.5);
    expect(a.regression!.residualScore).toBeGreaterThan(2);
  });

  it("다음 날 이동평균은 최근 6일 기록과 다음 날 예측을 합친 값이다", () => {
    const entries = make(28, (i) => 70 + Math.sin(i));
    const { forecast } = analyze(entries)!.regression!;
    const known = entries.slice(-6).reduce((s, e) => s + e.weightKg, 0);
    expect(forecast.average!.knownCount).toBe(6);
    expect(forecast.average!.value).toBeCloseTo(
      (known + forecast.value) / 7,
      10,
    );
    expect(
      forecast.average!.range80[1] - forecast.average!.range80[0],
    ).toBeCloseTo((forecast.range80[1] - forecast.range80[0]) / 7, 10);
  });

  it("다음 날 창에 기록이 부족하면 이동평균을 예측하지 않는다", () => {
    // 최근 6일 중 2일만 기록: 다음 날을 더해도 3일뿐이다.
    const entries = make(28, (i) => 70 + Math.sin(i)).filter(
      (_, i) => i < 22 || i >= 26,
    );
    expect(analyze(entries)!.regression!.forecast.average).toBeNull();
  });

  it("입력 순서와 무관하다", () => {
    const entries = make(28, (i) => 70 + Math.sin(i));
    expect(JSON.stringify(analyze([...entries].reverse()))).toBe(
      JSON.stringify(analyze(entries)),
    );
  });

  it("모의실험: 오탐률과 예측구간 적중률이 명목값에 가깝다", () => {
    const runs = 1500;
    const rates = (slope: number, rho: number) => {
      const z = gaussian(42);
      let falseAlarm = 0;
      let hit80 = 0;
      let hit95 = 0;
      for (let r = 0; r < runs; r++) {
        let e = z();
        const values = Array.from({ length: 29 }, (_, i) => {
          if (i > 0) e = rho * e + Math.sqrt(1 - rho ** 2) * z();
          return 70 + slope * i + 0.5 * e;
        });
        const a = analyze(make(28, (i) => values[i]))!;
        if (a.weekly.verdict !== "unclear") falseAlarm++;
        const { range80, range95 } = a.regression!.forecast;
        const next = values[28];
        if (next >= range80[0] && next <= range80[1]) hit80++;
        if (next >= range95[0] && next <= range95[1]) hit95++;
      }
      return [falseAlarm, hit80, hit95].map((c) => c / runs);
    };
    const white = rates(0, 0);
    const correlated = rates(0, 0.4);
    expect(white[0]).toBeLessThan(0.08);
    expect(white[1]).toBeGreaterThan(0.72);
    expect(white[2]).toBeGreaterThan(0.89);
    expect(correlated[0]).toBeLessThan(0.15);
  });
});
