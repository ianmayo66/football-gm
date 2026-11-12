// Scouting (specs/11-ui.md section 5.12; spec 06): the class with range bars, the point budget, a
// button per scouting activity plus "Full scout" (QUESTIONS spec 11 item 6), position and
// "scouted" filters, and a prospect panel. ★ adds him to your Draft Board.
import { useState } from "react";
import type { ScreenProps } from ".";
import type { ProspectDetail, ProspectRow } from "../../worker/views/draft";
import { run } from "../actions";
import { act, useView } from "../client";
import { Dialog, FilterBar, Loading } from "../components/Controls";
import { A } from "../components/Link";
import { SortableTable, type Column } from "../components/Table";
import { go, href } from "../router";

const PAGE = 100;
const GRADE_COLOR = { GREEN: "var(--good)", YELLOW: "var(--accent)", RED: "var(--bad)" } as const;
const FEEL = { POSITIVE: ["▲ Positive", "var(--good)"], NEUTRAL: ["● Neutral", "var(--text-soft)"], CONCERN: ["▼ Concern", "var(--bad)"] } as const;

/** A scouted range on a 30-99 track: narrow = well scouted. */
export function RangeBar({ lo, hi, width = 120 }: { lo: number; hi: number; width?: number }) {
  const at = (v: number) => `${Math.max(0, Math.min(100, ((v - 30) / 69) * 100))}%`;
  const exact = lo === hi;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <span style={{ position: "relative", width, height: 8, borderRadius: 4, background: "var(--track)", display: "inline-block" }}>
        <span style={{ position: "absolute", left: at(lo), width: exact ? 4 : `calc(${at(hi)} - ${at(lo)})`, top: 0, bottom: 0, borderRadius: 4, background: exact ? "var(--accent)" : "var(--info)" }} />
      </span>
      <span className="num" style={{ fontSize: 14, minWidth: 48 }}>{exact ? lo : `${lo}–${hi}`}</span>
    </span>
  );
}

export function DiamondDot({ g }: { g: ProspectRow["diamond"] }) {
  if (!g) return <span className="dim">—</span>;
  return <span title={`Diamond grade: ${g.toLowerCase()}`} style={{ color: GRADE_COLOR[g], fontSize: 18 }}>◆</span>;
}

export function Star({ row }: { row: { key: string; onBoard: boolean } }) {
  return (
    <button
      className="btn small"
      title={row.onBoard ? "On your board (click to remove)" : "Add to your board"}
      style={{ color: row.onBoard ? "var(--accent)" : "var(--text-mute)", minWidth: 40 }}
      onClick={(e) => (e.stopPropagation(), run(() => act("editBoard", row.key, row.onBoard ? { remove: true } : { add: true })))}
    >
      {row.onBoard ? "★" : "☆"}
    </button>
  );
}

export function prospectColumns(extra: Column<ProspectRow>[] = []): Column<ProspectRow>[] {
  return [
    { key: "rank", label: "#", render: (r) => r.rank, sort: (r) => r.rank, align: "r", descFirst: false },
    { key: "name", label: "Prospect", render: (r) => <span style={{ textDecoration: r.taken ? "line-through" : undefined, opacity: r.taken ? 0.55 : 1 }}><A link={r.name} />{r.sleeper && <span className="chip" style={{ marginLeft: 6 }}>Sleeper</span>}</span>, sort: (r) => r.name.label },
    { key: "pos", label: "Pos", render: (r) => r.pos, sort: (r) => r.pos },
    { key: "college", label: "College", render: (r) => <span className="dim">{r.college}</span>, sort: (r) => r.college },
    { key: "round", label: "Proj", render: (r) => r.round, sort: (r) => r.rank, descFirst: false },
    { key: "grade", label: "Scout grade", title: "His position's key ratings, graded against his position in this class", render: (r) => <strong>{r.letter}</strong>, sort: (r) => (r.grade[0] + r.grade[1]) / 2 },
    { key: "diamond", label: "◆", title: "Diamond grade (after a full scout)", render: (r) => <DiamondDot g={r.diamond} />, sort: (r) => (r.diamond ? { GREEN: 0, YELLOW: 1, RED: 2 }[r.diamond] : 9), descFirst: false },
    { key: "feel", label: "Dev feel", render: (r) => (r.feel ? <span style={{ color: FEEL[r.feel][1] }}>{FEEL[r.feel][0]}</span> : <span className="dim">—</span>) },
    { key: "med", label: "Med", render: (r) => r.medical ?? <span className="dim">—</span> },
    { key: "keys", label: "Keys", render: (r) => r.keys, sort: (r) => r.keys },
    ...extra,
    { key: "star", label: "", render: (r) => <Star row={r} /> },
  ];
}

