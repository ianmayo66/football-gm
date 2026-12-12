// The profile's Ratings tab (specs/11-ui.md section 5.4, restyled 2026-11-29): his league rank at his position,
// a radar of his key ratings against the position's starters, his best and worst, and every rating by group,
// best first, or only the ones that count toward his OVR.
import { useState, type CSSProperties } from "react";
import type { PlayerView } from "../../../worker/views/player";
import { ratingTier } from "../../theme";
import { Choose, Crown, Panel, Radar, RatingRow, Sparkles, TierLegend } from "./parts";

type Mode = "groups" | "best" | "ovr";
type Row = PlayerView["ratings"][number]["rows"][number];

const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

export function RankBanner({ v, compact }: { v: PlayerView; compact?: boolean }) {
  if (!v.rank) return null;
  const { pos, of } = v.rank;
  const tier = pos === 1 ? "r1" : pos <= 5 ? "top" : pos <= 32 ? "starter" : "deep";
  const line = pos === 1 ? `Best ${v.position} in the league` : pos <= 32 ? `${ord(pos)} best ${v.position} in the league` : `${ord(pos)} of ${of} ${v.position}s in the league`;
  return (
    <div className={`pf-rank ${tier}${compact ? " compact" : ""}`} title={`Ranked by OVR among all ${of} ${v.position}s on a team`}>
      {tier === "r1" && <span className="pf-foil" />}
      <span className="pf-rank-n">
        {pos === 1 && <Crown size={compact ? 14 : 20} />}#{pos}
        {pos === 1 && <Sparkles />}
      </span>
      <span className="pf-rank-t">
        <b>{v.position} in the league</b>
        <span>{pos <= 32 ? `${line} · of ${of}` : line}</span>
      </span>
    </div>
  );
}

