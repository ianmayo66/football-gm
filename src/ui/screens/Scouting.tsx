// Scouting (specs/11-ui.md section 5.12; spec 06 section 4), Madden's process: the scouting
// calendar, your five scouts (region or National, two positions each), the Regional Breakdown, your
// Focus picks, and the class with each prospect's scouting %. The prospect panel shows what each % reveals.
// Position, region, "scouted" and "focus" filters and the sort live in the page address (playtest 1 bug 3).
import { ScopeIcon } from "../components/Icons";
import { InterviewRoom, ScoutReports } from "../components/ScoutReports";
import { useState } from "react";
import type { ScreenProps } from ".";
import type { Breakdown, ProspectDetail, ProspectRow, ScoutCard, ScoutingView, TimelineStep } from "../../worker/views/draft";
import { run } from "../actions";
import { act, useView } from "../client";
import { FitBadge, Meter } from "../components/Badges";
import { Dialog, FilterBar, Loading } from "../components/Controls";
import { A } from "../components/Link";
import { SortableTable, type Column, posSort } from "../components/Table";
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
  const color = pct >= 100 ? "var(--good)" : pct >= 90 ? "var(--accent)" : pct > 0 ? "var(--info)" : "var(--track)";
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

/** A Focus pick (Week 13 on, 3 a season): +30% at once. Shows ✓ once he's one of your picks. */
export function FocusToggle({ row }: { row: { key: string; focus: boolean; progress: number } }) {
  if (row.focus) return <span title="One of your Focus picks" style={{ color: "var(--accent)" }}><ScopeIcon /></span>;
  if (row.progress >= 100) return <span className="dim" title="Fully scouted">✓</span>;
  return (
    <button
      className="btn small"
      title="Use a Focus pick on him (+30% at once; opens in Week 13)"
      style={{ minWidth: 40, opacity: 0.45 }}
      onClick={(e) => (e.stopPropagation(), run(async () => { const why = await act("scout", row.key, "FOCUS"); if (why) throw new Error(why); }))}
    >
      <ScopeIcon />
    </button>
  );
}

export function prospectColumns(extra: Column<ProspectRow>[] = []): Column<ProspectRow>[] {
  return [
    { key: "rank", label: "#", render: (r) => r.rank, sort: (r) => r.rank, align: "r", descFirst: false },
    { key: "name", label: "Prospect", render: (r) => <span style={{ textDecoration: r.taken ? "line-through" : undefined, opacity: r.taken ? 0.55 : 1 }}><A link={r.name} />{r.sleeper && <span className="chip" style={{ marginLeft: 6 }}>Sleeper</span>}{r.legacy && <span className="chip" style={{ marginLeft: 6 }} title={r.legacy}>Legacy</span>}</span>, sort: (r) => r.name.label },
    { key: "pos", label: "Pos", render: (r) => <>{r.pos} <FitBadge fit={r.fit} /></>, sort: (r) => posSort(r.pos) },
    { key: "college", label: "College", render: (r) => <span className="dim">{r.college}</span>, sort: (r) => r.college },
    { key: "region", label: "Region", render: (r) => <span className="dim">{r.region}</span>, sort: (r) => r.region },
    { key: "round", label: "Proj", render: (r) => r.round, sort: (r) => r.rank, descFirst: false },
    { key: "scouted", label: "Scouted", title: "How much your scouts have seen of him", render: (r) => <Scouted pct={r.progress} />, sort: (r) => r.progress },
    { key: "grade", label: "Scout grade", title: "His position's key ratings, graded against his position in this class", render: (r) => <strong>{r.letter}</strong>, sort: (r) => (r.grade[0] + r.grade[1]) / 2 },
    { key: "diamond", label: "◆", title: "Diamond grade (at 90%)", render: (r) => <DiamondDot g={r.diamond} />, sort: (r) => (r.diamond ? { GREEN: 0, YELLOW: 1, RED: 2 }[r.diamond] : 9), descFirst: false },
    { key: "feel", label: "Dev feel", title: "From the interview (at 90%)", render: (r) => (r.feel ? <span style={{ color: FEEL[r.feel][1] }}>{FEEL[r.feel][0]}</span> : <span className="dim">—</span>) },
    { key: "med", label: "Med", title: "Medical grade (at 100%)", render: (r) => r.medical ?? <span className="dim">—</span> },
    ...extra,
    { key: "focus", label: "Focus", title: "Focus picks (3 a season, from Week 13)", render: (r) => <FocusToggle row={r} /> },
    { key: "star", label: "", render: (r) => <Star row={r} /> },
  ];
}

function stars(n: number) {
  return <span style={{ color: "var(--accent)", letterSpacing: 1 }} title={`${n}-star scout`}>{"★".repeat(n)}<span style={{ color: "var(--track)" }}>{"★".repeat(Math.max(0, 3 - n))}</span></span>;
}

