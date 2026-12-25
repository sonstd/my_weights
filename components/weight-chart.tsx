"use client";

import { useEffect, useRef, useState } from "react";
import type { Regression, SeriesPoint } from "@/lib/analysis";
import { formatDay } from "@/lib/date";
import { kg } from "@/lib/format";

const RANGES = [
  { label: "4주", days: 28 },
  { label: "3개월", days: 91 },
  { label: "전체", days: Infinity },
];
const HEIGHT = 340;
const M = { top: 16, right: 20, bottom: 32, left: 44 };

type Props = {
  series: SeriesPoint[];
  curve: Regression["curve"];
  forecast: Regression["forecast"] | null;
};

function niceStep(span: number, count: number): number {
  const raw = span / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].find((m) => m * power >= raw)! * power;
  return step;
}

const toPath = (points: [number, number][]) =>
  points
    .map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`)
    .join("");

export function WeightChart({ series, curve, forecast }: Props) {
  const [range, setRange] = useState(28);
  const [active, setActive] = useState<number | null>(null);
  const [width, setWidth] = useState(720);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(entry.contentRect.width, 260)),
    );
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const end = series[series.length - 1].day;
  const points = series.filter((p) => p.day > end - range);
  const line = curve.filter((p) => p.day > end - range);

  const x0 = points[0].day;
  const x1 = Math.max(forecast?.day ?? end, x0 + 1);
  const values = [
    ...points.flatMap((p) => [p.weight, p.average ?? p.weight]),
    ...line.map((p) => p.value),
    ...(forecast?.range95 ?? []),
  ];
  const low = Math.min(...values);
  const high = Math.max(...values);
  const step = niceStep(Math.max(high - low, 1), 5);
  const y0 = Math.floor(low / step) * step;
  const y1 = Math.max(Math.ceil(high / step) * step, y0 + step);
  const yTicks = Array.from(
    { length: Math.round((y1 - y0) / step) + 1 },
    (_, i) => y0 + i * step,
  );

  const plotW = width - M.left - M.right;
  const x = (day: number) => M.left + ((day - x0) / (x1 - x0)) * plotW;
  const y = (v: number) =>
    M.top + ((y1 - v) / (y1 - y0)) * (HEIGHT - M.top - M.bottom);

  const xStep = Math.max(
    1,
    Math.ceil((x1 - x0) / Math.max(2, Math.floor(plotW / 90))),
  );
  const xTicks: number[] = [];
  for (let day = x0; day <= x1; day += xStep) xTicks.push(day);

  // 이동평균이 없는 구간에서는 선을 끊는다.
  const averageRuns: [number, number][][] = [[]];
  for (const p of points) {
    if (p.average === null) averageRuns.push([]);
    else averageRuns[averageRuns.length - 1].push([x(p.day), y(p.average)]);
  }

  const stops = [
    ...points.map((p) => p.day),
    ...(forecast ? [forecast.day] : []),
  ];
  const activeIndex =
    active === null ? -1 : Math.min(active, stops.length - 1);
  const activeDay = activeIndex < 0 ? null : stops[activeIndex];
  const activePoint = points.find((p) => p.day === activeDay);
  const dotRadius = points.length > 120 ? 2.5 : 4;

  function pick(clientX: number) {
    const px = clientX - box.current!.getBoundingClientRect().left;
    let best = 0;
    stops.forEach((day, i) => {
      if (Math.abs(x(day) - px) < Math.abs(x(stops[best]) - px)) best = i;
    });
    setActive(best);
  }

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">체중 흐름</h2>
        <div role="group" aria-label="차트 기간" className="flex gap-1 text-sm">
          {RANGES.map((r) => (
            <button
              key={r.label}
              type="button"
              aria-pressed={range === r.days}
              onClick={() => {
                setRange(r.days);
                setActive(null);
              }}
              className="rounded-md px-3 py-1.5 text-ink-2 hover:bg-line aria-pressed:bg-line aria-pressed:font-semibold aria-pressed:text-ink"
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2">
        <li className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-ink-2" />잰 체중
        </li>
        <li className="flex items-center gap-2">
          <span className="h-0.5 w-4 bg-average" />
          7일 이동평균
        </li>
        {forecast && (
          <>
            <li className="flex items-center gap-2">
              <span className="h-0.5 w-4 bg-trend" />
              다항회귀 추세
            </li>
            <li className="flex items-center gap-2">
              <span className="h-4 w-2 rounded-sm bg-trend/35" />
              예측구간(진한 부분 80%, 전체 95%)
            </li>
          </>
        )}
      </ul>

      <div
        ref={box}
        className="relative mt-3 touch-pan-y"
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={() => setActive(null)}
      >
        <svg
          width={width}
          height={HEIGHT}
          className="block max-w-full"
          role="img"
          aria-label="날짜별 체중, 7일 이동평균, 회귀 추세와 다음 날 예측구간. 좌우 화살표로 날짜를 옮길 수 있어요."
          tabIndex={0}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
            if (!move) return;
            e.preventDefault();
            setActive((i) =>
              i === null
                ? stops.length - 1
                : Math.min(stops.length - 1, Math.max(0, i + move)),
            );
          }}
        >
          {yTicks.map((v) => (
            <g key={v}>
              <line
                x1={M.left}
                x2={width - M.right}
                y1={y(v)}
                y2={y(v)}
                stroke="var(--line)"
              />
              <text
                x={M.left - 8}
                y={y(v)}
                dy="0.32em"
                textAnchor="end"
                fontSize={12}
                fill="var(--ink-2)"
                className="tabular-nums"
              >
                {v.toFixed(step < 1 ? 1 : 0)}
              </text>
            </g>
          ))}
          {xTicks.map((day) => (
            <text
              key={day}
              x={x(day)}
              y={HEIGHT - 10}
              textAnchor={
                day === x0
                  ? "start"
                  : x(day) > width - M.right - 24
                    ? "end"
                    : "middle"
              }
              fontSize={12}
              fill="var(--ink-2)"
            >
              {formatDay(day)}
            </text>
          ))}
          {activeDay !== null && (
            <line
              x1={x(activeDay)}
              x2={x(activeDay)}
              y1={M.top}
              y2={HEIGHT - M.bottom}
              stroke="var(--axis)"
            />
          )}
          {forecast &&
            [forecast.range95, forecast.range80].map(([a, b], i) => (
              <rect
                key={i}
                x={x(forecast.day) - 5}
                width={10}
                y={y(b)}
                height={y(a) - y(b)}
                rx={4}
                fill="var(--trend)"
                opacity={0.3}
              />
            ))}
          {points.map((p) => (
            <circle
              key={p.day}
              cx={x(p.day)}
              cy={y(p.weight)}
              r={dotRadius}
              fill="var(--ink-2)"
              stroke="var(--page)"
              strokeWidth={2}
              paintOrder="stroke"
            />
          ))}
          <path
            d={toPath(line.map((p) => [x(p.day), y(p.value)]))}
            fill="none"
            stroke="var(--trend)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {averageRuns.map((run, i) => (
            <path
              key={i}
              d={toPath(run)}
              fill="none"
              stroke="var(--average)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {forecast && (
            <circle
              cx={x(forecast.day)}
              cy={y(forecast.value)}
              r={4}
              fill="var(--trend)"
              stroke="var(--page)"
              strokeWidth={2}
            />
          )}
        </svg>

        {activeDay !== null && (
          <div
            role="status"
            className="pointer-events-none absolute top-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm whitespace-nowrap shadow-sm"
            style={
              x(activeDay) > width / 2
                ? { right: width - x(activeDay) + 14 }
                : { left: x(activeDay) + 14 }
            }
          >
            <p className="text-ink-2">{formatDay(activeDay, true)}</p>
            {activePoint ? (
              <>
                <Row color="var(--ink-2)" label="잰 체중" value={activePoint.weight} digits={1} />
                <Row color="var(--average)" label="이동평균" value={activePoint.average} digits={2} />
                <Row color="var(--trend)" label="추세" value={activePoint.trend} digits={2} />
              </>
            ) : (
              forecast && (
                <>
                  <Row color="var(--trend)" label="예측" value={forecast.value} digits={1} />
                  <p>
                    80% {forecast.range80[0].toFixed(1)} ~ {kg(forecast.range80[1])}
                  </p>
                  <p>
                    95% {forecast.range95[0].toFixed(1)} ~ {kg(forecast.range95[1])}
                  </p>
                  <Row
                    color="var(--average)"
                    label="예측 이동평균"
                    value={forecast.average?.value ?? null}
                    digits={2}
                  />
                </>
              )
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Row({
  color,
  label,
  value,
  digits,
}: {
  color: string;
  label: string;
  value: number | null;
  digits: number;
}) {
  if (value === null) return null;
  return (
    <p className="flex items-center gap-2">
      <span className="h-0.5 w-3" style={{ background: color }} />
      <strong className="font-semibold tabular-nums">{kg(value, digits)}</strong>
      <span className="text-ink-2">{label}</span>
    </p>
  );
}
