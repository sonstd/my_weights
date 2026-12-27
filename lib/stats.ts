/** 불완전 베타 함수의 연분수 전개(Lentz). */
function betaContinuedFraction(x: number, a: number, b: number): number {
  const TINY = 1e-300;
  const guard = (v: number) => (Math.abs(v) < TINY ? TINY : v);
  let c = 1;
  let d = 1 / guard(1 - ((a + b) * x) / (a + 1));
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const even = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    d = 1 / guard(1 + even * d);
    c = guard(1 + even / c);
    h *= d * c;
    const odd =
      (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 / guard(1 + odd * d);
    c = guard(1 + odd / c);
    h *= d * c;
    if (Math.abs(d * c - 1) < 1e-13) break;
  }
  return h;
}

function logGamma(z: number): number {
  const g = [
    76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5,
  ];
  const t = z + 5.5;
  let sum = 1.000000000190015;
  g.forEach((coef, i) => (sum += coef / (z + 1 + i)));
  return (z + 0.5) * Math.log(t) - t + Math.log((2.5066282746310005 * sum) / z);
}

function incompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(
    logGamma(a + b) -
      logGamma(a) -
      logGamma(b) +
      a * Math.log(x) +
      b * Math.log(1 - x),
  );
  return x < (a + 1) / (a + b + 2)
    ? (front * betaContinuedFraction(x, a, b)) / a
    : 1 - (front * betaContinuedFraction(1 - x, b, a)) / b;
}

/** t 분포의 양측 p값 */
export function tTwoSidedP(t: number, df: number): number {
  return incompleteBeta(df / (df + t * t), df / 2, 0.5);
}

/** |T| ≤ t 일 확률이 confidence 가 되는 t */
export function tCritical(confidence: number, df: number): number {
  let low = 0;
  let high = 1000;
  for (let i = 0; i < 80; i++) {
    const mid = (low + high) / 2;
    if (1 - tTwoSidedP(mid, df) < confidence) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

function invert(matrix: number[][]): number[][] {
  const n = matrix.length;
  const a = matrix.map((row, i) => [
    ...row,
    ...row.map((_, j) => (i === j ? 1 : 0)),
  ]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++)
      if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const p = a[col][col];
    if (Math.abs(p) < 1e-12) throw new Error("singular matrix");
    a[col] = a[col].map((v) => v / p);
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = a[r][col];
      a[r] = a[r].map((v, j) => v - f * a[col][j]);
    }
  }
  return a.map((row) => row.slice(n));
}

export type PolynomialFit = {
  degree: number;
  /** 잔차 자유도 */
  df: number;
  /** 잔차 표준오차 */
  sigma: number;
  /**
   * 하루씩 빼고 적합해 그날을 맞혔을 때의 평균제곱오차(교차검증 MSE).
   * 적합에 쓴 데이터의 MSE는 차수가 높을수록 항상 작아져 비교 기준이 될 수 없다.
   */
  cvMse: number;
  residuals: number[];
  predict: (x: number) => number;
  /** x₀ᵀ(XᵀX)⁻¹x₀. 추세선 자체의 불확실성을 나타낸다. */
  leverage: (x: number) => number;
};

/** 최소제곱 다항회귀. 수치 안정성을 위해 x를 [-1, 1]로 옮겨 적합한다. */
export function fitPolynomial(
  xs: number[],
  ys: number[],
  degree: number,
): PolynomialFit {
  const n = xs.length;
  const min = Math.min(...xs);
  const half = (Math.max(...xs) - min) / 2 || 1;
  const yMean = ys.reduce((s, y) => s + y, 0) / n;
  const basis = (x: number) =>
    Array.from({ length: degree + 1 }, (_, p) => ((x - min) / half - 1) ** p);
  const rows = xs.map(basis);
  const dims = basis(min).map((_, i) => i);
  const inverse = invert(
    dims.map((i) => dims.map((j) => rows.reduce((s, r) => s + r[i] * r[j], 0))),
  );
  const xty = dims.map((i) =>
    rows.reduce((s, r, k) => s + r[i] * (ys[k] - yMean), 0),
  );
  const beta = inverse.map((row) => row.reduce((s, v, j) => s + v * xty[j], 0));
  const predict = (x: number) =>
    yMean + basis(x).reduce((s, v, i) => s + v * beta[i], 0);
  const leverage = (x: number) => {
    const b = basis(x);
    return b.reduce(
      (s, v, i) => s + v * inverse[i].reduce((t, w, j) => t + w * b[j], 0),
      0,
    );
  };
  const residuals = ys.map((y, i) => y - predict(xs[i]));
  const sse = residuals.reduce((s, e) => s + e * e, 0);
  const df = n - degree - 1;
  return {
    degree,
    df,
    sigma: Math.sqrt(sse / df),
    // 다시 적합하지 않아도 e / (1 − h)가 그날을 뺀 예측의 오차와 같다.
    cvMse:
      residuals.reduce((s, e, i) => s + (e / (1 - leverage(xs[i]))) ** 2, 0) /
      n,
    residuals,
    predict,
    leverage,
  };
}
