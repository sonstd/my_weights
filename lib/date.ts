const DAY_MS = 86_400_000;

/** YYYY-MM-DD → 1970-01-01부터의 일수. 시간대와 무관하게 날짜끼리만 계산한다. */
export function toDay(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / DAY_MS;
}

export function fromDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = toDay(value);
  return Number.isFinite(day) && fromDay(day) === value;
}

/** 브라우저의 현지 날짜 */
export function localToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export function formatDay(day: number, weekday = false): string {
  const d = new Date(day * DAY_MS);
  const base = `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
  return weekday ? `${base} (${WEEKDAYS[d.getUTCDay()]})` : base;
}