export function Scouting({ route }: ScreenProps) {
  const group = route.query.get("group") ?? "";
  const scouted = route.query.get("scouted") === "1";
  const id = route.query.get("id") ?? undefined;
  // Position filter, "scouted only" and the column sort all live in the page address, so opening and
  // closing a prospect keeps them until the user changes them (playtest 1 bug 3).
  const sort = route.query.get("sort") ?? "rank";
  const dir = (route.query.get("dir") ?? "asc") as "asc" | "desc";
  const { data: v, error } = useView("scouting", { group: group || undefined, scouted, id });
  const [shown, setShown] = useState(PAGE);
  if (!v) return <Loading error={error} />;
  const nav = (q: Record<string, string | undefined>) =>
    go(href("/scouting", { group: group || undefined, scouted: scouted ? "1" : undefined, sort: sort === "rank" ? undefined : sort, dir: dir === "asc" ? undefined : dir, id, ...q }));
  const columns = prospectColumns().map((c) =>
    c.key !== "name" ? c : { ...c, render: (r: ProspectRow) => (
      <a className="lnk" href={href("/scouting", { group: group || undefined, scouted: scouted ? "1" : undefined, sort: sort === "rank" ? undefined : sort, dir: dir === "asc" ? undefined : dir, id: r.key })} onClick={(e) => e.stopPropagation()}
        style={{ textDecoration: r.taken ? "line-through" : undefined, opacity: r.taken ? 0.55 : 1 }}>
        {r.name.label}{r.sleeper && <span className="chip" style={{ marginLeft: 6 }}>Sleeper</span>}
      </a>
    ) });
  if (!v.open) {
    return (
      <main className="page">
        <h1 className="page-title">Scouting</h1>
        <p className="dim">Next year's draft class arrives when the regular season starts.</p>
        <a className="btn" href="#/draft">Last draft</a>
      </main>
    );
  }
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow"><A link={v.draftYear} gold /> · Scouting</div>
          <h1 className="page-title">{v.points.toLocaleString()} scouting points</h1>
          <div className="dim" style={{ fontSize: 14 }}>
            500 a week in the season, 1,000 at the combine; unspent points carry over at half value when you advance (up to 1,500).
            {v.combineOpen ? ` Combine open: ${v.workoutsLeft} private workouts left.` : ""}
          </div>
        </div>
        <FilterBar filters={[{ key: "group", label: "Position", value: group, options: v.groups }]} onChange={(_, val) => nav({ group: val || undefined })}>
          <label className="field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <input type="checkbox" checked={scouted} onChange={(e) => nav({ scouted: e.target.checked ? "1" : undefined })} />
            Scouted only
          </label>
          <a className="btn gold" href="#/draft">Draft Board</a>
        </FilterBar>
      </div>
      {v.headlines.length > 0 && <div className="note" style={{ marginBottom: 16 }}>{v.headlines.join(" · ")}</div>}
      <div className="panel flush">
        <SortableTable columns={columns} rows={v.rows} rowKey={(r) => r.key} defaultSort={{ col: sort, dir }} onSortChange={(s) => nav({ sort: s.col === "rank" ? undefined : s.col, dir: s.dir === "asc" ? undefined : s.dir })} onRow={(r) => nav({ id: r.key })} limit={shown} />
      </div>
      {v.rows.length > shown && (
        <div style={{ textAlign: "center", marginTop: 14 }}>
          <button className="btn" onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, v.rows.length - shown)} more of {v.rows.length}</button>
        </div>
      )}
      {v.detail && <ProspectPanel d={v.detail} points={v.points} onClose={() => nav({ id: undefined })} />}
    </main>
  );
}

