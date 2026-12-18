// How a rival GM feels about you (spec 16 section 3): a bar from Feud (-100) to Ally (100), filled from the middle.
import type { CSSProperties } from "react";
import type { RelationTone } from "../../worker/views/gms";

export function RelationMeter({ value, tone, compact }: { value: number; tone: RelationTone; compact?: boolean }) {
  const pct = Math.abs(value) / 2;
  const style = { "--fill": `${pct}%` } as CSSProperties;
  return (
    <div className={`rel-meter${compact ? " compact" : ""}`} title={`${value > 0 ? "+" : ""}${value}`}>
      <div className={`rel-track tone-${tone}`} style={style}>
        <span className={`rel-fill ${value < 0 ? "neg" : "pos"}`} />
        <span className="rel-mid" />
      </div>
      {!compact && (
        <div className="rel-ends">
          <span>Feud</span>
          <strong className={`tone-text-${tone}`}>{value > 0 ? "+" : ""}{value}</strong>
          <span>Ally</span>
        </div>
      )}
    </div>
  );
}
