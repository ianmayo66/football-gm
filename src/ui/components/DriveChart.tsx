// Watch mode's Madden-style drive chart (specs/11-ui.md section 5.7; Ian, 2026-10-22). It replays the
// plays the sim already logged: the field with yard lines every 10, end zones in team colors, the home
// monogram at midfield, the ball and the yellow first-down line, the current drive drawn play by play,
// and a strip of past drives (click one to replay it).
import { useEffect, useState } from "react";
import type { DriveTone, WatchView } from "../../worker/views/game";

const W = 1200;
const H = 300;
const FIELD_TOP = 34;
const FIELD_H = H - FIELD_TOP - 6;
/** Field spot (0 = home goal line, 100 = away's) to pixels. The away team's end zone is on the left, as the score bug lists away first. */
const px = (x: number) => ((110 - x) / 120) * W;

export const TONE_COLOR: Record<DriveTone, string> = { TD: "#5FD38A", FG: "#F5B83D", PUNT: "#8F9BB3", TURNOVER: "#FF6B5E", DOWNS: "#FF9F43", MISS: "#E0796F", END: "#5A6A88" };

type Play = WatchView["plays"][number];

/** Where the ball is `t` (0-1) of the way through a play, and how high (for arcs). */
function ballAt(p: Play, t: number): { x: number; lift: number } {
  const x = p.x0 + (p.x1 - p.x0) * t;
  const arc = p.kind === "PUNT" || p.kind === "FG" || p.kind === "PAT" || p.kind === "KICKOFF" ? 1 : p.kind === "PASS" || p.kind === "INCOMPLETE" || (p.kind === "TURNOVER" && /pass|intercept/i.test(p.text)) ? 0.45 : 0;
  // An incompletion goes out and falls back to the line.
  if (p.kind === "INCOMPLETE") {
    const reach = Math.max(6, Math.abs(p.x1 - p.x0) || 12) * (p.off === "home" ? 1 : -1);
    const out = t < 0.7 ? t / 0.7 : 1 - (t - 0.7) / 0.3;
    return { x: p.x0 + reach * out, lift: Math.sin(Math.PI * Math.min(1, t / 0.7)) * arc };
  }
  return { x, lift: Math.sin(Math.PI * t) * arc };
}

