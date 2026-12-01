// Section 3 top bar with the Advance menu (the nav row's Home replaces the old Home button: playtest 1
// item 16), plus the nav row: the main screens as links and the rest under More (2026-11 redesign,
// QUESTIONS spec 11 "UI redesign"; the Home tiles were folded into it).
import { useEffect, useRef, useState } from "react";
import type { ShellView, AdvanceTarget } from "../../worker/views/shell";
import { client } from "../client";
import { run, useBusy } from "../actions";
import { simWithScreen } from "../simScreen";
import { A } from "./Link";
import { setSoundPrefs, useSoundPrefs } from "../audio";
import { SCREEN_ABOUT } from "../../worker/views/screenHelp";

export function TopBar({ shell, onAdvanced }: { shell: ShellView; onAdvanced?: () => void }) {
  const busy = useBusy();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  async function advance(target: AdvanceTarget) {
    setOpen(false);
    // Anything that plays games opens the sim screen (playtest 3); the rest runs as before.
    const plays = target === "game" || target === "week" || target === "deadline" || target === "regularSeasonEnd" || target === "phase";
    await (plays ? simWithScreen(() => client.call("advanceTo", target)) : run(() => client.call("advanceTo", target)));
    onAdvanced?.();
  }
  return (
    <header className="topbar">
      <a className="game" href="#/">
        {shell.gameName}
      </a>
      {shell.team && (
        <div className="teamline">
          <span className="crest" aria-hidden="true" />
          <A link={shell.team.link} />
          <span className="rec">{shell.team.line}</span>
        </div>
      )}
      <div className="facts">
        <span>
          <A link={shell.season} /> · {shell.when}
        </span>
        {shell.capSpace && (
          <span>
            Cap space <strong>{shell.capSpace}</strong>
          </span>
        )}
        {shell.coach && <span>{shell.coach}</span>}
        {shell.coachUpgrade && (
          <span className="coach-upgrade" title="Your coach has skill points to spend">
            <A link={shell.coachUpgrade.link} />
          </span>
        )}
        <SoundButton />
        <div className="advance" ref={ref}>
          <button className="go" disabled={busy} onClick={() => void advance(shell.advance.options[0]!.target)}>
            {busy ? "Simming…" : shell.advance.label}
          </button>
          <button className="more" aria-label="More advance options" disabled={busy} onClick={() => setOpen((o) => !o)}>
            ▾
          </button>
          {busy && (
            <button className="more" style={{ borderRadius: 8, marginLeft: 6, width: "auto", padding: "0 12px" }} onClick={() => void client.call("stop")}>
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
      </div>
    </header>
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
  ["/", "Home"], ["/roster", "Roster"], ["/depth", "Depth Chart"], ["/schedule", "Schedule"], ["/standings", "Standings"],
  ["/stats", "Stats"], ["/trade", "Trades"], ["/fa", "Free Agency"], ["/scouting", "Scouting"], ["/draft", "Draft"],
] as const;

/** Under More: the screens used now and then (they were Home tiles before the 2026-11 redesign). */
const MORE = [
  ["Team", [["/cap", "Contracts & Cap"], ["/upgrades", "Upgrades"], ["/coach", "Coach"], ["/camp", "Training Camp"], ["/readiness", "Readiness"]]],
  ["League", [["/awards", "Awards"], ["/news", "News"], ["/history", "History"]]],
  ["Game", [["/settings", "Settings"]]],
] as const;

const isOn = (to: string, path: string) => (to === "/" ? path === "/" : path === to || path.startsWith(`${to}/`));

export function NavRow({ path, onCloseLeague }: { path: string; onCloseLeague: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  useEffect(() => setOpen(false), [path]);
  const moreOn = MORE.some(([, items]) => items.some(([to]) => isOn(to, path)));
  return (
    <nav className="navrow" aria-label="Main">
      <div className="links">
        {NAV.map(([to, label]) => (
          <a key={to} href={`#${to}`} title={SCREEN_ABOUT[to]} className={isOn(to, path) ? "on" : ""} aria-current={isOn(to, path) ? "page" : undefined}>
            {label}
          </a>
        ))}
      </div>
      <div className="more" ref={ref}>
        <button className={`more-btn${moreOn ? " on" : ""}`} aria-label="More screens" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((o) => !o)}>
          More ▾
        </button>
        {open && (
          <div className="menu" role="menu">
            {MORE.map(([group, items]) => (
              <div key={group}>
                <div className="group">{group}</div>
                {items.map(([to, label]) => (
                  <a key={to} role="menuitem" href={`#${to}`} title={SCREEN_ABOUT[to]} className={isOn(to, path) ? "on" : ""}>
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
