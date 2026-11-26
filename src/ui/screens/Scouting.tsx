// Scouting (specs/11-ui.md section 5.12; spec 06 section 4). Playtest 2 item 4, Madden style: no
// points. Your scouts (hire, let go, send to a region), the five regions, and the class with each
// prospect's scouting %, region and focus toggle. The prospect panel shows what each % reveals.
// Position, region, "scouted" and "focus" filters and the sort live in the page address (playtest 1 bug 3).
import { useState } from "react";
import type { ScreenProps } from ".";
import type { ProspectDetail, ProspectRow, ScoutCard, ScoutingView } from "../../worker/views/draft";
import { run } from "../actions";
import { act, useView } from "../client";
import { Meter } from "../components/Badges";
import { Dialog, FilterBar, Loading } from "../components/Controls";
import { A } from "../components/Link";
import { SortableTable, type Column } from "../components/Table";
import { go, href } from "../router";

const PAGE = 100;
const GRADE_COLOR = { GREEN: "var(--good)", YELLOW: "var(--accent)", RED: "var(--bad)" } as const;
const FEEL = { POSITIVE: ["▲ Positive", "var(--good)"], NEUTRAL: ["● Neutral", "var(--text-soft)"], CONCERN: ["▼ Concern", "var(--bad)"] } as const;
const HOW_KEY = "fgm-scouting-how";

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

/** A prospect's scouting %: a small bar and the number. */
export function Scouted({ pct, width = 70 }: { pct: number; width?: number }) {
  const color = pct >= 100 ? "var(--good)" : pct >= 67 ? "var(--accent)" : pct > 0 ? "var(--info)" : "var(--track)";
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }} title={`${pct}% scouted`}>
      <span style={{ width, display: "inline-block" }}><Meter pct={pct} color={color} height={8} /></span>
      <span className="num" style={{ fontSize: 14, minWidth: 38, textAlign: "right" }}>{pct}%</span>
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

/** Put a prospect on the focus list (your scouts work on him first) or take him off. */
export function FocusToggle({ row }: { row: { key: string; focus: boolean; progress: number } }) {
  if (row.progress >= 100) return <span className="dim" title="Fully scouted">✓</span>;
  return (
    <button
      className="btn small"
      title={row.focus ? "On your focus list: your scouts work on him first (click to remove)" : "Focus: your scouts work on him first"}
      style={{ minWidth: 40, opacity: row.focus ? 1 : 0.45, borderColor: row.focus ? "var(--accent)" : undefined }}
      onClick={(e) => (e.stopPropagation(), run(async () => { const why = await act("scoutFocus", { id: row.key, on: !row.focus }); if (why) throw new Error(why); }))}
    >
      🔍
    </button>
  );
}

export function prospectColumns(extra: Column<ProspectRow>[] = []): Column<ProspectRow>[] {
  return [
    { key: "rank", label: "#", render: (r) => r.rank, sort: (r) => r.rank, align: "r", descFirst: false },
    { key: "name", label: "Prospect", render: (r) => <span style={{ textDecoration: r.taken ? "line-through" : undefined, opacity: r.taken ? 0.55 : 1 }}><A link={r.name} />{r.sleeper && <span className="chip" style={{ marginLeft: 6 }}>Sleeper</span>}</span>, sort: (r) => r.name.label },
    { key: "pos", label: "Pos", render: (r) => r.pos, sort: (r) => r.pos },
    { key: "college", label: "College", render: (r) => <span className="dim">{r.college}</span>, sort: (r) => r.college },
    { key: "region", label: "Region", render: (r) => <span className="dim">{r.region}</span>, sort: (r) => r.region },
    { key: "round", label: "Proj", render: (r) => r.round, sort: (r) => r.rank, descFirst: false },
    { key: "scouted", label: "Scouted", title: "How much your scouts have seen of him", render: (r) => <Scouted pct={r.progress} />, sort: (r) => r.progress },
    { key: "grade", label: "Scout grade", title: "His position's key ratings, graded against his position in this class", render: (r) => <strong>{r.letter}</strong>, sort: (r) => (r.grade[0] + r.grade[1]) / 2 },
    { key: "diamond", label: "◆", title: "Diamond grade (at 100%)", render: (r) => <DiamondDot g={r.diamond} />, sort: (r) => (r.diamond ? { GREEN: 0, YELLOW: 1, RED: 2 }[r.diamond] : 9), descFirst: false },
    { key: "feel", label: "Dev feel", title: "From the interview (at 67%)", render: (r) => (r.feel ? <span style={{ color: FEEL[r.feel][1] }}>{FEEL[r.feel][0]}</span> : <span className="dim">—</span>) },
    { key: "med", label: "Med", title: "Medical grade (at 100%)", render: (r) => r.medical ?? <span className="dim">—</span> },
    ...extra,
    { key: "focus", label: "🔍", title: "Focus list", render: (r) => <FocusToggle row={r} /> },
    { key: "star", label: "", render: (r) => <Star row={r} /> },
  ];
}

