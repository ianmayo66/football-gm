// Section 3 top bar (mockup Home: a band in the user's team color) with the Advance menu (the nav row's
// HOME replaces the old Home button: playtest 1 item 16),
// plus the screen links row from the Stats and Awards mockups (QUESTIONS spec 11 item 24).
import { useEffect, useRef, useState } from "react";
import type { ShellView, AdvanceTarget } from "../../worker/views/shell";
import { client } from "../client";
import { run, useBusy } from "../actions";
import { A } from "./Link";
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
    await run(() => client.call("advanceTo", target));
    onAdvanced?.();
  }
  return (
    <header className="topbar">
      <a className="game" href="#/">
        {shell.gameName}
      </a>
      {shell.team && (
        <div className="teamline">
          <A link={shell.team.link} /> · {shell.team.line}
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
        <div className="advance" ref={ref}>
          <button className="go" disabled={busy} onClick={() => void advance(shell.advance.options[0]!.target)}>
            {busy ? "Simming…" : shell.advance.label}
          </button>
          <button className="more" aria-label="More advance options" disabled={busy} onClick={() => setOpen((o) => !o)}>
            ▾
          </button>
          {busy && (
            <button className="more" style={{ borderRadius: 10, marginLeft: 6, width: "auto", padding: "0 12px" }} onClick={() => void client.call("stop")}>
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

const NAV = [
  ["/", "Home"], ["/roster", "Roster"], ["/depth", "Depth Chart"], ["/schedule", "Schedule"], ["/standings", "Standings"],
  ["/stats", "Stats"], ["/scouting", "Scouting"], ["/trade", "Trades"], ["/fa", "Free Agency"], ["/upgrades", "Upgrades"], ["/awards", "Awards"],
  ["/news", "News"], ["/history", "History"],
] as const;

export function NavRow({ path }: { path: string }) {
  return (
    <nav className="navrow" aria-label="Main">
      {NAV.map(([to, label]) => (
        <a key={to} href={`#${to}`} title={SCREEN_ABOUT[to]} className={to !== "/" && path.startsWith(to) ? "on" : ""}>
          {label}
        </a>
      ))}
    </nav>
  );
}
