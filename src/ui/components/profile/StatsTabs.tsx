// The profile's Stats and Game log tabs (specs/11-ui.md section 5.4, restyled 2026-11-29): career tiles,
// a chart of any column by season or by game (tap a column to chart it), his record and form, and tables
// that mark his best season and best game in every column.
import { useState, type CSSProperties, type ReactNode } from "react";
import type { PlayerView } from "../../../worker/views/player";
import { A } from "../Link";
import { CountText, num, Panel } from "./parts";

interface Bar { key: string; label: string; value: number; text: string; tone?: "W" | "L" | "T" }

/** Index of the best value (largest, or smallest where fewer is better); -1 when every value is the same. */
function bestIndex(values: number[], low: boolean): number {
  const ok = values.map((x, i) => [x, i] as const).filter(([x]) => !Number.isNaN(x));
  if (ok.length < 2 || ok.every(([x]) => x === ok[0]![0])) return -1;
  return ok.reduce((b, cur) => ((low ? cur[0] < b[0] : cur[0] > b[0]) ? cur : b))[1];
}

function BarChart({ bars, best, low }: { bars: Bar[]; best: number; low: boolean }) {
  const W = 560, H = 190, top = 22, bottom = 26, left = 6;
  const max = Math.max(1, ...bars.map((b) => b.value));
  const slot = (W - left * 2) / Math.max(1, bars.length);
  const bw = Math.min(46, slot * 0.62);
  const y = (v: number) => top + (H - top - bottom) * (1 - Math.max(0, v) / max);
  const avg = bars.reduce((s, b) => s + b.value, 0) / Math.max(1, bars.length);
  const showVals = bars.length <= 20;
  const every = Math.ceil(bars.length / 14);
  return (
    <svg className="pf-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={bars.map((b) => `${b.label}: ${b.text}`).join(", ")}>
      <defs>
        <linearGradient id="pf-bar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7cc9e2" /><stop offset="1" stopColor="#2c7896" /></linearGradient>
        <linearGradient id="pf-bar-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff1c2" /><stop offset="0.4" stopColor="#f2b544" /><stop offset="1" stopColor="#8a5d0b" /></linearGradient>
        <linearGradient id="pf-bar-W" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8cf0bd" /><stop offset="1" stopColor="#1f7a54" /></linearGradient>
        <linearGradient id="pf-bar-L" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f5a093" /><stop offset="1" stopColor="#7a3229" /></linearGradient>
        <linearGradient id="pf-bar-T" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c5ccd6" /><stop offset="1" stopColor="#4f5b6d" /></linearGradient>
      </defs>
      {[0.25, 0.5, 0.75, 1].map((k) => (
        <line key={k} className="grid" x1={0} x2={W} y1={y(max * k)} y2={y(max * k)} />
      ))}
      <line className="grid" x1={0} x2={W} y1={y(0)} y2={y(0)} style={{ stroke: "rgba(255,255,255,0.18)" }} />
      {bars.map((b, i) => {
        const cx = left + slot * i + slot / 2;
        const isBest = i === best;
        const h = Math.max(2, y(0) - y(b.value));
        const fill = isBest ? "url(#pf-bar-gold)" : b.tone ? `url(#pf-bar-${b.tone})` : "url(#pf-bar)";
        return (
          <g key={b.key}>
            <title>{`${b.label}: ${b.text}${isBest ? (low ? " (his best: fewest)" : " (his best)") : ""}`}</title>
            <rect className="pf-b" x={cx - bw / 2} y={y(0) - h} width={bw} height={h} rx={Math.min(5, bw / 4)} fill={fill} style={{ "--i": i, filter: isBest ? "drop-shadow(0 0 8px rgba(242,181,68,0.8))" : undefined, opacity: b.tone ? 0.85 : 1 } as CSSProperties} />
            {(showVals || isBest) && (
              <text className={`val${isBest ? " best" : ""}`} x={cx} y={y(0) - h - 6} textAnchor="middle">{b.text}</text>
            )}
            {isBest && (
              <g transform={`translate(${cx + bw / 2 - 2} ${y(0) - h - 2})`}>
                <path className="pf-chart-star" d="M0 -6 L1.6 -1.6 L6 0 L1.6 1.6 L0 6 L-1.6 1.6 L-6 0 L-1.6 -1.6 Z" fill="#fff6d5" style={{ filter: "drop-shadow(0 0 3px #ffd77a)" }} />
              </g>
            )}
            {i % every === 0 && (
              <text x={cx} y={H - 8} textAnchor="middle">{b.label}</text>
            )}
          </g>
        );
      })}
      {bars.length > 1 && <line className="avg" x1={0} x2={W} y1={y(avg)} y2={y(avg)} />}
      {bars.length > 1 && <text x={W - 2} y={y(avg) - 4} textAnchor="end" style={{ fontSize: 10 }}>avg {avg >= 10 ? Math.round(avg).toLocaleString() : avg.toFixed(1)}</text>}
    </svg>
  );
}

