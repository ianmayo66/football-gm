// The owner goal progress bar (New Ideas v1): percent done, an on-track tag, and the checkpoints.
import type { GoalProgressView } from "../../worker/views/ownerGoal";

export function GoalBar({ g, compact }: { g: GoalProgressView; compact?: boolean }) {
  return (
    <div className="goal-bar">
      <div className="goal-top">
        <span className="goal-text">{g.goal}</span>
        <span className="goal-pct num deepen" style={{ color: g.color }}>{g.pct}%</span>
      </div>
      <div className="goal-track" role="progressbar" aria-valuenow={g.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Owner goal progress">
        <span style={{ width: `${g.pct}%`, background: g.color }} />
      </div>
      <div className="goal-tag deepen" style={{ color: g.color }}>{g.label}</div>
      {!compact && (
        <ul className="goal-steps">
          {g.steps.map((s) => (
            <li key={s.label} className={s.done ? "done" : ""}>
              <span className="tick" aria-hidden>{s.done ? "✓" : ""}</span>
              {s.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
