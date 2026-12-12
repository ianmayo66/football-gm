// Standings (specs/11-ui.md section 5.10): division, conference (with the playoff line), league,
// and the playoff bracket once the playoffs start. Clinch marks: x playoffs, y division, z top seed,
// e eliminated.
import { Monogram } from "../components/Monogram";
import { PlayoffBracket } from "../components/PlayoffBracket";
import { Fragment } from "react";
import type { ScreenProps } from ".";
import type { StandingsMode, StandingsRow, StandingsTable } from "../../worker/views/season";
import { useView } from "../client";
import { FilterBar, Loading, Pills } from "../components/Controls";
import { A } from "../components/Link";
import { go, href } from "../router";

const CLINCH_TITLE = { x: "Clinched a playoff spot", y: "Clinched the division", z: "Clinched the top seed", e: "Eliminated" };

export function Standings({ route }: ScreenProps) {
  const season = route.query.get("season");
  const mode = (route.query.get("mode") ?? undefined) as StandingsMode | undefined;
  const { data: v, error } = useView("standings", { season: season ? Number(season) : undefined, mode });
  if (!v) return <Loading error={error} />;
  const nav = (p: { season?: string | number; mode?: string }) => go(href("/standings", { season: p.season ?? season, mode: p.mode ?? v.mode }));
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">
            <A link={v.season} gold /> · Standings
          </div>
          <h1 className="page-title">{v.modes.find((m) => m.value === v.mode)?.label}</h1>
        </div>
        <FilterBar filters={[{ key: "season", label: "Season", value: String(v.season.kind === "season" ? v.season.season : ""), options: v.seasons.map((s) => ({ value: String(s.value), label: s.label })) }]} onChange={(_, val) => nav({ season: val })} />
      </div>
      <div style={{ marginBottom: 20 }}>
        <Pills label="View" value={v.mode} options={v.modes} onChange={(m) => nav({ mode: m })} />
      </div>
      {v.bracket ? (
        <PlayoffBracket stage={v.bracket.stage} />
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: v.mode === "division" ? "repeat(auto-fit, minmax(min(560px, 100%), 1fr))" : "1fr", gap: 20 }}>
          {v.tables.map((t) => (
            <Table key={t.key} t={t} partial={v.partial} compact={v.mode === "division"} />
          ))}
        </div>
      )}
      <p className="mute" style={{ marginTop: 16, fontSize: 14 }}>
        x clinched playoffs · y clinched division · z clinched top seed · e eliminated
        {v.partial ? " · Past seasons keep the final record and finish only." : ""}
      </p>
    </main>
  );
}

function Table({ t, partial, compact }: { t: StandingsTable; partial: boolean; compact: boolean }) {
  const full = !compact && !partial;
  const head = ["", "Team", "W", "L", "T", "Pct", "PF", "PA", "Diff", ...(full ? ["Home", "Away", "Div", "Conf", "Strk", "Last 5"] : partial ? ["Finish"] : ["Strk"])];
  const cells = (r: StandingsRow) => [
    r.w, r.l, r.t, r.pct, r.pf, r.pa,
    <span key="d" style={{ color: r.diff > 0 ? "var(--good)" : r.diff < 0 ? "var(--bad)" : undefined }}>{r.diff > 0 ? `+${r.diff}` : r.diff}</span>,
    ...(full ? [r.home, r.away, r.div, r.conf, r.streak, r.last5] : partial ? [r.last5] : [r.streak]),
  ];
  return (
    <section className="panel flush">
      <div className="panel-head"><h2>{t.title}</h2></div>
      <div className="table-wrap">
        {/* Fixed column widths in the compact tables, so the numbers line up from one division card to the next. */}
        <table className="tbl" style={full ? undefined : { tableLayout: "fixed", minWidth: 540 }}>
          {!full && (
            <colgroup>
              <col style={{ width: 40 }} />
              <col />
              {head.slice(2).map((h, i) => <col key={i} style={{ width: h === "Pct" || h === "Diff" || h === "Finish" ? 62 : h === "Strk" ? 58 : h === "PF" || h === "PA" ? 50 : 38 }} />)}
            </colgroup>
          )}
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={i} className={i >= 2 ? "r" : ""}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {t.rows.map((r, i) => (
              <Fragment key={r.key}>
                <tr className={r.mine ? "mine" : ""}>
                  <td className="mute">{r.rank}</td>
                  <td style={full ? undefined : { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    <Monogram abbrev={r.key} teamId={r.key} size={24} inline />
                    <A link={r.team} />
                    {r.clinch && <span className="dim" title={CLINCH_TITLE[r.clinch]} style={{ marginLeft: 6, fontSize: 13 }}>{r.clinch}</span>}
                  </td>
                  {cells(r).map((c, j) => (
                    <td key={j} className="r">{c}</td>
                  ))}
                </tr>
                {t.lineAfter === i + 1 && (
                  <tr aria-hidden="true">
                    <td colSpan={head.length} style={{ padding: 0, borderTop: "2px dashed var(--accent)" }} />
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

