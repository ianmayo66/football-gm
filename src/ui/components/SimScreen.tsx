// The sim screen (playtest 3; spec 11 section 3b): instead of staring at the same page after pressing
// Sim, a full-screen view shows the week's scores landing one by one, your result with its breakdown,
// the headlines, and a week-by-week strip. It stays up with the summary until Continue.
import { useEffect, useRef } from "react";
import type { SimScore } from "../../worker/views/simProgress";
import { closeSimScreen, stopSim, useSimScreen } from "../simScreen";
import { useSimPrefs } from "../simStyle";
import { canShow } from "../show/canShow";
import { SimShow } from "./SimShow";
import { GameBroadcast } from "./GameBroadcast";
import { BreakdownPanel } from "./Breakdown";
import { A } from "./Link";
import { WEEKLY_RECAP_SHOW } from "../../config/config";
import { useRecapPrefs } from "../recap/prefs";
import { openRecap } from "../recap/store";
import { prepareVoice, voiceReady } from "../recap/voice";
import { getView } from "../client";

function ScoreChip({ s, fresh }: { s: SimScore; fresh?: boolean }) {
  const homeWon = s.home.score > s.away.score;
  const awayWon = s.away.score > s.home.score;
  return (
    <A link={s.box}>
      <span className={`sim-chip${s.user ? " user" : ""}${fresh ? " fresh" : ""}`}>
        <span className="row1">
          <i style={{ background: s.away.color }} />
          <b className={awayWon ? "" : "dim"}>{s.away.abbrev}</b>
          <span className={`num${awayWon ? "" : " dim"}`}>{s.away.score}</span>
        </span>
        <span className="row1">
          <i style={{ background: s.home.color }} />
          <b className={homeWon ? "" : "dim"}>{s.home.abbrev}</b>
          <span className={`num${homeWon ? "" : " dim"}`}>{s.home.score}</span>
        </span>
        <span className="tag">{s.ot ? "Final/OT" : "Final"}</span>
      </span>
    </A>
  );
}

/** The last regular-season week this sim played, which the weekly recap can show (section 3c). */
function recapWeekOf(weeks: { label: string }[]): number | null {
  for (let i = weeks.length - 1; i >= 0; i--) {
    const m = /^Week (\d+)$/.exec(weeks[i]!.label);
    if (m) return Number(m[1]);
  }
  return null;
}

