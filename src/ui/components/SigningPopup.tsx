// Ian's UI notes v1 (2026-12-02): "There should be a simple pop up when a free agent signs with you during
// the season." In season, offers are answered when a week is played; this shows who said yes (and who you
// offered who went elsewhere) once, after the sim.
import { useState } from "react";
import type { ShellView } from "../../worker/views/shell";
import { Dialog } from "./Controls";
import { A } from "./Link";

const KEY = "fgm-signings-seen";
function seen(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** True while this step's signing news hasn't been closed (the upgrade pop-up waits for it). */
export function signingsOpen(signings: ShellView["signings"]): boolean {
  return !!signings && seen() !== signings.key;
}

export function SigningPopup({ signings, onClose }: { signings: ShellView["signings"]; onClose?: () => void }) {
  const [closed, setClosed] = useState<string | null>(seen);
  if (!signings || closed === signings.key) return null;
  const close = () => {
    try {
      localStorage.setItem(KEY, signings.key);
    } catch {
      // Storage can be refused in a private window; it still closes for this visit.
    }
    setClosed(signings.key);
    onClose?.();
  };
  const n = signings.signed.length;
  const title = n === 0 ? "Your offer was turned down" : n === 1 ? `${signings.signed[0]!.player.label} signed with you` : `${n} players signed with you`;
  return (
    <Dialog title={title} onClose={close}>
      {n > 0 && (
        <div className="sign-list">
          {signings.signed.slice(0, 8).map((s) => (
            <div key={s.key} className="sign-row">
              <span className="pos-chip">{s.pos}</span>
              <div className="who">
                <A link={s.player} />
                <span className="dim">
                  {s.ovr} OVR · Age {s.age}
                  {s.claim ? " · Claimed off waivers" : ""}
                </span>
              </div>
              <strong>{s.deal}</strong>
            </div>
          ))}
          {n > 8 && <div className="dim">And {n - 8} more on your roster.</div>}
        </div>
      )}
      {signings.missed.length > 0 && (
        <>
          <div className="eyebrow" style={{ margin: "12px 0 6px" }}>Signed elsewhere</div>
          {signings.missed.map((m) => (
            <div key={m.key} className="dim" style={{ marginBottom: 4 }}>
              <A link={m.player} /> ({m.pos}, {m.ovr}) chose the {m.team}.
            </div>
          ))}
        </>
      )}
      <div className="dim" style={{ marginTop: 10 }}>{n > 1 ? "Check your depth chart to put them where you want them." : n === 1 ? "Check your depth chart to put him where you want him." : null}</div>
      <div className="actions">
        <a className="btn" href="#/depth" onClick={close}>
          Depth chart
        </a>
        <button className="btn gold" onClick={close}>
          Got it
        </button>
      </div>
    </Dialog>
  );
}
