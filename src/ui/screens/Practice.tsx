// Weekly practice, Madden style (specs/13-player-scan-and-readiness.md section 10): pads (intensity),
// reps, the 3 focus players, each player's plan and workout, and last week's practice recap.
import type { ScreenProps } from ".";
import type { BodyPlan, TrainingFocus } from "../../core/body";
import type { PracticeIntensity, PracticeReps } from "../../core/model/types";
import type { PracticeRow } from "../../worker/views/practice";
import { run } from "../actions";
import { act, useView } from "../client";
import { DevBadge } from "../components/Badges";
import { MiniCard } from "../components/Cards";
import { Loading } from "../components/Controls";
import { A } from "../components/Link";
import { readinessColor } from "../components/PlayerScan";
import { SortableTable, type Column, posSort } from "../components/Table";
import { href } from "../router";

const must = (p: Promise<unknown>) => p;

function Star({ on, label, disabled, onClick }: { on: boolean; label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button className={`prac-star${on ? " on" : ""}`} aria-pressed={on} aria-label={label} title={label} disabled={disabled}
      onClick={(e) => { e.stopPropagation(); onClick(); }}>
      {on ? "★" : "☆"}
    </button>
  );
}

function Ready({ value, out }: { value: number; out: boolean }) {
  if (out) return <span className="bad" style={{ fontWeight: 700 }}>OUT</span>;
  return <strong className="deepen" style={{ color: readinessColor(value) }}>{value}</strong>;
}