export function SimScreen() {
  const s = useSimScreen();
  const recap = useRecapPrefs();
  // Switched off for now (WEEKLY_RECAP_SHOW): no button, no auto-play, no voice recording.
  const recapWeek = WEEKLY_RECAP_SHOW && !s.running ? recapWeekOf(s.weeks) : null;
  // "Play automatically": the recap starts once when the sim finishes.
  const autoPlayed = useRef<string | null>(null);
  const prefs = useSimPrefs();
  const showing = prefs.style !== "classic" && !s.full && canShow();
  useEffect(() => {
    if (!s.open || s.running || recapWeek == null || recap.mode !== "auto" || showing) return;
    const id = `${s.weeks.length}-${recapWeek}`;
    if (autoPlayed.current === id) return;
    autoPlayed.current = id;
    openRecap(recapWeek);
  }, [s.open, s.running, recapWeek, recap.mode, s.weeks.length, showing]);
  useEffect(() => {
    if (!s.open) autoPlayed.current = null;
  }, [s.open]);
  // With the host voice downloaded, record this week's lines now so the recap has them when it opens.
  useEffect(() => {
    if (!s.open || s.running || recapWeek == null || recap.mode === "off" || !recap.voice || !voiceReady()) return;
    let live = true;
    getView("recap", { week: recapWeek }).then((v) => live && prepareVoice(v, recap.host), () => undefined);
    return () => { live = false; };
  }, [s.open, s.running, recapWeek, recap.mode, recap.voice, recap.host]);
  useEffect(() => {
    if (!s.open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" || (e.key === "Enter" && !s.running)) closeSimScreen();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [s.open, s.running]);
  if (!s.open) return null;
  // Kick off (Ian, 2026-12-03): your game as a broadcast, unless it's switched off, the sim was stopped
  // before it, or the full summary was asked for.
  const lastUserWeek = [...s.weeks].reverse().find((w) => w.user);
  if (s.mode === "game" && prefs.broadcast && !s.full && (s.running || lastUserWeek)) return <GameBroadcast s={s} />;
  // The light show (section 3d) unless Classic is chosen, the device can't draw it, or the user asked for the full summary.
  if (showing && prefs.style !== "classic") return <SimShow s={s} style={prefs.style} recapWeek={recap.mode !== "off" ? recapWeek : null} autoRecap={recap.mode === "auto"} />;
  const last = s.weeks[s.weeks.length - 1];
  const scores = s.live.length ? s.live : (last?.scores ?? []);
  const scoresLabel = s.live.length ? s.label : (last?.label ?? s.label);
  const lastUser = [...s.weeks].reverse().find((w) => w.user);
  const pct = s.total ? Math.min(100, Math.round(((s.running ? s.step + s.live.length / 16 : s.total) / s.total) * 100)) : 0;
  const wins = s.weeks.filter((w) => w.user?.result === "W").length;
  const losses = s.weeks.filter((w) => w.user?.result === "L").length;
  const ties = s.weeks.filter((w) => w.user?.result === "T").length;
  const runLine = s.weeks.some((w) => w.user) ? `${wins}-${losses}${ties ? `-${ties}` : ""} in this sim` : "";
  return (
    // Following a link (a box score, a story) closes the screen once the sim is done.
    <div className="sim-screen" role="dialog" aria-modal="true" aria-label={s.running ? "Sim in progress" : "Sim complete"} onClickCapture={(e) => !s.running && (e.target as HTMLElement).closest("a") && closeSimScreen()}>
      <div className="sim-inner">
        <header className="sim-head">
          <div>
            <div className="eyebrow">{s.running ? (s.stopping ? "Stopping after this week…" : "Simming") : "Sim complete"}</div>
            <h1 className="page-title">{s.running ? s.label : last ? `Through ${last.label}` : "Done"}</h1>
            <div className="dim" style={{ marginTop: 4 }}>
              {[
                s.total > 1 ? `${Math.min(s.step, s.total)} of ${s.total} ${s.label.startsWith("Week") || s.label.startsWith("Preseason") ? "weeks" : "rounds"}` : "",
                last?.record ? `Record ${last.record}` : "",
                runLine,
                s.phases.length ? `Now: ${s.phases[s.phases.length - 1]}` : "",
              ].filter(Boolean).join(" · ")}
            </div>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            {s.running ? (
              <button className="btn" disabled={s.stopping} onClick={stopSim}>
                Stop
              </button>
            ) : (
              <>
                {lastUser?.user && (
                  <A link={lastUser.user.box}>
                    <span className="btn">Box score</span>
                  </A>
                )}
                {recapWeek != null && recap.mode !== "off" && (
                  <button className="btn gold" onClick={() => openRecap(recapWeek)}>
                    ▶ Week {recapWeek} recap
                  </button>
                )}
                <button className={recapWeek != null && recap.mode !== "off" ? "btn" : "btn gold"} autoFocus onClick={closeSimScreen}>
                  Continue
                </button>
              </>
            )}
          </div>
        </header>
        <div className="sim-progress" aria-hidden="true">
          <div style={{ width: `${pct}%` }} />
        </div>

        <div className="sim-grid">
          <section className="panel sim-scores">
            <h2>{scoresLabel} scores</h2>
            {scores.length === 0 && <div className="dim">Kickoff…</div>}
            <div className="sim-chips">
              {scores.map((x, i) => (
                <ScoreChip key={x.id} s={x} fresh={s.live.length > 0 && i === scores.length - 1} />
              ))}
            </div>
          </section>

          <div className="sim-main">
            {lastUser?.user ? (
              <section className={`panel sim-result ${lastUser.user.result === "W" ? "win" : lastUser.user.result === "L" ? "loss" : ""}`}>
                <div className="eyebrow">{lastUser.label} · your game</div>
                <div className="sim-result-line">
                  <span className="wl">{lastUser.user.result}</span>
                  <span>{lastUser.user.line}</span>
                </div>
              </section>
            ) : (
              <section className="panel">
                <div className="eyebrow">Your game</div>
                <div className="dim" style={{ marginTop: 6 }}>{s.running ? "Your game is coming up…" : "Your team didn't play."}</div>
              </section>
            )}
            {lastUser?.user?.breakdown && <BreakdownPanel b={lastUser.user.breakdown} compact />}
          </div>

          <section className="panel sim-feed">
            <h2>Around the league</h2>
            {s.feed.length === 0 && <div className="dim">No headlines yet.</div>}
            {s.feed.map((h) => (
              <div key={h.key} className={`sim-news ${h.tone}`}>
                <span className="mute">{h.week}</span>
                <span>{h.text}</span>
              </div>
            ))}
          </section>
        </div>

        {s.weeks.length > 1 && (
          <section className="panel" style={{ marginTop: 16 }}>
            <h2>Week by week</h2>
            <div className="sim-strip">
              {s.weeks.map((w) => (
                <div key={w.label} className={`sim-week ${w.user?.result === "W" ? "win" : w.user?.result === "L" ? "loss" : ""}`}>
                  <span className="mute">{w.label}</span>
                  {w.user ? <A link={w.user.box}>{`${w.user.result} · ${w.user.line.replace(/^(Beat|Lost to|Tied) the /, "")}`}</A> : <span className="dim">Bye</span>}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
