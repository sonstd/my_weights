export const kg = (value: number, digits = 1) => `${value.toFixed(digits)}kg`;

export function signedKg(value: number, digits = 1): string {
  const text = kg(Math.abs(value), digits);
  if (Number(Math.abs(value).toFixed(digits)) === 0) return text;
  return `${value > 0 ? "+" : "−"}${text}`;
}
