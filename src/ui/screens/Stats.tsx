// League Leaders and the full stat lists (specs/11-ui.md section 5.11; mockup specs/mockups/Main.dc.html).
// Tabs show leader cards; "Full list" opens one sortable table with season, scope and playoff filters.
import { Monogram } from "../components/Monogram";
import type { ScreenProps } from ".";
import type { LeaderCard, StatsList, StatsRow, StatsTab, StatsView } from "../../worker/views/stats";
import { useState } from "react";
import { useView } from "../client";
import { FilterBar, Loading, Pills } from "../components/Controls";
import { Portrait } from "../components/Cards";
import { A, hrefOf } from "../components/Link";
import { SortableTable, type Column, posSort } from "../components/Table";
import { go, href } from "../router";

const TABS: { value: StatsTab; label: string }[] = [
  { value: "offense", label: "Offense" }, { value: "defense", label: "Defense" }, { value: "blocking", label: "Blocking" },
  { value: "kicking", label: "Kicking" }, { value: "team", label: "Team" },
];

export function Stats({ route }: ScreenProps) {
  const q = route.query;
  const season = q.get("season");
  const params = {
    tab: (q.get("tab") ?? undefined) as StatsTab | undefined,
    list: (q.get("list") ?? undefined) as StatsList | undefined,
    stat: q.get("stat") ?? undefined,
    season: season === "career" ? ("career" as const) : season ? Number(season) : undefined,
    scope: q.get("scope") ?? undefined,
    po: q.get("po") === "1",
    all: q.get("all") === "1",
    pg: q.get("pg") === "1",
  };
  const { data: v, error } = useView("stats", params);
  if (!v) return <Loading error={error} />;
  const nav = (p: Record<string, string | undefined>) =>
    go(href("/stats", { tab: v.tab, list: v.list ?? undefined, season: v.seasonValue, scope: v.scope, po: v.po ? "1" : undefined, all: v.all ? "1" : undefined, pg: v.pg ? "1" : undefined, ...p }));
  const isTeam = v.list === "team" || v.list === "teamDef";
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">{v.list ? <a className="lnk gold" href={href("/stats", { tab: v.tab, season: v.seasonValue, scope: v.scope })}>League Leaders</a> : "League Leaders"}{v.list && !isTeam ? " · Player stats" : isTeam ? " · Team stats" : ""}</div>
          <h1 className="page-title" style={{ fontSize: 52 }}>{v.heading}</h1>
        </div>
        <FilterBar
          filters={[
            { key: "season", label: "Season", value: v.seasonValue, options: v.seasons },
            { key: "scope", label: "Filter", value: v.scope, options: v.scopes },
            { key: "po", label: "Games", value: v.po ? "1" : "", options: [{ value: "", label: "Regular season" }, { value: "1", label: "Playoffs" }] },
          ]}
          onChange={(k, val) => nav({ [k]: val || undefined, stat: undefined })}
        >
          {v.list && !isTeam && (
            <div className="seg" role="group" aria-label="Totals or per game">
              <button className={v.pg ? "" : "on"} onClick={() => nav({ pg: undefined })}>Totals</button>
              <button className={v.pg ? "on" : ""} onClick={() => nav({ pg: "1" })}>Per game</button>
            </div>
          )}
        </FilterBar>
      </div>
      {/* Madden-style category bar: Leaders, then every stat category. */}
      <div className="stat-cats" style={{ marginBottom: v.list ? 18 : 10 }}>
        <Pills label="Stat category" value={v.list ?? ""} options={v.categories} onChange={(c) => nav({ list: c || undefined, tab: c ? v.tab : "offense", all: undefined, stat: undefined })} />
      </div>
      {!v.list && (
        <div style={{ marginBottom: 24 }}>
          <Pills label="Leader group" value={v.tab === "team" ? "offense" : v.tab} options={TABS.filter((t) => t.value !== "team")} onChange={(t) => nav({ tab: t, list: undefined, all: undefined })} />
        </div>
      )}
      {v.table ? <Table v={v} onAll={() => nav({ all: v.all ? undefined : "1" })} /> : (
        <div className="grid-cards">
          {v.cards.map((c) => (
            <Card key={c.key} c={c} full={href("/stats", { tab: v.tab, list: c.full, season: v.seasonValue, scope: v.scope, po: v.po ? "1" : undefined })} />
          ))}
        </div>
      )}
    </main>
  );
}

