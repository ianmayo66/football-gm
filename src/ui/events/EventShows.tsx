// The big-event shows over the game (specs/11-ui.md section 3e). When the league reaches Draft Night,
// Super Bowl week or Awards Night, the show starts on its own the first time (Settings: Automatic), or a
// banner offers it (Ask); the banner stays as a way back in until it's closed. Each show loads its data
// from the worker and never changes the league.
import { useEffect, useMemo, useState } from "react";
import type { AwardsShow, BigEvent, SuperBowlShow } from "../../worker/views/events";
import { getView } from "../client";
import { useRecapWeek } from "../recap/store";
import { useSimScreen } from "../simScreen";
import { Broadcast } from "./Broadcast";
import { awardsSegments } from "./AwardsShow";
import { DraftNight } from "./DraftNight";
import { superBowlSegments } from "./SuperBowlShow";
import { closeShow, markEventSeen, openShow, seenEvent, useEventPrefs, useOpenShow, useSeenTick, type OpenShow } from "./store";
import "../styles/recap.css";
import "../styles/events.css";

const dismissKey = (key: string) => `banner|${key}`;

export function EventShows({ event }: { event: BigEvent | null }) {
  const open = useOpenShow();
  const prefs = useEventPrefs();
  useSeenTick();
  const simOpen = useSimScreen().open;
  const recapOpen = useRecapWeek() !== null;
  const busyElsewhere = simOpen || recapOpen;

  // Automatic: the first time this device reaches the event, once the sim screen is closed.
  useEffect(() => {
    if (!event || prefs.mode !== "auto" || open || busyElsewhere || seenEvent(event.key)) return;
    markEventSeen(event.key);
    openShow({ kind: event.kind, season: event.kind === "AWARDS" ? event.season : undefined });
  }, [event, prefs.mode, open, busyElsewhere]);

  if (open) return <ShowHost show={open} />;
  if (!event || prefs.mode === "off" || busyElsewhere || seenEvent(dismissKey(event.key))) return null;
  const verb = event.kind === "DRAFT" ? "Watch Draft Night" : event.kind === "SUPER_BOWL" ? "Watch the preview" : "Watch Awards Night";
  return (
    <div className="ev-banner" role="region" aria-label={event.title}>
      <span className="live"><i /> {event.kind === "DRAFT" ? "Live" : "Tonight"}</span>
      <span className="t"><b>{event.title}</b><small>{event.line}</small></span>
      <button className="btn gold small" type="button" onClick={() => (markEventSeen(event.key), openShow({ kind: event.kind, season: event.kind === "AWARDS" ? event.season : undefined }))}>▶ {verb}</button>
      <button className="x" type="button" aria-label="Close" onClick={() => markEventSeen(dismissKey(event.key))}>✕</button>
    </div>
  );
}

function ShowHost({ show }: { show: OpenShow }) {
  if (show.kind === "DRAFT") return <DraftNight onClose={closeShow} />;
  return <TimedShow show={show} />;
}

function TimedShow({ show }: { show: OpenShow }) {
  const [data, setData] = useState<SuperBowlShow | AwardsShow | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const p = show.kind === "SUPER_BOWL" ? getView("superBowlShow") : getView("awardsShow", { season: show.season });
    p.then((v) => live && setData(v), (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => { live = false; };
  }, [show.kind, show.season]);
  const segments = useMemo(() => {
    if (!data) return null;
    return show.kind === "SUPER_BOWL" ? superBowlSegments(data as SuperBowlShow) : awardsSegments(data as AwardsShow);
  }, [data, show.kind]);
  const name = show.kind === "SUPER_BOWL" ? "Super Bowl week" : "Awards Night";
  if (error) {
    return (
      <div className="recap-loading" role="dialog" aria-label={name}>
        <div style={{ display: "grid", gap: 16, justifyItems: "center", textAlign: "center", padding: 16 }}>
          <span>{name} couldn't load: {error}</span>
          <button className="btn" onClick={closeShow}>Close</button>
        </div>
      </div>
    );
  }
  if (!segments || !data) return <div className="recap-loading" role="dialog" aria-label={name}>{name}</div>;
  const sub = show.kind === "SUPER_BOWL" ? (data as SuperBowlShow).title : `${(data as AwardsShow).season} season`;
  return <Broadcast brand={show.kind === "SUPER_BOWL" ? "Super Bowl Week" : "Awards Night"} sub={sub} label={name} segments={segments} onClose={closeShow} />;
}
