import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "./db";
import { weightEntry } from "./db/schema";
import type { WeightEntry } from "./analysis";

export type WeightChange = { date: string; weightKg: number | null };

export function listWeights(userId: string): Promise<WeightEntry[]> {
  return db
    .select({ date: weightEntry.date, weightKg: weightEntry.weightKg })
    .from(weightEntry)
    .where(eq(weightEntry.userId, userId))
    .orderBy(asc(weightEntry.date));
}

/** weightKg 가 null 이면 그 날짜의 기록을 지운다. */
export async function applyWeightChanges(
  userId: string,
  changes: WeightChange[],
): Promise<void> {
  await db.transaction(async (tx) => {
    for (const { date, weightKg } of changes) {
      if (weightKg === null) {
        await tx
          .delete(weightEntry)
          .where(
            and(eq(weightEntry.userId, userId), eq(weightEntry.date, date)),
          );
      } else {
        await tx
          .insert(weightEntry)
          .values({ userId, date, weightKg })
          .onConflictDoUpdate({
            target: [weightEntry.userId, weightEntry.date],
            set: { weightKg, updatedAt: sql`excluded.updated_at` },
          });
      }
    }
  });
}
