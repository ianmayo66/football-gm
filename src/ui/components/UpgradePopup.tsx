// One pop-up per sim step listing the upgrade points the user's players earned (playtest 1 item 15),
// with what auto-spend bought. Seen steps are remembered so it shows once.
import { useState } from "react";
import type { ShellView } from "../../worker/views/shell";
import { Dialog } from "./Controls";
import { A } from "./Link";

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
  const id = `${upgrades.step}:${upgrades.lines[0]?.key ?? ""}`;
  if (closed === id) return null;
  const close = () => {
    try {
      localStorage.setItem(KEY, id);
    } catch {
      // Private windows can refuse storage; the pop-up still closes for this visit.
    }
    setClosed(id);
  };
  return (
    <Dialog title={upgrades.lines.length === 1 ? "Upgrade ready" : `${upgrades.lines.length} players have upgrades ready`} onClose={close}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: "50vh", overflow: "auto" }}>
        {upgrades.lines.map((l) => (
          <div key={l.key}>
            <A link={l.player} /> {l.text}
          </div>
        ))}
      </div>
      <div className="actions">
        <a className="btn" href="#/upgrades" onClick={close}>Spend points</a>
        <button className="btn gold" onClick={close}>OK</button>
      </div>
    </Dialog>
  );
}
