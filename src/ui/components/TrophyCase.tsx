// The trophy case at the top of team history (spec 11 section 5.20c; Ian, 2026-12-18). three.js loads
// only when the case is shown; devices without WebGL get the same facts as a plain list.
import { useEffect, useRef, useState } from "react";
import type { TrophyCaseView } from "../../worker/views/galaxy";
import { canShow } from "../show/canShow";
import { TrophyIcon } from "./Icons";

export function TrophyCase({ t }: { t: TrophyCaseView }) {
  const host = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [failed, setFailed] = useState(false);
  const webgl = canShow();
  const key = JSON.stringify(t);
  useEffect(() => {
    if (!webgl || !host.current) return;
    let handle: { dispose(): void } | null = null;
    let gone = false;
    setText("");
    import("../show/trophyCase")
      .then((m) => {
        if (!gone && host.current) handle = m.createTrophyCase(host.current, t, setText);
      })
      .catch(() => setFailed(true));
    return () => {
      gone = true;
      handle?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, webgl]);
  if (!webgl || failed) {
    return (
      <section className="panel" style={{ marginBottom: 20 }}>
        <h2>Trophy case</h2>
        <div className="dim">
          {t.titles.length ? t.titles.map((x) => <div key={x.year}><TrophyIcon size={14} /> {x.year} Super Bowl · {x.record}</div>) : "No Super Bowl yet."}
          {t.divisions.length > 0 && <div>Division titles: {t.divisions.join(", ")}</div>}
          {t.legends.map((l) => <div key={l.name}>{l.number !== null ? `No. ${l.number} retired` : "Hall of Famer"}: {l.name}, {l.pos} ({l.years})</div>)}
        </div>
      </section>
    );
  }
  return (
    <section className="panel flush" style={{ marginBottom: 20, overflow: "hidden" }}>
      <div ref={host} style={{ height: "clamp(280px, 34vw, 380px)", background: "#03050b" }} />
      <div className="dim" style={{ padding: "8px 14px", minHeight: 36 }}>{text || "Click a trophy, pennant or jersey."}</div>
    </section>
  );
}
