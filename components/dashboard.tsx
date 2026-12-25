import { SignOutButton } from "@/components/auth-buttons";
import { WeightChart } from "@/components/weight-chart";
import { WeightEditor } from "@/components/weight-editor";
import {
  analyze,
  FIT_DAYS,
  FIT_MIN_ENTRIES,
  MA_MIN_ENTRIES,
  type Analysis,
  type Comparison,
  type Regression,
  type Verdict,
} from "@/lib/analysis";
import type { CurrentUser } from "@/lib/auth";
import { formatDay, fromDay } from "@/lib/date";
import { kg, signedKg } from "@/lib/format";
import { listWeights } from "@/lib/weights";

export async function Dashboard({ user }: { user: CurrentUser }) {
  const entries = await listWeights(user.id);
  const analysis = analyze(entries);

  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 sm:px-8">
      <header className="flex items-center justify-between gap-4 py-5">
        <span className="font-semibold">체중 추세</span>
        <div className="flex min-w-0 items-center gap-3 text-sm">
          <span className="truncate text-ink-2">{user.name}</span>
          <SignOutButton />
        </div>
      </header>

      <main className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="lg:order-2">
          <WeightEditor entries={entries} />
        </div>
        <div className="min-w-0 space-y-12 lg:order-1">
          {analysis ? (
            <Report analysis={analysis} />
          ) : (
            <section>
              <h1 className="text-3xl font-semibold tracking-tight">
                첫 체중을 기록해 보세요
              </h1>
              <p className="mt-3 leading-relaxed text-ink-2">
                지난 날짜도 한꺼번에 입력할 수 있어요. 최근 7일 중{" "}
                {MA_MIN_ENTRIES}일을 적으면 이동평균이, {FIT_MIN_ENTRIES}일치가
                쌓이면 잔차와 내일 예측이 나와요.
              </p>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}

function Report({ analysis }: { analysis: Analysis }) {
  const { latest, regression, series } = analysis;
  return (
    <>
      <VerdictSection analysis={analysis} />
      {regression ? (
        <RegressionSection regression={regression} latest={latest} />
      ) : (
        <section>
          <h2 className="text-lg font-semibold">노이즈와 내일 예측</h2>
          <p className="mt-2 text-ink-2">
            최근 {FIT_DAYS}일 안에 기록이 {FIT_MIN_ENTRIES}일 이상 있으면 계산할
            수 있어요. 지금은{" "}
            {series.filter((p) => p.day > latest.day - FIT_DAYS).length}일이에요.
          </p>
        </section>
      )}
      <ComparisonTable analysis={analysis} />
      <WeightChart
        series={series}
        curve={regression?.curve ?? []}
        forecast={regression?.forecast ?? null}
      />
      <Records analysis={analysis} />
    </>
  );
}

const HEADLINE: Record<Verdict, string> = {
  decrease: "체중이 줄고 있어요",
  increase: "체중이 늘고 있어요",
  unclear: "아직 뚜렷한 변화는 없어요",
};

function verdictDetail({ diff, margin, verdict }: Comparison): string {
  if (diff === null)
    return `최근 7일과 그 직전 7일에 각각 ${MA_MIN_ENTRIES}일 이상 기록이 있어야 판정할 수 있어요.`;
  const direction = diff < 0 ? "낮아요" : "높아요";
  const change = `최근 7일 평균이 직전 7일 평균보다 ${kg(Math.abs(diff), 2)} ${direction}.`;
  if (margin === null || verdict === null)
    return `${change} 노이즈 크기를 가늠하려면 기록이 조금 더 필요해요.`;
  return verdict === "unclear"
    ? `${change} 수분 같은 노이즈만으로도 ${kg(margin, 2)}까지는 차이가 날 수 있어요.`
    : `${change} 수분 같은 노이즈로 생길 수 있는 차이(${kg(margin, 2)})를 넘는 변화예요.`;
}

function VerdictSection({ analysis }: { analysis: Analysis }) {
  const { weekly, latest, windowCount } = analysis;
  return (
    <section>
      <p className="text-sm text-ink-2">{formatDay(latest.day, true)} 기준</p>
      <h1 className="mt-1 text-4xl font-semibold tracking-tight sm:text-5xl">
        {weekly.verdict ? HEADLINE[weekly.verdict] : "기록을 모으는 중이에요"}
      </h1>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-2">
        {verdictDetail(weekly)}
      </p>
      <dl className="mt-6 flex flex-wrap gap-x-12 gap-y-4">
        <Stat
          label="7일 이동평균"
          value={latest.average === null ? "–" : kg(latest.average, 2)}
          note={`최근 7일 중 ${windowCount}일 기록`}
        />
        <Stat label="잰 체중" value={kg(latest.weight)} />
        {analysis.regression && (
          <Stat
            label="현재 추세"
            value={`${signedKg(analysis.regression.weeklySlope, 2)}/주`}
            note="추세선의 지금 기울기"
          />
        )}
      </dl>
    </section>
  );
}

function Stat({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div>
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className="mt-0.5 text-2xl font-semibold">{value}</dd>
      {note && <dd className="text-sm text-ink-2">{note}</dd>}
    </div>
  );
}

function residualDetail({ residual, residualScore, sigma }: Regression) {
  const size = Math.abs(residualScore);
  const side = residual > 0 ? "무거워요" : "가벼워요";
  if (Math.abs(residual) < 0.05) return "추세선과 거의 같아요.";
  const usual = `평소 하루 노이즈는 ±${kg(sigma)} 정도예요.`;
  if (size < 1) return `추세보다 ${side}. 늘 있는 수준의 흔들림이에요. ${usual}`;
  if (size < 2)
    return `추세보다 ${side}. 평소보다 조금 큰 흔들림이에요. ${usual}`;
  return `추세보다 ${side}. 드물게 큰 차이예요. 수분이나 식사, 측정 조건을 확인해 보세요. ${usual}`;
}

const DEGREE_NAME = ["", "1차(직선)", "2차", "3차"];

function RegressionSection({
  regression,
  latest,
}: {
  regression: Regression;
  latest: Analysis["latest"];
}) {
  const { forecast, residual, fitted, degree, count } = regression;
  const range = ([low, high]: [number, number], digits = 1) =>
    `${low.toFixed(digits)} ~ ${kg(high, digits)}`;
  const { average } = forecast;
  return (
    <section>
      <div className="grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2">
        <div className="bg-surface p-6">
          <h2 className="font-medium">{formatDay(latest.day)}의 노이즈(잔차)</h2>
          <p className="mt-2 text-3xl font-semibold">{signedKg(residual)}</p>
          <p className="mt-1 text-sm text-ink-2">
            잰 값 {kg(latest.weight)}, 추세 {kg(fitted)}
          </p>
          <p className="mt-4 text-sm leading-relaxed">
            {residualDetail(regression)}
          </p>
        </div>
        <div className="bg-surface p-6">
          <h2 className="font-medium">{formatDay(forecast.day)} 예측 체중</h2>
          <p className="mt-2 text-3xl font-semibold">
            {range(forecast.range80)}
          </p>
          <p className="mt-1 text-sm text-ink-2">
            80% 예측구간, 중심값 {kg(forecast.value)}
          </p>
          <p className="mt-4 text-sm leading-relaxed">
            95% 구간은 {range(forecast.range95)}예요. 이 범위 안의 오르내림은
            추세가 바뀌었다는 뜻이 아니에요.
          </p>
        </div>
        {average && (
          <div className="bg-surface p-6 sm:col-span-2">
            <h2 className="font-medium">
              {formatDay(forecast.day)} 예측 이동평균
            </h2>
            <p className="mt-2 text-3xl font-semibold">
              {range(average.range80, 2)}
            </p>
            <p className="mt-1 text-sm text-ink-2">
              80% 예측구간, 중심값 {kg(average.value, 2)}
              {latest.average !== null &&
                ` (지금보다 ${signedKg(average.value - latest.average, 2)})`}
            </p>
            <p className="mt-4 text-sm leading-relaxed">
              95% 구간은 {range(average.range95, 2)}예요. 이미 잰{" "}
              {average.knownCount}일의 기록에 예측 체중을 더해 평균 낸 값이라
              하루 체중보다 훨씬 덜 흔들려요.
            </p>
          </div>
        )}
      </div>
      <p className="mt-3 text-sm text-ink-2">
        최근 {FIT_DAYS}일의 기록 {count}건에 {DEGREE_NAME[degree]} 다항회귀를
        적합했어요. 차수는 1~3차 중 데이터에 맞게 자동으로 골라요.
      </p>
    </section>
  );
}

const VERDICT_LABEL: Record<Verdict, string> = {
  decrease: "↓ 유의미한 감소",
  increase: "↑ 유의미한 증가",
  unclear: "노이즈 범위",
};

function ComparisonTable({ analysis }: { analysis: Analysis }) {
  const rows = [...analysis.recent, analysis.weekly];
  return (
    <section>
      <h2 className="text-lg font-semibold">지난 이동평균과 비교</h2>
      <p className="mt-1 text-sm text-ink-2">
        7일 이동평균이 며칠 전보다 얼마나 움직였는지 보여줘요.
      </p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm tabular-nums sm:text-base">
          <thead className="text-sm text-ink-2">
            <tr className="border-b border-axis [&>th]:py-2 [&>th]:pr-4 [&>th]:font-normal [&>th]:whitespace-nowrap">
              <th scope="col">시점</th>
              <th scope="col">이동평균</th>
              <th scope="col">변화</th>
              <th scope="col">판정</th>
              <th scope="col">노이즈 한계</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr
                key={c.daysAgo}
                className="border-b border-line [&>*]:py-3 [&>*]:pr-4 [&>*]:whitespace-nowrap"
              >
                <th scope="row" className="font-normal">
                  {c.daysAgo}일 전
                </th>
                <td>{c.average === null ? "기록 부족" : kg(c.average, 2)}</td>
                <td className="font-semibold">
                  {c.diff === null ? "–" : signedKg(c.diff, 2)}
                </td>
                <td>{c.verdict ? VERDICT_LABEL[c.verdict] : "–"}</td>
                <td className="text-ink-2">
                  {c.margin === null ? "–" : `±${kg(c.margin, 2)}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Records({ analysis }: { analysis: Analysis }) {
  const rows = [...analysis.series].reverse();
  return (
    <details>
      <summary className="cursor-pointer font-medium">
        전체 기록 표로 보기 ({rows.length}건)
      </summary>
      <div className="mt-4 max-h-112 overflow-auto">
        <table className="w-full text-left text-sm tabular-nums">
          <thead className="sticky top-0 bg-page text-ink-2">
            <tr className="[&>th]:py-2 [&>th]:pr-4 [&>th]:font-normal [&>th]:whitespace-nowrap">
              <th scope="col">날짜</th>
              <th scope="col">체중</th>
              <th scope="col">이동평균</th>
              <th scope="col">추세</th>
              <th scope="col">잔차</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr
                key={p.day}
                className="border-t border-line [&>*]:py-2 [&>*]:pr-4 [&>*]:whitespace-nowrap"
              >
                <th scope="row" className="font-normal">
                  {fromDay(p.day)}
                </th>
                <td>{kg(p.weight)}</td>
                <td>{p.average === null ? "–" : kg(p.average, 2)}</td>
                <td>{p.trend === null ? "–" : kg(p.trend, 2)}</td>
                <td>
                  {p.trend === null ? "–" : signedKg(p.weight - p.trend, 2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
