"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { saveWeights } from "@/app/actions";
import type { WeightEntry } from "@/lib/analysis";
import { formatDay, fromDay, localToday, toDay } from "@/lib/date";
import type { WeightChange } from "@/lib/weights";
import { MAX_KG, MIN_KG, parseWeight } from "@/lib/weight-input";

const subscribe = () => () => {};

export function WeightEditor({ entries }: { entries: WeightEntry[] }) {
  // 오늘 날짜는 서버 시간대가 아니라 사용자의 시간대로 정해야 한다.
  const today = useSyncExternalStore(subscribe, localToday, () => null);
  const [weeksBack, setWeeksBack] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  const [pending, startTransition] = useTransition();

  const saved = new Map(entries.map((e) => [e.date, String(e.weightKg)]));
  const changed = Object.entries(drafts).filter(
    ([date, text]) => text.trim() !== (saved.get(date) ?? ""),
  );
  const isInvalid = (date: string) =>
    drafts[date] !== undefined && parseWeight(drafts[date]) === undefined;

  const lastDay = today === null ? null : toDay(today) - weeksBack * 7;
  const dates =
    lastDay === null
      ? []
      : Array.from({ length: 7 }, (_, i) => fromDay(lastDay - i));

  function save() {
    const changes: WeightChange[] = [];
    for (const [date, text] of changed) {
      const weightKg = parseWeight(text);
      if (weightKg === undefined) {
        setMessage({
          text: `${formatDay(toDay(date))} 값을 확인해 주세요. ${MIN_KG}~${MAX_KG}kg, 소수 둘째 자리까지 쓸 수 있어요.`,
          error: true,
        });
        return;
      }
      changes.push({ date, weightKg });
    }
    if (changes.length === 0) return;
    startTransition(async () => {
      try {
        const error = await saveWeights(changes);
        setMessage(
          error
            ? { text: error, error: true }
            : { text: `${changes.length}일치를 저장했어요.`, error: false },
        );
        if (!error) setDrafts({});
      } catch {
        setMessage({
          text: "저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.",
          error: true,
        });
      }
    });
  }

  return (
    <section
      aria-labelledby="editor-title"
      className="rounded-xl border border-line bg-surface p-5 lg:sticky lg:top-6"
    >
      <h2 id="editor-title" className="font-semibold">
        체중 입력
      </h2>
      <div className="mt-3 flex items-center justify-between gap-2 text-sm">
        <button
          type="button"
          onClick={() => setWeeksBack((w) => w + 1)}
          className="-ml-2 rounded-md px-2 py-1.5 hover:bg-page"
        >
          ← 이전 7일
        </button>
        <button
          type="button"
          onClick={() => setWeeksBack((w) => w - 1)}
          disabled={weeksBack === 0}
          className="-mr-2 rounded-md px-2 py-1.5 hover:bg-page disabled:invisible"
        >
          다음 7일 →
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <ul className="mt-1 min-h-84">
          {dates.map((date) => (
            <li key={date} className="flex h-12 items-center justify-between">
              <label htmlFor={`w-${date}`} className="text-sm">
                {date === today ? (
                  <strong className="font-semibold">오늘</strong>
                ) : (
                  formatDay(toDay(date), true)
                )}
              </label>
              <span className="flex items-center gap-2 text-sm text-ink-2">
                <input
                  id={`w-${date}`}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="–"
                  disabled={pending}
                  aria-invalid={isInvalid(date)}
                  value={drafts[date] ?? saved.get(date) ?? ""}
                  onChange={(e) => {
                    setMessage(undefined);
                    setDrafts((d) => ({ ...d, [date]: e.target.value }));
                  }}
                  className="h-9 w-24 rounded-md border border-axis bg-page px-3 text-right text-base text-ink tabular-nums aria-invalid:border-danger"
                />
                kg
              </span>
            </li>
          ))}
        </ul>
        <button
          type="submit"
          disabled={pending || changed.length === 0}
          className="mt-3 h-11 w-full rounded-lg bg-action font-medium text-action-ink hover:opacity-90 disabled:opacity-40"
        >
          {pending
            ? "저장하는 중…"
            : changed.length > 0
              ? `${changed.length}일치 저장`
              : "저장"}
        </button>
      </form>
      <p
        role="status"
        className={`mt-3 text-sm ${message?.error ? "text-danger" : "text-ink-2"}`}
      >
        {message?.text ?? "칸을 비우고 저장하면 그날 기록이 지워져요."}
      </p>
    </section>
  );
}
