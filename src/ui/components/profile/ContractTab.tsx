// The profile's Contract tab (specs/11-ui.md section 5.4, restyled 2026-11-29): what he's paid against his
// market value, a year-by-year chart of his cap hit (salary, prorated bonus, guaranteed money), dead money
// if he's cut, and the full table.
import type { CSSProperties } from "react";
import type { PlayerView } from "../../../worker/views/player";
import { A, hrefOf } from "../Link";
import { CountText, Panel } from "./parts";

const m = (x: number) => (x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `$${Math.round(x / 1e3)}K` : `$${x}`);

function CapChart({ years }: { years: NonNullable<PlayerView["contract"]>["years"] }) {
  const W = 560, H = 210, top = 24, bottom = 30;
  const max = Math.max(1, ...years.map((y) => y.n.capHit));
  const slot = W / years.length;
  const bw = Math.min(70, slot * 0.6);
  const sy = (v: number) => ((H - top - bottom) * v) / max;
  const base = H - bottom;
  return (
    <svg className="pf-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={years.map((y) => `${y.season.label}: cap hit ${y.capHit}`).join(", ")}>
      <defs>
        <linearGradient id="pf-sal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7cc9e2" /><stop offset="1" stopColor="#2c7896" /></linearGradient>
        <linearGradient id="pf-bon" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d2b8ff" /><stop offset="1" stopColor="#6b4aa8" /></linearGradient>
        <pattern id="pf-gtd" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" fill="rgba(255, 227, 154, 0.55)" /></pattern>
      </defs>
      {[0.5, 1].map((k) => (
        <line key={k} className="grid" x1={0} x2={W} y1={base - sy(max * k)} y2={base - sy(max * k)} />
      ))}
      <line className="grid" x1={0} x2={W} y1={base} y2={base} style={{ stroke: "rgba(255,255,255,0.18)" }} />
      {years.map((y, i) => {
        const cx = slot * i + slot / 2;
        const x = cx - bw / 2;
        const sal = sy(y.n.salary);
        const bon = sy(y.n.bonus);
        const gtd = Math.min(sal, sy(y.n.guaranteed));
        return (
          <g key={y.key} style={{ opacity: y.extension ? 0.85 : 1 }}>
            <title>{`${y.season.label}${y.extension ? " (extension)" : ""}: salary ${y.salary}, bonus ${y.bonus}, cap hit ${y.capHit}, guaranteed ${y.guaranteed}`}</title>
            <g className="pf-b" style={{ "--i": i } as CSSProperties}>
              <rect x={x} y={base - sal} width={bw} height={Math.max(0, sal)} fill="url(#pf-sal)" />
              {gtd > 0 && <rect x={x} y={base - gtd} width={bw} height={gtd} fill="url(#pf-gtd)" />}
              <rect x={x} y={base - sal - bon} width={bw} height={Math.max(0, bon)} fill="url(#pf-bon)" />
              {y.now && <rect className="now" x={x - 3} y={base - sal - bon - 3} width={bw + 6} height={sal + bon + 3} fill="none" rx={4} style={{ filter: "drop-shadow(0 0 6px rgba(242,181,68,0.9))" }} />}
              {y.extension && <rect x={x} y={base - sal - bon} width={bw} height={sal + bon} fill="none" stroke="rgba(180,140,240,0.9)" strokeDasharray="4 3" />}
            </g>
            <text className={`val${y.now ? " best" : ""}`} x={cx} y={base - sal - bon - 8} textAnchor="middle">{y.capHit}</text>
            <text x={cx} y={H - 12} textAnchor="middle" style={y.now ? { fill: "var(--accent)", fontWeight: 700 } : undefined}>{y.season.label}{y.now ? " · now" : y.extension ? " · ext" : ""}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function ContractTab({ v }: { v: PlayerView }) {
  const c = v.contract;
  if (!c) {
    return (
      <div className="pf">
        <Panel i={0}>
          <div className="pf-empty"><b>{v.retired ? "Retired" : "Free agent"}</b>{v.retired ? "His playing days and paychecks are done." : "No contract: any team can sign him."}</div>
        </Panel>
      </div>
    );
  }
  const ratio = c.marketN > 0 ? c.apyN / c.marketN : 1;
  const pos = Math.max(0, Math.min(100, ((ratio - 0.5) / 1) * 100));
  const verdict = ratio < 0.8 ? { t: "Bargain", col: "#4FCF86", s: "He's paid well under what the market says he's worth." }
    : ratio < 0.95 ? { t: "Good value", col: "#8cf0bd", s: "A bit under his market value." }
    : ratio <= 1.08 ? { t: "Fair deal", col: "#5AB3D0", s: "Right around his market value." }
    : ratio <= 1.3 ? { t: "Pricey", col: "#d9a04a", s: "Paid above his market value." }
    : { t: "Overpaid", col: "#F07A6A", s: "Paid far above what the market says he's worth." };
  const seasonOf = (y: (typeof c.years)[number]) => (y.season.kind === "season" ? y.season.season : 0);
  const cur = c.years.find((y) => y.now);
  const ahead = c.years.filter((y) => !cur || seasonOf(y) >= seasonOf(cur));
  const left = ahead.length;
  const totalLeft = ahead.reduce((s, y) => s + y.n.capHit, 0);
  const gtdLeft = ahead.reduce((s, y) => s + y.n.guaranteed, 0);
  return (
    <div className="pf">
      <div className="pf-grid">
        <Panel title="His deal" side={`${c.years.length} season${c.years.length === 1 ? "" : "s"} on the books`} i={0}>
          <div className="pf-big" style={{ fontSize: 44 }}>
            {c.apy} <span style={{ fontSize: 16, color: "var(--text-dim)", fontWeight: 600 }}>/ yr</span>
          </div>
          <div className="pf-stats4" style={{ marginTop: 12 }}>
            <div className="pf-tile">
              <div className="k">Still owed</div>
              <div className="v" style={{ fontSize: 24 }}><CountText text={m(totalLeft)} /></div>
              <div className="s">cap hits, {left} yr{left === 1 ? "" : "s"}</div>
            </div>
            <div className={`pf-tile${gtdLeft > 0 ? " gold" : ""}`}>
              <div className="k">Guaranteed</div>
              <div className={`v${gtdLeft > 0 ? " pf-goldtext" : ""}`} style={{ fontSize: 24 }}>{m(gtdLeft)}</div>
              <div className="s">salary he gets no matter what</div>
            </div>
          </div>
          {c.extend && (
            <a className="btn green" style={{ marginTop: 12, width: "100%" }} href={hrefOf(c.extend)}>
              Offer extension
            </a>
          )}
        </Panel>

        <Panel title="Value vs market" side={`market ${c.market}`} i={1} accent={verdict.col}>
          <div className="pf-verdict deepen" style={{ color: verdict.col, textShadow: `0 0 18px ${verdict.col}55` }}>{verdict.t}</div>
          <div className="pf-sub" style={{ marginTop: 4 }}>{verdict.s} He makes {Math.round(ratio * 100)}% of his market value.</div>
          <div className="pf-meter" role="img" aria-label={`${Math.round(ratio * 100)}% of market value`}>
            <i style={{ left: `${pos}%` }} />
          </div>
          <div className="pf-meter-scale"><span>50%</span><span>bargain</span><span>fair</span><span>overpaid</span><span>150%</span></div>
        </Panel>
      </div>

      <Panel title="Cap hit by season" side={<span><span style={{ color: "#7cc9e2" }}>■</span> salary <span style={{ color: "#b48cf0" }}>■</span> bonus <span className="pf-hatch" style={{ display: "inline-block", width: 10, height: 10, verticalAlign: "-1px" }} /> guaranteed</span>} i={2}>
        <CapChart years={c.years} />
      </Panel>

      {c.dead && (
        <div className="pf-grid">
          <Panel title="Dead money if cut now" i={3} accent="rgba(240, 122, 106, 0.6)">
            <div className="pf-big deepen" style={{ color: "#f5a093" }}>{c.dead.now}</div>
            <div className="pf-sub">this year, then {c.dead.next} next year</div>
          </Panel>
          <Panel title="As a post-June 1 cut" i={4} accent="rgba(180, 140, 240, 0.6)">
            <div className="pf-big deepen" style={{ color: "#d2b8ff" }}>{c.dead.june1Now}</div>
            <div className="pf-sub">this year, then {c.dead.june1Next} next year</div>
          </Panel>
        </div>
      )}

      <div className="panel flush pf-panel" style={{ padding: 0, "--i": 5 } as CSSProperties}>
        <div className="table-wrap">
          <table className="tbl pf-tbl">
            <thead>
              <tr>
                <th />
                {["Salary", "Bonus (prorated)", "Cap hit", "Guaranteed"].map((h) => (
                  <th key={h} className="r">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {c.years.map((y) => (
                <tr key={y.key} className={y.now ? "now" : undefined}>
                  <td>
                    <A link={y.season} />
                    {y.now && <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, color: "var(--accent)", letterSpacing: 1 }}>NOW</span>}
                    {y.extension && <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, color: "var(--purple)", letterSpacing: 1 }}>EXTENSION</span>}
                  </td>
                  <td className="r">{y.salary}</td>
                  <td className="r">{y.bonus}</td>
                  <td className="r" style={{ fontWeight: 700, color: "var(--text)" }}>{y.capHit}</td>
                  <td className="r" style={y.n.guaranteed > 0 ? { color: "var(--pf-gold2)" } : undefined}>{y.guaranteed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
