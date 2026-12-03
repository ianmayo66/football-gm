// Draft results ("2027 Rd 1 #19" links) and pick detail ("2028 2nd" in a trade), from the section 3a link table.
import { useEffect } from "react";
import type { ScreenProps } from ".";
import type { DraftResultRow } from "../../worker/views/picks";
import { useView } from "../client";
import { DevBadge } from "../components/Badges";
import { FilterBar, Loading } from "../components/Controls";
import { A } from "../components/Link";
import { SortableTable, type Column, posSort } from "../components/Table";
import { Monogram } from "../components/Monogram";
import { TIER_COLORS, ratingTier } from "../theme";
import { openDraftNight } from "../events/store";
import "../styles/events.css";
import { go, href } from "../router";

const ovrTone = (v: number | null) => (v === null ? undefined : TIER_COLORS[ratingTier(v)]);

/** An OVR chip, colored by rating tier (the profile's tiers). */
function Ovr({ v, delta }: { v: number | null; delta?: number | null }) {
  if (v === null) return <span className="mute">—</span>;
  return (
    <span className="dr-ovr" style={{ ["--tier" as string]: ovrTone(v) }}>
      {v}
      {delta ? <small className={delta > 0 ? "up" : "down"}>{delta > 0 ? `+${delta}` : delta}</small> : null}
    </span>
  );
}

/**
 * The draft recap (Ian, 2026-12-03; spec 11 section 5.13a): every pick in order with his draft-day OVR,
 * sortable on any column and filtered by round, team, position, your picks or steals and reaches;
 * every team's class graded. The filters live in the page address.
 */
