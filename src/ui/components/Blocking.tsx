// Blocking events (specs/11-ui.md section 3) open as a pop-up over whatever screen you're on.
// Every one can be left to the game (QUESTIONS spec 11 item 21); "Later" hides it until it changes.
import { sfx } from "../audio";
import { useEffect, useState } from "react";
import type { BlockingView } from "../../worker/views/shell";
import { act } from "../client";
import { run, toast } from "../actions";
import { AssetRow } from "./Assets";
import { Dialog } from "./Controls";
import { RosterGateModal } from "./RosterMoves";

const dismissed = new Set<string>();

export function BlockingModal({ event }: { event: BlockingView | null }) {
  const [, force] = useState(0);
  // A new question for you gets the PA chime; your draft pick coming up gets the organ "Charge!".
  const key = event && !dismissed.has(event.key) ? event.key : null;
  const kind = event?.kind;
  useEffect(() => {
    if (key) sfx(kind === "DRAFT" ? "onClock" : "news");
  }, [key, kind]);
  if (!event || dismissed.has(event.key)) return null;
  // Playtest 5: no "Later" here; the next game can't be played until the roster is legal.
  if (event.kind === "ROSTER") return <RosterGateModal event={event} />;
  const later = () => (dismissed.add(event.key), force((n) => n + 1));
  if (event.kind === "CAMP") {
    if (location.hash.startsWith("#/camp")) return null;
    const cmd = (name: "autoFillCamps" | "runCamp" | "skipCamp") => act(name).then((why) => { if (why) throw new Error(why); });
    return (
      <Dialog title={event.title} onClose={later}>
        <p>{event.line}</p>
        <div className="actions">
          <button className="btn" onClick={later}>Later</button>
          <button className="btn" onClick={() => void run(() => cmd("skipCamp"), "Camp skipped.")}>Skip camp</button>
          <button className="btn" onClick={() => void run(async () => (await cmd("autoFillCamps"), await cmd("runCamp")), "Camp is done.")}>Auto-fill and run</button>
          <a className="btn gold" href="#/camp">Open Training Camp</a>
        </div>
      </Dialog>
    );
  }
  if (event.kind === "DRAFT") {
    // The Draft Room shows the clock itself.
    if (location.hash.startsWith("#/draft")) return null;
    return (
      <Dialog title={event.title} onClose={later}>
        <p>{event.line}</p>
        <div className="actions">
          <button className="btn" onClick={later}>Later</button>
          <button className="btn" onClick={() => void run(async () => { const why = await act("draftPick", null); if (why) throw new Error(why); }, "Pick is in.")}>Auto-pick</button>
          <a className="btn gold" href="#/draft">Open the Draft Room</a>
        </div>
      </Dialog>
    );
  }
  if (event.kind === "OFFER") {
    const answer = (accept: boolean) =>
      void run(async () => {
        const r = await act("respondToOffer", event.id, accept);
        if (accept) sfx(r.accepted ? "trade" : "rejected");
        if (accept) toast(r.accepted ? "Trade done." : `No deal: ${r.reason ?? "they changed their mind"}.`, r.accepted ? "good" : "bad");
      });
    return (
      <Dialog title={event.title} onClose={later} wide>
        <div className="row" style={{ marginTop: 10 }}>
          {[["You get", event.get], ["You give", event.give]].map(([label, list]) => (
            <section key={label as string} style={{ flex: "1 1 300px", minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="dim" style={{ fontSize: 13, letterSpacing: 1, textTransform: "uppercase" }}>{label as string}</div>
              {(list as typeof event.get).map((a) => (
                <AssetRow key={a.key} a={a} />
              ))}
            </section>
          ))}
        </div>
        {event.hint && <div className="note" style={{ marginTop: 14 }}>“{event.hint}”</div>}
        <div className="actions">
          <button className="btn" onClick={later}>
            Later
          </button>
          <a className="btn" href="#/trade?tab=offers" onClick={later}>
            Open in Trades
          </a>
          <button className="btn danger" onClick={() => answer(false)}>
            Decline
          </button>
          <button className="btn gold" onClick={() => answer(true)}>
            Accept
          </button>
        </div>
      </Dialog>
    );
  }
  return null;
}
