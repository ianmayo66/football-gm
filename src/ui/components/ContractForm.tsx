// The 5-choice contract (spec 05 section 2), shared by extensions, re-signing and free agency offers:
// years, salary per year, signing bonus, total guaranteed and a no-trade clause.
import type { Contract } from "../../core/model/types";

const M = 1_000_000;
const toM = (x: number) => Math.round((x / M) * 100) / 100;
const fromM = (x: string) => Math.max(0, Math.round(Number(x || 0) * M));

export function ContractForm({ value, onChange, minimum }: { value: Contract; onChange: (c: Contract) => void; minimum: number }) {
  const set = (patch: Partial<Contract>) => {
    const next = { ...value, ...patch };
    // Keep it valid: bonus ≤ guaranteed ≤ total value, salary at least his minimum.
    next.salaryPerYear = Math.max(minimum, next.salaryPerYear);
    const total = next.years * next.salaryPerYear + next.signingBonus;
    next.guaranteed = Math.min(total, Math.max(next.signingBonus, next.guaranteed));
    next.type = next.salaryPerYear === minimum && next.signingBonus === 0 && next.years === 1 ? "MINIMUM" : "STANDARD";
    onChange(next);
  };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 12 }}>
      <label className="field">
        Years
        <select value={value.years} onChange={(e) => set({ years: Number(e.target.value) })}>
          {[1, 2, 3, 4, 5].map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Salary / yr ($M)
        <input type="number" step="0.1" min={toM(minimum)} value={toM(value.salaryPerYear)} onChange={(e) => set({ salaryPerYear: fromM(e.target.value) })} />
      </label>
      <label className="field">
        Signing bonus ($M)
        <input type="number" step="0.1" min={0} value={toM(value.signingBonus)} onChange={(e) => set({ signingBonus: fromM(e.target.value) })} />
      </label>
      <label className="field">
        Guaranteed ($M)
        <input type="number" step="0.1" min={0} value={toM(value.guaranteed)} onChange={(e) => set({ guaranteed: fromM(e.target.value) })} />
      </label>
      <label className="field" style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 18 }}>
        <input type="checkbox" checked={value.noTradeClause} onChange={(e) => set({ noTradeClause: e.target.checked })} />
        No-trade clause
      </label>
    </div>
  );
}
