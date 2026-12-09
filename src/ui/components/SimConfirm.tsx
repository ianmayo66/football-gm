// Ian, 2026-12-09: "if it is going to sim the week it should tell you that". Any sim choice that plays
// more than its button suggests, or runs while this week's practice hasn't been run, says so first.
import type { SimConfirm } from "../../worker/views/shell";
import { Dialog } from "./Controls";

export function SimConfirmDialog({ c, onGo, onClose }: { c: SimConfirm; onGo: () => void; onClose: () => void }) {
  return (
    <Dialog title={c.title} onClose={onClose}>
      <ul className="advance-check sim-confirm">
        {c.lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <div className="actions">
        <button className="btn" onClick={onClose}>
          Not now
        </button>
        {c.practice && (
          <a className="btn" href="#/practice" onClick={onClose}>
            Go to Practice
          </a>
        )}
        <button className="btn gold" autoFocus onClick={() => (onClose(), onGo())}>
          {c.go}
        </button>
      </div>
    </Dialog>
  );
}