function Card({ c, full }: { c: LeaderCard; full: string }) {
  const l = c.leader;
  return (
    <section className="panel flush">
      <div className="panel-head">
        <h2>{c.title}</h2>
        <a className="lnk gold" href={full} style={{ fontSize: 14, fontWeight: 600 }}>Full list</a>
      </div>
      {l ? (
        <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "18px 20px", background: `linear-gradient(90deg, ${l.color}33, transparent)` }}>
          <a href={hrefOf(l.link)} style={{ width: 72, height: 90, borderRadius: 10, background: l.color, overflow: "hidden", flexShrink: 0, display: "block" }}>
            <Portrait face={l.face} style={{ width: 72, height: 90 }} />
          </a>
          <div style={{ flex: 1, minWidth: 0 }}>
            {/* Bug hunt 3: one line, cut with an ellipsis (a long team name took 4 lines and squeezed the name). */}
            <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase", color: "var(--text-soft)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              <A link={l.team} /> · {l.pos}
            </div>
            <a href={hrefOf(l.link)} style={{ display: "block", fontFamily: "var(--cond)", fontWeight: 700, fontSize: 24, lineHeight: 1.1, color: "var(--text)", textDecoration: "none" }}>{l.link.label}</a>
            <div style={{ fontSize: 13, color: "var(--text-soft)", marginTop: 2 }}>{l.sub}</div>
          </div>
          <div style={{ textAlign: "right", flexShrink: 0 }}>
            <div style={{ fontFamily: "var(--cond)", fontWeight: 800, fontSize: 40, lineHeight: 1, color: "var(--accent)" }}>{l.value}</div>
            <div style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 1, color: "var(--text-dim)" }}>{c.unit}</div>
          </div>
        </div>
      ) : (
        <div className="mute" style={{ padding: 20 }}>No qualified players yet.</div>
      )}
      <ol className="list" style={{ padding: "6px 20px 14px" }}>
        {c.rest.map((r) => (
          <li key={r.key} style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 0", borderTop: "1px solid var(--row-line)", fontSize: 16 }}>
            <span style={{ width: 20, color: "var(--text-mute)", fontWeight: 600 }}>{r.rank}</span>
            <span style={{ flex: 1 }}>
              <A link={r.link} /> <span className="mute" style={{ fontSize: 14 }}><A link={r.team} /></span>
            </span>
            <span style={{ fontWeight: 600, color: "var(--text)" }}>{r.value}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Table({ v, onAll }: { v: StatsView; onAll: () => void }) {
  const t = v.table!;
  const isTeam = v.list === "team" || v.list === "teamDef";
  const [picked, setPicked] = useState<string | null>(null);
  const [order, setOrder] = useState<StatsRow[]>(t.rows);
  const [sortCol, setSortCol] = useState(t.sortKey);
  const spot = (picked && t.rows.find((r) => r.key === picked)) || order[0] || null;
  const cols: Column<StatsRow>[] = [
    { key: "name", label: isTeam ? "Team" : "Player", render: (r) => <A link={r.link} />, sort: (r) => r.link.label, descFirst: false },
    ...(isTeam ? [] : [
      { key: "team", label: "Team", render: (r: StatsRow) => <A link={r.team} />, sort: (r: StatsRow) => r.team?.label ?? "", descFirst: false },
      { key: "pos", label: "Pos", render: (r: StatsRow) => r.pos, sort: (r: StatsRow) => posSort(r.pos), descFirst: false },
    ]),
    ...t.cols.map((c, i): Column<StatsRow> => ({ key: c.key, label: c.label, render: (r) => r.text[i], sort: (r) => r.values[i]!, align: "r", descFirst: !c.asc })),
  ];
  const head = t.cols.find((c) => c.key === t.sortKey);
  const shownCol = t.cols.findIndex((c) => c.key === sortCol);
  return (
    <>
      {(t.qualifierNote || v.all) && (
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 12 }}>
          <span className="dim">{t.qualifierNote ?? "Showing every player."}</span>
          {!isTeam && <button className="btn" onClick={onAll}>{v.all ? "Qualified only" : "Show all"}</button>}
        </div>
      )}
      <div className="stat-split">
        {spot && <Spotlight r={spot} col={t.cols[shownCol >= 0 ? shownCol : 0]!.label} value={spot.text[shownCol >= 0 ? shownCol : 0] ?? ""} rank={order.indexOf(spot) + 1} isTeam={isTeam} />}
        <div className="panel flush" style={{ minWidth: 0 }}>
          <SortableTable
            key={`${v.list}-${t.sortKey}-${v.pg}`}
            columns={cols}
            rows={t.rows}
            rowKey={(r) => r.key}
            defaultSort={{ col: t.sortKey, dir: head?.asc ? "asc" : "desc" }}
            onSortChange={(st) => { setSortCol(st.col); setPicked(null); }}
            onSorted={setOrder}
            mine={(r) => r.mine}
            rank
            selected={spot?.key ?? null}
            onRow={(r) => setPicked(r.key)}
            empty={isTeam ? "No games played yet." : "No players match these filters yet."}
          />
        </div>
      </div>
    </>
  );
}

/** The card beside the list: the selected row (the leader until you click another), Madden-style. */
function Spotlight({ r, col, value, rank, isTeam }: { r: StatsRow; col: string; value: string; rank: number; isTeam: boolean }) {
  return (
    <aside className="panel flush stat-spot" style={{ background: `linear-gradient(180deg, ${r.color ?? "var(--team)"}44, var(--panel) 60%)` }}>
      <div style={{ display: "flex", gap: 14, alignItems: "flex-end", padding: "18px 18px 0" }}>
        {isTeam && <Monogram abbrev={r.key} teamId={r.key} size={84} />}
        {!isTeam && (
          <a href={hrefOf(r.link)} style={{ width: 96, height: 118, borderRadius: 10, background: r.color, overflow: "hidden", flexShrink: 0, display: "block" }}>
            <Portrait face={r.face ?? null} style={{ width: 96, height: 118 }} />
          </a>
        )}
        <div style={{ minWidth: 0, paddingBottom: 6 }}>
          <div className="eyebrow" style={{ marginBottom: 2 }}>{rank > 0 ? `#${rank}` : ""}{!isTeam && r.team ? <> · <A link={r.team} /> · {r.pos}</> : null}</div>
          <a href={hrefOf(r.link)} style={{ display: "block", fontFamily: "var(--cond)", fontWeight: 700, fontSize: 26, lineHeight: 1.05, color: "var(--text)", textDecoration: "none" }}>{r.link.label}</a>
          {!isTeam && r.ovr !== undefined && <div className="dim" style={{ fontSize: 13 }}>{r.ovr} OVR · Age {r.age}</div>}
        </div>
      </div>
      <div style={{ padding: "14px 18px 18px" }}>
        <div style={{ fontFamily: "var(--cond)", fontWeight: 800, fontSize: 54, lineHeight: 1, color: "var(--accent)" }}>{value}</div>
        <div style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 1, color: "var(--text-dim)" }}>{col}</div>
        <a className="btn" href={hrefOf(r.link)} style={{ marginTop: 14, display: "inline-flex" }}>{isTeam ? "Open team" : "Open player card"}</a>
      </div>
    </aside>
  );
}
