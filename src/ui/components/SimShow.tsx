// The sim light show (spec 11 section 3d; Ian approved the preview 2026-11-29): while games sim, a
// ball of light races around a night stadium, each final score sets off a burst, and the week board
// fills in from the real results. When the sim ends it goes straight to Week Complete (the show never
// holds the game up). Full summary swaps to the Classic sim screen, so nothing from it is lost.
import { useEffect, useRef, useState } from "react";
import { SIM_SHOW } from "../../config/config";
import type { SimScore, SimSlateGame } from "../../worker/views/simProgress";
import { closeSimScreen, showFullSummary, stopSim, type SimScreenState } from "../simScreen";
import { getSimPrefs } from "../simStyle";
import { scoreLine, weekFacts } from "../show/weekSummary";
import type { Show } from "../show/stadium";
import { A } from "./Link";
import { openRecap } from "../recap/store";

// One show per page: the stadium is built on the first sim and reused after.
let showPromise: Promise<Show> | null = null;
function getShow(): Promise<Show> {
  showPromise ??= import("../show/stadium").then((m) => m.createShow());
  return showPromise;
}

function TeamLine({ t, score, state, lost }: { t: SimSlateGame["home"]; score?: number; state: string; lost: boolean }) {
  return (
    <div className={`show-t${lost ? " lost" : ""}`}>
      <i style={{ background: t.color }} />
      <b>{t.abbrev}</b>
      <span className="nm">{t.name}</span>
      <em>{state === "final" ? score : ""}</em>
    </div>
  );
}

function BoardRow({ g, result, state }: { g: SimSlateGame; result?: SimScore; state: "pending" | "live" | "final" }) {
  const awayWon = !!result && result.away.score > result.home.score;
  const homeWon = !!result && result.home.score > result.away.score;
  return (
    <div className={`show-g${g.user ? " user" : ""}`} data-state={state}>
      {g.user && <span className="tag">Your game</span>}
      <div>
        <TeamLine t={g.away} score={result?.away.score} state={state} lost={homeWon} />
        <TeamLine t={g.home} score={result?.home.score} state={state} lost={awayWon} />
      </div>
      <div className="st">{state === "final" ? (result?.ot ? "Final/OT" : "Final") : state === "live" ? "Simming" : "Pending"}</div>
    </div>
  );
}

/** A final score shaped like a slate game, for weeks the board saw no slate for. */
const asSlate = (x: SimScore): SimSlateGame => ({ id: x.id, user: x.user, home: { ...x.home, name: "" }, away: { ...x.away, name: "" } });

