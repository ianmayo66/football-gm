// The Player Card's Scan tab (specs/13-player-scan-and-readiness.md section 7): the body, readiness,
// the selected area, the practice plan and training focus, and the staff's read.
import { useEffect, useMemo, useState } from "react";
import type { BodyArea } from "../../config/config";
import type { BodyPlan, TrainingFocus } from "../../core/body";
import type { ScanView } from "../../worker/views/scan";
import { act } from "../client";
import { run } from "../actions";
import { BodyScan, strainColor, type ScanViewMode } from "./BodyScan";

export function ReadinessRing({ value, out, size = 96 }: { value: number; out: boolean; size?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return setShown(value);
    let v = 0;
    const id = setInterval(() => {
      v = Math.min(value, v + 3);
      setShown(v);
      if (v >= value) clearInterval(id);
    }, 16);
    return () => clearInterval(id);
  }, [value]);
  const r = size * 0.42;
  const c = 2 * Math.PI * r;
  const color = out ? "#FF4D6D" : readinessColor(value);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={out ? "Out: injured" : `Readiness ${value} of 100`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(79,227,255,.15)" strokeWidth={size * 0.085} />
      <circle
        cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={size * 0.085} strokeLinecap="round"
        strokeDasharray={`${out ? c : (c * shown) / 100} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ filter: `drop-shadow(0 0 6px ${color})` }}
      />
      <text x={size / 2} y={size / 2 + size * 0.1} textAnchor="middle" fill="#DDF7FF" fontFamily="var(--cond)" fontWeight={800} fontSize={out ? size * 0.22 : size * 0.3}>
        {out ? "OUT" : shown}
      </text>
    </svg>
  );
}

/** Readiness color: green-cyan when fresh, amber when loaded, red when spent. */
export function readinessColor(r: number): string {
  return strainColor(Math.max(0, Math.min(100, (100 - r) * 1.6)), 1);
}

function useTyped(text: string): string {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return setN(text.length);
    setN(0);
    const id = setInterval(() => setN((x) => (x >= text.length ? (clearInterval(id), x) : x + 1)), 22);
    return () => clearInterval(id);
  }, [text]);
  return text.slice(0, n);
}

export function PlayerScan({ id, s, name }: { id: string; s: ScanView; name: string }) {
  const hottest = useMemo(() => [...s.areas].sort((a, b) => Number(b.injured) - Number(a.injured) || b.strain - a.strain)[0]!, [s.areas]);
  const [sel, setSel] = useState<BodyArea>(hottest.id);
  const [view, setView] = useState<ScanViewMode>("auto");
  const [explode, setExplode] = useState(false);
  const [heat, setHeat] = useState(true);
  const [scanKey, setScanKey] = useState(0);
  const area = s.areas.find((a) => a.id === sel) ?? hottest;
  const typed = useTyped(s.coachLine);
  const maxWork = Math.max(1, ...s.log.map((g) => g.snaps + g.hits * 2));
  const setPlan = (plan: BodyPlan) => run(() => act("setBodyPlan", id, plan));
  const setFocus = (focus: TrainingFocus) => run(() => act("setTrainingFocus", id, focus));
  return (
    <div className="scan">
      <div className="scan-top">
        <div>
          <div className="scan-title">PLAYER SCAN</div>
          <div className="scan-sub">{name} · {s.inSeason ? (s.log.at(-1) ? `after ${s.log.at(-1)!.wk}` : "before his first game") : "offseason"}</div>
        </div>
        <div className="scan-ctl" role="group" aria-label="View controls">
          {(["auto", "front", "side", "back"] as const).map((v) => (
            <button key={v} className="scan-b" aria-pressed={view === v} onClick={() => setView(v)}>{v === "auto" ? "Auto spin" : v[0]!.toUpperCase() + v.slice(1)}</button>
          ))}
          <button className="scan-b amb" aria-pressed={explode} onClick={() => setExplode((x) => !x)}>Break it down</button>
          <button className="scan-b" aria-pressed={heat} onClick={() => setHeat((x) => !x)}>Strain heatmap</button>
          <button className="scan-b" onClick={() => setScanKey((k) => k + 1)}>Rescan</button>
        </div>
      </div>

      <div className="scan-grid">
        <section className="scan-stage" aria-label="3D body">
          <div className="scan-gridlines" />
          <BodyScan
            areas={s.areas} selected={sel} onSelect={setSel} view={view} onManual={() => setView("manual")} explode={explode} heat={heat}
            shape={{ group: s.group, heightIn: s.heightIn, weightLb: s.weightLb }} scanKey={scanKey}
          />
          <div className="scan-lines" />
          <div className="scan-corner tl">BUILD <b>{s.group}</b> · <b>{Math.floor(s.heightIn / 12)}'{s.heightIn % 12}" {s.weightLb}</b><br />AREAS <b>13</b><br />VIEW <b>{view.toUpperCase()}</b></div>
          <div className="scan-corner tr">SOURCE <b>TEAM MEDICAL</b><br />DRAG TO ROTATE</div>
          <div className="scan-corner bl">SELECTED <b>{area.name.toUpperCase()}</b><br />{area.injured ? <b style={{ color: "#FF4D6D" }}>INJURED</b> : <>STRAIN <b>{area.strain}</b></>}</div>
          <div className="scan-corner br">STRAIN <span style={{ color: "#4FE3FF" }}>■</span> low <span style={{ color: "#FFB547" }}>■</span> loaded <span style={{ color: "#FF4D6D" }}>■</span> high</div>
        </section>

        <aside className="scan-side">
          <section className="scan-panel">
            <div className="scan-h"><b>READINESS</b><span>{s.inSeason ? "game day, this week's plan" : "offseason"}</span></div>
            <div className="scan-ring">
              <ReadinessRing value={s.readiness} out={s.out} />
              <div>
                <div className="scan-verdict" style={{ color: s.out ? "#FF4D6D" : readinessColor(s.readiness) }}>{s.verdict}</div>
                <div className="scan-small">{s.verdictLine}</div>
                {s.trend !== null && !s.out && <div className="scan-small">Vs last kickoff: <b style={{ color: s.trend >= 0 ? "#5FD38A" : "#FFB547" }}>{s.trend >= 0 ? "+" : ""}{s.trend}</b> · right after the game: <b>{s.afterGame}</b></div>}
              </div>
            </div>
            {!s.out && s.inSeason && (
              <div className="scan-proj">
                <span>By kickoff on:</span>
                {(["FULL", "LIMITED", "REST"] as const).map((p) => (
                  <span key={p} className={s.thisWeek === p ? "on" : ""}>{p === "FULL" ? "Full" : p === "LIMITED" ? "Limited" : "Rest"} <b style={{ color: readinessColor(s.projected[p]) }}>{s.projected[p]}</b></span>
                ))}
              </div>
            )}
            {s.penalty > 0 && !s.out && <div className="scan-warn">At this readiness he plays {s.penalty} rating point{s.penalty === 1 ? "" : "s"} below himself, with a higher injury risk.</div>}
          </section>

          <section className="scan-panel" aria-live="polite">
            <div className="scan-h"><b>{area.name.toUpperCase()}</b><span>{area.injured ? "injured" : `strain ${area.strain}`}</span></div>
            <div className="scan-meter"><i style={{ width: `${area.injured ? 100 : area.strain}%` }} /></div>
            <p className="scan-why">{area.why}</p>
            {area.strain >= 30 && !area.injured && (
              <div className="scan-small">Back under 30: {area.weeks.FULL} wk on Full go · {area.weeks.LIMITED} on Limited · {area.weeks.REST} resting</div>
            )}
            <div className="scan-chips">
              {s.areas.map((a) => (
                <button key={a.id} className={`scan-chip${a.id === sel ? " on" : ""}${a.injured ? " hurt" : a.strain >= 55 ? " hot" : ""}`} onClick={() => setSel(a.id)}>
                  {a.name}
                </button>
              ))}
            </div>
          </section>
        </aside>
      </div>

      <div className="scan-bottom">
        <section className="scan-panel scan-coach">
          <div className="scan-orb" aria-hidden="true" />
          <div style={{ minWidth: 0 }}>
            <div className="scan-h" style={{ marginBottom: 4 }}><b>STAFF</b><span>{s.injury ?? (s.inSeason ? `this week: ${s.plans.find((p) => p.value === s.thisWeek)?.label ?? ""}` : "")}</span></div>
            <div className="scan-say">{typed}</div>
          </div>
        </section>

        <section className="scan-panel">
          <div className="scan-h"><b>LAST {Math.max(s.log.length, 1)} GAMES</b><span>snaps and hits · readiness at kickoff</span></div>
          {s.log.length === 0 ? (
            <div className="scan-small">No games yet this season.</div>
          ) : (
            <div className="scan-bars">
              {s.log.map((g) => (
                <div key={g.wk} title={`${g.wk}: ${g.snaps} snaps, ${g.hits} hits, readiness ${g.r} at kickoff`}>
                  <span className="r" style={{ color: readinessColor(g.r) }}>{g.r}</span>
                  <i className="h" style={{ height: `${(g.hits * 2 * 100) / maxWork}%` }} />
                  <i style={{ height: `${(g.snaps * 100) / maxWork}%` }} />
                  <span>{g.wk}</span>
                </div>
              ))}
            </div>
          )}
          <div className="scan-legend"><span><i style={{ background: "#4FE3FF" }} />Snaps</span><span><i style={{ background: "#FFB547" }} />Hits</span></div>
        </section>

        <section className="scan-panel">
          <div className="scan-h"><b>RECOVERY PLAN</b><span>{s.editable ? "your call" : "their staff"}</span></div>
          {s.editable ? (
            <>
              <div className="scan-opts" role="radiogroup" aria-label="Practice plan">
                {s.plans.map((p) => (
                  <button key={p.value} role="radio" aria-checked={s.plan === p.value} className={`scan-b${p.value === "REST" ? " amb" : ""}`} aria-pressed={s.plan === p.value} title={p.help} onClick={() => setPlan(p.value)}>{p.label}</button>
                ))}
              </div>
              <div className="scan-small">{s.plans.find((p) => p.value === s.plan)?.help}</div>
              <div className="scan-h" style={{ marginTop: 12 }}><b>TRAINING FOCUS</b><span>Full go weeks only</span></div>
              <div className="scan-opts" role="radiogroup" aria-label="Training focus">
                {s.focuses.map((f) => (
                  <button key={f.value} role="radio" aria-checked={s.focus === f.value} className="scan-b" aria-pressed={s.focus === f.value} title={f.help} onClick={() => setFocus(f.value)}>{f.label}</button>
                ))}
              </div>
              <div className="scan-small">{s.focuses.find((f) => f.value === s.focus)?.help} {s.focus !== "BALANCED" && s.focusLine}</div>
            </>
          ) : (
            <div className="scan-small">This week: {s.plans.find((p) => p.value === s.thisWeek)?.label}. Only his own team sets his plan.</div>
          )}
        </section>
      </div>
      <p className="scan-foot">Strain builds from snaps and hits in games (more with age) and fades each practice week: most on Rest, least on Full go. Readiness under {75} costs rating points on game day and raises injury risk. A strained area is where an injury is likeliest to land.</p>
    </div>
  );
}