export function ProspectPanel({ d, points, onClose }: { d: ProspectDetail; points: number; onClose: () => void }) {
  const unlockCost = d.activities.find((a) => a.cmd === "UNLOCK")?.cost ?? 0;
  return (
    <Dialog title={`${d.pos} ${d.name}`} onClose={onClose} wide>
      <div className="dim" style={{ marginBottom: 12 }}>{d.facts.join(" · ")}</div>
      <div className="row" style={{ gap: 24, alignItems: "flex-start" }}>
        <section style={{ flex: "1 1 320px", minWidth: 0 }}>
          <div style={{ display: "flex", gap: 16, marginBottom: 12, flexWrap: "wrap" }}>
            <span>Archetype: <strong>{d.archetype ?? "?"}</strong></span>
            <span>Trait: <strong>{d.trait ?? "?"}</strong></span>
            <span>Diamond grade: <DiamondDot g={d.diamond} /></span>
            <span>Dev feel: {d.feel ? <span style={{ color: FEEL[d.feel][1] }}>{FEEL[d.feel][0]}</span> : "?"}</span>
            <span>Medical: <strong>{d.medical ?? "?"}</strong></span>
          </div>
          <div className="dim" style={{ fontSize: 13, marginBottom: 6 }}>Grades compare him with this class at his position (A+ = top 3%). Click a rating to unlock it ({unlockCost} pts).</div>
          {d.ratings.map((r) => (
            <button key={r.name} disabled={r.exact} title={r.exact ? "Exact" : `Unlock ${r.name}`} className="rating-row"
              onClick={() => run(async () => { const why = await act("scout", d.key, "UNLOCK", r.rating); if (why) throw new Error(why); })}
              style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center", padding: "6px 4px", background: "transparent", border: 0, borderBottom: "1px solid var(--row-line)", color: "inherit", cursor: r.exact ? "default" : "pointer", font: "inherit", textAlign: "left" }}>
              <span style={{ color: r.key ? "var(--accent)" : undefined }}>{r.name}</span>
              <strong style={{ fontFamily: "var(--cond)", fontSize: 18 }}>{r.letter}{r.exact ? "" : " ?"}</strong>
            </button>
          ))}
          {d.measurables && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginTop: 14 }}>
              {d.measurables.map((m) => (
                <div key={m.label} className="note" style={{ padding: "8px 10px" }}>
                  <div className="dim" style={{ fontSize: 12 }}>{m.label}</div>
                  <strong className="num" style={{ fontSize: 20 }}>{m.value}</strong>
                </div>
              ))}
            </div>
          )}
        </section>
        <section style={{ flex: "0 1 260px", display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="dim" style={{ fontSize: 13, letterSpacing: 1, textTransform: "uppercase" }}>Scout him · {points} points</div>
          {d.activities.map((a) => (
            <button key={a.cmd} className={`btn${a.cmd === "FULL" ? " gold" : ""}`} disabled={!!a.why} title={a.why ?? undefined} style={{ justifyContent: "space-between", opacity: a.why ? 0.5 : 1 }}
              onClick={() => run(async () => { const why = await act("scout", d.key, a.cmd); if (why) throw new Error(why); })}>
              <span>{a.label}</span>
              <span>{a.why && a.cost === 0 ? a.why : `${a.cost} pts`}</span>
            </button>
          ))}
          <button className="btn outline-gold" onClick={() => run(() => act("editBoard", d.key, d.onBoard ? { remove: true } : { add: true }))}>
            {d.onBoard ? "★ On your board" : "☆ Add to your board"}
          </button>
          {d.films > 0 && <div className="dim" style={{ fontSize: 13 }}>Film studies: {d.films}</div>}
        </section>
      </div>
    </Dialog>
  );
}