export function SimShow({ s, style, recapWeek, autoRecap }: { s: SimScreenState; style: "cinematic" | "board"; recapWeek: number | null; autoRecap: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const show = useRef<Show | null>(null);
  const seen = useRef({ live: 0, weeks: 0, label: "" });
  const [peak, setPeak] = useState(false);
  const [held, setHeld] = useState(false);
  const [ready, setReady] = useState(false);
  const prefs = getSimPrefs();

  // Mount the stadium and start the show.
  useEffect(() => {
    let gone = false;
    void getShow().then((sh) => {
      if (gone || !host.current) return;
      show.current = sh;
      host.current.appendChild(sh.canvas);
      sh.setPeakHandler(() => setPeak(true));
      sh.begin({ style, intro: style === "cinematic" && (prefs.intro || s.runs === 0) });
      setReady(true);
    }).catch(() => {
      // No 3D on this device after all: show the full summary screen instead.
      if (!gone) showFullSummary();
    });
    return () => {
      gone = true;
      const sh = show.current;
      if (sh) {
        sh.stop();
        sh.setPeakHandler(null);
        sh.canvas.remove();
      }
      show.current = null;
    };
    // The show starts once per sim screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Feed the show: a burst per final score, a ripple per finished week.
  useEffect(() => {
    const sh = show.current;
    const k = seen.current;
    if (s.label !== k.label) {
      k.label = s.label;
      k.live = 0;
    }
    if (sh) for (let i = k.live; i < s.live.length; i++) sh.score(s.live[i]!.user);
    k.live = s.live.length;
    if (sh && s.weeks.length > k.weeks && s.running) sh.weekDone();
    k.weeks = s.weeks.length;
  }, [s.live, s.weeks, s.label, s.running, ready]);

  // Sim done: the show plays out to its minimum length (SIM_SHOW.minSeconds), then finishes. If the
  // explosion can't be seen (a hidden tab), the card shows anyway.
  const started = useRef(performance.now());
  useEffect(() => {
    if (s.running) return;
    const wait = prefs.full ? Math.max(0, SIM_SHOW.minSeconds * 1000 - (performance.now() - started.current)) : 0;
    const t1 = setTimeout(() => show.current?.finish(), wait);
    const t2 = setTimeout(() => setPeak(true), wait + (show.current ? 2600 : 0));
    return () => (clearTimeout(t1), clearTimeout(t2));
  }, [s.running, ready]);

  // The weekly recap (section 3c) on "Play automatically" starts once Week Complete is up, and holds it.
  const recapStarted = useRef(false);
  useEffect(() => {
    if (!peak || s.running || recapWeek == null || !autoRecap || recapStarted.current) return;
    recapStarted.current = true;
    setHeld(true);
    openRecap(recapWeek);
  }, [peak, s.running, recapWeek, autoRecap]);

  // Return automatically unless the viewer is reading or watching the recap.
  useEffect(() => {
    if (!peak || s.running || held || !prefs.auto) return;
    const t = setTimeout(closeSimScreen, SIM_SHOW.autoReturnSeconds * 1000);
    return () => clearTimeout(t);
  }, [peak, s.running, held, prefs.auto]);

  const last = s.weeks[s.weeks.length - 1];
  const weekDone = !!last && last.label === s.label && s.live.length === 0;
  const results = new Map<string, SimScore>([...(weekDone ? last.scores : []), ...s.live].map((x) => [x.id, x]));
  const slate = s.slate.length ? s.slate : [...results.values()].map(asSlate);
  const firstOpen = s.running ? slate.find((g) => !results.has(g.id)) : undefined;
  const done = slate.filter((g) => results.has(g.id)).length;
  const user = slate.find((g) => g.user);
  const rest = slate.filter((g) => !g.user);
  const row = (g: SimSlateGame) => <BoardRow key={g.id} g={g} result={results.get(g.id)} state={results.has(g.id) ? "final" : g === firstOpen ? "live" : "pending"} />;
  // Once a week is final (and before the next starts) it is already in s.step: don't count it twice (bug hunt 2: "2 of 3 weeks · 66%" under Week 1's finals).
  // A sim that stopped early (a roster pop-up, Stop) ends at the weeks it played, not at 100%.
  const pct = s.total ? Math.min(100, ((s.running ? s.step + (weekDone || !slate.length ? 0 : done / slate.length) : Math.max(1, s.weeks.length)) / s.total) * 100) : 0;
  const multi = s.total > 1 || s.weeks.length > 1;
  const lastUser = [...s.weeks].reverse().find((w) => w.user);
  // A playoff round has 1 to 6 games: up to 4, list every final (bug hunt 3: the Super Bowl card showed no
  // score at all, and a 2-game round named the same game twice).
  const few = last && last.scores.length > 0 && last.scores.length <= 4 ? last.scores : null;
  const facts = last && !few ? weekFacts(last.scores) : null;
  const champ = few && few.length === 1 && last!.label.includes("Super Bowl") ? (few[0]!.home.score > few[0]!.away.score ? few[0]!.home : few[0]!.away) : null;
  const wins = s.weeks.filter((w) => w.user?.result === "W").length;
  const losses = s.weeks.filter((w) => w.user?.result === "L").length;
  const ties = s.weeks.filter((w) => w.user?.result === "T").length;
  const showCard = peak && !s.running;
  const hold = () => setHeld(true);

  return (
    // Following a link (a box score) closes the screen once the sim is done, as on the Classic screen.
    <div className={`show${style === "board" ? " board-style" : ""}${showCard ? " done" : ""}`} role="dialog" aria-modal="true" aria-label={s.running ? "Sim in progress" : "Sim complete"} onClickCapture={(e) => !s.running && (e.target as HTMLElement).closest("a") && closeSimScreen()}>
      <div className="show-stage" ref={host} aria-hidden="true" />
      {!showCard && (
        <>
          <header className="show-hud">
            <div className="eyebrow">{s.stopping ? "Stopping after this week…" : "Simming"}</div>
            <h1>{s.label || "Kickoff"}</h1>
            <div className="meta">
              {[multi ? `${Math.min(weekDone ? s.step : s.step + 1, s.total)} of ${s.total} ${s.label.startsWith("Week") || s.label.startsWith("Preseason") ? "weeks" : "rounds"}` : `${slate.length} game${slate.length === 1 ? "" : "s"}`, last?.record ? `Record ${last.record}` : ""].filter(Boolean).join(" · ")}
            </div>
          </header>
          <section className="show-board" aria-label={`${s.label} scores`}>
            <div className="show-board-head">
              <b>{s.label}</b>
              <span>{`${done} of ${slate.length} final`}</span>
            </div>
            <div className="show-games">
              {user && row(user)}
              {user && rest.length > 0 && <div className="divider">Around the league</div>}
              {rest.map(row)}
              {slate.length === 0 && <div className="show-wait">Kickoff…</div>}
            </div>
          </section>
          <div className="show-drive" aria-hidden="true">
            <div className="top">
              <span>{multi ? `${s.weeks.length} of ${s.total} done` : `${done} of ${slate.length} final`}</span>
              <span>{Math.floor(pct)}%</span>
            </div>
            <div className="track">
              <div style={{ width: `${pct}%` }} />
            </div>
          </div>
          <div className="show-ctl">
            {s.running && (
              <button className="btn" disabled={s.stopping} onClick={stopSim}>
                Stop
              </button>
            )}
          </div>
        </>
      )}
      {showCard && (
        <div className="show-done" onPointerDown={(e) => !(e.target as HTMLElement).closest("button, a") && hold()}>
          <div className="wrap">
            <div className="wc">
              <span className="wk">{last ? (multi ? `Through ${last.label}` : last.label) : "Sim"}</span>
              <span className="cp">Complete</span>
            </div>
            <div className="sum">
              {lastUser?.user ? (
                <div className={`yours ${lastUser.user.result === "W" ? "win" : lastUser.user.result === "L" ? "loss" : ""}`}>
                  <div>
                    <div className="label">{multi ? `${lastUser.label} · your game` : "Your game"}</div>
                    <div className="res">
                      <span className="wl">{lastUser.user.result}</span> {lastUser.user.line}
                    </div>
                    {multi && s.weeks.some((w) => w.user) && <div className="sub">{`${wins}-${losses}${ties ? `-${ties}` : ""} in this sim`}</div>}
                  </div>
                  {last?.record && (
                    <div className="rec">
                      <div className="label">Record</div>
                      <b>{last.record}</b>
                    </div>
                  )}
                </div>
              ) : (
                <div className="yours">
                  <div className="sub">Your team didn't play.</div>
                </div>
              )}
              {few && (
                <div className="facts">
                  {few.map((g) => (
                    <A key={g.id} link={g.box}><small>{champ ? `${champ.abbrev} win the Super Bowl` : "Final"}</small><b>{scoreLine(g)}</b></A>
                  ))}
                </div>
              )}
              {facts && (
                <div className="facts">
                  <A link={facts.closest.box}><small>Closest finish</small><b>{scoreLine(facts.closest)}</b></A>
                  <A link={facts.most.box}><small>Most points</small><b>{scoreLine(facts.most)}</b></A>
                  <A link={facts.biggest.box}><small>Biggest win</small><b>{scoreLine(facts.biggest)}</b></A>
                </div>
              )}
              {s.feed.length > 0 && (
                <ul className="heads">
                  {s.feed.slice(0, SIM_SHOW.headlines).map((h) => (
                    <li key={h.key} className={h.tone}>
                      {h.text}
                    </li>
                  ))}
                </ul>
              )}
              {multi && s.weeks.length < s.total && <div className="sub">{`Stopped after ${s.weeks.length} of ${s.total} ${s.label.startsWith("Week") || s.label.startsWith("Preseason") ? "weeks" : "rounds"}.`}</div>}
              {s.phases.length > 0 && <div className="sub">{`Now: ${s.phases[s.phases.length - 1]}`}</div>}
              <div className="acts">
                {lastUser?.user && (
                  <A link={lastUser.user.box}>
                    <span className="btn">Box score</span>
                  </A>
                )}
                <button className="btn" onClick={() => (hold(), showFullSummary())}>
                  Full summary
                </button>
                {recapWeek != null && (
                  <button className="btn gold" onClick={() => (hold(), openRecap(recapWeek))}>
                    ▶ Week {recapWeek} recap
                  </button>
                )}
                <button className={recapWeek != null ? "btn" : "btn gold"} autoFocus onClick={closeSimScreen}>
                  Continue
                </button>
              </div>
              {prefs.auto && !held && <div className="cd" style={{ animationDuration: `${SIM_SHOW.autoReturnSeconds}s` }} />}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
