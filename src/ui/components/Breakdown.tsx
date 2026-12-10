// The game breakdown (playtest 3; spec 11 section 5.7b): why the game was won, unit grades side by
// side, stars and the players who struggled. Used on the box score and the sim screen.
import type { BreakdownView } from "../../worker/views/breakdown";
import { A } from "./Link";

export function gradeColor(grade: string): string {
  const g = grade[0];
  return g === "A" ? "var(--good)" : g === "B" ? "var(--grade-b, #9bd77a)" : g === "C" ? "var(--text-soft)" : g === "D" ? "#E87A2E" : "var(--bad)";
}

export function Grade({ grade, size = 18 }: { grade: string; size?: number }) {
  return <strong style={{ fontFamily: "var(--cond)", fontSize: size, color: gradeColor(grade), minWidth: size * 1.4, display: "inline-block" }}>{grade}</strong>;
}

export function BreakdownPanel({ b, compact = false }: { b: BreakdownView; compact?: boolean }) {
  return (
    <section className="panel" data-testid="breakdown">
      <div className="eyebrow">Breakdown</div>
      <h2 style={{ margin: "4px 0 10px" }}>{b.title}</h2>
      <ul style={{ margin: "0 0 14px", paddingLeft: 18 }}>
        {b.reasons.map((r) => (
          <li key={r.key} style={{ margin: "4px 0", color: r.good ? "var(--text)" : "var(--text-soft)" }}>
            <span className={r.good ? "good" : "bad"} style={{ fontWeight: 700, marginRight: 6 }}>{r.good ? "+" : "–"}</span>
            {r.text}
          </li>
        ))}
      </ul>
      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Unit grades</th>
              <th className="r"><A link={b.focus} /></th>
              <th className="r"><A link={b.other} /></th>
            </tr>
          </thead>
          <tbody>
            {b.units.map((u) => (
              <tr key={u.label}>
                <td>
                  {u.label}
                  {!compact && <div className="dim" style={{ fontSize: 12 }}>{u.focus.line}</div>}
                </td>
                <td className="r"><Grade grade={u.focus.grade} /></td>
                <td className="r"><Grade grade={u.other.grade} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: compact ? "1fr" : "repeat(auto-fit, minmax(min(260px, 100%), 1fr))", gap: 14, marginTop: 14 }}>
        <div>
          <div className="eyebrow">Stars of the game</div>
          {b.stars.map((s) => (
            <div key={s.key} style={{ padding: "4px 0", fontSize: 14 }}>
              <A link={s.link} /> <span className="mute"><A link={s.team} /></span> <span className="dim">· {s.line}</span>
            </div>
          ))}
        </div>
        {b.struggles.length > 0 && (
          <div>
            <div className="eyebrow">Struggled ({b.focus.label})</div>
            {b.struggles.map((s) => (
              <div key={s.key} style={{ padding: "4px 0", fontSize: 14 }}>
                <A link={s.link} /> <span className="bad">· {s.line}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