function HowItWorks({ lines }: { lines: string[] }) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(HOW_KEY) === "open";
    } catch {
      return false;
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

const send = (op: Record<string, unknown>, done?: string) => run(async () => { const why = await act("scoutStaff", op as never); if (why) throw new Error(why); }, done);

function ScoutCardView({ s, v }: { s: ScoutCard; v: ScoutingView }) {
  const setPos = (i: number, g: string) => {
    const next = [...s.positions];
    next[i] = g as ScoutCard["positions"][number];
    send({ positions: { id: s.id, groups: next } });
  };
  return (
    <div className="panel" style={{ flex: "1 1 220px", minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
        <strong style={{ fontFamily: "var(--cond)", fontSize: 21, fontWeight: 700, color: "var(--text)", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.name}</strong>
        {stars(s.stars)}
      </div>
      <div className="dim" style={{ fontSize: 13 }}>Specialties: {s.specialties.join(", ")}</div>
      <label className="field" style={{ fontSize: 13 }}>
        Works in
        <select value={s.region} disabled={!v.staffOpen} title={v.staffOpen ? undefined : "Set until Week 1 is played"} onChange={(e) => send({ assign: { id: s.id, region: e.target.value } })}>
          {v.posts.map((r) => (
            <option key={r.value} value={r.value}>{r.label}</option>
          ))}
        </select>
      </label>
      <div className="field" style={{ fontSize: 13 }}>
        Positions
        <div style={{ display: "flex", gap: 6 }}>
          {s.positions.map((g, i) => (
            <select key={i} aria-label={`Position ${i + 1}`} value={g} disabled={!s.positionsOpen} style={{ flex: 1 }} onChange={(e) => setPos(i, e.target.value)}>
              {v.positionOptions.map((o) => (
                <option key={o.value} value={o.value} disabled={o.value !== g && s.positions.includes(o.value as never)}>{o.label}{s.specialties.includes(o.value as never) ? " ★" : ""}</option>
              ))}
            </select>
          ))}
        </div>
      </div>
      <div className="dim" style={{ fontSize: 13 }}>{s.status}</div>
      {v.open && <div style={{ fontSize: 13 }}>Covers <strong>{s.covering}</strong> prospects in this class</div>}
      {v.staffOpen && (
        <button className="btn small danger" style={{ alignSelf: "flex-start", marginTop: "auto" }} onClick={() => send({ fire: s.id }, `${s.name} let go`)}>
          Let go
        </button>
      )}
    </div>
  );
}

function HireDialog({ v, onClose }: { v: ScoutingView; onClose: () => void }) {
  return (
    <Dialog title="Hire a scout" onClose={onClose} wide>
      <div className="dim" style={{ marginBottom: 12 }}>
        Open spots: {v.openSlots.length ? v.openSlots.map((n) => `${n}-star`).join(", ") : "none (let a scout go first)"}. A scout can only fill a spot with his own stars. New scouts are available each offseason, and scouts you let go come back to this list.
      </div>
      <div className="panel flush">
        <table className="tbl" style={{ width: "100%" }}>
          <thead>
            <tr><th>Scout</th><th>Stars</th><th>Specialties</th><th /></tr>
          </thead>
          <tbody>
            {v.pool.map((s) => {
              const why = !v.staffOpen ? "Only until Week 1" : !v.openSlots.includes(s.stars) ? `No open ${s.stars}-star spot` : null;
              return (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td>{stars(s.stars)}</td>
                  <td>{s.specialties.join(", ")}</td>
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
        <h2 style={{ margin: 0 }}>Your scouts</h2>
        <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", fontSize: 14 }}>
          {v.staffOpen ? <span className="good">Changes open until Week 1</span> : <span className="dim">Staff and regions are set for this class</span>}
          <button className="btn small" onClick={() => setHiring(true)}>Scouts for hire</button>
        </div>
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        {v.staff.map((s) => (
          <ScoutCardView key={s.id} s={s} v={v} />
        ))}
        {v.openSlots.map((n, i) => (
          <div key={`open-${i}`} className="panel" style={{ flex: "1 1 220px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, minHeight: 180, borderStyle: "dashed" }}>
            <div className="dim">Open {n}-star spot</div>
            <button className="btn gold" disabled={!v.staffOpen} onClick={() => setHiring(true)}>Hire a scout</button>
          </div>
        ))}
      </div>
      {hiring && <HireDialog v={v} onClose={() => setHiring(false)} />}
    </section>
  );
}

function Timeline({ steps }: { steps: TimelineStep[] }) {
  const color = { done: "var(--good)", now: "var(--accent)", later: "var(--text-mute)" } as const;
  return (
    <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(170px, 100%), 1fr))", gap: 10, marginBottom: 16 }}>
      {steps.map((x) => (
        <div key={x.key} className="panel" style={{ padding: "10px 12px", borderColor: x.state === "now" ? "var(--accent)" : undefined, opacity: x.state === "done" ? 0.7 : 1 }}>
          <div className="label" style={{ margin: "0 0 4px", color: color[x.state] }}>{x.state === "done" ? "✓ " : x.state === "now" ? "▶ " : ""}{x.when}</div>
          <div style={{ fontSize: 13, lineHeight: 1.4 }}>{x.text}</div>
        </div>
      ))}
    </section>
  );
}

const HEAT = ["transparent", "rgba(255,255,255,0.03)", "rgba(214,170,70,0.10)", "rgba(214,170,70,0.20)"];

function RegionalBreakdown({ b, current, onPick }: { b: Breakdown; current: string; onPick: (r: string | undefined) => void }) {
  return (
    <section style={{ marginBottom: 16 }}>
      <h2 style={{ marginBottom: 6 }}>Regional Breakdown</h2>
      <div className="dim" style={{ fontSize: 13, marginBottom: 8 }}>Prospects in the big board's top 100 (and draftable, top 224) by position and region. Brighter = deeper than usual. Click a region to list its prospects.</div>
      <div className="panel flush" style={{ overflowX: "auto" }}>
        <table className="tbl" style={{ width: "100%" }}>
          <thead>
            <tr>
              <th>Pos</th>
              {b.columns.map((c) => (
                <th key={c.key} className="r">
                  {c.key === "NATIONAL" ? c.name : <button className="lnk" style={{ background: "none", border: 0, color: current === c.key ? "var(--accent)" : "inherit", font: "inherit", cursor: "pointer" }} onClick={() => onPick(current === c.key ? undefined : c.key)}>{c.name}</button>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {b.rows.map((r) => (
              <tr key={r.group}>
                <td><strong>{r.group}</strong></td>
                {r.cells.map((c, i) => (
                  <td key={i} className="r num" style={{ background: HEAT[c.heat] }}>
                    <strong>{c.top100}</strong> <span className="dim">({c.draftable})</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function FocusPicks({ v }: { v: ScoutingView }) {
  return (
    <div className="note" style={{ marginBottom: 16, fontSize: 14 }}>
      <strong>Focus picks: {v.focusLeft} of 3 left.</strong>{" "}
      {v.focusOpen ? "+30% scouted at once." : "Opens Week 13."}
      {" "}
      <label style={{ display: "inline-flex", gap: 6, alignItems: "center", marginLeft: 6 }}>
        <input type="checkbox" checked={v.autoFocus} onChange={(e) => run(() => act("scoutFocus", { auto: e.target.checked }))} />
        Auto focus
      </label>
      {v.focusPicks.length > 0 && (
        <div style={{ marginTop: 6 }}>
          {v.focusPicks.map((f) => (
            <span key={f.key} style={{ marginRight: 14 }}><ScopeIcon size={14} /> {f.pos} <A link={f.name} /> <span className="dim">{f.progress}%</span></span>
          ))}
        </div>
      )}
    </div>
  );
}

export function Scouting({ route }: ScreenProps) {
  const group = route.query.get("group") ?? "";
  const region = route.query.get("region") ?? "";
  const scouted = route.query.get("scouted") === "1";
  const focus = route.query.get("focus") === "1";
  const fits = route.query.get("fit") === "1";
  const id = route.query.get("id") ?? undefined;
  const sort = route.query.get("sort") ?? "rank";
  const dir = (route.query.get("dir") ?? "asc") as "asc" | "desc";
  const { data: v, error } = useView("scouting", { group: group || undefined, region: region || undefined, scouted, focus, fit: fits, id });
  const [shown, setShown] = useState(PAGE);
  if (!v) return <Loading error={error} />;
  const q = (extra: Record<string, string | undefined>) => ({
    group: group || undefined, region: region || undefined, scouted: scouted ? "1" : undefined, focus: focus ? "1" : undefined, fit: fits ? "1" : undefined,
    sort: sort === "rank" ? undefined : sort, dir: dir === "asc" ? undefined : dir, id, ...extra,
  });
  const nav = (extra: Record<string, string | undefined>) => go(href("/scouting", q(extra)));
  const columns = prospectColumns().map((c) =>
    c.key !== "name" ? c : { ...c, render: (r: ProspectRow) => (
      <a className="lnk" href={href("/scouting", q({ id: r.key }))} onClick={(e) => e.stopPropagation()}
        style={{ textDecoration: r.taken ? "line-through" : undefined, opacity: r.taken ? 0.55 : 1 }}>
        {r.name.label}{r.sleeper && <span className="chip" style={{ marginLeft: 6 }}>Sleeper</span>}{r.legacy && <span className="chip" style={{ marginLeft: 6 }} title={r.legacy}>Legacy</span>}
      </a>
    ) });
  if (!v.open) {
    return (
      <main className="page">
        <div className="page-head">
          <div>
            <div className="eyebrow">Scouting</div>
            <h1 className="page-title">Scouting department</h1>
            <div className="dim">Class arrives Week 1</div>
          </div>
          <a className="btn" href="#/draft">Last draft</a>
        </div>
        <Timeline steps={v.timeline} />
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
            {v.graded} graded (45%+) · {v.talent} with draft talent (90%+) · {v.fullyScouted} fully scouted.{v.lastReport ? ` ${v.lastReport}` : " Your scouts report after each week's games."}
            {v.combineOpen ? ` Combine open: ${v.workoutsLeft} private workouts left.` : ""}
          </div>
        </div>
        <a className="btn gold" href="#/draft">Draft Board</a>
      </div>
      <Timeline steps={v.timeline} />
      <HowItWorks lines={v.how} />
      <Staff v={v} />
      {v.breakdown && <RegionalBreakdown b={v.breakdown} current={region} onPick={(r) => nav({ region: r })} />}
      <FocusPicks v={v} />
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
            Focus picks only
          </label>
          <label className="field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }} title="Prospects whose scouted archetype is a Great or Good fit for your schemes">
            <input type="checkbox" checked={fits} onChange={(e) => nav({ fit: e.target.checked ? "1" : undefined })} />
            Fits my scheme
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
      <div className="dim" style={{ marginBottom: d.family.length ? 6 : 12 }}>{d.facts.join(" · ")}</div>
      {d.family.map((line, j) => (
        <div key={j} style={{ marginBottom: 12, fontWeight: 600 }}>
          <span className="chip" style={{ marginRight: 6, fontSize: 11, textTransform: "uppercase", letterSpacing: ".08em" }}>Legacy</span>
          {line.map((part, i) => (typeof part === "string" ? <span key={i}>{part}</span> : <A key={i} link={part} />))}
        </div>
      ))}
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
            <span>Archetype: <strong>{d.archetype ?? "?"}</strong> <FitBadge fit={d.fit} long /></span>
            <span>Trait: <strong>{d.trait ?? "?"}</strong></span>
            <span>Diamond grade: <DiamondDot g={d.diamond} /></span>
            <span>Dev feel: {d.feel ? <span style={{ color: FEEL[d.feel][1] }}>{FEEL[d.feel][0]}</span> : "?"}</span>
            <span>Medical: <strong>{d.medical ?? "?"}</strong></span>
          </div>
          <div className="dim" style={{ fontSize: 13, marginBottom: 6 }}>Grades compare him with this class at his position (A+ = top 3%). They show at 45% as a range like "C+ to A−", narrow to two letters at 70% ("B+ to A−"), and are exact at 100%. Key ratings are in gold.</div>
          {d.ratings.map((r) => (
            <div key={r.name} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 4px", borderBottom: "1px solid var(--row-line)" }}>
              <span style={{ color: r.key ? "var(--accent)" : undefined }}>{r.name}</span>
              <strong style={{ fontFamily: "var(--cond)", fontSize: 18 }}>{r.letter}{r.exact || r.letter === "?" ? "" : " ?"}</strong>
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
          <button className={`btn${d.focus.can ? " gold" : ""}`} disabled={!d.focus.can} style={{ justifyContent: "space-between", opacity: d.focus.can || d.focus.done ? 1 : 0.5 }}
            onClick={() => run(async () => { const why = await act("scout", d.key, "FOCUS"); if (why) throw new Error(why); })}>
            <span><ScopeIcon size={14} /> Focus pick</span>
            <span>{d.focus.why ?? "+30%"}</span>
          </button>
          <button className="btn" disabled={!d.workout.can} title="+40% and his athletic ratings exact" style={{ justifyContent: "space-between", opacity: d.workout.can ? 1 : 0.5 }}
            onClick={() => run(async () => { const why = await act("scout", d.key, "WORKOUT"); if (why) throw new Error(why); })}>
            <span>Private workout</span>
            <span>{d.workout.why ?? "+40%"}</span>
          </button>
          <button className="btn outline-gold" onClick={() => run(() => act("editBoard", d.key, d.onBoard ? { remove: true } : { add: true }))}>
            {d.onBoard ? "★ On your board" : "☆ Add to your board"}
          </button>
        </section>
      </div>
      <ScoutReports d={d} />
      <InterviewRoom d={d} />
    </Dialog>
  );
}
