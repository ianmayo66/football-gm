// The Roster (specs/11-ui.md section 5.3): one sortable table, position chips, a team dropdown and
// past seasons. Click a row for the Player Card.
import { useState, type CSSProperties, type ReactNode } from "react";
import type { ScreenProps } from ".";
import type { OffseasonCompare, PracticeSquadView, PsRow, RosterChip, RosterRow } from "../../worker/views/roster";
import { act, useView } from "../client";
import { run } from "../actions";
import { DevBadge, FitBadge } from "../components/Badges";
import { FilterBar, Loading, Pills } from "../components/Controls";
import { A, hrefOf } from "../components/Link";
import { SortableTable, type Column } from "../components/Table";
import { go, href } from "../router";
import { InjuredReserve, ReleaseList } from "../components/RosterMoves";
import { BeforeAfter } from "../components/BeforeAfter";

// One chip per position, never a group (Ian's UI notes v1). Same list as ROSTER_CHIPS in the worker view.
const CHIPS: readonly RosterChip[] = ["All", "QB", "HB", "FB", "WR", "TE", "LT", "LG", "C", "RG", "RT", "LE", "RE", "DT", "MIKE", "WILL", "SAM", "CB", "FS", "SS", "K", "P"];
const MOOD_COLOR: Record<string, string> = { Thrilled: "var(--good)", Happy: "var(--good)", Content: "var(--text-soft)", Unhappy: "var(--accent)", Furious: "var(--bad)" };

