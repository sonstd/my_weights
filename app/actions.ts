"use server";

import { refresh } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { fromDay, isValidDate } from "@/lib/date";
import { isValidWeight } from "@/lib/weight-input";
import { applyWeightChanges, type WeightChange } from "@/lib/weights";

const MAX_CHANGES = 1000;

function parseChanges(input: unknown): WeightChange[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_CHANGES)
    return null;
  // 가장 빠른 시간대(UTC+14)의 오늘까지 허용한다.
  const latest = fromDay(Math.floor((Date.now() + 14 * 3_600_000) / 86_400_000));
  const changes: WeightChange[] = [];
  for (const item of input) {
    const { date, weightKg } = (item ?? {}) as Record<string, unknown>;
    if (typeof date !== "string" || !isValidDate(date) || date > latest)
      return null;
    if (weightKg === null) changes.push({ date, weightKg });
    else if (typeof weightKg === "number" && isValidWeight(weightKg))
      changes.push({ date, weightKg: Math.round(weightKg * 100) / 100 });
    else return null;
  }
  return changes;
}

/** 성공하면 null, 실패하면 사용자에게 보여줄 문구를 돌려준다. */
export async function saveWeights(input: WeightChange[]): Promise<string | null> {
  const user = await getCurrentUser();
  if (!user) return "로그인이 만료됐어요. 새로고침한 뒤 다시 로그인해 주세요.";
  const changes = parseChanges(input);
  if (!changes) return "날짜나 체중 값이 올바르지 않아요.";
  await applyWeightChanges(user.id, changes);
  refresh();
  return null;
}
