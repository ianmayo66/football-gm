// A trade asset row (mockup Trade.dc.html): big OVR or round, name and detail, money.
import type { AssetView } from "../../worker/views/assets";
import { A } from "./Link";

import { FitBadge } from "./Badges";

/** `plain`: the name is text, not a link (in a pick list a tap on the name must add him, not open his card). */
export function AssetRow({ a, onRemove, plain }: { a: AssetView; onRemove?: () => void; plain?: boolean }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: `52px 1fr auto${onRemove ? " 36px" : ""}`, alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 10, background: "var(--panel-alt)" }}>
      <span className="num" style={{ fontSize: 26, textAlign: "center", color: a.isPick ? "var(--info)" : "var(--text)" }}>{a.big}</span>
      <span style={{ minWidth: 0 }}>
        <span style={{ fontWeight: 700, color: "var(--text)" }}>
          {plain ? a.link.label : <A link={a.link} />}
        </span>
        <br />
        <span style={{ fontSize: 13, color: "var(--text-dim)" }}>{a.sub}</span> <FitBadge fit={a.fit} />
      </span>
      <span style={{ fontSize: 14, color: "var(--text-soft)" }}>{a.money}</span>
      {onRemove && (
        <button aria-label="Remove" onClick={onRemove} style={{ width: 36, height: 36, borderRadius: 8, border: "1px solid var(--btn-border)", background: "transparent", color: "var(--bad)", fontSize: 18 }}>
          ×
        </button>
      )}
    </div>
  );
}
