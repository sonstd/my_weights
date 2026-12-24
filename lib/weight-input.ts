export const MIN_KG = 20;
export const MAX_KG = 400;

export const isValidWeight = (kg: number) =>
  Number.isFinite(kg) && kg >= MIN_KG && kg <= MAX_KG;

/** 입력칸의 문자열을 kg으로 바꾼다. 빈칸은 null(기록 삭제), 잘못된 값은 undefined. */
export function parseWeight(text: string): number | null | undefined {
  const trimmed = text.trim().replace(",", ".");
  if (trimmed === "") return null;
  if (!/^\d{2,3}(\.\d{1,2})?$/.test(trimmed)) return undefined;
  const kg = Number(trimmed);
  return isValidWeight(kg) ? kg : undefined;
}
