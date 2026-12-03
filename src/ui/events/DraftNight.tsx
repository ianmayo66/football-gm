// Draft Night (Ian, 2026-12-03: "some sort of high tech majestic feeling draft broadcast way of
// presenting the draft to make it feel like the super important event that it is"; specs/11-ui.md
// section 3f). A full-screen broadcast of the live draft: the opening (the class, the top of the board,
// the first round's order), then every pick: the team on the clock, "the pick is in", and the reveal
// with his OVR (shown the moment he's picked: spec 06 section 9). On your pick the show stops for you.
// Picks are made by the Draft Room's own commands, so leaving the show leaves the draft where it is.
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { EVENT_SHOWS } from "../../config/config";
import type { CastPick, CastProspect, DraftCast, ShowTeam } from "../../worker/views/events";
import { act, client, getView } from "../client";
import { Portrait } from "../components/Cards";
import { Monogram } from "../components/Monogram";
import { go, href } from "../router";
import { TIER_COLORS, ratingTier } from "../theme";
import { countUp, SoundControls, useShowKit } from "./Broadcast";
import { lift } from "./SuperBowlShow";
import { setEventPrefs, useEventPrefs } from "./store";

type Phase = "loading" | "intro" | "clock" | "reveal" | "yours" | "cascade" | "roundEnd" | "done";

const INTRO = [
  { id: "open", dur: 7 },
  { id: "top", dur: 11 },
  { id: "order", dur: 9 },
] as const;
const INTRO_SECONDS = INTRO.reduce((a, s) => a + s.dur, 0);
/** "The pick is in" holds this long before the reveal. */
const PICK_IN = 1.1;
const ROUND_END_SECONDS = 7;

const tcs = (t: ShowTeam | undefined): CSSProperties => ({ ["--tc" as string]: t?.colors[0] ?? "#555", ["--tc2" as string]: t?.colors[1] ?? "#ccc", ["--tcl" as string]: t ? lift(t.colors[0]) : "#f1d39a" });
const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

function OvrBig({ ovr, t }: { ovr: number; t: number }) {
  const shown = t < 0 ? 0 : Math.max(40, countUp(ovr, t, 0, 1.1));
  return (
    <div className="ev-ovr" style={{ ["--tier" as string]: TIER_COLORS[ratingTier(ovr)] } as CSSProperties}>
      <span className="num">{t < 0 ? "?" : shown}</span>
      <small>OVR</small>
    </div>
  );
}

function ProspectCard({ p, i, onPick, busy }: { p: CastProspect; i: number; onPick?: (id: string) => void; busy: boolean }) {
  return (
    <div className="ev-prospect a" style={{ animationDelay: `${0.2 + i * 0.12}s` }}>
      <div className="ev-face"><Portrait face={p.face} /></div>
      <div className="pt">
        <span className="rk num">Board #{p.board}</span>
        <b>{p.name}</b>
        <span className="dim">{p.pos} · {p.college}</span>
        <span className="dim num">{p.build} · 40: {p.forty}</span>
      </div>
      <span className="grade" title="Your scouts' grade">{p.letter}</span>
      {onPick && <button className="btn gold" type="button" disabled={busy} onClick={() => onPick(p.id)}>Draft</button>}
    </div>
  );
}

