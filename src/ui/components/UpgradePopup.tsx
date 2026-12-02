// The weekly upgrade pop-up (playtest 1 item 15; Ian's week-to-week notes v1, 2026-12-02: "You should get an
// upgrade message each week telling players you have ready for upgrades. With no notifications it can be easy
// to forget"). Once a week: who earned points in the last sim, and everyone with points to spend, each with
// an Upgrade button that opens his card ready to choose. Seen weeks are remembered so it shows once.
import { useState } from "react";
import type { ShellView } from "../../worker/views/shell";
import { Dialog } from "./Controls";
import { A, hrefOf } from "./Link";
import { Portrait } from "./Cards";
import { DevBadge } from "./Badges";

const KEY = "fgm-upgrades-seen";
function seen(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function UpgradePopup({ upgrades }: { upgrades: ShellView["upgrades"] }) {
  const [closed, setClosed] = useState<string | null>(seen);
  if (!upgrades) return null;
  const id = upgrades.key;
  if (closed === id) return null;
  const close = () => {
    try {
      localStorage.setItem(KEY, id);
    } catch {
      // Private windows can refuse storage; the pop-up still closes for this visit.
    }
    setClosed(id);
  };
  const n = upgrades.ready.length;
  const title = n ? (n === 1 ? "1 player is ready to upgrade" : `${n} players are ready to upgrade`) : upgrades.lines.length === 1 ? "Upgrade earned" : `${upgrades.lines.length} upgrades earned`;
  return (
    <Dialog title={title} onClose={close}>
      {upgrades.lines.length > 0 && (
        <>
          <div className="eyebrow" style={{ marginBottom: 6 }}>Earned this week</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 14 }}>
            {upgrades.lines.map((l) => (
              <div key={l.key}>
                <A link={l.player} /> {l.text}
              </div>
            ))}
          </div>
        </>
      )}
      {n > 0 && (
        <>
          <div className="eyebrow" style={{ marginBottom: 6 }}>Points to spend</div>
          <div className="up-ready-list">
            {upgrades.ready.slice(0, 8).map((r) => (
              <div key={r.key} className="up-ready-row">
                <Portrait face={r.face} className="up-face" />
                <div className="who">
                  <A link={r.player} />
                  <span className="dim">
                    {r.pos} · {r.ovr} OVR · {r.arch}
                  </span>
                </div>
                <DevBadge dev={r.dev} />
                <strong className="pts">{r.points} pt{r.points === 1 ? "" : "s"}</strong>
                <a className="btn gold small" href={hrefOf(r.upgrade)} onClick={close}>
                  Upgrade
                </a>
              </div>
            ))}
          </div>
          {n > 8 && <div className="dim" style={{ marginTop: 6 }}>And {n - 8} more on the Upgrades screen.</div>}
        </>
      )}
      <div className="actions">
        <a className="btn" href="#/upgrades" onClick={close}>
          All upgrades
        </a>
        <button className="btn gold" onClick={close}>
          Later
        </button>
      </div>
    </Dialog>
  );
}
