import { SignOutButton } from "@/components/auth-buttons";
import { Guide, GUIDE_ID } from "@/components/guide";
import { WeightChart } from "@/components/weight-chart";
import { WeightEditor } from "@/components/weight-editor";
import {
  analyze,
  FIT_DAYS,
  FIT_MIN_ENTRIES,
  MA_MIN_ENTRIES,
  type Analysis,
  type Momentum,
  type Regression,
  type Trend,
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
                쌓이면 전반적인 추세와 내일 예측이 나와요.
              </p>
            </section>
          )}
          <Guide openFirst={!analysis?.trend} />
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

const weeks = (trend: Trend) => Math.floor(trend.spanDays / 7);

function headline(trend: Trend): string {
  const { verdict, early } = trend;
  if (early)
    return {
      decrease: "줄어드는 흐름이에요",
      increase: "늘어나는 흐름이에요",
      stable: "거의 그대로예요",
      unclear: "아직 방향을 가늠하는 중이에요",
    }[verdict];
  return {
    decrease: `최근 ${weeks(trend)}주, 체중이 줄고 있어요`,
    increase: `최근 ${weeks(trend)}주, 체중이 늘고 있어요`,
    stable: `최근 ${weeks(trend)}주, 체중이 유지되고 있어요`,
    unclear: `최근 ${weeks(trend)}주는 방향이 뚜렷하지 않아요`,
  }[verdict];
}

function trendDetail(trend: Trend): string {
  const { verdict, early, weeklySlope, range95 } = trend;
  const pace = `평균 주당 ${signedKg(weeklySlope, 2)}`;
  const range = `95% 범위 ${signedKg(range95[0], 2)} ~ ${signedKg(range95[1], 2)}`;
  const base = `${pace}의 흐름이에요(${range}).`;
  if (verdict === "unclear")
    return `${base} 범위가 넓어 줄고 있는지 늘고 있는지 아직 말할 수 없어요. 변화가 없다는 뜻은 아니에요.`;
  return early
    ? `${base} 기록이 2주가 안 된 초기 추정이라 바뀔 수 있어요.`
    : base;
}

function momentumText(momentum: Momentum, falling: boolean): string {
  const trend = falling ? "감소세" : "증가세";
  return {
    steady: `최근 한 주도 ${trend}가 이어지고 있어요.`,
    faster: `최근 한 주는 ${trend}가 더 빨라졌어요.`,
    slower: `최근 한 주는 ${trend}가 둔해졌어요.`,
    reversed: `최근 한 주는 반대로 ${falling ? "늘었어요" : "줄었어요"}. 방향이 바뀌는 중일 수 있어요.`,
    tooEarly: `최근 한 주는 주춤해 보이지만, 한 주만으로 ${trend}가 멈췄다고 보기는 일러요.`,
    weekDown: "다만 최근 한 주는 눈에 띄게 줄었어요.",
    weekUp: "다만 최근 한 주는 눈에 띄게 늘었어요.",
  }[momentum];
}

function VerdictSection({ analysis }: { analysis: Analysis }) {
  const { trend, latest, windowCount, entriesNeeded } = analysis;
  return (
    <section>
      <p className="text-sm text-ink-2">{formatDay(latest.day, true)} 기준</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
        {trend ? headline(trend) : "기록을 모으는 중이에요"}
      </h1>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-2">
        {trend
          ? trendDetail(trend)
          : `${entriesNeeded}일 더 기록하면 전반적인 추세를 볼 수 있어요. 적어 둔 체중이 있다면 지난 날짜로 입력해도 돼요.`}
      </p>
      {trend?.momentum && (
        <p className="mt-2 max-w-2xl text-lg leading-relaxed">
          {momentumText(trend.momentum, trend.weeklySlope < 0)}
        </p>
      )}
      <p className="mt-3">
        <a
          href={`#${GUIDE_ID}`}
          className="text-sm text-action underline underline-offset-4"
        >
          이 숫자들은 무슨 뜻인가요?
        </a>
      </p>
      <dl className="mt-6 flex flex-wrap gap-x-12 gap-y-4">
        <Stat
          label="주간 이동평균"
          value={latest.average === null ? "–" : kg(latest.average, 2)}
          note={`최근 7일의 평균(${windowCount}일 기록)`}
        />
        <Stat label="잰 체중" value={kg(latest.weight)} />
        {trend && (
          <Stat
            label="추세에 쓴 기록"
            value={`${trend.count}일`}
            note={`최근 ${trend.spanDays}일 중`}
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
  return `추세보다 ${side}. 드물게 큰 차이예요. 짠 음식이나 과식, 잰 시간을 떠올려 보세요. ${usual}`;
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
          <p className="mt-4 text-sm leading-relaxed text-ink-2">
            노이즈는 수분, 음식물, 염분처럼 체지방이나 골격근과 상관없이 체중을
            잠깐 흔드는 요인이에요.
          </p>
          <p className="mt-2 text-sm leading-relaxed">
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
              {formatDay(forecast.day)} 예측 주간 이동평균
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
        적합했어요. 차수는 1~3차 중 예측 오차(교차검증 MSE)가 가장 작은 것을 쓰고, 2차는 14일, 3차는 21일 이상 기록했을 때부터 비교해요.
      </p>
    </section>
  );
}

function ComparisonTable({ analysis }: { analysis: Analysis }) {
  return (
    <section>
      <h2 className="text-lg font-semibold">지난 주간 이동평균과 비교</h2>
      <p className="mt-1 text-sm text-ink-2">
        주간 이동평균은 최근 7일 체중의 평균으로, 하루하루의 노이즈를 줄인
        값이에요. 그래도 며칠 사이의 변화는 수분 영향이 크니 방향은 위의 추세로
        판단하세요.
      </p>
      <table className="mt-4 w-full max-w-lg text-left tabular-nums">
        <thead className="text-sm text-ink-2">
          <tr className="border-b border-axis [&>th]:py-2 [&>th]:pr-4 [&>th]:font-normal">
            <th scope="col">시점</th>
            <th scope="col">이동평균</th>
            <th scope="col">지금까지 변화</th>
          </tr>
        </thead>
        <tbody>
          {analysis.comparisons.map((c) => (
            <tr
              key={c.daysAgo}
              className="border-b border-line [&>*]:py-3 [&>*]:pr-4"
            >
              <th scope="row" className="font-normal">
                {c.daysAgo}일 전
              </th>
              <td>{c.average === null ? "기록 부족" : kg(c.average, 2)}</td>
              <td className="font-semibold">
                {c.diff === null ? "–" : signedKg(c.diff, 2)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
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