export function DraftResults({ route }: ScreenProps) {
  const q = route.query;
  const season = q.get("season");
  const pick = q.get("pick");
  const round = q.get("round") ?? "";
  const team = q.get("team") ?? "";
  const pos = q.get("pos") ?? "";
  const only = q.get("only") ?? "";
  const { data: v, error } = useView("draftResults", { season: season ? Number(season) : undefined, pick: pick ? Number(pick) : undefined });
  useEffect(() => {
    if (v && pick) document.querySelector("tr.mine")?.scrollIntoView({ block: "center" });
  }, [v, pick]);
  if (!v) return <Loading error={error} />;
  const set = (k: string, val: string) => go(href("/draft/results", { season, round, team, pos, only, [k]: val }));
  const rows = v.rows.filter((r) => (!round || r.round === Number(round)) && (!team || r.teamId === team) && (!pos || r.group === pos)
    && (only !== "mine" || r.mine) && (only !== "steal" || r.value === "Steal") && (only !== "reach" || r.value === "Reach"));
  const cols: Column<DraftResultRow>[] = [
    { key: "pick", label: "Pick", render: (r) => <strong className="num">{r.overall}</strong>, sort: (r) => r.overall, descFirst: false },
    { key: "round", label: "Rd", render: (r) => r.round, sort: (r) => r.round * 1000 + r.inRound, descFirst: false },
    { key: "inRound", label: "Rd pick", render: (r) => <span className="dim">{r.inRound}</span>, sort: (r) => r.inRound, descFirst: false, title: "His pick within the round" },
    { key: "team", label: "Team", render: (r) => <span className="dr-team"><Monogram abbrev={r.team.label} teamId={r.teamId} size={22} inline /><A link={r.team} />{r.traded && <span className="dr-tr" title="This pick came in a trade">via trade</span>}</span>, sort: (r) => r.team.label, descFirst: false },
    { key: "player", label: "Player", render: (r) => <span style={{ fontWeight: r.picked || r.mine ? 800 : 600, color: r.picked ? "var(--accent)" : undefined }}><A link={r.player} /></span>, sort: (r) => r.player.label, descFirst: false },
    { key: "pos", label: "Pos", render: (r) => r.pos, sort: (r) => posSort(r.pos), descFirst: false },
    { key: "college", label: "College", render: (r) => <span className="dim">{r.college}</span>, sort: (r) => r.college, descFirst: false },
    { key: "draftOvr", label: "Draft OVR", render: (r) => <Ovr v={r.draftOvr} />, sort: (r) => r.draftOvr ?? -1, align: "r", title: "His OVR the day he was drafted" },
    ...(v.live ? [] : [
      { key: "ovr", label: "OVR now", render: (r) => <Ovr v={r.ovr} delta={r.ovr !== null && r.draftOvr !== null ? r.ovr - r.draftOvr : null} />, sort: (r) => r.ovr ?? -1, align: "r" },
      { key: "dev", label: "Dev", render: (r) => <DevBadge dev={r.dev} /> },
    ] as Column<DraftResultRow>[]),
    { key: "board", label: "Board", render: (r) => (r.board === null ? <span className="mute">—</span> : <span className="num dim">#{r.board}</span>), sort: (r) => r.board ?? 9999, descFirst: false, title: "His big-board rank going into the draft" },
    { key: "value", label: "Value", render: (r) => (r.value ? <span className={`dr-val ${r.value === "Steal" ? "steal" : "reach"}`}>{r.value}</span> : ""), sort: (r) => (r.board === null ? 0 : r.overall - r.board) },
    ...(v.live ? [] : [{ key: "now", label: "Plays for", render: (r) => (r.now ? <A link={r.now} /> : <span className="mute">{r.status}</span>), sort: (r) => r.now?.label ?? "~" }] as Column<DraftResultRow>[]),
  ];
  const mineGrade = v.grades.find((g) => g.mine);
  const yours = v.rows.filter((r) => r.mine);
  const yearNum = v.season?.kind === "season" ? v.season.season : null;
  return (
    <main className="page draft-recap">
      <div className="page-head">
        <div>
          <div className="eyebrow">Draft recap{v.live && <span className="dr-live"><i /> Live</span>}</div>
          <h1 className="page-title">{v.season?.label ?? "Draft recap"}</h1>
          {!v.empty && <div className="dim" style={{ marginTop: 4 }}>{v.rows.length} picks{v.live ? " so far" : ""} · {v.rounds.length} round{v.rounds.length === 1 ? "" : "s"}{mineGrade ? <> · your class: <strong>{mineGrade.grade}</strong></> : null}</div>}
        </div>
        <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
          {v.live && <button className="btn gold" onClick={openDraftNight}>▶ Draft Night</button>}
          {v.live && <a className="btn" href="#/draft">Draft Room</a>}
          {v.years.length > 0 && (
            <FilterBar filters={[{ key: "season", label: "Draft", value: String(yearNum ?? ""), options: v.years.map((y) => ({ value: String(y.value), label: String(y.label) })) }]} onChange={(_, s) => go(href("/draft/results", { season: s }))} />
          )}
        </div>
      </div>
      {v.empty ? (
        <p className="dim">{v.empty}</p>
      ) : (
        <>
          {!v.live && v.grades.length > 0 && (
            <section className="dr-grades" aria-label="Team draft grades">
              {v.grades.map((g, i) => (
                <button key={g.teamId} type="button" className={`dr-grade${g.mine ? " mine" : ""}${team === g.teamId ? " on" : ""}`} onClick={() => set("team", team === g.teamId ? "" : g.teamId)} title={`${g.team.label}: ${g.picks} picks, average draft OVR ${g.avgOvr}, ${g.over >= 0 ? "+" : ""}${g.over} OVR over their slots`}>
                  <span className="rk num">{i + 1}</span>
                  <Monogram abbrev={g.team.label} teamId={g.teamId} size={28} inline />
                  <span className={`gr g-${g.grade.charAt(0)}`}>{g.grade}</span>
                  <span className="sub num">{g.avgOvr.toFixed(1)} avg</span>
                </button>
              ))}
            </section>
          )}
          {yours.length > 0 && (
            <section className="panel dr-yours">
              <div className="eyebrow">Your class{mineGrade ? ` · grade ${mineGrade.grade}` : ""}</div>
              <div className="dr-cards">
                {yours.map((r) => (
                  <div key={r.key} className="dr-card">
                    <span className="dim num">Rd {r.round} · #{r.overall}</span>
                    <strong><A link={r.player} /></strong>
                    <span className="dim">{r.pos} · {r.college}</span>
                    <Ovr v={r.draftOvr} />
                  </div>
                ))}
              </div>
            </section>
          )}
          <div className="dr-filters">
            <div className="pills" role="tablist" aria-label="Round">
              {[{ value: "", label: "All rounds" }, ...v.rounds.map((n) => ({ value: String(n), label: `Rd ${n}` }))].map((o) => (
                <button key={o.value} role="tab" aria-selected={round === o.value} className={`pill${round === o.value ? " on" : ""}`} onClick={() => set("round", o.value)}>{o.label}</button>
              ))}
            </div>
            <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
              <FilterBar
                filters={[
                  { key: "team", label: "Team", value: team, options: [{ value: "", label: "All teams" }, ...v.teams] },
                  { key: "pos", label: "Position", value: pos, options: [{ value: "", label: "All positions" }, ...v.groups.map((g) => ({ value: g, label: g }))] },
                  { key: "only", label: "Show", value: only, options: [{ value: "", label: "Every pick" }, { value: "mine", label: "My picks" }, { value: "steal", label: "Steals" }, { value: "reach", label: "Reaches" }] },
                ]}
                onChange={set}
              />
              {(round || team || pos || only) && <button className="btn small" onClick={() => go(href("/draft/results", { season }))}>Clear filters</button>}
            </div>
          </div>
          <section className="panel flush">
            <div className="table-wrap">
              <SortableTable columns={cols} rows={rows} rowKey={(r) => r.key} defaultSort={{ col: "pick", dir: "asc" }} mine={(r) => (pick ? r.picked : r.mine)} empty="No picks match these filters." />
            </div>
          </section>
          <p className="mute" style={{ fontSize: 13 }}>
            Draft OVR is his rating the day he was picked. Steal: he went {DRAFT_RECAP_NOTE.steal}. Reach: the other way. Class grades compare each team's draft-day OVR with what the same slots brought in this draft.
          </p>
        </>
      )}
    </main>
  );
}

const DRAFT_RECAP_NOTE = { steal: "well after his big-board rank (half again as late, and at least 8 picks)" };

export function PickDetail({ route }: ScreenProps) {
  const [, season, round, original] = route.parts;
  const { data: v, error } = useView("pick", { season: Number(season), round: Number(round), original: original ?? "" });
  if (!v) return <Loading error={error} />;
  const rows: [string, React.ReactNode][] = [
    ["Original team", <A link={v.original} />],
    ["Owned by", v.owner ? <A link={v.owner} /> : "—"],
    ["Slot", v.slot ?? "—"],
    ...(v.taken ? ([["Taken", <span><A link={v.taken.player} /> <span className="dim">({v.taken.pos}, now {v.taken.ovr} OVR{v.taken.now ? ", " : ""}{v.taken.now && <A link={v.taken.now} />})</span> · <A link={v.taken.pick} gold /></span>]] as [string, React.ReactNode][]) : []),
  ];
  return (
    <main className="page" style={{ maxWidth: 760 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">Draft pick · <A link={v.draft} gold /></div>
          <h1 className="page-title">{v.title}</h1>
        </div>
      </div>
      <section className="panel">
        {rows.map(([k, val]) => (
          <div key={k} style={{ display: "grid", gridTemplateColumns: "160px 1fr", gap: 16, padding: "10px 0", borderTop: "1px solid var(--row-line)" }}>
            <span className="dim">{k}</span>
            <span>{val}</span>
          </div>
        ))}
        {v.note && <p className="mute" style={{ marginBottom: 0 }}>{v.note}</p>}
      </section>
    </main>
  );
}