function lum(hex: string): number {
  const n = parseInt(hex.replace("#", ""), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/** The drive so far, while it's still going: no spoilers from the finished summary. */
function soFar(rows: Play[], off: "home" | "away"): string {
  const last = rows[rows.length - 1];
  if (!last) return "";
  const yards = Math.round((off === "home" ? 1 : -1) * (last.x0 - rows[0]!.x0));
  return `${rows.length} play${rows.length === 1 ? "" : "s"} · ${yards} yd${Math.abs(yards) === 1 ? "" : "s"}`;
}

function useAnim(key: string, ms: number): number {
  const [t, setT] = useState(1);
  useEffect(() => {
    if (ms <= 0) return setT(1);
    let raf = 0;
    const start = performance.now();
    setT(0);
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / ms);
      setT(k);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [key, ms]);
  return t;
}

export function DriveChart({ v, n, playMs }: { v: Pick<WatchView, "plays" | "drives" | "home" | "away">; n: number; playMs: number }) {
  const [replay, setReplay] = useState<{ drive: number; step: number } | null>(null);
  useEffect(() => {
    if (!replay) return;
    const d = v.drives[replay.drive]!;
    if (d.first + replay.step >= d.last) return;
    const t = setTimeout(() => setReplay({ ...replay, step: replay.step + 1 }), 650);
    return () => clearTimeout(t);
  }, [replay, v.drives]);
  const idx = replay ? v.drives[replay.drive]!.first + replay.step : n - 1;
  const cur = v.plays[Math.max(0, idx)];
  const anim = useAnim(`${replay ? `r${replay.drive}` : "l"}-${idx}`, replay ? 520 : playMs);
  if (!cur) return null;
  const driveIdx = cur.drive >= 0 ? cur.drive : [...v.plays.slice(0, idx + 1)].reverse().find((p) => p.drive >= 0)?.drive ?? -1;
  const drive = driveIdx >= 0 ? v.drives[driveIdx] : undefined;
  const rows = drive ? v.plays.slice(drive.first, Math.min(idx, drive.last) + 1) : [];
  const teamOf = (side: "home" | "away") => v[side];
  // Possession color: the team's main color, or its second one when the main one is too dark (or white) to see on the grass.
  const color = (side: "home" | "away") => {
    const c = teamOf(side).colors;
    const l0 = lum(c[0]);
    return l0 < 0.12 || l0 > 0.92 ? c[1] : c[0];
  };
  const ball = ballAt(cur, anim);
  const ballX = px(ball.x);
  const laneY = (k: number, total: number) => FIELD_TOP + 22 + (k * (FIELD_H - 44)) / Math.max(total - 1, 6);
  const curY = rows.length ? laneY(rows.length - 1, rows.length) : FIELD_TOP + FIELD_H / 2;
  const flash = cur.flip && cur.kind === "TURNOVER" && anim > 0.6 && anim < 1;
  const pastDrives = v.drives.filter((d) => d.last <= n - 1);
  const home = teamOf("home");
  const away = teamOf("away");
  return (
    <section className="panel flush" style={{ marginTop: 14 }}>
      <div style={{ position: "relative" }}>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block" }} role="img" aria-label="Drive chart">
          {/* Turf, stripes every 10 yards, end zones in team colors. */}
          <rect x={0} y={FIELD_TOP} width={W} height={FIELD_H} fill="#1F5A33" />
          {Array.from({ length: 10 }, (_, i) => (
            <rect key={i} x={px(i * 10 + 10)} y={FIELD_TOP} width={px(0) - px(10)} height={FIELD_H} fill={i % 2 ? "#1C5230" : "#226138"} />
          ))}
          <rect x={px(0)} y={FIELD_TOP} width={W - px(0)} height={FIELD_H} fill={home.colors[0]} />
          <rect x={0} y={FIELD_TOP} width={px(100)} height={FIELD_H} fill={away.colors[0]} />
          {[["home", px(-5)], ["away", px(105)]].map(([side, cx]) => (
            <text key={side as string} x={cx as number} y={FIELD_TOP + FIELD_H / 2} transform={`rotate(${side === "home" ? 90 : -90} ${cx} ${FIELD_TOP + FIELD_H / 2})`} textAnchor="middle" dominantBaseline="middle"
              fontFamily="Barlow Condensed, sans-serif" fontWeight={800} fontSize={40} letterSpacing={6} fill={teamOf(side as "home").colors[1]}>
              {teamOf(side as "home").name.toUpperCase()}
            </text>
          ))}
          {Array.from({ length: 11 }, (_, i) => (
            <g key={i}>
              <line x1={px(i * 10)} x2={px(i * 10)} y1={FIELD_TOP} y2={FIELD_TOP + FIELD_H} stroke="#fff" strokeOpacity={i === 0 || i === 10 ? 0.9 : 0.45} strokeWidth={i === 5 ? 3 : 2} />
              {i > 0 && i < 10 && (
                <text x={px(i * 10)} y={FIELD_TOP + FIELD_H - 10} textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight={700} fontSize={18} fill="#fff" fillOpacity={0.55}>
                  {i <= 5 ? i * 10 : 100 - i * 10}
                </text>
              )}
            </g>
          ))}
          {/* Home monogram at midfield. */}
          <g transform={`translate(${px(50) - 30} ${FIELD_TOP + FIELD_H / 2 - 30}) scale(1.25)`} opacity={0.55}>
            <path d="M24 2 L44 10 V24 C44 36 34 43 24 46 C14 43 4 36 4 24 V10 Z" fill={home.colors[0]} stroke={home.colors[1]} strokeWidth="3" />
            <text x="24" y="31" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize={home.abbrev.length > 2 ? 15 : 19} fill={home.colors[1]}>{home.abbrev}</text>
          </g>
          {/* Line of scrimmage and the yellow first-down line. */}
          {cur.tag && <line x1={px(cur.x0)} x2={px(cur.x0)} y1={FIELD_TOP} y2={FIELD_TOP + FIELD_H} stroke="#4FB6FF" strokeWidth={3} />}
          {cur.firstDown !== null && <line x1={px(cur.firstDown)} x2={px(cur.firstDown)} y1={FIELD_TOP} y2={FIELD_TOP + FIELD_H} stroke="#FFD400" strokeWidth={4} />}
          {/* The current drive: one row per play, joined into one line. */}
          {rows.map((p, k) => {
            const y = laneY(k, rows.length);
            const live = k === rows.length - 1;
            const end = live ? ball.x : p.x1;
            const c = p.kind === "SACK" ? "#FF6B5E" : color(p.off);
            const arc = p.kind === "PASS" || p.kind === "INCOMPLETE" || p.kind === "PUNT" || p.kind === "FG";
            const x0 = px(p.x0);
            const x1 = px(p.kind === "INCOMPLETE" && !live ? p.x0 : end);
            const prevY = k > 0 ? laneY(k - 1, rows.length) : y;
            const joinX = k > 0 ? px(rows[k - 1]!.kind === "INCOMPLETE" ? rows[k - 1]!.x0 : rows[k - 1]!.x1) : x0;
            return (
              <g key={k} opacity={p.kind === "INCOMPLETE" && !live ? 0.45 : 1}>
                {k > 0 && <line x1={joinX} x2={x0} y1={prevY} y2={y} stroke={color(p.off)} strokeOpacity={0.6} strokeWidth={2} />}
                {arc && p.kind !== "INCOMPLETE" ? (
                  <path d={`M ${x0} ${y} Q ${(x0 + px(end)) / 2} ${y - (p.kind === "PUNT" || p.kind === "FG" ? 60 : 26)} ${px(end)} ${y}`} fill="none" stroke={c} strokeWidth={4} strokeLinecap="round" />
                ) : p.kind === "INCOMPLETE" ? (
                  <path d={`M ${x0} ${y} Q ${x0 + (px(p.x0 + (p.off === "home" ? 12 : -12)) - x0) / 2} ${y - 22} ${px(p.x0 + (p.off === "home" ? 12 : -12))} ${y}`} fill="none" stroke={c} strokeWidth={3} strokeDasharray="6 5" />
                ) : (
                  <line x1={x0} x2={x1} y1={y} y2={y} stroke={c} strokeWidth={5} strokeLinecap="round" />
                )}
                <circle cx={x0} cy={y} r={3.5} fill="#fff" />
              </g>
            );
          })}
          {/* The ball. */}
          <g transform={`translate(${ballX} ${curY - ball.lift * 70})`}>
            <ellipse rx={11} ry={7} fill="#8B4A22" stroke="#fff" strokeWidth={2} />
            <line x1={-4} x2={4} y1={0} y2={0} stroke="#fff" strokeWidth={1.5} />
          </g>
          {/* Down and distance tag and the drive summary. */}
          {cur.tag && (
            <g transform={`translate(${Math.min(W - 90, Math.max(90, px(cur.x0)))} ${FIELD_TOP - 6})`}>
              <rect x={-52} y={-24} width={104} height={24} rx={5} fill={color(cur.off)} />
              <text y={-7} textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight={800} fontSize={18} fill="#fff">{cur.tag}</text>
            </g>
          )}
          <text x={cur.tag && px(cur.x0) < W / 2 ? W - 8 : 8} textAnchor={cur.tag && px(cur.x0) < W / 2 ? "end" : "start"} y={22} fontFamily="Barlow Condensed, sans-serif" fontWeight={700} fontSize={18} fill="#E8ECF3">
            {drive ? `${teamOf(drive.off).abbrev} drive · ${idx >= drive.last ? `${drive.result} · ${drive.summary}` : soFar(rows, drive.off)}` : "Kickoff"}
          </text>
          {flash && <rect x={0} y={FIELD_TOP} width={W} height={FIELD_H} fill="#fff" opacity={0.35 * (1 - Math.abs(anim - 0.8) * 5)} />}
        </svg>
      </div>
      <div style={{ display: "flex", gap: 6, overflowX: "auto", padding: "10px 12px", borderTop: "1px solid var(--border)", alignItems: "center" }}>
        <span className="dim" style={{ fontSize: 12, letterSpacing: 1, textTransform: "uppercase", flex: "0 0 auto" }}>Drives</span>
        {pastDrives.map((d) => {
          const i = Number(d.key);
          return (
            <button key={d.key} title={`${teamOf(d.off).abbrev}: ${d.result}, ${d.summary}. Click to replay.`} onClick={() => setReplay({ drive: i, step: 0 })}
              style={{ flex: "0 0 auto", border: `2px solid ${replay?.drive === i ? "#fff" : TONE_COLOR[d.tone]}`, background: `${TONE_COLOR[d.tone]}22`, color: "var(--text)", borderRadius: 8, padding: "4px 8px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
              <span style={{ color: color(d.off) === "#000000" ? "#fff" : undefined }}>{teamOf(d.off).abbrev}</span> <span style={{ color: TONE_COLOR[d.tone] }}>{d.result}</span>
            </button>
          );
        })}
        {replay && <button className="btn small" style={{ marginLeft: "auto" }} onClick={() => setReplay(null)}>Back to the game</button>}
      </div>
    </section>
  );
}
