// The Roster (specs/11-ui.md section 5.3): one sortable table, position chips, a team dropdown and
// past seasons. Click a row for the Player Card.
import { useState } from "react";
import type { ScreenProps } from ".";
import type { RosterChip, RosterRow } from "../../worker/views/roster";
import { useView } from "../client";
import { DevBadge } from "../components/Badges";
import { FilterBar, Loading, Pills } from "../components/Controls";
import { A, hrefOf } from "../components/Link";
import { SortableTable, type Column } from "../components/Table";
import { go, href } from "../router";

const CHIPS: RosterChip[] = ["All", "QB", "RB", "WR", "TE", "OL", "DL", "LB", "DB", "K/P"];
const MOOD_COLOR: Record<string, string> = { Thrilled: "var(--good)", Happy: "var(--good)", Content: "var(--text-soft)", Unhappy: "var(--accent)", Furious: "var(--bad)" };

export function Roster({ route }: ScreenProps) {
  const team = route.parts[1];
  const year = route.query.get("season");
  const { data: v, error } = useView("roster", { team, year: year ? Number(year) : undefined });
  const [chip, setChip] = useState<RosterChip>("All");
  if (!v) return <Loading error={error} />;
  const tid = v.team.kind === "team" ? v.team.id : "";
  const rows = v.rows.filter((r) => chip === "All" || r.chip === chip);
  const cols: Column<RosterRow>[] = [
    { key: "pos", label: "Pos", render: (r) => r.pos, sort: (r) => r.posRank, descFirst: false },
    {
      key: "name", label: "Name", sort: (r) => r.link.label, descFirst: false,
      render: (r) => (
        <>
          <A link={r.link} />
          {r.practiceSquad && <span className="chip" style={{ marginLeft: 8 }}>PS</span>}
          {r.upgrade && <span className="chip" style={{ marginLeft: 8, color: "var(--accent)" }}>Upgrade</span>}
        </>
      ),
    },
    { key: "age", label: "Age", render: (r) => r.age, sort: (r) => r.age, align: "r", descFirst: false },
    { key: "ovr", label: v.current ? "OVR" : "OVR now", render: (r) => (
        <>
          {r.trend && <span title={r.trend === "UP" ? "Pro Scout: trending up at his next dev update" : "Pro Scout: trending down at his next dev update"} style={{ color: r.trend === "UP" ? "var(--good)" : "var(--bad)", marginRight: 4, fontSize: 12 }}>{r.trend === "UP" ? "▲" : "▼"}</span>}
          <strong>{r.ovr}</strong>
        </>
      ), sort: (r) => r.ovr, align: "r" },
    { key: "arch", label: "Archetype", render: (r) => r.arch, sort: (r) => r.arch, descFirst: false },
    { key: "dev", label: "Dev", render: (r) => <DevBadge dev={r.dev} />, sort: (r) => ["UNKNOWN", "BRONZE", "SILVER", "GOLD", "DIAMOND"].indexOf(r.dev) },
    { key: "stat", label: "Key stat", render: (r) => r.stat, sort: (r) => r.statValue, align: "r" },
  ];
  if (v.current) {
    cols.push(
      { key: "apy", label: "$ / yr", render: (r) => r.apy, sort: (r) => r.apyValue, align: "r" },
      { key: "yrs", label: "Yrs", render: (r) => r.yearsLeft ?? "—", sort: (r) => r.yearsLeft ?? 0, align: "r" },
      {
        key: "mood", label: "Mood", sort: (r) => r.mood?.score ?? 0,
        render: (r) => (r.mood ? <span style={{ color: MOOD_COLOR[r.mood.label] }} title={`${r.mood.label} (${r.mood.score})`}>● {r.mood.label}</span> : "—"),
      },
      { key: "inj", label: "Injury", render: (r) => (r.injury ? <span className="bad">{r.injury}</span> : ""), sort: (r) => (r.injury ? 1 : 0) },
    );
  }
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">
            <A link={v.team} gold /> · Roster · {v.season.label} ·{" "}
            <a className="lnk gold" href={href(`/history/team/${tid}`)}>
              Team history
            </a>
          </div>
          <h1 className="page-title">{v.team.label}</h1>
          <div className="dim" style={{ marginTop: 6 }}>{v.summary}</div>
        </div>
        <FilterBar
          filters={[
            { key: "team", label: "Team", value: tid, options: v.teams },
            { key: "season", label: "Season", value: v.season.label, options: v.seasons.map((s) => ({ value: String(s.value), label: s.label })) },
          ]}
          onChange={(k, val) => go(k === "team" ? href(`/roster/${val}`, { season: year }) : href(`/roster/${tid}`, { season: val }))}
        >
          <a className="btn" href={href("/depth", { team: tid })}>
            Depth chart
          </a>
        </FilterBar>
      </div>
      <div style={{ marginBottom: 16 }}>
        <Pills label="Position" value={chip} options={CHIPS.map((c) => ({ value: c, label: c }))} onChange={setChip} />
      </div>
      <div className="panel flush">
        <SortableTable columns={cols} rows={rows} rowKey={(r) => r.key} defaultSort={{ col: "pos", dir: "asc" }} onRow={(r) => go(hrefOf(r.link))} />
      </div>
    </main>
  );
}
