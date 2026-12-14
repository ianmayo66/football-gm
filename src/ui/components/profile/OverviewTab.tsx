// The profile's Overview tab (specs/11-ui.md section 5.4, restyled 2026-11-29): key ratings with his rank,
// the progress bar to his next upgrade (+1 OVR), this season's numbers and trophies, his mood and his deal.
import type { PlayerView } from "../../../worker/views/player";
import { A, hrefOf } from "../Link";
import { CountText, Panel, RatingRow } from "./parts";
import { RankBanner } from "./RatingsTab";
import { BeforeAfter } from "../BeforeAfter";

const GOLD_AWARDS = new Set(["MVP", "OPOY", "DPOY", "ALL_PRO_1", "SUPER_BOWL", "HALL_OF_FAME"]);
const SILVER_AWARDS = new Set(["PRO_BOWL", "ALL_PRO_2", "COACH_OF_THE_YEAR"]);

function Trophy() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d="M3 1h8v3.2a4 4 0 0 1-8 0zM3 2H1v1.4A2.4 2.4 0 0 0 3.2 6M11 2h2v1.4A2.4 2.4 0 0 1 10.8 6M5.6 8.4h2.8l.4 2.4H5.2zM4 11h6v2H4z" fill="currentColor" stroke="currentColor" strokeWidth="0.6" strokeLinejoin="round" />
    </svg>
  );
}

function MoodGauge({ value }: { value: number }) {
  const r = 46, c = Math.PI * r;
  const color = value >= 70 ? "#4FCF86" : value >= 50 ? "#F2B544" : "#F07A6A";
  return (
    <svg className="pf-gauge" width="120" height="74" viewBox="0 0 120 74" role="img" aria-label={`Willing to re-sign: ${value}%`}>
      <path d="M14 64 A46 46 0 0 1 106 64" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="10" strokeLinecap="round" />
      <path d="M14 64 A46 46 0 0 1 106 64" fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(c * value) / 100} ${c}`} style={{ filter: `drop-shadow(0 0 6px ${color})`, transition: "stroke-dasharray 0.8s" }} />
      <text x="60" y="58" textAnchor="middle" fill="var(--text)" fontSize="28">{value}%</text>
      <text x="60" y="72" textAnchor="middle" fill="var(--text-mute)" fontSize="10" fontFamily="var(--body)" fontWeight="600" letterSpacing="1">RE-SIGN</text>
    </svg>
  );
}

export function OverviewTab({ v }: { v: PlayerView }) {
  const o = v.overview;
  const xpPct = Math.max(0, Math.min(100, o.nextUpgrade));
  const maxPts = Math.max(1, ...(o.mood?.factors.map((f) => Math.abs(f.points)) ?? [1]));
  const years = v.contract?.years.filter((y) => !y.extension) ?? [];
  const ext = v.contract?.years.filter((y) => y.extension) ?? [];
  const nowIdx = years.findIndex((y) => y.now);
  return (
    <div className="pf">
      <RankBanner v={v} compact />
      {v.scouted && <ScoutedVsTrue v={v} />}
      <div className="pf-grid">
        <Panel title="Key ratings" side={`tick = ${v.position} starter avg`} i={0}>
          {o.ratings.map((r, i) => {
            const row = v.ratings.flatMap((g) => g.rows).find((x) => x.name === r.name);
            return <RatingRow key={r.name} name={r.name} value={r.value} keyRating={r.key} avg={r.avg} position={v.position} rank={v.retired ? null : row?.rank} change={row?.change} i={i} />;
          })}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 14, marginBottom: 6 }}>
            <span className="pf-h" style={{ margin: 0 }}><b>Next upgrade</b></span>
            <span className="pf-sub">
              {o.nextUpgradeXp !== null && (
                <>
                  <strong style={{ color: "var(--text)" }}>{o.nextUpgradeXp.toLocaleString("en-US")} XP</strong> to go ·{" "}
                </>
              )}
              <strong style={{ color: "var(--text)" }}>{o.nextUpgrade}%</strong> of the way to +1 OVR
            </span>
          </div>
          <div className="pf-xp" role="img" aria-label={`${Math.round(xpPct)}% of the way to the next upgrade (+1 OVR)`}>
            <i style={{ width: `${xpPct}%` }} />
            <b />
          </div>
          {v.xpLog && (
            <div className="pf-sub" style={{ marginTop: 8, display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <span>
                Last: <strong style={{ color: "var(--text)" }}>+{v.xpLog.weeks[v.xpLog.weeks.length - 1]!.xp.toLocaleString("en-US")} XP</strong> ({v.xpLog.weeks[v.xpLog.weeks.length - 1]!.label}) · about {v.xpLog.perWeek.toLocaleString("en-US")} a week
              </span>
              <a href={`#/player/${v.id}?tab=xp`}>XP by week ›</a>
            </div>
          )}
        </Panel>

        <Panel title={<A link={o.season.label} />} side={o.awards.length ? `${o.awards.length} award${o.awards.length === 1 ? "" : "s"}` : undefined} i={1}>
          <div className="pf-stats4" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
            {o.season.stats.map((s) => (
              <div key={s.label} className="pf-tile">
                <div className="k">{s.label}</div>
                <div className="v"><CountText text={s.value} /></div>
              </div>
            ))}
          </div>
          <div className="pf-trophies">
            {o.awards.map((a) => {
              const type = a.key.split("-")[1] ?? "";
              const metal = GOLD_AWARDS.has(type) ? "gold" : SILVER_AWARDS.has(type) ? "silver" : "bronze";
              return (
                <a key={a.key} href={hrefOf(a.label)} className={`pf-trophy ${metal}`}>
                  {metal === "gold" && <span className="pf-foil" />}
                  <Trophy />
                  {a.label.label}
                </a>
              );
            })}
            {o.awards.length === 0 && <span className="pf-sub">No awards yet. The trophy shelf is waiting.</span>}
          </div>
        </Panel>

        <Panel title={o.mood ? `Mood · ${o.mood.label}` : "Mood"} side={o.mood?.trait ?? undefined} i={2} accent={o.mood?.willing != null ? (o.mood.willing >= 50 ? "rgba(79, 207, 134, 0.6)" : "rgba(240, 122, 106, 0.6)") : undefined}>
          {o.mood ? (
            <>
              <div className={o.mood.willing !== null ? "pf-mood" : ""}>
                {o.mood.willing !== null && <MoodGauge value={o.mood.willing} />}
                <div className="pf-sub">
                  {o.mood.willing === null
                    ? "What's shaping how he feels about his team:"
                    : o.mood.willing >= 70
                      ? "He's happy here and open to staying."
                      : o.mood.willing >= 50
                        ? "He'd listen to an offer to stay, at the right price."
                        : "He's leaning toward leaving when his deal ends."}
                </div>
              </div>
              <div style={{ marginTop: 8 }}>
                {o.mood.factors.map((m) => {
                  const w = (Math.abs(m.points) / maxPts) * 50;
                  const up = m.points > 0;
                  return (
                    <div key={m.text} className="pf-factor">
                      <span>{m.text}</span>
                      <span className="pf-diverge">
                        <i style={up ? { left: "50%", width: `${w}%`, background: "linear-gradient(90deg, #1f9a68, #4fcf86)" } : { right: "50%", width: `${w}%`, background: "linear-gradient(270deg, #a4483c, #f07a6a)" }} />
                      </span>
                      <strong style={{ textAlign: "right", color: up ? "var(--good)" : "var(--bad)" }}>{up ? `+${m.points}` : `−${-m.points}`}</strong>
                    </div>
                  );
                })}
                {o.mood.factors.length === 0 && <div className="pf-sub">Nothing is moving his mood right now.</div>}
              </div>
            </>
          ) : (
            <div className="pf-sub">No mood yet: it's set once he's on a team for a few weeks.</div>
          )}
        </Panel>

        <Panel title="Contract" side={o.contract?.finalYear ? <span style={{ color: "var(--accent)", fontWeight: 700 }}>final year</span> : undefined} i={3}>
          {o.contract ? (
            <>
              <div className="pf-big">
                {o.contract.apy} <span style={{ fontSize: 16, color: "var(--text-dim)", fontWeight: 600 }}>/ yr</span>
              </div>
              {years.length > 0 && (
                <div className="pf-pips" aria-label={`Year ${nowIdx + 1} of ${years.length}`}>
                  {years.map((y, i) => (
                    <i key={y.key} className={y.now ? "now" : nowIdx >= 0 && i < nowIdx ? "past" : ""} title={`${y.season.label}: cap hit ${y.capHit}`} />
                  ))}
                  {ext.map((y) => (
                    <i key={y.key} className="ext" title={`Extension ${y.season.label}: cap hit ${y.capHit}`} />
                  ))}
                </div>
              )}
              <div className="pf-sub" style={{ fontSize: 13, color: "var(--text-soft)" }}>
                {o.contract.line.map((l) => (
                  <div key={l}>{l}</div>
                ))}
              </div>
              {o.contract.extend && (
                <a className="btn green" style={{ marginTop: 12, width: "100%" }} href={hrefOf(o.contract.extend)}>
                  Offer extension
                </a>
              )}
            </>
          ) : (
            <div className="pf-sub">{v.retired ? "Retired." : "No contract: he's a free agent."}</div>
          )}
        </Panel>
      </div>
    </div>
  );
}

