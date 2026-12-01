// What the player says during contract talks (spec 11 section 5.16 talk quotes): a speech bubble with
// his monogram, worded by his personality. Text only for now (Ian 2026-11-29).
import type { TalkQuote as Quote } from "../../worker/views/quotes";

export function TalkQuote({ name, quote }: { name: string; quote: Quote }) {
  const initials = name.split(/\s+/).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase();
  return (
    <div className={`talk-quote ${quote.tone}`} aria-live="polite">
      <span className="mono-dot" aria-hidden="true" style={{ flex: "0 0 auto", width: 40, height: 40, borderRadius: "50%", background: "var(--team)", color: "var(--on-team)", display: "grid", placeItems: "center", fontFamily: "var(--cond)", fontWeight: 800, fontSize: 16 }}>{initials}</span>
      <div className="bubble">
        <span className="who">{name}</span>
        “{quote.text}”
      </div>
    </div>
  );
}
