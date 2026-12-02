// The 5-choice contract (spec 05 section 2), shared by extensions, re-signing and free agency offers:
// years, salary per year, signing bonus, total guaranteed and a no-trade clause.
// Playtest 2 item 3: his ask sits beside your offer line by line, every money box has − / + steps,
// "Match his ask" resets the form, and each term says what it means.
import { useState } from "react";
import type { Contract } from "../../core/model/types";
import type { OfferVerdict, OfferYear } from "../../worker/views/cap";
import { Meter } from "./Badges";
import { parseMoney } from "../money";
import { withYears } from "./contractMath";

const M = 1_000_000;
const STEP = 100_000;
const toM = (x: number) => Math.round((x / M) * 100) / 100;
const fmt = (x: number) => `$${(x / M).toFixed(2)}M`;
const apyOf = (c: Contract) => Math.round((c.years * c.salaryPerYear + c.signingBonus) / c.years);

const HELP: { term: string; text: string }[] = [
  { term: "Salary / yr", text: "Paid every season of the deal. Counts fully against that season's cap." },
  { term: "Signing bonus", text: "Paid when he signs, but spread evenly over the years on your cap. If you cut him, what's left of it hits your cap at once." },
  { term: "Guaranteed", text: "The total he gets even if you cut him. It always includes the bonus; anything above that guarantees salary from year 1 on." },
  { term: "No-trade clause", text: "You can't trade him without his OK. Players like it, so it makes your offer a little more attractive." },
  { term: "Cap hit", text: "What a season costs against the cap: that year's salary plus its share of the bonus." },
];

/** Keep the offer valid: bonus ≤ guaranteed ≤ total value, salary at least his minimum. */
function valid(next: Contract, minimum: number): Contract {
  const c = { ...next };
  c.salaryPerYear = Math.max(minimum, c.salaryPerYear);
  const total = c.years * c.salaryPerYear + c.signingBonus;
  c.guaranteed = Math.min(total, Math.max(c.signingBonus, c.guaranteed));
  c.type = c.salaryPerYear === minimum && c.signingBonus === 0 && c.years === 1 ? "MINIMUM" : "STANDARD";
  return c;
}

/**
 * A money box in $M. Ian's UI notes v1: typing a custom amount was bugged, because every keystroke was
 * clamped and re-formatted (clearing the box snapped it to his minimum, "12." lost its dot). Now the box
 * keeps exactly what you type while you type; each number you type updates the offer (and so his % right
 * away), and the box shows the amount the offer really uses when you leave it or press Enter.
 */
function MoneyBox({ value, onChange, min = 0, label }: { value: number; onChange: (v: number) => void; min?: number; label: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => setDraft(null);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
      <button type="button" className="btn small" aria-label={`Lower ${label}`} style={{ minWidth: 34, padding: 0 }} onClick={() => (setDraft(null), onChange(Math.max(min, value - STEP)))}>−</button>
      <input
        aria-label={`${label} ($M)`}
        type="text"
        inputMode="decimal"
        value={draft ?? toM(value).toFixed(2)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const text = e.target.value.replace(/[^0-9.]/g, "");
          setDraft(text);
          const n = parseMoney(text);
          if (n !== null) onChange(Math.max(min, n));
        }}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
        style={{ width: 96, textAlign: "right" }}
      />
      <button type="button" className="btn small" aria-label={`Raise ${label}`} style={{ minWidth: 34, padding: 0 }} onClick={() => (setDraft(null), onChange(value + STEP))}>+</button>
    </span>
  );
}


