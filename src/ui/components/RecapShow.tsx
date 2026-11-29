// The weekly recap show over the game (specs/11-ui.md section 3c): loads the week's recap from the
// worker and hands it to the show, which runs itself until Skip or Done.
import { useEffect, useRef, useState } from "react";
import type { RecapView } from "../../worker/views/recap";
import { getView } from "../client";
import { mountRecap } from "../recap/show";
import { closeRecap, useRecapWeek } from "../recap/store";
import "../styles/recap.css";

export function RecapShow() {
  const week = useRecapWeek();
  const [data, setData] = useState<RecapView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setData(null);
    setError(null);
    if (week == null) return;
    let live = true;
    getView("recap", { week }).then(
      (v) => live && setData(v),
      (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => { live = false; };
  }, [week]);

  useEffect(() => {
    if (!data || !host.current) return;
    const show = mountRecap(host.current, data, { onClose: closeRecap });
    return () => show.destroy();
  }, [data]);

  if (week == null) return null;
  if (error) {
    return (
      <div className="recap-loading" role="dialog" aria-label="Weekly recap">
        <div style={{ display: "grid", gap: 16, justifyItems: "center", textAlign: "center", padding: 16 }}>
          <span>The Week {week} recap couldn't load: {error}</span>
          <button className="btn" onClick={closeRecap}>Close</button>
        </div>
      </div>
    );
  }
  if (!data) return <div className="recap-loading" role="dialog" aria-label="Weekly recap">The Weekly · Week {week}</div>;
  return <div ref={host} />;
}