export function Roster({ route }: ScreenProps) {
  const team = route.parts[1];
  const year = route.query.get("season");
  const scope = route.query.get("scope") ?? undefined;
  // Playtest 5 (Blake): a Release tab to release several players at once.
  const tab = route.query.get("tab") === "release" ? "release" : "roster";
  const { data: v, error } = useView("roster", { team, year: year ? Number(year) : undefined, scope });
  const [chip, setChip] = useState<RosterChip>("All");
  const [shown, setShown] = useState(150);
  if (!v) return <Loading error={error} />;
  const wide = v.scope !== "team";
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
          {r.upgrade && <span className="chip" style={{ marginLeft: 8, color: "var(--accent)" }}>Upgrade ready</span>}
        </>
      ),
    },
    ...(wide ? [{ key: "team", label: "Team", render: (r: RosterRow) => (r.team ? <A link={r.team} /> : "—"), sort: (r: RosterRow) => r.team?.label ?? "", descFirst: false }] : []),
    { key: "age", label: "Age", render: (r) => r.age, sort: (r) => r.age, align: "r", descFirst: false },
    { key: "ovr", label: v.current ? "OVR" : "OVR now", render: (r) => (
        <>
          {r.trend && <span title={r.trend === "UP" ? "Pro Scout: trending up at his next dev update" : "Pro Scout: trending down at his next dev update"} style={{ color: r.trend === "UP" ? "var(--good)" : "var(--bad)", marginRight: 4, fontSize: 12 }}>{r.trend === "UP" ? "▲" : "▼"}</span>}
          <strong>{r.ovr}</strong>
        </>
      ), sort: (r) => r.ovr, align: "r" },
    { key: "arch", label: "Archetype", render: (r) => <>{r.arch} <FitBadge fit={r.fit} /></>, sort: (r) => r.arch, descFirst: false },
    { key: "dev", label: "Dev", render: (r) => <DevBadge dev={r.dev} />, sort: (r) => ["UNKNOWN", "BRONZE", "SILVER", "GOLD", "DIAMOND"].indexOf(r.dev) },
    { key: "stat", label: "Key stat", render: (r) => r.stat, sort: (r) => r.statValue, align: "r" },
  ];
  if (v.current) {
    cols.push(
      { key: "apy", label: "$ / yr", render: (r) => r.apy, sort: (r) => r.apyValue, align: "r" },
      { key: "yrs", label: "Yrs", render: (r) => r.yearsLeft ?? "—", sort: (r) => r.yearsLeft ?? 0, align: "r" },
      ...(wide ? [] : [{
        key: "mood", label: "Mood", sort: (r: RosterRow) => r.mood?.score ?? 0,
        render: (r: RosterRow) => (r.mood ? <span style={{ color: MOOD_COLOR[r.mood.label] }} title={`${r.mood.label} (${r.mood.score})`}>● {r.mood.label}</span> : "—"),
      } as Column<RosterRow>]),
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
          <h1 className="page-title">{wide ? v.scopes.find((x) => x.value === v.scope)?.label ?? "Players" : v.team.label}</h1>
          <div className="dim" style={{ marginTop: 6 }}>{v.summary}</div>
        </div>
        <FilterBar
          filters={[
            { key: "scope", label: "Scope", value: v.scope, options: v.scopes },
            ...(wide ? [] : [{ key: "team", label: "Team", value: tid, options: v.teams }]),
            { key: "season", label: "Season", value: v.season.label, options: v.seasons.map((s) => ({ value: String(s.value), label: s.label })) },
          ]}
          onChange={(k, val) => go(
            k === "team" ? href(`/roster/${val}`, { season: year })
              : k === "scope" ? href(`/roster/${tid}`, { season: year, scope: val === "team" ? undefined : val })
              : href(`/roster/${tid}`, { season: val, scope }),
          )}
        >
          <a className="btn" href={href("/depth", { team: tid })}>
            Depth chart
          </a>
        </FilterBar>
      </div>
      {v.release && (
        <div style={{ marginBottom: 14 }}>
          <Pills label="Roster tabs" value={tab} options={[{ value: "roster", label: "Roster" }, { value: "release", label: v.release.suggested.length ? `Release players (${v.release.suggested.length} over)` : "Release players" }]}
            onChange={(t) => go(href(`/roster/${tid}`, { tab: t === "release" ? "release" : undefined }))} />
        </div>
      )}
      {tab === "release" && v.release ? (
        <ReleaseList release={v.release} />
      ) : (
        <>
          {v.offseason && <OffseasonSlider o={v.offseason} color={v.colors[0]} />}
          <div style={{ marginBottom: 16 }}>
            <Pills label="Position" value={chip} options={CHIPS.map((c) => ({ value: c, label: c }))} onChange={setChip} />
          </div>
          <div className="panel flush">
            <SortableTable columns={cols} rows={rows} rowKey={(r) => r.key} defaultSort={wide ? { col: "ovr", dir: "desc" } : { col: "pos", dir: "asc" }} onRow={(r) => go(hrefOf(r.link))} limit={wide ? shown : undefined} />
          </div>
          {v.current && !wide && <InjuredReserve rows={v.ir} isUser={v.isUser} />}
          {v.ps && <PracticeSquad ps={v.ps} isUser={v.isUser} />}
        </>
      )}
      {wide && rows.length > shown && (
        <div style={{ textAlign: "center", marginTop: 14 }}>
          <button className="btn" onClick={() => setShown(shown + 150)}>Show {Math.min(150, rows.length - shown)} more of {rows.length}</button>
        </div>
      )}
    </main>
  );
}

/**
 * The practice squad under NFL rules (Ian, 2026-12-01; spec 07 section 11a): 12 players, at most 6
 * veterans, 4 protected a week, 3 game-day elevations a season. On the user's team: promote, protect,
 * release, and sign free agents. On another team in season: sign an unprotected player to your 53.
 */
