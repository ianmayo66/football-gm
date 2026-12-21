// Section 3 top bar with the Advance menu (the nav row's Home replaces the old Home button: playtest 1
// item 16), plus the nav row: the main screens as links and the rest under More (2026-11 redesign,
// QUESTIONS spec 11 "UI redesign"; the Home tiles were folded into it).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ShellView, AdvanceTarget, SimConfirm } from "../../worker/views/shell";
import { SimConfirmDialog } from "./SimConfirm";
import { client, getView } from "../client";
import type { AdvanceCheckView } from "../../worker/views/advanceCheck";
import { Dialog } from "./Controls";
import { upgradesAcknowledged } from "./UpgradePopup";
import { run, useBusy } from "../actions";
import { simWithScreen } from "../simScreen";
import { A, hrefOf } from "./Link";
import { shortcutFor } from "./Shortcuts";
import { openSearch } from "./Search";
import { Monogram } from "./Monogram";
import { SeasonStrip } from "./SeasonStrip";
import { setSoundPrefs, useSoundPrefs } from "../audio";
import { SCREEN_ABOUT } from "../../worker/views/screenHelp";

export function TopBar({ shell, onAdvanced, path = "" }: { shell: ShellView; onAdvanced?: () => void; path?: string }) {
  const busy = useBusy();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const clock = shell.weekClock;
  const [check, setCheck] = useState<AdvanceCheckView | null>(null);
  const [confirm, setConfirm] = useState<{ c: SimConfirm; target: AdvanceTarget } | null>(null);
  async function advance(target: AdvanceTarget, checked = false) {
    setOpen(false);
    // Ian, 2026-12-09: a sim that plays more than its label says, or skips his practice, asks first.
    if (!checked) {
      const c = [clock?.primary, clock?.secondary, ...shell.advance.options].find((o) => o?.target === target)?.confirm;
      if (c) return setConfirm({ c, target });
    }
    // QA pass 2026-12-09: moving to the next phase can't be undone, so say first what it decides for you.
    if (target === "phase" && !checked) {
      const c = await getView("advanceCheck").catch(() => null);
      if (c) return setCheck(c);
    }
    // Anything that plays games opens the sim screen (playtest 3); the rest runs as before. Kicking off
    // just your game ("game") shows it as a broadcast instead of the week's light show (Ian, 2026-12-03).
    const plays = target === "game" || target === "week" || target === "weekAndAdvance" || target === "deadline" || target === "regularSeasonEnd" || target === "phase";
    await (plays ? simWithScreen(() => client.call("advanceTo", target), target === "game" ? "game" : "week") : run(() => client.call("advanceTo", target)));
    onAdvanced?.();
  }
  const main = clock?.primary ?? { target: shell.advance.options[0]!.target, label: shell.advance.label };
  return (
    <>
      {/* Home shows your season week by week instead of the league scores (Ian's UI notes v1). */}
      {path === "/" && shell.team ? <SeasonStrip /> : shell.scores && <ScoreStrip scores={shell.scores} />}
      <header className="topbar masthead">
        {shell.team ? (
          <Monogram abbrev={shell.team.abbrev} colors={shell.team.colors} logo={shell.team.logo} size={64} className="crest-lg" />
        ) : (
          <span className="crest" aria-hidden="true" />
        )}
        <div className="ident">
          <div className="kicker">
            <a className="game" href="#/">
              {shell.gameName}
            </a>
            <span aria-hidden="true"> · </span>
            <A link={shell.season} /> · {shell.when}
          </div>
          {shell.team ? (
            <div className="teamline">
              <A link={shell.team.link} />
            </div>
          ) : null}
          <div className="sub">
            {shell.team && <span className="rec">{shell.team.line}</span>}
            {shell.capSpace && (
              <span>
                Cap space <strong>{shell.capSpace}</strong>
              </span>
            )}
            {shell.coach && <span>{shell.coach}</span>}
            {shell.upgradesReady && (
              <a className="upgrades-ready" href={hrefOf(shell.upgradesReady.link)} title={`${shell.upgradesReady.points} upgrade point${shell.upgradesReady.points === 1 ? "" : "s"} to spend: open Upgrades`}>
                <span aria-hidden="true">⬆</span> {shell.upgradesReady.link.label}
              </a>
            )}
            {shell.coachUpgrade && (
              <span className="coach-upgrade" title="Your coach has skill points to spend">
                <A link={shell.coachUpgrade.link} />
              </span>
            )}
          </div>
        </div>
        <div className={`facts${clock ? " has-clock" : ""}`}>
          {clock && (
            // The week clock (Ian, 2026-12-03): where you are in the week at a glance.
            <ol className="wclock" aria-label={`${clock.title}: ${clock.steps.find((x) => x.state === "now")?.label ?? ""}`}>
              {clock.steps.map((x) => (
                <li key={x.label} className={x.state} aria-current={x.state === "now" ? "step" : undefined}>
                  {x.state === "done" && <span aria-hidden="true">✓ </span>}
                  {/* Spec 13 section 10: the Practice step opens the week's practice settings. */}
                  {x.label === "Practice" ? <a className="wclock-link" href="#/practice" title="Set this week's practice">{x.label}</a> : x.label}
                </li>
              ))}
            </ol>
          )}
          <div className="facts-row">
            <SoundButton />
            <div className="advance" ref={ref}>
              <button className="go" data-shortcut="advance" title="Shortcut: Shift+Enter" disabled={busy} onClick={() => void advance(main.target)}>
                {busy ? "Simming…" : main.label}
                <span className="go-arrow" aria-hidden="true"> ▸</span>
              </button>
              <button className="more" aria-label="More advance options" disabled={busy} onClick={() => setOpen((o) => !o)}>
                ▾
              </button>
              {busy && (
                <button className="more stop" onClick={() => void client.call("stop")}>
                  Stop
                </button>
              )}
              {open && (
                <div className="menu" role="menu">
                  {shell.advance.options.map((o) => (
                    <button key={o.target} role="menuitem" onClick={() => void advance(o.target)}>
                      {o.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {clock?.secondary && !busy && (
              <button className="skip-week" onClick={() => void advance(clock.secondary!.target)}>
                {clock.secondary.label}
                <span aria-hidden="true"> ▸▸</span>
              </button>
            )}
          </div>
        </div>
      </header>
      {confirm && <SimConfirmDialog c={confirm.c} onClose={() => setConfirm(null)} onGo={() => void advance(confirm.target, true)} />}
      {check && (
        <Dialog title={check.title} onClose={() => setCheck(null)}>
          <ul className="advance-check">
            {check.items.map((i) => (
              <li key={i.key}>
                {i.text}
                {i.link && (
                  <>
                    {" "}
                    <a href={hrefOf(i.link)} onClick={() => setCheck(null)}>
                      Open {i.link.label}
                    </a>
                  </>
                )}
              </li>
            ))}
          </ul>
          <div className="actions">
            <button className="btn" onClick={() => setCheck(null)}>
              Not yet
            </button>
            <button className="btn gold" onClick={() => (check.items.some((i) => i.key === "upgrades") && upgradesAcknowledged(), setCheck(null), void advance("phase", true))}>
              Move on
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** The league score strip (Sports Desk look, Ian 2026-12-01): the latest finals, your game first. In Prime
 * Time it runs along the bottom of the screen as a ticker. */
function ScoreStrip({ scores }: { scores: NonNullable<ShellView["scores"]> }) {
  const side = (s: { abbrev: string; score: number | null; won: boolean }) => (
    <span className={`t${s.won ? " w" : ""}`}>
      <b>{s.abbrev}</b>
      <em>{s.score ?? ""}</em>
    </span>
  );
  return (
    <div className="scorestrip" role="region" aria-label={`${scores.label} ${scores.final ? "finals" : "games"}`}>
      <div className="lbl">
        <span>{scores.label}</span>
        <strong>{scores.final ? "Finals" : "Up next"}</strong>
      </div>
      <div className="games">
        {scores.games.map((g) => (
          <a key={g.id} className={`g${g.mine ? " mine" : ""}`} href={hrefOf(g.link)}>
            <span className="st">{scores.final ? "Final" : "Next"}</span>
            {side(g.away)}
            {side(g.home)}
          </a>
        ))}
      </div>
    </div>
  );
}

/** One tap mutes or unmutes everything (spec 11 section 5.23); levels live in Settings. */
function SoundButton() {
  const { mute } = useSoundPrefs();
  return (
    <button className="sound-btn" aria-pressed={mute} aria-label={mute ? "Turn sound on" : "Mute sound"} title={mute ? "Sound is off. Tap to turn it on" : "Mute sound"} onClick={() => setSoundPrefs({ mute: !mute })}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
        {mute ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
      </svg>
    </button>
  );
}

/** The nav row: the screens used every week. */
const NAV = [
  ["/", "Home"], ["/roster", "Roster"], ["/depth", "Depth Chart"], ["/practice", "Practice"], ["/staff", "Staff & Schemes"], ["/upgrades", "Upgrades"], ["/schedule", "Schedule"], ["/standings", "Standings"],
  ["/stats", "Stats"], ["/trade", "Trades"], ["/fa", "Free Agency"], ["/scouting", "Scouting"], ["/draft", "Draft"],
] as const;

/** Under More: the screens used now and then (they were Home tiles before the 2026-11 redesign). */
const MORE = [
  ["Team", [["/cap", "Contracts & Cap"], ["/coach", "Coach"], ["/camp", "Training Camp"], ["/readiness", "Readiness"], ["/franchise", "Team Identity"]]],
  ["League", [["/ask", "Ask your front office"], ["/gms", "Rival GMs"], ["/awards", "Awards"], ["/news", "News"], ["/column", "The column"], ["/press", "Press room"], ["/history", "History"], ["/whatif", "What-If Machine"]]],
  ["Game", [["/friends", "Play a Friend"], ["/settings", "Settings"]]],
] as const;

/** A nav link's tooltip with its keyboard shortcut (press ? for the list). */
const withKey = (about: string | undefined, to: string) => {
  const k = shortcutFor(to);
  return k ? `${about ?? ""}${about ? " · " : ""}Shortcut: ${k}` : about;
};

const isOn = (to: string, path: string) => (to === "/" ? path === "/" : path === to || path.startsWith(`${to}/`));

export function NavRow({ path, onCloseLeague, badges = {} }: { path: string; onCloseLeague: () => void; badges?: Record<string, number | undefined> }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  useEffect(() => setOpen(false), [path]);
  // Links that don't fit the row move into More instead of being cut off mid-word ("Scou…").
  const linksRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<number>(NAV.length);
  useLayoutEffect(() => {
    const box = linksRef.current;
    if (!box) return;
    const measure = () => {
      const as = [...box.querySelectorAll<HTMLElement>(":scope > a")];
      const right = box.clientWidth + 1;
      let n = 0;
      for (const a of as) if (a.offsetLeft + a.offsetWidth <= right) n++;
      setFit(n === as.length ? NAV.length : n);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    void document.fonts?.ready.then(measure);
    return () => ro.disconnect();
  }, []);
  const hidden = NAV.slice(fit);
  const moreOn = MORE.some(([, items]) => items.some(([to]) => isOn(to, path))) || hidden.some(([to]) => isOn(to, path));
  return (
    <nav className="navrow" aria-label="Main">
      <div className="links" ref={linksRef}>
        {NAV.map(([to, label], i) => (
          <a key={to} href={`#${to}`} title={withKey(SCREEN_ABOUT[to], to)} className={`${isOn(to, path) ? "on" : ""}${i >= fit ? " clipped" : ""}`} aria-current={isOn(to, path) ? "page" : undefined} aria-hidden={i >= fit || undefined} tabIndex={i >= fit ? -1 : undefined}>
            {label}
            {badges[to] ? <span className="nav-badge" aria-label={`${badges[to]} ready`}>{badges[to]}</span> : null}
          </a>
        ))}
      </div>
      <div className="more" ref={ref}>
        <button className="nav-search" aria-label="Find a player or team" title="Find a player or team · Shortcut: /" onClick={openSearch}>
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="8.5" cy="8.5" r="6" /><path d="M13 13l5 5" /></svg>
        </button>
        <button className={`more-btn${moreOn ? " on" : ""}`} aria-label="More screens" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((o) => !o)}>
          More ▾
        </button>
        {open && (
          <div className="menu" role="menu">
            {hidden.length > 0 && (
              <div>
                <div className="group">Screens</div>
                {hidden.map(([to, label]) => (
                  <a key={to} role="menuitem" href={`#${to}`} title={withKey(SCREEN_ABOUT[to], to)} className={isOn(to, path) ? "on" : ""}>
                    {label}
                  </a>
                ))}
              </div>
            )}
            {MORE.map(([group, items]) => (
              <div key={group}>
                <div className="group">{group}</div>
                {items.map(([to, label]) => (
                  <a key={to} role="menuitem" href={`#${to}`} title={withKey(SCREEN_ABOUT[to], to)} className={isOn(to, path) ? "on" : ""}>
                    {label}
                  </a>
                ))}
              </div>
            ))}
            <div className="sep" />
            <button role="menuitem" onClick={onCloseLeague}>
              Back to leagues
            </button>
          </div>
        )}
      </div>
    </nav>
  );
}
