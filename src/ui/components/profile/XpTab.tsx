// XP by week (Ian's week-to-week notes v1, 2026-12-02): "a way to see the xp a player gains week to week...
// going back one season, then it can reset every year". One bar per week this season, the upgrade points
// each week brought, and how far he is from the next one.
import type { PlayerView } from "../../../worker/views/player";

export function XpTab({ v }: { v: PlayerView }) {
  const log = v.xpLog;
  const o = v.overview;
  const max = Math.max(1, ...(log?.weeks.map((w) => w.xp) ?? [1]));
  return (
    <div className="pf xp-tab">
      <div className="xp-sum">
        <div className="pf-tile">
          <div className="k">XP this season</div>
          <div className="v num">{(log?.total ?? 0).toLocaleString("en-US")}</div>
        </div>
        <div className="pf-tile">
          <div className="k">A week, about</div>
          <div className="v num">{(log?.perWeek ?? 0).toLocaleString("en-US")}</div>
        </div>
        <div className="pf-tile">
          <div className="k">Upgrades earned</div>
          <div className="v num">{log?.points ?? 0}</div>
        </div>
        <div className="pf-tile">
          <div className="k">Next upgrade</div>
          <div className="v num">{o.nextUpgradeXp === null ? "Maxed" : `${o.nextUpgradeXp.toLocaleString("en-US")} XP`}</div>
          <div className="s">{o.nextUpgrade}% of the way to +1 OVR</div>
        </div>
      </div>
      {!log ? (
        <p className="dim">No XP yet this season. Players earn it every week from snaps, practice, production and goals.</p>
      ) : (
        <div className="xp-weeks" role="table" aria-label={`XP by week, ${log.seasonLabel}`}>
          {log.weeks.map((w) => (
            <div key={w.key} className={`xp-row${w.points ? " up" : ""}`} role="row">
              <span className="wk" role="cell">{w.label}</span>
              <span className="bar" role="cell" aria-hidden="true">
                <i style={{ width: `${Math.max(2, (w.xp / max) * 100)}%` }} />
              </span>
              <span className="xp num" role="cell">+{w.xp.toLocaleString("en-US")} XP</span>
              <span className="pts" role="cell">{w.points ? `⬆ ${w.points} upgrade${w.points > 1 ? "s" : ""}` : ""}</span>
            </div>
          ))}
        </div>
      )}
      <p className="dim" style={{ fontSize: 13, marginTop: 12 }}>
        XP after his dev tier and age multipliers. The list starts over each season.
      </p>
    </div>
  );
}
