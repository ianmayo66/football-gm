// The Upgrades tab (playtest 1 item 15): players with upgrade points to spend (open the Player Card
// to spend them) and every point earned lately, with what auto-spend bought.
import type { ScreenProps } from ".";
import { useView } from "../client";
import { Loading } from "../components/Controls";
import { A } from "../components/Link";

export function Upgrades(_: ScreenProps) {
  const { data: v, error } = useView("upgrades");
  if (!v) return <Loading error={error} />;
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Your players</div>
          <h1 className="page-title">Upgrades</h1>
          <div className="dim">{v.autoSpend ? "Auto-spend is on: points are spent as soon as they're earned (Settings → Auto-manage)." : "Auto-spend is off: open a player and press Upgrade to choose what his points buy."}</div>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))", gap: 20, alignItems: "start" }}>
        <section className="panel">
          <h2>Points to spend</h2>
          {v.banked.length === 0 && <p className="dim">Nobody has points to spend.</p>}
          {v.banked.map((b) => (
            <div key={b.key} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid var(--row-line)" }}>
              <span>{b.pos} <A link={b.player} /> <span className="dim">· {b.ovr} · {b.arch}</span></span>
              <strong className="gold">{b.points} pt{b.points === 1 ? "" : "s"}</strong>
            </div>
          ))}
        </section>
        <section className="panel">
          <h2>Recent upgrades</h2>
          {v.recent.length === 0 && <p className="dim">No upgrade points earned yet. They come from XP: production, snaps, goals and camps.</p>}
          {v.recent.map((r) => (
            <div key={r.key} style={{ padding: "6px 0", borderBottom: "1px solid var(--row-line)" }}>
              <span className="dim" style={{ fontSize: 13 }}>{r.when} · </span><A link={r.player} /> {r.text}
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}
