// The full box score (Ian, 2026-12-17): every player who played, section by section, the two teams
// side by side on a wide screen and one after the other on a phone.
import type { BoxSide } from "../../worker/views/game";
import type { FullBoxSection, FullBoxTeam } from "../../worker/views/fullBox";
import { A } from "./Link";

function SectionTable({ s, side }: { s: FullBoxSection; side: BoxSide }) {
  return (
    <section className="panel flush full-box" style={{ borderTop: `3px solid ${side.colors[0]}` }}>
      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>
                {s.title} <span className="mute">· <A link={{ ...side.link, label: side.abbrev }} /></span>
              </th>
              {s.cols.map((c) => (
                <th key={c} className="r">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {s.rows.map((r) => (
              <tr key={r.key}>
                <td style={{ whiteSpace: "nowrap" }}>
                  <A link={r.link} /> <span className="dim">{r.pos}</span>
                </td>
                {r.cells.map((c, i) => (
                  <td key={i} className="r">
                    {c}
                  </td>
                ))}
              </tr>
            ))}
            {s.total && (
              <tr className="total-row">
                <td>
                  <strong>Team</strong>
                </td>
                {s.total.map((c, i) => (
                  <td key={i} className="r">
                    <strong>{c}</strong>
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Empty({ title, side }: { title: string; side: BoxSide }) {
  return (
    <section className="panel full-box" style={{ borderTop: `3px solid ${side.colors[0]}`, padding: "12px 16px" }}>
      <span style={{ fontWeight: 600 }}>{title}</span> <span className="mute">· {side.abbrev}</span>
      <div className="dim" style={{ marginTop: 4, fontSize: 14 }}>None</div>
    </section>
  );
}

export function FullBoxScore({ full, away, home }: { full: { away: FullBoxTeam; home: FullBoxTeam }; away: BoxSide; home: BoxSide }) {
  // Sections in the order the view gives them, so both teams line up even when one has no punts.
  const keys: { key: string; title: string }[] = [];
  for (const t of [full.away, full.home]) for (const s of t.sections) if (!keys.some((k) => k.key === s.key)) keys.push({ key: s.key, title: s.title });
  const order = ["passing", "rushing", "receiving", "fumbles", "defense", "blocking", "kicking", "punting", "kickReturns", "puntReturns", "snaps"];
  keys.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  return (
    <>
      <div className="dim" style={{ fontSize: 14 }}>
        Every player who played: {full.away.abbrev} {full.away.played}, {full.home.abbrev} {full.home.played}.
      </div>
      {keys.map((k) => (
        <div key={k.key} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(440px, 100%), 1fr))", gap: 20 }}>
          {([[full.away, away], [full.home, home]] as const).map(([t, side]) => {
            const s = t.sections.find((x) => x.key === k.key);
            return s ? <SectionTable key={t.abbrev} s={s} side={side} /> : <Empty key={t.abbrev} title={k.title} side={side} />;
          })}
        </div>
      ))}
    </>
  );
}
