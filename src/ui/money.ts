// Money typed into the contract form's boxes (Ian's UI notes v1: typing a custom amount was bugged).

/** "12.5" → 12,500,000; "" or "." → null (still typing). Whole dollars, to the nearest $10,000. */
export function parseMoney(text: string): number | null {
  if (!/\d/.test(text) || (text.match(/\./g)?.length ?? 0) > 1) return null;
  const n = Number(text.endsWith(".") ? text.slice(0, -1) : text);
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 100) * 10_000) : null;
}