function stars(n: number) {
  return <span style={{ color: "var(--accent)", letterSpacing: 1 }} title={`${n}-star scout`}>{"★".repeat(n)}<span style={{ color: "var(--track)" }}>{"★".repeat(5 - n)}</span></span>;
}

function HowItWorks({ lines }: { lines: string[] }) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(HOW_KEY) !== "closed";
    } catch {
      return true;
    }
  });
  const toggle = () => {
    setOpen((o) => {
      try {
        localStorage.setItem(HOW_KEY, o ? "closed" : "open");
      } catch {
        // storage blocked: the toggle still works for this visit
      }
      return !o;
    });
  };
  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <button className="btn small" onClick={toggle}>{open ? "▾ How scouting works" : "▸ How scouting works"}</button>
      {open && (
        <ol style={{ margin: "10px 0 0", paddingLeft: 20, lineHeight: 1.5, fontSize: 14 }}>
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ol>
      )}
    </section>
  );
}

function ScoutCardView({ s, v }: { s: ScoutCard; v: ScoutingView }) {
  return (
    <div className="panel" style={{ flex: "1 1 280px", minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
        <strong style={{ fontFamily: "var(--cond)", fontSize: 22, textTransform: "uppercase", color: "#fff" }}>{s.name}</strong>
        {stars(s.stars)}
      </div>
      <div className="dim" style={{ fontSize: 13 }}>Specialty: {s.specialty} · Home: {s.home} · Age {s.age}</div>
      <label className="field" style={{ fontSize: 13 }}>
        Working in
        <select value={s.region} onChange={(e) => run(async () => { const why = await act("scoutStaff", { assign: { id: s.id, region: e.target.value as ScoutCard["region"] } }); if (why) throw new Error(why); })}>
          {v.regions.filter((r) => r.value).map((r) => (
            <option key={r.value} value={r.value}>{r.label}{r.label === s.home ? " (home)" : ""}</option>
          ))}
        </select>
      </label>
      <div className="dim" style={{ fontSize: 13 }}>{s.speed} on each prospect, ×1.5 on {s.specialty.toLowerCase()}</div>
      {v.open && (
        <div>
          <div style={{ fontSize: 12, letterSpacing: 1, textTransform: "uppercase", color: "var(--text-dim)", margin: "4px 0" }}>Next week</div>
          {s.next.length === 0 && <div className="dim" style={{ fontSize: 13 }}>Nobody to scout here. {v.autoFocus ? "" : "Focus on prospects from this region, or turn on auto focus."}</div>}
          {s.next.map((n) => (
            <div key={n.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 14 }}>
              <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n.pos} <A link={n.name} /></span>
              <Scouted pct={n.progress} width={50} />
            </div>
          ))}
        </div>
      )}
      <button className="btn small danger" style={{ alignSelf: "flex-start", marginTop: "auto" }} onClick={() => run(async () => { const why = await act("scoutStaff", { fire: s.id }); if (why) throw new Error(why); }, `${s.name} let go`)}>
        Let go
      </button>
    </div>
  );
}