export function Practice({ route }: ScreenProps) {
  const team = route.query.get("team") ?? undefined;
  const { data: v, error } = useView("practice", { team });
  if (!v) return <Loading error={error} />;
  const full = v.focus.length >= v.focusSlots;
  // Ian, 2026-12-09: focus players are set once this week's practice has run.
  const focusLocked = v.run?.state === "done";
  const runPractice = () => run(() => must(act("runPractice")), `${v.run?.week ?? "This week's"} practice is done`);
  const toggle = (r: PracticeRow) => run(() => must(act("toggleFocusPlayer", r.id)), r.focus ? `${r.player.label} is off the focus list` : `${r.player.label} is a focus player`);
  const setIntensity = (intensity: PracticeIntensity) => run(() => must(act("setPractice", { intensity })));
  const setReps = (reps: PracticeReps) => run(() => must(act("setPractice", { reps })));

  const cols: Column<PracticeRow>[] = [];
  if (v.editable) {
    cols.push({
      key: "star", label: "Focus", title: `Focus players get ×${v.focusMult} weekly XP`, sort: (r) => Number(r.focus),
      render: (r) => <Star on={r.focus} disabled={focusLocked || (!r.focus && full)} label={focusLocked ? "Practice is done: focus players are set for this week" : r.focus ? `Remove ${r.player.label} from focus` : full ? "All focus slots are used" : `Make ${r.player.label} a focus player`} onClick={() => toggle(r)} />,
    });
  }
  cols.push(
    {
      key: "name", label: "Player", sort: (r) => r.player.label, descFirst: false,
      render: (r) => (
        <span style={{ whiteSpace: "nowrap" }}>
          <A link={r.player} />
          {r.starter && <span className="chip" style={{ marginLeft: 8 }}>Starter</span>}
          {r.practiceSquad && <span className="chip" style={{ marginLeft: 8, opacity: 0.7 }}>PS</span>}
        </span>
      ),
    },
    { key: "pos", label: "Pos", render: (r) => r.pos, sort: (r) => posSort(r.pos), descFirst: false },
    { key: "age", label: "Age", align: "r", render: (r) => r.age, sort: (r) => r.age },
    { key: "ovr", label: "OVR", align: "r", render: (r) => <strong>{r.ovr}</strong>, sort: (r) => r.ovr },
    { key: "dev", label: "Dev", render: (r) => <DevBadge dev={r.dev} />, sort: (r) => ["UNKNOWN", "BRONZE", "SILVER", "GOLD", "DIAMOND"].indexOf(r.dev) },
    {
      key: "ready", label: "Ready → kickoff", title: "Readiness now, and at kickoff after this week's practice", sort: (r) => (r.out ? -1 : r.kickoff), descFirst: false,
      render: (r) => r.out ? <span className="bad" style={{ fontWeight: 700 }}>{r.status}</span> : (
        <span style={{ whiteSpace: "nowrap" }}><span className="dim">{r.now}</span> → <Ready value={r.kickoff} out={false} /></span>
      ),
    },
  );
  if (v.editable) {
    cols.push(
      {
        key: "plan", label: "Plan", sort: (r) => r.plan, descFirst: false,
        render: (r) => (
          <select className="ready-select" aria-label={`Practice plan for ${r.player.label}`} value={r.plan} onClick={(e) => e.stopPropagation()}
            onChange={(e) => run(() => must(act("setBodyPlan", r.id, e.target.value as BodyPlan)))}>
            {v.plans.map((p) => <option key={p.value} value={p.value} title={p.help}>{p.value === "AUTO" && v.inSeason && !r.out && !r.practiceSquad ? `Staff: ${r.status}` : p.label}</option>)}
          </select>
        ),
      },
      {
        key: "workout", label: "Workout", title: "Weight-room focus: Strength, Speed or Conditioning", sort: (r) => r.workout, descFirst: false,
        render: (r) => (
          <select className="ready-select" aria-label={`Workout for ${r.player.label}`} value={r.workout} onClick={(e) => e.stopPropagation()}
            onChange={(e) => run(() => must(act("setTrainingFocus", r.id, e.target.value as TrainingFocus)))}>
            {v.workouts.map((f) => <option key={f.value} value={f.value} title={f.help}>{f.label}</option>)}
          </select>
        ),
      },
    );
  }
  cols.push(
    { key: "last", label: "Last wk XP", align: "r", sort: (r) => r.lastXp, render: (r) => (r.lastXp ? r.lastXp.toLocaleString() : <span className="dim">—</span>) },
    { key: "season", label: "Season XP", align: "r", sort: (r) => r.seasonXp, render: (r) => r.seasonXp.toLocaleString() },
    {
      key: "next", label: "Next upgrade", title: "Progress toward his next upgrade point", sort: (r) => r.upgradePct,
      render: (r) => (
        <span className="prac-next" title={r.toNext === null ? "Maxed out" : `${r.toNext.toLocaleString()} XP to his next upgrade point`}>
          <span className="bar"><span style={{ width: `${r.upgradePct}%`, background: "var(--accent)" }} /></span>
          <span className="dim">{r.toNext === null ? "max" : `${r.toNext.toLocaleString()} XP`}</span>
        </span>
      ),
    },
  );

  const rc = v.recap;
  return (
    <main className="page practice">
      <div className="page-head">
        <div>
          <div className="eyebrow">Team · Weekly practice</div>
          <h1 className="page-title">{v.title === "Season over" ? v.title : `${v.title} practice`}</h1>
          <div className="dim" style={{ marginTop: 6, maxWidth: 760 }}>
            {v.opponent && <strong style={{ color: "var(--text)" }}>{v.opponent}. </strong>}
            {v.outlook.staffLine}
            {v.inSeason && (v.outlook.resting || v.outlook.limited) ? ` ${v.outlook.limited} on a Limited week, ${v.outlook.resting} resting.` : ""}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <a className="btn" href={href("/readiness")}>Readiness</a>
          <a className="btn" href={href("/upgrades")}>Upgrades</a>
        </div>
      </div>

      {v.run && (
        // Ian, 2026-12-09: practice is a step he runs, not something the sim does for him.
        <section className={`panel prac-run ${v.run.state}`} aria-labelledby="prac-run-h">
          <div>
            <h2 id="prac-run-h">
              {v.run.state === "done" ? <><span aria-hidden="true">✓ </span>{v.run.week} practice is done</> : v.run.state === "closed" ? `${v.run.week}: your game is played` : `Run ${v.run.week} practice`}
            </h2>
            <div className="dim">
              {v.run.state === "ready"
                ? `Set pads, reps and up to ${v.focusSlots} focus players, then run it. Readiness, workout gains and any practice injuries happen when you press the button.${v.run.auto ? " (Settings: your staff runs it for you if you sim first.)" : " If you kick off or sim first, you'll be asked."}`
                : v.run.state === "done"
                  ? "Your players' readiness below is where they'll be at kickoff. XP from practice is paid with the week's games."
                  : "Next week's practice opens once you sim the rest of this week."}
            </div>
          </div>
          {v.run.state === "ready" && (
            <button className="btn gold prac-run-btn" onClick={runPractice}>
              Run practice ▸
            </button>
          )}
        </section>
      )}

      <div className="prac-top">
        <section className="panel prac-box" aria-labelledby="prac-int">
          <div className="prac-h"><h2 id="prac-int">Intensity</h2><span className={`prac-now ${v.pads === "HALF_PADS" ? "half" : "full"}`}>This week: {v.pads === "HALF_PADS" ? "Half Pads" : "Full Pads"}</span></div>
          <div className="prac-opts" role="radiogroup" aria-label="Practice intensity">
            {v.intensities.map((o) => (
              <button key={o.value} role="radio" aria-checked={v.intensity === o.value} className={`prac-opt${v.intensity === o.value ? " on" : ""}`} disabled={!v.editable} onClick={() => setIntensity(o.value)}>
                <b>{o.label}</b>
                <span>{o.help}</span>
              </button>
            ))}
          </div>
        </section>
        <section className="panel prac-box" aria-labelledby="prac-reps">
          <div className="prac-h"><h2 id="prac-reps">Reps</h2><span className="dim">Who takes the practice snaps</span></div>
          <div className="prac-opts" role="radiogroup" aria-label="Practice reps">
            {v.repsOptions.map((o) => (
              <button key={o.value} role="radio" aria-checked={v.reps === o.value} className={`prac-opt${v.reps === o.value ? " on" : ""}`} disabled={!v.editable} onClick={() => setReps(o.value)}>
                <b>{o.label}</b>
                <span>{o.help}</span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <section className="panel prac-box" aria-labelledby="prac-focus" style={{ marginTop: 20 }}>
        <div className="prac-h">
          <h2 id="prac-focus">Focus players <span className="dim" style={{ fontWeight: 600, marginLeft: 8 }}>{v.focus.length}/{v.focusSlots}</span></h2>
          <span className="dim">×{v.focusMult} weekly XP: practice, snaps, stats and goals. Change them any week.</span>
        </div>
        <div className="prac-slots">
          {Array.from({ length: v.focusSlots }, (_, i) => v.focus[i]).map((f, i) => f ? (
            <div key={f.id} className="prac-slot">
              <MiniCard card={f.card} width={124} />
              <div className="prac-slot-body">
                <div className="dim prac-k">Focus {i + 1}</div>
                <div className="prac-slot-name"><A link={f.player} /></div>
                <div className="dim">{f.pos} · {f.age} yrs · {f.status}</div>
                <div className="prac-stat"><span>Last week</span><b>{f.lastXp ? `${f.lastXp.toLocaleString()} XP` : "—"}</b></div>
                <div className="prac-stat"><span>Season</span><b>{f.seasonXp.toLocaleString()} XP</b></div>
                <div className="prac-next wide" title={f.toNext === null ? "Maxed out" : `${f.toNext.toLocaleString()} XP to his next upgrade point`}>
                  <span className="bar"><span style={{ width: `${f.upgradePct}%`, background: "var(--accent)" }} /></span>
                  <span className="dim">{f.toNext === null ? "Maxed" : `${f.toNext.toLocaleString()} XP to next upgrade`}</span>
                </div>
                {v.editable && !focusLocked && <button className="btn small" onClick={() => toggle(f)}>Remove</button>}
              </div>
            </div>
          ) : (
            <div key={`open-${i}`} className="prac-slot open">
              <div className="prac-slot-empty">
                <span className="prac-plus" aria-hidden="true">☆</span>
                <b>Open slot</b>
                <span className="dim">Tap a star in the roster below to train a player here.</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {rc && (
        <section className="panel prac-box" aria-labelledby="prac-recap" style={{ marginTop: 20 }}>
          <div className="prac-h"><h2 id="prac-recap">Practice recap · {rc.label}</h2><span className="dim">{rc.intensity}{rc.auto ? " (staff call)" : ""} · {rc.reps} reps</span></div>
          <div className="prac-recap">
            <div className="prac-tile"><span>Team XP</span><b>{rc.totalXp.toLocaleString()}</b></div>
            <div className="prac-tile"><span>Starters recovered</span><b className={rc.starterRecovery >= 0 ? "good" : "bad"}>{rc.starterRecovery >= 0 ? "+" : ""}{rc.starterRecovery}</b></div>
            <div className="prac-tile"><span>Practice injuries</span><b className={rc.injuries.length ? "bad" : "good"}>{rc.injuries.length}</b></div>
            <div className="prac-tile"><span>Workout gains</span><b>{rc.gains.length}</b></div>
          </div>
          <div className="prac-recap-lists">
            <div>
              <div className="prac-k">Top XP</div>
              <ol className="prac-list">
                {rc.top.map((t) => <li key={t.player.label}><A link={t.player} /> <span className="dim">{t.pos}</span>{t.focus && <span className="prac-mini-star" title="Focus player">★</span>}<b>{t.xp.toLocaleString()}</b></li>)}
                {!rc.top.length && <li className="dim">XP shows here after the week is played.</li>}
              </ol>
            </div>
            <div>
              <div className="prac-k">Injuries and gains</div>
              <ul className="prac-list">
                {rc.injuries.map((i) => <li key={`i-${i.player.label}`}><A link={i.player} /> <span className="dim">{i.pos}</span><b className="bad">{i.type}, 1 wk</b></li>)}
                {rc.gains.map((g) => <li key={`g-${g.player.label}`}><A link={g.player} /><b className="good">{g.text}</b></li>)}
                {!rc.injuries.length && !rc.gains.length && <li className="dim">No practice injuries. No workout gains this week.</li>}
              </ul>
            </div>
          </div>
        </section>
      )}

      <section style={{ marginTop: 20 }}>
        <div className="section-head"><h2>Roster</h2><span className="dim" style={{ fontSize: 14 }}>Star up to {v.focusSlots} focus players. Plan and workout are per player.</span></div>
        <div className="panel flush">
          <SortableTable columns={cols} rows={v.rows} rowKey={(r) => r.id} defaultSort={v.editable ? { col: "star", dir: "desc" } : undefined} />
        </div>
      </section>
      <div className="dim" style={{ fontSize: 13, marginTop: 12, maxWidth: 860 }}>
        {v.plans.map((p) => <div key={p.value}><strong style={{ color: "var(--text-soft)" }}>{p.label}:</strong> {p.help}</div>)}
        {v.workouts.filter((w) => w.value !== "BALANCED").map((w) => <div key={w.value}><strong style={{ color: "var(--text-soft)" }}>{w.label} workout:</strong> {w.help}</div>)}
      </div>
    </main>
  );
}