/** Effects item 5 (Ian 2026-12-14): what your scouts graded on draft day (left) against his true ratings (right). */
function ScoutedVsTrue({ v }: { v: PlayerView }) {
  const s = v.scouted!;
  const side = (truth: boolean) => (
    <>
      <div className="scx-sum">
        <span>{truth ? "True ratings" : `Scouted ${s.progress}% on draft day`} · {s.pick}</span>
        <b>{truth ? s.ovr : "?"}</b>
      </div>
      <div className="scx-rows">
        {s.rows.map((r) => (
          <div key={r.name} className="scx-row">
            <div className="t">
              <span>{r.name}</span>
              <b>{truth ? r.value : r.letter === "?" ? `${r.lo}–${r.hi}` : r.letter}</b>
            </div>
            <div className="scx-rng">
              <i style={{ left: `${r.lo}%`, width: `${Math.max(1, r.hi - r.lo)}%` }} />
              {truth && <em style={{ left: `calc(${r.value}% - 1px)` }} />}
            </div>
          </div>
        ))}
      </div>
    </>
  );
  return (
    <Panel title="Scouted vs true" side="drag to compare" i={0} style={{ marginBottom: 14 }}>
      <BeforeAfter className="scx" before={side(false)} after={side(true)} left="Draft day" right="True" label={`${v.name}: scouted grades against true ratings`} />
    </Panel>
  );
}