export function RatingsTab({ v }: { v: PlayerView }) {
  const [mode, setMode] = useState<Mode>("groups");
  const all = v.ratings.flatMap((g) => g.rows);
  const counted = all.filter((r) => r.ovr);
  const elite = counted.filter((r) => r.value >= 90);
  const weak = counted.filter((r) => ratingTier(r.value) === "weak");
  const best = [...counted].sort((a, b) => b.value - a.value)[0];
  const worst = [...counted].sort((a, b) => a.value - b.value)[0];
  const ones = all.filter((r) => r.rank === 1 && !v.retired);
  const topRank = [...counted].sort((a, b) => a.rank - b.rank)[0];
  const gained = all.reduce((s, r) => s + (r.change ?? 0), 0);
  const hasChange = all.some((r) => r.change !== null);
  const show = (r: Row, i: number) => (
    <RatingRow key={r.name} name={r.name} value={r.value} keyRating={r.key} avg={r.avg} change={r.change} off={!r.ovr} position={v.position} rank={v.retired ? null : r.rank} i={i} />
  );
  // Groups that make up his OVR first, strongest first; the rest after, faded.
  const gAvg = (g: PlayerView["ratings"][number]) => {
    const rows = g.rows.some((r) => r.ovr) ? g.rows.filter((r) => r.ovr) : g.rows;
    return Math.round(rows.reduce((s, r) => s + r.value, 0) / rows.length);
  };
  const live = (g: PlayerView["ratings"][number]) => g.rows.some((r) => r.ovr);
  const groups = [...v.ratings].sort((a, b) => Number(live(b)) - Number(live(a)) || (live(a) ? gAvg(b) - gAvg(a) : 0));
  const radarColor = v.ovr >= 90 ? "#F2B544" : v.ovr >= 80 ? "#4FCF86" : "#5AB3D0";

  return (
    <div className="pf">
      <Panel title="Ratings DNA" side={`key ratings vs the average ${v.position} starter`} i={0}>
        <div className="pf-hero">
          <Radar items={v.overview.ratings} color={radarColor} />
          <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
            <RankBanner v={v} />
            <div className="pf-stats4">
              <div className={`pf-tile${elite.length ? " gold" : ""}`}>
                {elite.length > 0 && <span className="pf-foil" />}
                <div className="k">Elite 90+</div>
                <div className={`v${elite.length ? " pf-goldtext" : ""}`}>{elite.length}</div>
                <div className="s">{elite.length ? elite.map((r) => r.name).join(", ") : "None yet"}</div>
              </div>
              <div className={`pf-tile${weak.length ? " cold" : ""}`}>
                <div className="k">Weak spots</div>
                <div className="v" style={weak.length ? { color: "#c98a80" } : undefined}>{weak.length}</div>
                <div className="s">{weak.length ? weak.map((r) => r.name).join(", ") : "No OVR rating under 60"}</div>
              </div>
              {topRank && !v.retired && (
                <div className={`pf-tile${topRank.rank <= 3 ? " gold" : ""}`}>
                  <div className="k">Best league rank</div>
                  <div className={`v${topRank.rank <= 3 ? " pf-goldtext" : ""}`}>#{topRank.rank}</div>
                  <div className="s">{ones.length > 1 ? `#1 in ${ones.length} ratings` : `${topRank.name} among ${v.position}s`}</div>
                </div>
              )}
              {hasChange && (
                <div className="pf-tile">
                  <div className="k">This season</div>
                  <div className="v" style={{ color: gained > 0 ? "var(--good)" : gained < 0 ? "var(--bad)" : undefined }}>{gained > 0 ? `+${gained}` : gained}</div>
                  <div className="s">pts since week 1</div>
                </div>
              )}
            </div>
            {best && worst && (
              <div className="pf-sub">
                Best: <strong style={{ color: "var(--text)" }}>{best.name} {best.value}</strong> · Weakest that counts: <strong style={{ color: ratingTier(worst.value) === "weak" ? "#c98a80" : "var(--text)" }}>{worst.name} {worst.value}</strong>
              </div>
            )}
          </div>
        </div>
      </Panel>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "space-between" }}>
        <Choose
          label="Show ratings"
          value={mode}
          onChange={setMode}
          options={[
            { value: "groups", label: "By group" },
            { value: "best", label: "Best first" },
            { value: "ovr", label: "Counts toward OVR" },
          ]}
        />
        <TierLegend avgLabel={`${v.position} starter avg`} />
      </div>

      {mode === "groups" ? (
        <div className="pf-groups">
          {groups.map((g, gi) => {
            const isLive = live(g);
            const avg = gAvg(g);
            const t = ratingTier(avg);
            return (
              <Panel
                key={g.group}
                i={gi + 1}
                className={isLive ? "" : "pf-faded"}
                accent={t === "elite" ? "rgba(255, 227, 154, 0.9)" : t === "weak" ? "rgba(138, 74, 63, 0.8)" : undefined}
                title={g.group}
                side={
                  isLive ? (
                    <span className={`pf-gavg ${t === "elite" ? "pf-goldtext" : ""}`} style={t === "elite" ? undefined : { color: t === "weak" ? "#c98a80" : "var(--text-soft)" }}>{avg}</span>
                  ) : (
                    "not part of his game"
                  )
                }
              >
                {g.rows.map((r, i) => show(r, i + gi * 3))}
              </Panel>
            );
          })}
        </div>
      ) : (
        <Panel i={1} title={mode === "best" ? "Every rating, best first" : "Ratings that make up his OVR"} side={mode === "ovr" ? `${counted.length} ratings` : `${all.length} ratings`}>
          <div className="pf-cols2" style={{ "--i": 0 } as CSSProperties}>
            {[...(mode === "ovr" ? counted : all)].sort((a, b) => b.value - a.value).map(show)}
          </div>
        </Panel>
      )}
      <p className="pf-sub" style={{ margin: 0 }}>
        <i className="rr-key" style={{ display: "inline-block", marginRight: 6 }} />key ratings for his main archetype. The white tick on each bar is the average of the 32 best {v.position}s. #
        ranks compare him with every {v.position} on a team. Group scores and ranks only use ratings that count toward his OVR; the others are dimmed and never sparkle or crack. Arrows show change since the season began.
      </p>
    </div>
  );
}
