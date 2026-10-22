// A league (or any value) as canonical JSON: keys sorted, undefined dropped. Two values that save
// the same way compare equal (tests and the import check, specs/10-storage.md section 6).
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_k, v: unknown) => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      return Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
    }
    return v;
  });
}