export function DraftNight({ onClose }: { onClose: () => void }) {
  const { canvas, kit, ready } = useShowKit();
  const prefs = useEventPrefs();
  const [cast, setCast] = useState<DraftCast | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [t, setT] = useState(0);
  const [shown, setShown] = useState(0);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cascade, setCascade] = useState<CastPick[]>([]);
  const phaseT = useRef(0);
  const pending = useRef<Promise<DraftCast> | null>(null);
  const S = useRef({ cast, phase, shown, paused, pace: prefs.pace });
  S.current = { cast, phase, shown, paused, pace: prefs.pace };

  const secs = useCallback((round: number) => {
    const list = S.current.pace === "quick" ? EVENT_SHOWS.quickPickSeconds : EVENT_SHOWS.pickSeconds;
    return list[Math.min(round, list.length) - 1]!;
  }, []);
  const clockDur = (round: number) => secs(round) * 0.4;
  const revealDur = (round: number) => Math.max(PICK_IN + 0.6, secs(round) * 0.6 + (round === 1 ? PICK_IN : 0));

  const enter = useCallback((p: Phase) => {
    phaseT.current = 0;
    setT(0);
    setPhase(p);
  }, []);

  const fetchCast = useCallback(() => getView("draftCast"), []);

  /** What comes after the picks revealed so far: more reveals, the end of a round, your pick, the next clock. */
  const after = useCallback((c: DraftCast, revealed: number) => {
    const lastShown = c.picks[revealed - 1];
    if (c.picks[revealed]) return enter("reveal");
    // The round just ended (or the draft did): its summary first.
    if (lastShown && S.current.phase !== "intro" && (!c.onClock || c.onClock.round !== lastShown.round)) return enter("roundEnd");
    if (c.done || !c.onClock) return enter("done");
    return enter(c.onClock.mine ? "yours" : "clock");
  }, [enter]);

  // Load: a draft with picks already made starts from where it is (no replay of old picks).
  useEffect(() => {
    let live = true;
    fetchCast().then((c) => {
      if (!live) return;
      setCast(c);
      setShown(c.picks.length);
      if (c.done) enter("done");
      else if (c.picks.length === 0) enter("intro");
      else enter(c.onClock?.mine ? "yours" : "clock");
    }, (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => { live = false; };
  }, [fetchCast, enter]);

  // Entering a phase: sounds, lights, and the AI's pick fetched in the background during the clock.
  useEffect(() => {
    const k = kit.current;
    const c = S.current.cast;
    if (!c) return;
    if (phase === "clock" && c.onClock && !c.onClock.mine) {
      const team = c.teams[c.onClock.team];
      if (k && team) k.stage.setTint(lift(team.colors[0]), "#cfe0ff");
      if (k && c.onClock.round === 1) k.audio.ding(false);
      pending.current = client.call("advanceTo", "draftPick").then(fetchCast);
      pending.current.catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    }
    if (phase === "reveal") {
      const p = c.picks[S.current.shown];
      if (k && p) {
        const team = c.teams[p.team];
        if (team) k.stage.setTint(lift(team.colors[0]), lift(team.colors[1]));
        if (p.round <= 2 || p.mine) { k.audio.boom(); k.stage.flare(p.round === 1 ? 1 : 0.5); } else k.audio.whoosh();
        if (p.mine) k.stage.confetti(team ? [lift(team.colors[0]), "#f1d39a", "#fff0cc", lift(team.colors[1])] : undefined);
        else if (p.round === 1 && p.overall <= 3) k.stage.confetti();
      }
    }
    if (phase === "yours" && k) { k.stage.setTint("#f1d39a", "#fff0cc"); k.audio.roar(); k.stage.flare(0.8); }
    if (phase === "roundEnd" && k) { k.audio.roar(); k.stage.flare(0.6); }
    if (phase === "done" && k) { k.stage.confetti(); k.audio.boom(); k.audio.roar(); }
    if (phase === "intro" && k) { k.stage.setTint("#f1d39a", "#cfe0ff"); k.audio.boom(); k.audio.roar(); k.stage.flare(1); }
  }, [phase, shown, kit, fetchCast, ready]);

  // The clock.
  useEffect(() => {
    let raf = 0, last = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - (last || now)) / 1000);
      last = now;
      const { cast: c, phase: ph, shown: sh, paused: pz } = S.current;
      if (!pz && c && ph !== "loading") {
        phaseT.current += dt;
        const tt = phaseT.current;
        setT(tt);
        if (ph === "intro" && tt >= INTRO_SECONDS) after(c, sh);
        else if (ph === "clock" && c.onClock && tt >= clockDur(c.onClock.round) && pending.current) {
          const p = pending.current;
          pending.current = null;
          void p.then((next) => { setCast(next); enter("reveal"); });
        } else if (ph === "reveal") {
          const p = c.picks[sh];
          if (!p) after(c, sh);
          else if (tt >= revealDur(p.round)) {
            setShown(sh + 1);
            S.current.shown = sh + 1;
            after(c, sh + 1);
          }
        } else if (ph === "cascade" && tt >= Math.min(7, 1.8 + cascadeLen.current * 0.07)) {
          after(c, sh);
        } else if (ph === "roundEnd" && tt >= ROUND_END_SECONDS) {
          // Past the round summary: what's next, without showing it again.
          if (c.done || !c.onClock) enter("done");
          else enter(c.onClock.mine ? "yours" : "clock");
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [after, enter]);
  const cascadeLen = useRef(0);

  /** Your pick, Auto-pick (null), or a sim to your next pick / the end of the round, then show what happened. */
  const run = useCallback(async (what: { pick: string | null } | { sim: "myPick" | "roundEnd" | "draftEnd" }) => {
    if (busy) return;
    setBusy(true);
    try {
      pending.current = null;
      if ("pick" in what) {
        const why = await act("draftPick", what.pick);
        if (why) throw new Error(why);
      } else {
        // A pick already being made in the background lands first.
        await client.call("advanceTo", what.sim);
      }
      const next = await fetchCast();
      const sh = S.current.shown;
      setCast(next);
      const fresh = next.picks.slice(sh);
      if ("pick" in what || fresh.length <= 1) {
        enter(fresh.length ? "reveal" : next.done ? "done" : next.onClock?.mine ? "yours" : "clock");
      } else {
        // Skipped picks fly by on one board; the last one gets its reveal.
        setCascade(fresh.slice(0, -1));
        cascadeLen.current = fresh.length - 1;
        setShown(sh + fresh.length - 1);
        S.current.shown = sh + fresh.length - 1;
        enter("cascade");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [busy, fetchCast, enter]);

  /** Next: cut the current wait short. */
  const next = useCallback(() => {
    const { cast: c, phase: ph, shown: sh } = S.current;
    if (!c) return;
    if (ph === "intro") return after(c, sh);
    if (ph === "clock" && c.onClock) phaseT.current = Math.max(phaseT.current, clockDur(c.onClock.round));
    if (ph === "reveal") { const p = c.picks[sh]; if (p) phaseT.current = Math.max(phaseT.current, revealDur(p.round)); }
    if (ph === "cascade") phaseT.current = 99;
    if (ph === "roundEnd") phaseT.current = ROUND_END_SECONDS;
  }, [after]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") next();
      else if (e.key === " " && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); setPaused((p) => !p); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, next]);

  const c = cast;
  const T = (id: string | undefined) => (id && c ? c.teams[id] : undefined);
  const current = c && phase === "reveal" ? c.picks[shown] : undefined;
  const onClockTeam = T(c?.onClock?.team);
  const lastRound = c?.picks[shown - 1]?.round ?? 1;
  const revealed = c ? c.picks.slice(0, shown) : [];
  const bugLine = !c ? "" : phase === "reveal" && current ? `Round ${current.round} · Pick ${current.inRound}` : c.onClock ? `Round ${c.onClock.round} · Pick ${c.onClock.inRound}` : "Complete";

  let body: React.ReactNode = null;
  if (error) {
    body = <div className="ev-sign"><div className="line">Draft Night stopped</div><p>{error}</p><div className="row"><button className="btn gold" type="button" onClick={onClose}>Back to the Draft Room</button></div></div>;
  } else if (!c || phase === "loading") {
    body = <div className="ev-open"><div className="eyebrow">Draft Night</div></div>;
  } else if (phase === "intro") {
    let acc = 0;
    const seg = INTRO.find((s) => (acc += s.dur) > t) ?? INTRO[INTRO.length - 1]!;
    if (seg.id === "open") {
      body = (
        <div className="ev-open" key="open">
          <div className="eyebrow">Live · the {c.year} draft</div>
          <h1>Draft <span className="rn">Night</span></h1>
          <div className="wkline">{c.total} picks · 7 rounds · one night</div>
          {c.intro.headlines.length > 0 && <div className="ev-heads">{c.intro.headlines.map((h, i) => <span key={h} style={{ animationDelay: `${2 + i * 0.4}s` }}>{h}</span>)}</div>}
        </div>
      );
    } else if (seg.id === "top") {
      body = (
        <div key="top">
          <div className="seg-title"><h2>Top of the board</h2><span className="rule" /><span className="kick">The consensus top {c.intro.top.length}</span></div>
          <div className="ev-board">{c.intro.top.map((p, i) => <ProspectCard key={p.id} p={p} i={i * 6} busy={false} />)}</div>
        </div>
      );
    } else {
      body = (
        <div key="order">
          <div className="seg-title"><h2>The first round</h2><span className="rule" /><span className="kick">On the clock tonight</span></div>
          <div className="ev-order">
            {c.intro.firstRound.map((o, i) => {
              const tm = T(o.team);
              return (
                <div key={o.overall} className={`o${o.team === c.user ? " mine" : ""}`} style={{ ...tcs(tm), animationDelay: `${0.2 + i * 0.08}s` }}>
                  <span className="n num">{o.overall}</span>
                  <Monogram abbrev={tm?.abbrev ?? o.team} teamId={o.team} size={34} />
                  <b>{tm?.abbrev}</b>
                </div>
              );
            })}
          </div>
          {c.yourPicks.length > 0 && <div className="ev-yourpicks">Your picks tonight: {c.yourPicks.map((n) => `#${n}`).join(", ")}</div>}
        </div>
      );
    }
  } else if (phase === "clock" && c.onClock) {
    const left = Math.max(0, Math.ceil(clockDur(c.onClock.round) - t));
    body = (
      <div className="ev-clock" style={tcs(onClockTeam)} key={`clock-${c.onClock.overall}`}>
        <div className="eyebrow">On the clock</div>
        <div className="logo"><Monogram abbrev={onClockTeam?.abbrev ?? ""} teamId={c.onClock.team} size={190} /></div>
        <div className="who"><span className="city">{onClockTeam?.city}</span><span className="nick">{onClockTeam?.name}</span></div>
        <div className="meta">Pick {c.onClock.overall} overall · {ord(c.onClock.inRound)} in round {c.onClock.round}{onClockTeam?.record ? ` · ${onClockTeam.record} last season` : ""}</div>
        {c.onClock.needs.length > 0 && <div className="needs">Needs: {c.onClock.needs.map((n) => <span key={n}>{n}</span>)}</div>}
        <div className="pclock num">0:{String(left).padStart(2, "0")}</div>
      </div>
    );
  } else if (phase === "reveal" && current) {
    const tm = T(current.team);
    const rt = t - PICK_IN;
    body = (
      <div className={`ev-reveal${current.mine ? " mine" : ""}`} style={tcs(tm)} key={`pick-${current.overall}`}>
        {t < PICK_IN ? (
          <div className="pickin"><Monogram abbrev={tm?.abbrev ?? ""} teamId={current.team} size={120} /><span>The pick is in</span></div>
        ) : (
          <>
            <div className="rv-head">
              <Monogram abbrev={tm?.abbrev ?? ""} teamId={current.team} size={64} />
              <span>With the {ord(current.overall)} pick{current.round > 1 ? ` (round ${current.round})` : ""}, the {tm?.city} {tm?.name} select{current.traded ? " (via trade)" : ""}</span>
            </div>
            <div className="rv-card">
              <div className="ev-face big"><Portrait face={current.face} /></div>
              <div className="rv-main">
                <span className="pos">{current.pos} · {current.college}</span>
                <b className="name">{current.name}</b>
                <span className="dim num">{current.build}{current.forty ? ` · 40: ${current.forty}` : ""}</span>
                <div className="chips">
                  {current.board !== null && <span>Board #{current.board}</span>}
                  {current.letter && <span>Your scouts: {current.letter}</span>}
                  {current.tag && <span className={current.tag === "Steal" ? "steal" : "reach"}>{current.tag}</span>}
                  {current.mine && <span className="you">Your pick</span>}
                </div>
                <p className="take">{current.take}</p>
              </div>
              <OvrBig ovr={current.ovr} t={rt - 0.5} />
            </div>
          </>
        )}
      </div>
    );
  } else if (phase === "yours" && c.onClock) {
    body = (
      <div className="ev-yours-pick" key={`yours-${c.onClock.overall}`}>
        <div className="seg-title"><h2>You're on the clock</h2><span className="rule" /><span className="kick">Pick {c.onClock.overall} · round {c.onClock.round}</span></div>
        {c.onClock.needs.length > 0 && <div className="needs">Your needs: {c.onClock.needs.map((n) => <span key={n}>{n}</span>)}</div>}
        <div className="ev-board">{c.board.map((p, i) => <ProspectCard key={p.id} p={p} i={i} busy={busy} onPick={(id) => void run({ pick: id })} />)}</div>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn gold" type="button" disabled={busy} onClick={() => void run({ pick: null })}>Auto-pick (best on your board)</button>
          <button className="btn ghost" type="button" onClick={() => (onClose(), go("#/draft"))}>Open the Draft Room</button>
        </div>
      </div>
    );
  } else if (phase === "cascade") {
    body = (
      <div key={`cascade-${shown}`}>
        <div className="seg-title"><h2>Picks are in</h2><span className="rule" /><span className="kick">{cascade.length} {cascade.length === 1 ? "pick" : "picks"}</span></div>
        <div className="ev-cascade">
          {cascade.map((p, i) => <MiniPick key={p.overall} p={p} team={T(p.team)} i={i} />)}
        </div>
      </div>
    );
  } else if (phase === "roundEnd") {
    const list = c.picks.filter((p) => p.round === lastRound);
    const steal = list.filter((p) => p.tag === "Steal").sort((a, b) => b.overall - b.board! - (a.overall - a.board!))[0];
    const best = [...list].sort((a, b) => b.ovr - a.ovr)[0];
    body = (
      <div key={`round-${lastRound}`}>
        <div className="seg-title"><h2>End of round {lastRound}</h2><span className="rule" /><span className="kick">{list.length} picks</span></div>
        <div className="ev-roundnotes">
          {best && <span><b>Highest OVR</b>{best.name}, {best.pos}, {T(best.team)?.abbrev} · {best.ovr}</span>}
          {steal && <span><b>Steal of the round</b>{steal.name}: board #{steal.board} at pick {steal.overall}</span>}
        </div>
        <div className="ev-cascade">{list.map((p, i) => <MiniPick key={p.overall} p={p} team={T(p.team)} i={i} />)}</div>
      </div>
    );
  } else if (phase === "done") {
    const mine = c.picks.filter((p) => p.mine);
    body = (
      <div className="ev-sign" key="done">
        <div className="eyebrow">That's a wrap</div>
        <div className="line">The {c.year} draft is complete</div>
        {mine.length > 0 && <div className="ev-cascade mine">{mine.map((p, i) => <MiniPick key={p.overall} p={p} team={T(p.team)} i={i} />)}</div>}
        <div className="row">
          <button className="btn gold" type="button" onClick={() => (onClose(), go(href("/draft/results", { season: c.year })))}>Draft recap</button>
          <button className="btn ghost" type="button" onClick={onClose}>Close</button>
        </div>
      </div>
    );
  }

  // While a pick is on screen, the team now on the clock leads the rail (the clock screen shows it itself).
  const clockTeam = c?.onClock && phase !== "clock" && phase !== "yours" && !c.next.some((n) => n.overall === c.onClock!.overall) ? [c.onClock] : [];
  const railList = c ? [...clockTeam, ...c.next].slice(0, Math.max(c.next.length, 1)) : [];
  const canSim = !!c && !c.done && !busy && phase !== "yours" && phase !== "intro";
  return (
    <div className={`recap-show ev-show ev-draft${paused ? " paused" : ""}`} role="dialog" aria-modal="true" aria-label="Draft Night">
      <canvas ref={canvas} className="rc-stage" aria-hidden="true" />
      <div className="vignette" />
      <div className="bug"><span className="mark">Draft Night</span><span className="wk"><i className="live" /><span>{c ? `${c.year} · ${bugLine}` : "Live"}</span></span></div>
      <button className="skip" type="button" onClick={onClose}>{phase === "intro" ? "Skip ✕" : "Exit ✕"}</button>
      <div className="screen"><div className="screen-in">{body}</div></div>
      {railList.length > 0 && phase !== "intro" && phase !== "done" && (
        <aside className="ev-rail" aria-label="Next up">
          <div className="hd">Next up</div>
          {railList.map((n) => {
            const tm = T(n.team);
            return (
              <div key={n.overall} className={`r${n.mine ? " mine" : ""}`}>
                <span className="num">{n.overall}</span><Monogram abbrev={tm?.abbrev ?? ""} teamId={n.team} size={24} /><b>{tm?.abbrev}</b>
              </div>
            );
          })}
        </aside>
      )}
      {revealed.length > 0 && phase !== "intro" && (
        <div className="ev-ticker" aria-label="Latest picks">
          <span className="lbl">Picks</span>
          <div className="track">
            {revealed.slice(-10).reverse().map((p) => (
              <span key={p.overall} className={p.mine ? "mine" : ""}><b className="num">{p.overall}</b> {T(p.team)?.abbrev} · {p.name} <i>{p.pos}</i> <em className="num" style={{ color: TIER_COLORS[ratingTier(p.ovr)] }}>{p.ovr}</em></span>
            ))}
          </div>
        </div>
      )}
      <div className="controls">
        <div className="cbar">
          <button className="ib" type="button" aria-label={paused ? "Play" : "Pause"} onClick={() => setPaused(!paused)}>
            <svg viewBox="0 0 16 16">{paused ? <path d="M3 1.5v13l11-6.5z" /> : <path d="M3 2h4v12H3zM9 2h4v12H9z" />}</svg>
          </button>
          <button className="ib" type="button" aria-label="Next" onClick={next} disabled={phase === "yours"}><svg viewBox="0 0 16 16"><path d="M11 2h2v12h-2zM2 2v12l8-6z" /></svg></button>
          <button className="ib" type="button" aria-pressed={prefs.pace === "quick"} title="Quick: shorter reveals" onClick={() => setEventPrefs({ pace: prefs.pace === "quick" ? "full" : "quick" })}>{prefs.pace === "quick" ? "Quick" : "Full"} pace</button>
          {c && c.yourPicks.length > 0 && !c.onClock?.mine && <button className="ib" type="button" disabled={!canSim} onClick={() => void run({ sim: "myPick" })}>Sim to my pick</button>}
          <button className="ib" type="button" disabled={!canSim} onClick={() => void run({ sim: "roundEnd" })} title="Your picks in this round are made for you (best on your board)">Sim round</button>
          <SoundControls kit={kit} />
          <span className="spacer" />
          <button className="ib" type="button" onClick={() => (onClose(), go("#/draft"))}>Draft Room</button>
        </div>
      </div>
    </div>
  );
}

function MiniPick({ p, team, i }: { p: CastPick; team: ShowTeam | undefined; i: number }) {
  return (
    <div className={`mp${p.mine ? " mine" : ""}`} style={{ ...tcs(team), animationDelay: `${0.1 + i * 0.06}s` }}>
      <span className="n num">{p.overall}</span>
      <Monogram abbrev={team?.abbrev ?? ""} teamId={p.team} size={26} />
      <span className="nm"><b>{p.name}</b><small>{p.pos} · {p.college}</small></span>
      <em className="num" style={{ color: TIER_COLORS[ratingTier(p.ovr)] }}>{p.ovr}</em>
    </div>
  );
}
