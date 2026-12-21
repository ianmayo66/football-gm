// League History (specs/11-ui.md section 5.20): Seasons, Stats (the Stats screen set to a past year),
// Records, Hall of Fame and Retired, and team history (reached from any team page).
import { TrophyIcon } from "../components/Icons";
import type { ScreenProps } from ".";
import type { RecordKind } from "../../core/history/types";
import type { CareerRow, HistoryTab, HistoryView, RecordCell } from "../../worker/views/history";
import { useView } from "../client";
import { FilterBar, Loading, Pills, Seg } from "../components/Controls";
import { A, hrefOf } from "../components/Link";
import { SortableTable, type Column, posSort } from "../components/Table";
import { go, href } from "../router";
import { Galaxy } from "../components/Galaxy";
import { TrophyCase } from "../components/TrophyCase";
import { Portrait } from "../components/Cards";

export function History({ route }: ScreenProps) {
  const q = route.query;
  const team = route.parts[1] === "team" ? route.parts[2] : (q.get("team") ?? undefined);
  const tab = (route.parts[1] === "team" ? "team" : (q.get("tab") ?? undefined)) as HistoryTab | undefined;
  const params = {
    tab, team, season: q.get("season") ? Number(q.get("season")) : undefined, kind: (q.get("kind") ?? undefined) as RecordKind | undefined,
    page: q.get("page") ? Number(q.get("page")) : undefined, mine: q.get("mine") === "1",
  };
  const { data: v, error } = useView("history", params);
  if (!v) return <Loading error={error} />;
  const nav = (p: Record<string, string | number | boolean | undefined>) => go(href("/history", { tab: v.tab, ...p }));
  const pick = (t: string) => {
    if (t === "stats") return v.statsLink ? go(hrefOf(v.statsLink)) : undefined;
    if (t === "team") return go(href("/history/team"));
    nav({ tab: t });
  };
  return (
    <main className="page" style={{ maxWidth: 1320 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">League History</div>
          <h1 className="page-title">{v.tab === "team" && v.team ? v.team.team.label : v.tabs.find((t) => t.value === v.tab)?.label}</h1>
        </div>
      </div>
      <div style={{ marginBottom: 20 }}>
        <Pills label="History" value={v.tab} options={v.tabs.filter((t) => t.value !== "stats" || v.statsLink).map((t) => ({ value: t.value as HistoryTab, label: t.label }))} onChange={pick} />
      </div>
      {v.tab === "seasons" && <Seasons v={v} />}
      {v.tab === "galaxy" && v.galaxy && v.galaxy.seasons.length > 0 && <Galaxy v={v.galaxy} />}
      {v.tab === "records" && <Records v={v} onKind={(k) => nav({ kind: k })} />}
      {(v.tab === "hof" || v.tab === "retired") && <Careers v={v} onMine={(m) => nav({ mine: m ? 1 : undefined })} onPage={(p) => nav({ page: p, mine: params.mine ? 1 : undefined })} />}
      {v.tab === "team" && <TeamHistory v={v} />}
      {v.empty && <p className="dim">{v.empty}</p>}
    </main>
  );
}

function Seasons({ v }: { v: HistoryView }) {
  if (!v.seasons.length) return null;
  return (
    <section className="panel flush">
      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Season</th>
              <th>Champion</th>
              <th>Runner-up</th>
              <th>MVP</th>
              <th>Your record</th>
              <th>Your playoffs</th>
              <th>See that season</th>
            </tr>
          </thead>
          <tbody>
            {v.seasons.map((s) => (
              <tr key={s.key} className={s.picked ? "mine" : undefined}>
                <td style={{ fontFamily: "var(--cond)", fontWeight: 700, fontSize: 18 }}>{s.season.label}</td>
                <td>
                  <TrophyIcon style={{ color: "var(--gold-text, #b8860b)" }} /> <A link={s.champion} />
                </td>
                <td>
                  <A link={s.runnerUp} />
                </td>
                <td>
                  <A link={s.mvp} />
                </td>
                <td>{s.mine}</td>
                <td className="dim">{s.myResult}</td>
                <td>
                  {s.links.map((l, i) => (
                    <span key={i}>
                      {i ? " · " : ""}
                      <A link={l} gold />
                    </span>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Cell({ c, team }: { c: RecordCell | null; team?: boolean }) {
  if (!c) return <span className="mute">—</span>;
  return (
    <span>
      <strong style={{ fontFamily: "var(--cond)", fontSize: 19, color: "var(--text)", marginRight: 8 }}>{c.value}</strong>
      <A link={c.who} />
      {team && c.who.kind === "player" && (
        <span className="mute">
          {" "}
          <A link={c.team} />
        </span>
      )}
      <span className="mute" style={{ fontSize: 13 }}>
        {" · "}
        {c.game ? <A link={c.game}>{c.when.label}</A> : c.when.label}
      </span>
    </span>
  );
}

function Records({ v, onKind }: { v: HistoryView; onKind: (k: RecordKind) => void }) {
  const r = v.records;
  if (!r) return null;
  return (
    <>
      <div style={{ marginBottom: 16 }}>
        <Seg label="Records" value={r.kind} options={v.recordKinds} onChange={onKind} />
      </div>
      <section className="panel flush">
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{r.label}</th>
                <th>League record</th>
                {r.franchise && <th>{r.franchise} record</th>}
              </tr>
            </thead>
            <tbody>
              {r.rows.map((x) => (
                <tr key={x.key}>
                  <td style={{ color: "var(--text-dim)" }}>{x.label}</td>
                  <td>
                    <Cell c={x.league} team />
                  </td>
                  {r.franchise && (
                    <td>
                      <Cell c={x.franchise} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function Careers({ v, onMine, onPage }: { v: HistoryView; onMine: (m: boolean) => void; onPage: (p: number) => void }) {
  const c = v.careers;
  if (!c) return null;
  const hof = v.tab === "hof";
  const cols: Column<CareerRow>[] = [
    { key: "year", label: hof ? "Class" : "Retired", render: (r) => r.year, sort: (r) => r.year, descFirst: true },
    { key: "name", label: "Player", render: (r) => <A link={r.player} />, sort: (r) => r.player.label },
    { key: "pos", label: "Pos", render: (r) => r.pos, sort: (r) => posSort(r.pos), descFirst: false },
    { key: "teams", label: "Teams", render: (r) => r.teams.map((t, i) => <span key={i}>{i ? ", " : ""}<A link={t} /></span>), sort: (r) => r.teams[0]?.label ?? "", descFirst: false },
    { key: "yrs", label: "Seasons", render: (r) => r.seasons, sort: (r) => r.seasons, align: "r" },
    { key: "line", label: "Career", render: (r) => r.line },
    { key: "honors", label: "Awards", render: (r) => <span style={{ whiteSpace: "normal" }}>{r.honors || "—"}</span> },
    { key: "score", label: "Legacy", title: "Hall of Fame score: career awards, stats and titles added up", render: (r) => r.score, sort: (r) => r.score, align: "r" },
  ];
  return (
    <>
      <div style={{ display: "flex", gap: 16, alignItems: "center", marginBottom: 16, flexWrap: "wrap" }}>
        <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer" }}>
          <input type="checkbox" checked={c.mineOnly} onChange={(e) => onMine(e.target.checked)} style={{ width: 18, height: 18 }} />
          Played for my team
        </label>
        <span className="mute">{c.total.toLocaleString("en-US")} {hof ? "inductees" : "retired players"}</span>
        {c.pages > 1 && (
          <FilterBar filters={[{ key: "page", label: "Page", value: String(c.page), options: Array.from({ length: c.pages }, (_, i) => ({ value: String(i), label: `${i * 100 + 1}–${Math.min(c.total, (i + 1) * 100)}` })) }]} onChange={(_, p) => onPage(Number(p))} />
        )}
      </div>
      {c.rows.length > 0 && (
        <section className="panel flush">
          <div className="table-wrap">
            <SortableTable columns={cols} rows={c.rows} rowKey={(r) => r.key} defaultSort={{ col: "year", dir: "desc" }} mine={(r) => r.mine} />
          </div>
        </section>
      )}
    </>
  );
}

function TeamHistory({ v }: { v: HistoryView }) {
  const t = v.team;
  if (!t) return null;
  const tiles: [string, string | number][] = [["All-time record", t.record], ["Win pct", t.pct], ["Playoff trips", t.playoffs], ["Division titles", t.divisions], ["Super Bowls", t.titles.length]];
  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 16, marginBottom: 16 }}>
        <div className="dim">
          <A link={t.team} gold /> · titles: {t.titles.length ? t.titles.map((s, i) => <span key={i}>{i ? ", " : ""}<TrophyIcon size={14} /> {s.label}</span>) : "none yet"}
        </div>
        <FilterBar filters={[{ key: "team", label: "Team", value: t.team.kind === "team" ? t.team.id : "", options: t.teams }]} onChange={(_, id) => go(href(`/history/team/${id}`))} />
      </div>
      {t.trophies && <TrophyCase t={t.trophies} />}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))", gap: 16, marginBottom: 20 }}>
        {tiles.map(([label, value]) => (
          <div key={label} className="panel" style={{ padding: "16px 20px" }}>
            <div className="eyebrow" style={{ color: "var(--text-mute)" }}>{label}</div>
            <div style={{ fontFamily: "var(--cond)", fontWeight: 800, fontSize: 34, color: "var(--text)" }}>{value}</div>
          </div>
        ))}
      </div>
      <section className="panel" style={{ marginBottom: 20 }} aria-label="Ring of Honor">
        <h2>Ring of Honor</h2>
        {t.ring.length === 0 ? (
          <p className="dim" style={{ margin: 0 }}>No one yet. A player who gives this team at least five great seasons goes in the year after he retires, and the very best get their number retired.</p>
        ) : (
          <div className="roh-grid">
            {t.ring.map((r) => (
              <div key={r.key} className={`roh-card${r.number !== null ? " retired" : ""}`}>
                <div className="roh-face">{r.face && <Portrait face={r.face} />}</div>
                <div className="roh-text">
                  <A link={r.player} />
                  <span className="dim">{r.pos} · {r.years} · {r.seasonsHere} seasons</span>
                  <span className="dim">{r.inducted}</span>
                </div>
                {r.number !== null && <div className="roh-num" title={`No. ${r.number} retired`}>{r.number}</div>}
              </div>
            ))}
          </div>
        )}
      </section>
      {t.best.length > 0 && (
        <section className="panel" style={{ marginBottom: 20 }}>
          <h2>Best seasons</h2>
          <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
            {t.best.map((b) => (
              <div key={b.key}>
                <A link={b.season} gold /> <strong style={{ color: "var(--text)" }}>{b.record}</strong> <span className="dim">· {b.result}</span>
              </div>
            ))}
          </div>
        </section>
      )}
      {t.rows.length > 0 && (
        <section className="panel flush">
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Season</th>
                  <th>Record</th>
                  <th>Finish</th>
                  <th>Seed</th>
                  <th>Playoffs</th>
                  <th className="r">PF</th>
                  <th className="r">PA</th>
                  <th className="r">OVR</th>
                  <th>Coach</th>
                </tr>
              </thead>
              <tbody>
                {t.rows.map((r) => (
                  <tr key={r.key}>
                    <td>
                      <A link={r.season} />
                    </td>
                    <td>{r.record}</td>
                    <td className="dim">{r.finish}</td>
                    <td>{r.seed}</td>
                    <td style={{ color: r.result === "Won Super Bowl" ? "var(--accent)" : undefined }}>{r.result}</td>
                    <td className="r">{r.pf}</td>
                    <td className="r">{r.pa}</td>
                    <td className="r">{r.ovr}</td>
                    <td>
                      <A link={r.coach} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