function Table({ cols, sel, onSel, best, rows }: {
  cols: string[]; sel: number; onSel: (i: number) => void; best: number[];
  rows: { key: string; cells: ReactNode[]; values: string[]; cls?: string; seasonRow: number | null }[];
}) {
  const lead = rows[0]?.cells.length ?? 1;
  return (
    <div className="panel flush pf-panel" style={{ padding: 0, "--i": 3 } as CSSProperties}>
      <div className="table-wrap">
        <table className="tbl pf-tbl">
          <thead>
            <tr>
              {Array.from({ length: lead }, (_, i) => <th key={`h${i}`} />)}
              {cols.map((c, i) => (
                <th key={i} className={`r click${i === sel ? " sel" : ""}`} onClick={() => onSel(i)} title={`Chart ${c}`}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={r.cls}>
                {r.cells.map((c, i) => <td key={`c${i}`}>{c}</td>)}
                {r.values.map((x, i) => (
                  <td key={i} className={`r${r.seasonRow !== null && best[i] === r.seasonRow ? " best" : ""}`}>
                    {x}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ColumnChips({ cols, sel, onSel, skipFirst }: { cols: string[]; sel: number; onSel: (i: number) => void; skipFirst?: boolean }) {
  return (
    <div className="pf-chips" role="group" aria-label="Chart column">
      {cols.map((c, i) =>
        skipFirst && i === 0 ? null : (
          <button key={c + i} className="pf-chip" aria-pressed={i === sel} onClick={() => onSel(i)}>
            {c}
          </button>
        ),
      )}
    </div>
  );
}

export function StatsTab({ v }: { v: PlayerView }) {
  const s = v.stats;
  const [sel, setSel] = useState(s.chart);
  const seasons = s.rows.filter((r) => r.season);
  const career = s.rows.find((r) => r.key === "career");
  if (!seasons.length) {
    return (
      <div className="pf">
        <Panel i={0}>
          <div className="pf-empty"><b>No regular-season stats yet</b>His first snaps will show up here, season by season.</div>
        </Panel>
      </div>
    );
  }
  const best = s.cols.map((_, c) => (c === 0 ? -1 : bestIndex(seasons.map((r) => num(r.values[c]!)), s.low[c]!)));
  const bars: Bar[] = seasons.map((r) => ({ key: r.key, label: /^\d{4}$/.test(r.season!.label) ? `'${r.season!.label.slice(-2)}` : r.season!.label, value: num(r.values[sel]!) || 0, text: r.values[sel]! }));
  const tiles = s.tiles;
  const bestSeason = best[sel]! >= 0 ? seasons[best[sel]!] : null;
  return (
    <div className="pf">
      <div className="pf-stats4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(140px, 100%), 1fr))" }}>
        <div className="pf-tile pf-panel" style={{ "--i": 0, padding: "12px 14px" } as CSSProperties}>
          <div className="k">Seasons</div>
          <div className="v"><CountText text={String(seasons.length)} /></div>
          <div className="s">{career ? `${career.values[0]} games` : ""}</div>
        </div>
        {career &&
          tiles.map((c, k) => (
            <div key={c} className={`pf-tile pf-panel${k === 0 ? " gold" : ""}`} style={{ "--i": k + 1, padding: "12px 14px" } as CSSProperties}>
              <div className="k">Career {s.cols[c]}</div>
              <div className={`v${k === 0 ? " pf-goldtext" : ""}`}><CountText text={career.values[c]!} /></div>
              <div className="s">{best[c]! >= 0 ? `best: ${seasons[best[c]!]!.values[c]} in ${seasons[best[c]!]!.season!.label}` : " "}</div>
            </div>
          ))}
      </div>

      <Panel title={`${s.cols[sel]} by season`} side={bestSeason ? <>career high <strong style={{ color: "var(--accent)" }}>{bestSeason.values[sel]}</strong> in {bestSeason.season!.label}</> : undefined} i={2}>
        <ColumnChips cols={s.cols} sel={sel} onSel={setSel} />
        <div style={{ marginTop: 12 }}>
          <BarChart bars={bars} best={best[sel]!} low={s.low[sel]!} />
        </div>
      </Panel>

      <Table
        cols={s.cols}
        sel={sel}
        onSel={setSel}
        best={best}
        rows={s.rows.map((r) => {
          const si = seasons.indexOf(r);
          return {
            key: r.key,
            cells: [r.season ? <A link={r.season} /> : r.label, r.team ? <A link={r.team} /> : ""],
            values: r.values,
            cls: r.key === "career" ? "career" : r.key === "playoffs" ? "po" : undefined,
            seasonRow: si >= 0 ? si : null,
          };
        })}
      />
      <p className="pf-sub" style={{ margin: 0 }}>✦ marks his best season in each column (fewest for Int, sacks allowed, drops and the like). Tap a column to chart it.</p>
    </div>
  );
}

export function GameLogTab({ v }: { v: PlayerView }) {
  const g = v.gameLog;
  const [sel, setSel] = useState(g.chart);
  if (!g.rows.length) {
    return (
      <div className="pf">
        <Panel i={0}>
          <div className="pf-empty"><b>No games yet this season</b>Every game he plays lands here with his line and the result.</div>
        </Panel>
      </div>
    );
  }
  const w = g.rows.filter((r) => r.wl === "W").length;
  const l = g.rows.filter((r) => r.wl === "L").length;
  const t = g.rows.length - w - l;
  const last = g.rows.at(-1)!.wl;
  let streak = 0;
  for (let i = g.rows.length - 1; i >= 0 && g.rows[i]!.wl === last; i--) streak++;
  const best = g.cols.map((_, c) => bestIndex(g.rows.map((r) => num(r.values[c]!)), g.low[c]!));
  const bars: Bar[] = g.rows.map((r) => ({ key: r.key, label: r.week.replace("Wk ", ""), value: num(r.values[sel]!) || 0, text: r.values[sel]!, tone: r.wl }));
  const bestGame = best[sel]! >= 0 ? g.rows[best[sel]!] : null;
  return (
    <div className="pf">
      <div className="pf-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))" }}>
        <Panel title="Record in his games" side={`${g.rows.length} game${g.rows.length === 1 ? "" : "s"}`} i={0} accent={w >= l ? "rgba(79, 207, 134, 0.6)" : "rgba(240, 122, 106, 0.6)"}>
          <div className="pf-big">{w}-{l}{t ? `-${t}` : ""}</div>
          <div className="pf-sub" style={{ marginTop: 4 }}>
            {streak > 1 ? `${last === "W" ? "Won" : last === "L" ? "Lost" : "Tied"} his last ${streak}` : `${last === "W" ? "Won" : last === "L" ? "Lost" : "Tied"} his last game`}
          </div>
        </Panel>
        <Panel title="Form" side="oldest → newest" i={1}>
          <div className="pf-form">
            {g.rows.map((r, i) => (
              <span key={r.key} className={`pf-wl ${r.wl}`} style={{ "--i": i } as CSSProperties} title={`${r.week} ${r.opp.label}: ${r.result.label}`}>
                {r.wl}
              </span>
            ))}
          </div>
        </Panel>
        {bestGame && (
          <Panel title={`Best game · ${g.cols[sel]}`} i={2} className="" accent="rgba(255, 227, 154, 0.9)">
            <div className="pf-big pf-goldtext">{bestGame.values[sel]}</div>
            <div className="pf-sub" style={{ marginTop: 4 }}>
              {bestGame.week} {bestGame.opp.label} · <A link={bestGame.result} />
            </div>
          </Panel>
        )}
      </div>

      <Panel title={`${g.cols[sel]} by game`} side="green: win · red: loss · gold: his best" i={3}>
        <ColumnChips cols={g.cols} sel={sel} onSel={setSel} />
        <div style={{ marginTop: 12 }}>
          <BarChart bars={bars} best={best[sel]!} low={g.low[sel]!} />
        </div>
      </Panel>

      <Table
        cols={g.cols}
        sel={sel}
        onSel={setSel}
        best={best}
        rows={g.rows.map((r, i) => ({
          key: r.key,
          cells: [r.week, <A key="o" link={r.opp} />, <span key="r" style={{ whiteSpace: "nowrap" }}><span className={`pf-wl ${r.wl}`}>{r.wl}</span><A link={{ ...r.result, label: r.result.label.slice(2) }} /></span>],
          values: r.values,
          seasonRow: i,
        }))}
      />
    </div>
  );
}