export function ContractForm({ value, onChange, minimum, ask }: { value: Contract; onChange: (c: Contract) => void; minimum: number; ask?: Contract | null }) {
  const [help, setHelp] = useState(false);
  const set = (patch: Partial<Contract>) => onChange(valid({ ...value, ...patch }, minimum));
  const cell = { padding: "8px 10px", borderBottom: "1px solid var(--row-line)" } as const;
  const his = (x: string) => <td className="dim num" style={{ ...cell, textAlign: "right" }}>{ask ? x : "—"}</td>;
  return (
    <div>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 15 }}>
        <thead>
          <tr className="dim" style={{ fontSize: 12, letterSpacing: 1, textTransform: "uppercase" }}>
            <th style={{ ...cell, textAlign: "left" }}>Term</th>
            <th style={{ ...cell, textAlign: "right" }}>His ask</th>
            <th style={{ ...cell, textAlign: "right" }}>Your offer</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style={cell}>Years</td>
            {his(String(ask?.years ?? ""))}
            <td style={{ ...cell, textAlign: "right" }}>
              <select aria-label="Years" value={value.years} onChange={(e) => set(withYears(value, Number(e.target.value)))}>
                {[1, 2, 3, 4, 5].map((y) => (
                  <option key={y} value={y}>{y} {y === 1 ? "year" : "years"}</option>
                ))}
              </select>
            </td>
          </tr>
          <tr>
            <td style={cell}>Salary / yr</td>
            {his(ask ? fmt(ask.salaryPerYear) : "")}
            <td style={{ ...cell, textAlign: "right" }}><MoneyBox label="salary" value={value.salaryPerYear} min={minimum} onChange={(v) => set({ salaryPerYear: v })} /></td>
          </tr>
          <tr>
            <td style={cell}>Signing bonus</td>
            {his(ask ? fmt(ask.signingBonus) : "")}
            <td style={{ ...cell, textAlign: "right" }}><MoneyBox label="signing bonus" value={value.signingBonus} onChange={(v) => set({ signingBonus: v, guaranteed: Math.max(value.guaranteed, v) })} /></td>
          </tr>
          <tr>
            <td style={cell}>Guaranteed <span className="dim" style={{ fontSize: 13 }}>(incl. bonus)</span></td>
            {his(ask ? fmt(ask.guaranteed) : "")}
            <td style={{ ...cell, textAlign: "right" }}><MoneyBox label="guarantee" value={value.guaranteed} min={value.signingBonus} onChange={(v) => set({ guaranteed: v })} /></td>
          </tr>
          <tr>
            <td style={cell}>No-trade clause</td>
            {his(ask ? (ask.noTradeClause ? "Yes" : "No") : "")}
            <td style={{ ...cell, textAlign: "right" }}>
              <label style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                <input type="checkbox" checked={value.noTradeClause} onChange={(e) => set({ noTradeClause: e.target.checked })} />
                {value.noTradeClause ? "Yes" : "No"}
              </label>
            </td>
          </tr>
          <tr style={{ fontWeight: 700 }}>
            <td style={cell}>Average per year</td>
            {his(ask ? fmt(apyOf(ask)) : "")}
            <td className="num" style={{ ...cell, textAlign: "right", color: "var(--text)" }}>{fmt(apyOf(value))}</td>
          </tr>
        </tbody>
      </table>
      <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
        {ask && (
          <button type="button" className="btn small" onClick={() => onChange(valid({ ...ask, startSeason: value.startSeason }, minimum))}>
            Match his ask
          </button>
        )}
        <button type="button" className="btn small" onClick={() => setHelp((h) => !h)}>{help ? "▾ Hide what these mean" : "▸ What do these mean?"}</button>
      </div>
      {help && (
        <div className="note" style={{ marginTop: 10, fontSize: 14, lineHeight: 1.45 }}>
          {HELP.map((h) => (
            <div key={h.term} style={{ marginBottom: 4 }}><strong>{h.term}:</strong> {h.text}</div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Year by year: salary, bonus share, cap hit, what's guaranteed, and your cap space before and after (playtest 4). */
export function ContractYears({ years, total }: { years: OfferYear[]; total: string }) {
  const cell = { padding: "6px 10px", borderBottom: "1px solid var(--row-line)", textAlign: "right" } as const;
  const space = years.some((y) => y.spaceBefore !== undefined);
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, marginTop: 12 }}>
      <thead>
        <tr className="dim" style={{ fontSize: 12, letterSpacing: 1, textTransform: "uppercase" }}>
          <th style={{ ...cell, textAlign: "left" }}>Season</th>
          <th style={cell}>Salary</th>
          <th style={cell}>Bonus share</th>
          <th style={cell}>Cap hit</th>
          <th style={cell}>Guaranteed</th>
          {space && <th style={cell} title="Your projected cap space that season without him, then with this deal">Your cap space → after</th>}
        </tr>
      </thead>
      <tbody>
        {years.map((y) => (
          <tr key={y.year}>
            <td style={{ ...cell, textAlign: "left" }}>{y.year}</td>
            <td className="num" style={cell}>{y.salary}</td>
            <td className="num" style={cell}>{y.bonus}</td>
            <td className="num" style={{ ...cell, fontWeight: 700 }}>{y.capHit}</td>
            <td className="num" style={cell}>{y.guaranteed}</td>
            {space && (
              <td className="num" style={{ ...cell, whiteSpace: "nowrap" }}>
                <span className="dim">{y.spaceBefore}</span> → <strong style={{ color: y.over ? "var(--bad)" : "var(--good)" }}>{y.spaceAfter}</strong>
              </td>
            )}
          </tr>
        ))}
        <tr className="dim">
          <td style={{ ...cell, textAlign: "left" }}>Total</td>
          <td colSpan={space ? 5 : 4} className="num" style={cell}>{total}</td>
        </tr>
      </tbody>
    </table>
  );
}

/** His answer to the offer (extensions and re-signing): a meter, what each term does, and one-click fixes. */
export function OfferVerdictPanel({ v, onFix }: { v: OfferVerdict; onFix: (patch: Partial<Contract>) => void }) {
  const cell = { padding: "6px 10px", borderBottom: "1px solid var(--row-line)" } as const;
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ flex: 1 }}>
          <Meter pct={Math.min(100, v.pct)} color={v.signs ? "var(--good)" : v.pct >= 95 ? "var(--accent)" : "var(--bad)"} height={12} />
        </div>
        <strong className="num" style={{ fontSize: 20, color: v.signs ? "var(--good)" : "var(--bad)" }}>{v.pct}%</strong>
      </div>
      <div className={v.signs ? "good" : "bad"} style={{ fontWeight: 700, marginTop: 6 }}>{v.headline}</div>
      {v.tips.length > 0 && (
        <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 14, lineHeight: 1.45 }}>
          {v.tips.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      {(v.fixSalary !== null || v.fixGuarantee !== null) && (
        <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
          {v.fixSalary !== null && <button type="button" className="btn small gold" onClick={() => onFix({ salaryPerYear: v.fixSalary! })}>Use {fmt(v.fixSalary)} salary</button>}
          {v.fixGuarantee !== null && <button type="button" className="btn small" onClick={() => onFix({ guaranteed: v.fixGuarantee! })}>Use {fmt(v.fixGuarantee)} guaranteed</button>}
        </div>
      )}
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, marginTop: 12 }}>
        <thead>
          <tr className="dim" style={{ fontSize: 12, letterSpacing: 1, textTransform: "uppercase" }}>
            <th style={{ ...cell, textAlign: "left" }}>How he sees it</th>
            <th style={{ ...cell, textAlign: "right" }}>His ask</th>
            <th style={{ ...cell, textAlign: "right" }}>Yours</th>
            <th style={{ ...cell, textAlign: "right" }}>Effect</th>
          </tr>
        </thead>
        <tbody>
          {v.lines.map((l) => (
            <tr key={l.label} title={l.help}>
              <td style={cell}>{l.label}<div className="dim" style={{ fontSize: 12 }}>{l.help}</div></td>
              <td className="num dim" style={{ ...cell, textAlign: "right" }}>{l.his}</td>
              <td className="num" style={{ ...cell, textAlign: "right" }}>{l.yours}</td>
              <td className="num" style={{ ...cell, textAlign: "right", color: !l.effect ? undefined : l.effect > 0 ? "var(--good)" : "var(--bad)" }}>
                {l.effect === null || l.effect === 0 ? "—" : `${l.effect > 0 ? "+" : "−"}${Math.abs(l.effect).toFixed(1)}%`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