function PracticeSquad({ ps, isUser }: { ps: PracticeSquadView; isUser: boolean }) {
  const [adding, setAdding] = useState(false);
  const fail = (why: string | null) => {
    if (why) throw new Error(why);
  };
  const line = (r: PsRow, buttons: ReactNode) => (
    <div key={r.id} className="ps-row">
      <span className="ps-pos">{r.pos}</span>
      <span className="ps-name">
        <A link={r.link} />
        {r.veteran && <span className="chip" style={{ marginLeft: 8 }} title="Veteran: more than 2 accrued seasons">Vet</span>}
        {r.fit && r.fit !== "NEUTRAL" && <span style={{ marginLeft: 8 }}><FitBadge fit={r.fit} /></span>}
        {r.protected && <span className="chip" style={{ marginLeft: 8, color: "var(--accent)" }} title="Protected this week: other teams can't sign him">🛡 Protected</span>}
      </span>
      <span className="dim ps-meta">Age {r.age} · <strong style={{ color: "var(--text)" }}>{r.ovr}</strong> OVR · {r.elevationsLeft} elevation{r.elevationsLeft === 1 ? "" : "s"} left</span>
      <span className="ps-btns">{buttons}</span>
    </div>
  );
  return (
    <section className="panel" style={{ marginTop: 18 }}>
      <div className="ps-head">
        <div>
          <h2 style={{ margin: 0 }}>Practice squad · {ps.rows.length} of {ps.max}</h2>
          <div className="dim" style={{ marginTop: 4, fontSize: 13 }}>
            NFL rules: at most {ps.vetMax} veterans ({ps.vets} now), {ps.protectMax} protected each week, up to {ps.elevationsPerPlayer} game-day call-ups per player a season. Unprotected players can be signed to another team's 53 during the season.
          </div>
        </div>
        {isUser && <button className="btn" onClick={() => setAdding(!adding)}>{adding ? "Done" : "Sign free agents"}</button>}
      </div>
      {ps.rows.length === 0 && <div className="dim" style={{ padding: "10px 0" }}>Nobody on the practice squad. Squads fill on cut-down day.</div>}
      {ps.rows.map((r) =>
        line(r, isUser ? (
          <>
            <button className="btn small" disabled={ps.openSpots <= 0} title={ps.openSpots <= 0 ? "No open roster spot" : "Move him to the active roster"} onClick={() => run(async () => fail(await act("psPromote", r.id)), "Promoted to the roster")}>Promote</button>
            <button className="btn small" onClick={() => run(async () => fail(await act("psProtect", r.id, !r.protected)), r.protected ? "Protection lifted" : "Protected this week")}>{r.protected ? "Unprotect" : "Protect"}</button>
            <button className="btn small" onClick={() => run(async () => fail(await act("psRelease", r.id)), "Released")}>Release</button>
          </>
        ) : ps.canPoach ? (
          <button className="btn small" disabled={!!r.blocked} title={r.blocked ?? "Sign him to your 53 on a 1-year minimum deal"} onClick={() => run(async () => fail(await act("psPoach", r.id)), "Signed to your roster")}>Sign to my 53</button>
        ) : null),
      )}
      {isUser && adding && (
        <>
          <h3 className="eyebrow" style={{ margin: "16px 0 6px" }}>Best available free agents</h3>
          {ps.candidates.map((r) =>
            line(r, <button className="btn small" disabled={!!r.blocked} title={r.blocked ?? "1-year practice squad deal"} onClick={() => run(async () => fail(await act("psSign", r.id)), "Signed to the practice squad")}>Sign to PS</button>),
          )}
        </>
      )}
    </section>
  );
}

/** Effects item 6 (Ian 2026-12-14): your starters by position group, end of last season against now. */
function OffseasonSlider({ o, color }: { o: OffseasonCompare; color: string }) {
  const side = (after: boolean) => (
    <>
      {o.groups.map((g) => {
        const val = after ? g.after : g.before;
        const d = g.after - g.before;
        return (
          <div key={g.g} className="tgx-r">
            <span className="g">{g.g}</span>
            <span className="tgx-b">
              <i style={{ width: `${Math.max(0, Math.min(100, ((val - 40) / 59) * 100))}%` }} />
              {after && d !== 0 && <s className={d < 0 ? "dn" : undefined}>{d > 0 ? "+" : ""}{d}</s>}
            </span>
            <span className="v">{val}</span>
          </div>
        );
      })}
      <div className="tgx-t">
        <span>Team OVR</span>
        <b>{after ? o.team.after : o.team.before}</b>
      </div>
    </>
  );
  return (
    <section className="panel" style={{ marginBottom: 16, maxWidth: 620, "--team": color } as CSSProperties}>
      <h2>Offseason changes</h2>
      <div className="dim" style={{ fontSize: 13, marginBottom: 10 }}>Starter OVR by position group</div>
      <BeforeAfter className="tgx" before={side(false)} after={side(true)} left={o.before} right={o.after} label={`Starters ${o.before} against ${o.after}`} />
    </section>
  );
}