function HireDialog({ v, onClose }: { v: ScoutingView; onClose: () => void }) {
  const left = v.budget - v.starsUsed;
  const full = v.staff.length >= v.slots;
  return (
    <Dialog title="Hire a scout" onClose={onClose} wide>
      <div className="dim" style={{ marginBottom: 12 }}>
        {v.staff.length} of {v.slots} scouts · {left} of {v.budget} stars left. A new group of scouts is available each offseason. Scouts you let go come back to this list.
      </div>
      <div className="panel flush">
        <table className="tbl" style={{ width: "100%" }}>
          <thead>
            <tr><th>Scout</th><th>Stars</th><th>Specialty</th><th>Home</th><th className="r">Age</th><th /></tr>
          </thead>
          <tbody>
            {v.pool.map((s) => {
              const why = full ? "Your staff is full" : s.stars > left ? `Needs ${s.stars} stars; ${left} left` : null;
              return (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td>{stars(s.stars)}</td>
                  <td>{s.specialty}</td>
                  <td>{s.home}</td>
                  <td className="r">{s.age}</td>
                  <td className="r">
                    <button className="btn small gold" disabled={!!why} title={why ?? undefined} onClick={() => run(async () => { const w = await act("scoutStaff", { hire: s.id }); if (w) throw new Error(w); onClose(); }, `${s.name} hired`)}>
                      Hire
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="actions">
        <button className="btn" onClick={onClose}>Close</button>
      </div>
    </Dialog>
  );
}

function Staff({ v }: { v: ScoutingView }) {
  const [hiring, setHiring] = useState(false);
  return (
    <section style={{ marginBottom: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
        <h2 style={{ fontSize: 26, margin: 0 }}>Your scouts</h2>
        <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", fontSize: 14 }}>
          <span>Stars <strong>{v.starsUsed} / {v.budget}</strong></span>
          <span>Focus list <strong>{v.focusCount} / {v.focusMax}</strong></span>
          <label style={{ display: "inline-flex", gap: 8, alignItems: "center" }} title="When on, a scout with a free spot works on the best prospects left in his region">
            <input type="checkbox" checked={v.autoFocus} onChange={(e) => run(() => act("scoutFocus", { auto: e.target.checked }))} />
            Auto focus
          </label>
        </div>
      </div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
        {v.staff.map((s) => (
          <ScoutCardView key={s.id} s={s} v={v} />
        ))}
        {Array.from({ length: Math.max(0, v.slots - v.staff.length) }, (_, i) => (
          <div key={`open-${i}`} className="panel" style={{ flex: "1 1 280px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, minHeight: 180, borderStyle: "dashed" }}>
            <div className="dim">Open spot</div>
            <button className="btn gold" onClick={() => setHiring(true)}>Hire a scout</button>
          </div>
        ))}
      </div>
      {v.staff.length >= v.slots && (
        <div style={{ marginTop: 8 }}>
          <button className="btn small" onClick={() => setHiring(true)}>See scouts for hire</button>
        </div>
      )}
      {hiring && <HireDialog v={v} onClose={() => setHiring(false)} />}
    </section>
  );
}

function Regions({ v, onPick, current }: { v: ScoutingView; onPick: (r: string | undefined) => void; current: string }) {
  return (
    <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, marginBottom: 16 }}>
      {v.regionTiles.map((t) => (
        <button
          key={t.region}
          onClick={() => onPick(current === t.region ? undefined : t.region)}
          style={{
            textAlign: "left", padding: "12px 14px", borderRadius: 12, color: "var(--text)", background: "var(--panel)",
            border: `2px solid ${current === t.region ? "var(--accent)" : "var(--border)"}`, display: "flex", flexDirection: "column", gap: 4,
          }}
        >
          <strong style={{ fontFamily: "var(--cond)", fontSize: 20, textTransform: "uppercase", color: "#fff" }}>{t.name}</strong>
          <span className="dim" style={{ fontSize: 13 }}>{t.prospects} prospects · {t.top100} in the top 100</span>
          <span style={{ fontSize: 13 }}>{t.scouts.length ? `Scouts: ${t.scouts.join(", ")}` : <span className="bad">No scout here</span>}</span>
          <span style={{ fontSize: 13 }}>Top 100 scouted <strong>{t.scoutedPct}%</strong></span>
        </button>
      ))}
    </section>
  );
}

export function Scouting({ route }: ScreenProps) {
  const group = route.query.get("group") ?? "";
  const region = route.query.get("region") ?? "";
  const scouted = route.query.get("scouted") === "1";
  const focus = route.query.get("focus") === "1";
  const id = route.query.get("id") ?? undefined;
  const sort = route.query.get("sort") ?? "rank";
  const dir = (route.query.get("dir") ?? "asc") as "asc" | "desc";
  const { data: v, error } = useView("scouting", { group: group || undefined, region: region || undefined, scouted, focus, id });
  const [shown, setShown] = useState(PAGE);
  if (!v) return <Loading error={error} />;
  const q = (extra: Record<string, string | undefined>) => ({
    group: group || undefined, region: region || undefined, scouted: scouted ? "1" : undefined, focus: focus ? "1" : undefined,
    sort: sort === "rank" ? undefined : sort, dir: dir === "asc" ? undefined : dir, id, ...extra,
  });
  const nav = (extra: Record<string, string | undefined>) => go(href("/scouting", q(extra)));
  const columns = prospectColumns().map((c) =>
    c.key !== "name" ? c : { ...c, render: (r: ProspectRow) => (
      <a className="lnk" href={href("/scouting", q({ id: r.key }))} onClick={(e) => e.stopPropagation()}
        style={{ textDecoration: r.taken ? "line-through" : undefined, opacity: r.taken ? 0.55 : 1 }}>
        {r.name.label}{r.sleeper && <span className="chip" style={{ marginLeft: 6 }}>Sleeper</span>}
      </a>
    ) });
  if (!v.open) {
    return (
      <main className="page">
        <div className="page-head">
          <div>
            <div className="eyebrow">Scouting</div>
            <h1 className="page-title">Scouting department</h1>
            <p className="dim">Next year's draft class arrives when the regular season starts. Set up your scouts before then.</p>
          </div>
          <a className="btn" href="#/draft">Last draft</a>
        </div>
        <HowItWorks lines={v.how} />
        <Staff v={v} />
      </main>
    );
  }
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow"><A link={v.draftYear} gold /> · Scouting</div>
          <h1 className="page-title">{v.classPct}% of the class scouted</h1>
          <div className="dim" style={{ fontSize: 14 }}>
            {v.fullyScouted} prospects fully scouted.{v.lastReport ? ` ${v.lastReport}` : " Your scouts report after each week's games."}
            {v.combineOpen ? ` Combine open: ${v.workoutsLeft} private workouts left.` : ""}
          </div>
        </div>
        <a className="btn gold" href="#/draft">Draft Board</a>
      </div>
      <HowItWorks lines={v.how} />
      <Staff v={v} />
      <h2 style={{ fontSize: 26, marginBottom: 10 }}>Regions</h2>
      <Regions v={v} current={region} onPick={(r) => nav({ region: r })} />
      {v.headlines.length > 0 && <div className="note" style={{ marginBottom: 16 }}>{v.headlines.join(" · ")}</div>}
      <div style={{ marginBottom: 12 }}>
        <FilterBar
          filters={[{ key: "group", label: "Position", value: group, options: v.groups }, { key: "region", label: "Region", value: region, options: v.regions }]}
          onChange={(key, val) => nav({ [key]: val || undefined })}
        >
          <label className="field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <input type="checkbox" checked={scouted} onChange={(e) => nav({ scouted: e.target.checked ? "1" : undefined })} />
            Scouted only
          </label>
          <label className="field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <input type="checkbox" checked={focus} onChange={(e) => nav({ focus: e.target.checked ? "1" : undefined })} />
            Focus list only
          </label>
        </FilterBar>
      </div>
      <div className="panel flush">
        <SortableTable columns={columns} rows={v.rows} rowKey={(r) => r.key} defaultSort={{ col: sort, dir }} onSortChange={(s) => nav({ sort: s.col === "rank" ? undefined : s.col, dir: s.dir === "asc" ? undefined : s.dir })} onRow={(r) => nav({ id: r.key })} limit={shown} />
      </div>
      {v.rows.length > shown && (
        <div style={{ textAlign: "center", marginTop: 14 }}>
          <button className="btn" onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, v.rows.length - shown)} more of {v.rows.length}</button>
        </div>
      )}
      {v.detail && <ProspectPanel d={v.detail} onClose={() => nav({ id: undefined })} />}
    </main>
  );
}

export function ProspectPanel({ d, onClose }: { d: ProspectDetail; onClose: () => void }) {
  return (
    <Dialog title={`${d.pos} ${d.name}`} onClose={onClose} wide>
      <div className="dim" style={{ marginBottom: 12 }}>{d.facts.join(" · ")}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 6 }}>
        <strong style={{ fontSize: 15 }}>Scouted</strong>
        <div style={{ flex: 1 }}><Meter pct={d.progress} color={d.progress >= 100 ? "var(--good)" : "var(--info)"} height={12} /></div>
        <strong className="num" style={{ fontSize: 20 }}>{d.progress}%</strong>
      </div>
      <ul style={{ listStyle: "none", padding: 0, margin: "0 0 10px", fontSize: 14, lineHeight: 1.5 }}>
        {d.steps.map((s) => (
          <li key={s.at} style={{ color: s.done ? "var(--text)" : "var(--text-dim)" }}>
            <span style={{ color: s.done ? "var(--good)" : "var(--text-mute)" }}>{s.done ? "✓" : "○"}</span> <strong>{s.at}%</strong>: {s.text}
          </li>
        ))}
      </ul>
      <div className="note" style={{ fontSize: 14, marginBottom: 14 }}>{d.coverage}</div>
      <div className="row" style={{ gap: 24, alignItems: "flex-start" }}>
        <section style={{ flex: "1 1 320px", minWidth: 0 }}>
          <div style={{ display: "flex", gap: 16, marginBottom: 12, flexWrap: "wrap" }}>
            <span>Archetype: <strong>{d.archetype ?? "?"}</strong></span>
            <span>Trait: <strong>{d.trait ?? "?"}</strong></span>
            <span>Diamond grade: <DiamondDot g={d.diamond} /></span>
            <span>Dev feel: {d.feel ? <span style={{ color: FEEL[d.feel][1] }}>{FEEL[d.feel][0]}</span> : "?"}</span>
            <span>Medical: <strong>{d.medical ?? "?"}</strong></span>
          </div>
          <div className="dim" style={{ fontSize: 13, marginBottom: 6 }}>Grades compare him with this class at his position (A+ = top 3%). A range like "C+ to A−" narrows as your scouts see more of him. Key ratings are in gold.</div>
          {d.ratings.map((r) => (
            <div key={r.name} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 4px", borderBottom: "1px solid var(--row-line)" }}>
              <span style={{ color: r.key ? "var(--accent)" : undefined }}>{r.name}</span>
              <strong style={{ fontFamily: "var(--cond)", fontSize: 18 }}>{r.letter}{r.exact ? "" : " ?"}</strong>
            </div>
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
          {d.progress < 100 && (
            <button className={`btn${d.focus ? "" : " gold"}`} onClick={() => run(async () => { const why = await act("scoutFocus", { id: d.key, on: !d.focus }); if (why) throw new Error(why); })}>
              {d.focus ? "🔍 On your focus list (remove)" : "🔍 Focus on him"}
            </button>
          )}
          <button className="btn" disabled={!d.workout.can} title={d.workout.why ?? "Physical ratings exact"} style={{ justifyContent: "space-between", opacity: d.workout.can ? 1 : 0.5 }}
            onClick={() => run(async () => { const why = await act("scout", d.key, "WORKOUT"); if (why) throw new Error(why); })}>
            <span>Private workout</span>
            <span>{d.workout.why ?? "Free"}</span>
          </button>
          <button className="btn outline-gold" onClick={() => run(() => act("editBoard", d.key, d.onBoard ? { remove: true } : { add: true }))}>
            {d.onBoard ? "★ On your board" : "☆ Add to your board"}
          </button>
        </section>
      </div>
    </Dialog>
  );
}
