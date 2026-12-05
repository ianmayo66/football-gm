// The season strip at the top of Home (Ian's UI notes v1, 2026-12-02), in place of the league scores: every
// week of your season at a glance (opponent, result, record), where you are now, and the dates that matter
// (trade deadline, scouting steps, mock drafts, playoffs, the offseason calendar). Played weeks carry their recap.
import { useEffect, useRef } from "react";
import type { CalendarChip, CalendarView } from "../../worker/views/calendar";
import { useView } from "../client";
import { WEEKLY_RECAP_SHOW } from "../../config/config";
import { openRecap } from "../recap/store";
import { useRecapPrefs } from "../recap/prefs";
import { hrefOf } from "./Link";

export function SeasonStrip() {
  const { data } = useView("calendar");
  if (!data) return <div className="seasonstrip" aria-hidden="true" />;
  return <Strip v={data} />;
}

function Strip({ v }: { v: CalendarView }) {
  const row = useRef<HTMLDivElement>(null);
  const recap = useRecapPrefs();
  // Keep the current week in view: it sits second from the left so the last result shows too.
  useEffect(() => {
    const el = row.current?.querySelector<HTMLElement>(`[data-key="${v.focus}"]`);
    if (!el || !row.current) return;
    const prev = el.previousElementSibling as HTMLElement | null;
    row.current.scrollLeft = Math.max(0, (prev ?? el).offsetLeft - row.current.offsetLeft - 8);
  }, [v.focus]);
  return (
    <div className="seasonstrip" role="region" aria-label="Your season, week by week">
      <div className="lbl">
        <span>{v.title.split(" · ")[0]}</span>
        <strong>{v.title.split(" · ").slice(1).join(" · ") || "Schedule"}</strong>
        <a href="#/schedule">Full schedule ›</a>
      </div>
      <div className="weeks" ref={row}>
        {v.chips.map((c) => (
          <Chip key={c.key} c={c} recapOn={WEEKLY_RECAP_SHOW && recap.mode !== "off"} />
        ))}
      </div>
    </div>
  );
}

function Chip({ c, recapOn }: { c: CalendarChip; recapOn: boolean }) {
  const body = (
    <>
      <span className="wk">
        {c.label}
        {c.state === "now" && <em>Now</em>}
      </span>
      {c.opp ? (
        <span className="opp">
          <i style={{ background: c.opp.colors[0], boxShadow: `inset 0 0 0 2px ${c.opp.colors[1]}` }} />
          {c.opp.at ? "@" : "vs"} {c.opp.abbrev}
        </span>
      ) : (
        <span className="opp dim">{c.bye ? "Bye" : c.events[0]?.label ?? "—"}</span>
      )}
      {c.result ? (
        <span className={`res ${c.result.wl}`}>
          {c.result.wl} {c.result.score}
          {c.record && <small>{c.record}</small>}
        </span>
      ) : (
        <span className="res pending">{c.state === "now" ? (c.opp ? "Up next" : "This step") : c.state === "done" ? "Done" : ""}</span>
      )}
    </>
  );
  const events = c.opp || c.bye ? c.events : c.events.slice(1);
  return (
    <div className={`chip-wk ${c.state}${c.bye ? " bye" : ""}`} data-key={c.key}>
      {c.link ? (
        <a className="main" href={hrefOf(c.link)} title={c.link.label}>
          {body}
        </a>
      ) : (
        <div className="main">{body}</div>
      )}
      {(events.length > 0 || (c.recapWeek != null && recapOn)) && (
        <div className="tags">
          {c.recapWeek != null && recapOn && (
            <button type="button" className="tag recap" onClick={() => openRecap(c.recapWeek!)} aria-label={`Watch the Week ${c.recapWeek} recap`}>
              ▶ Recap
            </button>
          )}
          {events.map((e) =>
            e.link ? (
              <a key={e.label} className={`tag ${e.kind}`} href={hrefOf(e.link)}>
                {e.label}
              </a>
            ) : (
              <span key={e.label} className={`tag ${e.kind}`}>
                {e.label}
              </span>
            ),
          )}
        </div>
      )}
    </div>
  );
}
