// League Leaders and the full stat lists (specs/11-ui.md section 5.11; mockup specs/mockups/Main.dc.html).
// Tabs show leader cards; "Full list" opens one sortable table with season, scope and playoff filters.
import type { ScreenProps } from ".";
import type { LeaderCard, StatsList, StatsRow, StatsTab, StatsView } from "../../worker/views/stats";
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
  };
  const { data: v, error } = useView("stats", params);
  if (!v) return <Loading error={error} />;
  const nav = (p: Record<string, string | undefined>) =>
    go(href("/stats", { tab: v.tab, list: v.list ?? undefined, season: v.seasonValue, scope: v.scope, po: v.po ? "1" : undefined, all: v.all ? "1" : undefined, ...p }));
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">{v.list ? <a className="lnk gold" href={href("/stats", { tab: v.tab, season: v.seasonValue, scope: v.scope })}>League Leaders</a> : "League Leaders"}</div>
          <h1 className="page-title" style={{ fontSize: 52 }}>{v.heading}</h1>
        </div>
        <FilterBar
          filters={[
            { key: "season", label: "Season", value: v.seasonValue, options: v.seasons },
            { key: "scope", label: "Filter", value: v.scope, options: v.scopes },
            { key: "po", label: "Games", value: v.po ? "1" : "", options: [{ value: "", label: "Regular season" }, { value: "1", label: "Playoffs" }] },
          ]}
          onChange={(k, val) => nav({ [k]: val || undefined, stat: undefined })}
        />
      </div>
      <div style={{ marginBottom: 28 }}>
        <Pills label="Stat group" value={v.list && v.tab !== "team" ? ("" as StatsTab) : v.tab} options={TABS} onChange={(t) => nav({ tab: t, list: undefined, all: undefined })} />
      </div>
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
        <div style={{ display: "flex", alignItems: "center", gap: 18, padding: 20, background: `linear-gradient(90deg, ${l.color}33, transparent)` }}>
          <a href={hrefOf(l.link)} style={{ width: 84, height: 104, borderRadius: 10, background: l.color, overflow: "hidden", flexShrink: 0, display: "block" }}>
            <Portrait face={l.face} style={{ width: 84, height: 104 }} />
          </a>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase", color: "var(--text-soft)" }}>
              <A link={l.team} /> · {l.pos}
            </div>
            <a href={hrefOf(l.link)} style={{ display: "block", fontFamily: "var(--cond)", fontWeight: 700, fontSize: 28, lineHeight: 1.1, color: "var(--text)", textDecoration: "none" }}>{l.link.label}</a>
            <div style={{ fontSize: 14, color: "var(--text-soft)" }}>{l.sub}</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontFamily: "var(--cond)", fontWeight: 800, fontSize: 48, lineHeight: 1, color: "var(--accent)" }}>{l.value}</div>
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
  const isTeam = v.tab === "team" || v.list === "team";
  const cols: Column<StatsRow>[] = [
    { key: "name", label: isTeam ? "Team" : "Player", render: (r) => <A link={r.link} />, sort: (r) => r.link.label, descFirst: false },
    ...(isTeam ? [] : [
      { key: "team", label: "Team", render: (r: StatsRow) => <A link={r.team} />, sort: (r: StatsRow) => r.team?.label ?? "", descFirst: false },
      { key: "pos", label: "Pos", render: (r: StatsRow) => r.pos, sort: (r: StatsRow) => posSort(r.pos), descFirst: false },
    ]),
    ...t.cols.map((c, i): Column<StatsRow> => ({ key: c.key, label: c.label, render: (r) => r.text[i], sort: (r) => r.values[i]!, align: "r", descFirst: !c.asc })),
  ];
  const head = t.cols.find((c) => c.key === t.sortKey);
  return (
    <>
      {(t.qualifierNote || v.all) && (
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 12 }}>
          <span className="dim">{t.qualifierNote ?? "Showing every player."}</span>
          {!isTeam && <button className="btn" onClick={onAll}>{v.all ? "Qualified only" : "Show all"}</button>}
        </div>
      )}
      <div className="panel flush">
        <SortableTable
          key={`${v.list}-${t.sortKey}`}
          columns={cols}
          rows={t.rows}
          rowKey={(r) => r.key}
          defaultSort={{ col: t.sortKey, dir: head?.asc ? "asc" : "desc" }}
          mine={(r) => r.mine}
          onRow={(r) => go(hrefOf(r.link))}
          empty="No players match these filters yet."
        />
      </div>
    </>
  );
}
