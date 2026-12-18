// Film room drawing (spec 11 section 5.8b): the field, all 22 players and the ball on a canvas, from
// above (All-22) or from a tilted broadcast camera that follows the ball. Pure drawing, no React.
import type { FilmClip } from "../../core/sim/film";

export type FilmCam = "all22" | "broadcast";

export interface FilmTeamColors {
  home: [string, string];
  away: [string, string];
  homeAbbrev: string;
  homeName: string;
}

export interface FilmScene {
  clip: FilmClip;
  /** The snapping team attacks toward x = 100 (home) or x = 0 (away). */
  offHome: boolean;
  /** Snap spot, yards from the snapping team's own goal line. */
  yardLine: number;
  /** First-down line in the snapping team's yards, or null. */
  firstDown: number | null;
  colors: FilmTeamColors;
  /** The snapping team's side ("home" or "away"): its players wear its colors. */
  offSide: "home" | "away";
  /** A player picked on the field, or -1. */
  spot: number;
}

export interface Camera {
  cx: number;
  cy: number;
  span: number;
}

const W_FIELD = 53.3;
const HALF = W_FIELD / 2;

/** A clip point (offense frame) on the absolute field: x 0 = home goal line, y down the screen. */
export function toField(s: FilmScene, x: number, y: number): [number, number] {
  const ax = s.yardLine + x;
  return s.offHome ? [ax, y] : [100 - ax, -y];
}

export function frameAt(clip: FilmClip, t: number): { f: number; s: number } {
  const ft = Math.max(0, Math.min(clip.frames - 1, t / clip.dt));
  const f = Math.min(clip.frames - 2, Math.floor(ft));
  return { f: Math.max(0, f), s: Math.max(0, Math.min(1, ft - Math.max(0, f))) };
}

function pos(clip: FilmClip, a: number, t: number): [number, number] {
  const { f, s } = frameAt(clip, t);
  const tr = clip.tracks[a]!;
  const n = clip.frames;
  if (n < 2) return [tr[0]!, tr[1]!];
  return [tr[2 * f]! + (tr[2 * f + 2]! - tr[2 * f]!) * s, tr[2 * f + 1]! + (tr[2 * f + 3]! - tr[2 * f + 1]!) * s];
}

function ballPos(clip: FilmClip, t: number): [number, number, number] {
  const { f, s } = frameAt(clip, t);
  const b = clip.ball;
  if (clip.frames < 2) return [b[0]!, b[1]!, b[2]!];
  const i = 3 * f;
  return [b[i]! + (b[i + 3]! - b[i]!) * s, b[i + 1]! + (b[i + 4]! - b[i + 1]!) * s, b[i + 2]! + (b[i + 5]! - b[i + 2]!) * s];
}

/** Where the camera wants to be at time t. */
export function cameraTarget(s: FilmScene, cam: FilmCam, t: number, aspect: number): Camera {
  const clip = s.clip;
  const [bx, by] = ballPos(clip, t);
  const [fx, fy] = toField(s, bx, by);
  if (cam === "broadcast") return { cx: fx, cy: Math.max(-HALF + 8, Math.min(HALF - 8, fy * 0.6)), span: 34 };
  // All-22: the end-zone camera behind the offense, sideline to sideline, following the ball
  // with room ahead of it (a little wider on a tall phone screen).
  void aspect;
  const dir = s.offHome ? 1 : -1;
  const losX = toField(s, 0, 0)[0];
  if (t < clip.snapFrame * clip.dt + 0.4) return { cx: losX + dir * 8, cy: 0, span: W_FIELD + 3 };
  // Lead the ball the way it's going (a return runs back the other way).
  const [px, py] = ballPos(clip, Math.max(0, t - 0.4));
  const [pfx] = toField(s, px, py);
  const lead = Math.max(-9, Math.min(9, (fx - pfx) * 2.2));
  return { cx: fx + lead + dir * 2, cy: 0, span: W_FIELD + 3 };
}

interface Proj {
  /** World (field x, field y, height) to screen (x, y, scale in px per yard). */
  p(x: number, y: number, z?: number): [number, number, number];
  /** Turn for text painted on the field along a goal line. */
  endZoneTurn: (left: boolean) => number;
}

function projector(cam: FilmCam, c: Camera, W: number, H: number, dir: number): Proj {
  if (cam === "all22") {
    // Upfield is up the screen; the offense's left is the screen's left.
    const k = W / c.span;
    return { p: (x, y, z = 0) => [W / 2 + dir * (y - c.cy) * k, H * 0.42 - dir * (x - c.cx) * k - z * k * 0.5, k], endZoneTurn: () => 0 };
  }
  // Broadcast: a camera high in the stands on the near sideline, tilted down at the ball.
  const e = (30 * Math.PI) / 180;
  const fov = (34 * Math.PI) / 180;
  const R = c.span / 2 / Math.tan(fov / 2);
  const ce = Math.cos(e), se = Math.sin(e);
  const C = [c.cx, c.cy + R * ce, R * se];
  const F = W / 2 / Math.tan(fov / 2);
  return {
    p: (x, y, z = 0) => {
      const vx = x - C[0]!, vy = y - C[1]!, vz = z - C[2]!;
      const depth = Math.max(1, -vy * ce - vz * se);
      const up = -vy * se + vz * ce;
      return [W / 2 + (vx * F) / depth, H * 0.55 - (up * F) / depth, F / depth];
    },
    endZoneTurn: (left) => (left ? -Math.PI / 2 : Math.PI / 2),
  };
}

function poly(ctx: CanvasRenderingContext2D, P: Proj, pts: [number, number][]) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    const [sx, sy] = P.p(x, y);
    if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
  });
  ctx.closePath();
}

function line(ctx: CanvasRenderingContext2D, P: Proj, x0: number, y0: number, x1: number, y1: number) {
  const [a, b] = P.p(x0, y0), [c, d] = P.p(x1, y1);
  ctx.beginPath();
  ctx.moveTo(a, b);
  ctx.lineTo(c, d);
  ctx.stroke();
}

function drawField(ctx: CanvasRenderingContext2D, P: Proj, s: FilmScene, W: number, H: number) {
  ctx.fillStyle = "#0e2a17";
  ctx.fillRect(0, 0, W, H);
  // Grass in 5-yard stripes.
  for (let x = -10; x < 110; x += 5) {
    ctx.fillStyle = Math.floor((x + 10) / 5) % 2 ? "#2a6b36" : "#2f7a3d";
    poly(ctx, P, [[x, -HALF], [x + 5, -HALF], [x + 5, HALF], [x, HALF]]);
    ctx.fill();
  }
  // End zones in the home team's colors.
  for (const [a, b] of [[-10, 0], [100, 110]] as const) {
    ctx.fillStyle = s.colors.home[0];
    poly(ctx, P, [[a, -HALF], [b, -HALF], [b, HALF], [a, HALF]]);
    ctx.fill();
    const mid = (a + b) / 2;
    const [sx, sy, k] = P.p(mid, 0);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(P.endZoneTurn(a < 0));
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.font = `800 ${Math.max(8, k * 5.2)}px "Barlow Condensed", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s.colors.homeName.toUpperCase(), 0, 0);
    ctx.restore();
  }
  // Lines.
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = 2;
  poly(ctx, P, [[-10, -HALF], [110, -HALF], [110, HALF], [-10, HALF]]);
  ctx.stroke();
  for (let x = 0; x <= 100; x += 5) {
    ctx.lineWidth = x % 10 === 0 ? 1.6 : 1.1;
    ctx.strokeStyle = x === 0 || x === 100 ? "#fff" : "rgba(255,255,255,0.7)";
    line(ctx, P, x, -HALF, x, HALF);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.lineWidth = 1;
  for (let x = 1; x < 100; x++) {
    if (x % 5 === 0) continue;
    for (const y of [-HALF + 0.3, -3.08, 3.08 - 0.7, HALF - 1]) line(ctx, P, x, y, x, y + 0.7);
  }
  // Yard numbers.
  ctx.fillStyle = "rgba(255,255,255,0.78)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let x = 10; x <= 90; x += 10) {
    const n = x <= 50 ? x : 100 - x;
    for (const y of [-HALF + 9, HALF - 9]) {
      const [sx, sy, k] = P.p(x, y);
      ctx.font = `700 ${Math.max(7, k * 2.4)}px "Barlow Condensed", sans-serif`;
      ctx.fillText(String(n), sx, sy);
    }
  }
}

/** Draw one moment of the clip. Returns where each player was drawn (for picking). */
export function drawFilm(ctx: CanvasRenderingContext2D, s: FilmScene, cam: FilmCam, c: Camera, t: number, W: number, H: number): [number, number, number][] {
  const P = projector(cam, c, W, H, s.offHome ? 1 : -1);
  drawField(ctx, P, s, W, H);
  const clip = s.clip;
  const snapT = clip.snapFrame * clip.dt;
  // Line of scrimmage and the line to gain.
  const losX = toField(s, 0, 0)[0];
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(80,150,255,0.9)";
  line(ctx, P, losX, -HALF, losX, HALF);
  if (s.firstDown !== null) {
    const fdx = toField(s, s.firstDown - s.yardLine, 0)[0];
    ctx.strokeStyle = "rgba(255,214,0,0.95)";
    line(ctx, P, fdx, -HALF, fdx, HALF);
  }
  // Routes and run paths: dashed before the snap, fading as the play goes.
  const routeAlpha = Math.max(0, 1 - Math.max(0, t - snapT - 2.5) / 1.5);
  if (routeAlpha > 0) {
    for (const r of clip.routes) {
      ctx.setLineDash(r.key ? [] : [6, 6]);
      ctx.lineWidth = r.key ? 2.5 : 1.6;
      ctx.strokeStyle = r.key ? `rgba(255,214,0,${0.85 * routeAlpha})` : `rgba(255,255,255,${0.45 * routeAlpha})`;
      ctx.beginPath();
      r.pts.forEach(([x, y], i) => {
        const [fx, fy] = toField(s, x, y);
        const [sx, sy] = P.p(fx, fy);
        if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
      });
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  // The picked player's whole path.
  if (s.spot >= 0) {
    const tr = clip.tracks[s.spot]!;
    ctx.strokeStyle = "rgba(120,220,255,0.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let f = 0; f < clip.frames; f++) {
      const [fx, fy] = toField(s, tr[2 * f]!, tr[2 * f + 1]!);
      const [sx, sy] = P.p(fx, fy);
      if (f) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
    }
    ctx.stroke();
  }
  // Ball carrier trail.
  const { f: fNow } = frameAt(clip, t);
  ctx.lineWidth = 3;
  for (let f = Math.max(1, fNow - 14); f <= fNow; f++) {
    const a = (f - (fNow - 14)) / 14;
    const b0 = clip.ball, i0 = 3 * (f - 1), i1 = 3 * f;
    if (b0[i0 + 2]! > 3 || b0[i1 + 2]! > 3) continue;
    const [x0, y0] = toField(s, b0[i0]!, b0[i0 + 1]!), [x1, y1] = toField(s, b0[i1]!, b0[i1 + 1]!);
    ctx.strokeStyle = `rgba(255,214,0,${0.35 * a})`;
    line(ctx, P, x0, y0, x1, y1);
  }
  // Blocks.
  const fCur = t / clip.dt;
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 2;
  for (const [o, d, f0, f1] of clip.locks) {
    if (fCur < f0 || fCur > f1) continue;
    const [ax, ay] = toField(s, ...pos(clip, o, t)), [bx, by] = toField(s, ...pos(clip, d, t));
    line(ctx, P, ax, ay, bx, by);
  }
  // Players, far ones first.
  const drawn: [number, number, number][] = [];
  const order = clip.actors.map((_, i) => i).map((i) => {
    const [x, y] = pos(clip, i, t);
    const [fx, fy] = toField(s, x, y);
    return { i, fx, fy };
  }).sort((a, b) => a.fy - b.fy);
  const [bx, by, bz] = ballPos(clip, t);
  const [bfx, bfy] = toField(s, bx, by);
  const focus = new Set(clip.focus);
  for (const { i, fx, fy } of order) {
    const a = clip.actors[i]!;
    const side = a.side === "O" ? s.offSide : s.offSide === "home" ? "away" : "home";
    const [c1, c2] = s.colors[side];
    const offense = a.side === "O";
    const [sx, sy, k] = P.p(fx, fy);
    const r = Math.max(5, k * (cam === "all22" ? 1.1 : 0.95));
    if (cam === "broadcast") {
      // Shadow, a body standing up, the number on the chest.
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.beginPath();
      ctx.ellipse(sx, sy, r * 0.9, r * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();
      const [, hy] = P.p(fx, fy, 1.9);
      const h = sy - hy;
      ctx.fillStyle = offense ? c1 : "#f4f4f4";
      roundRect(ctx, sx - r * 0.62, hy + h * 0.18, r * 1.24, h * 0.82, r * 0.35);
      ctx.fill();
      ctx.strokeStyle = offense ? "rgba(0,0,0,0.35)" : c1;
      ctx.lineWidth = Math.max(1, r * 0.14);
      ctx.stroke();
      ctx.fillStyle = offense ? c2 : c1;
      ctx.beginPath();
      ctx.arc(sx, hy + h * 0.12, r * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = offense ? "#fff" : c1;
      ctx.font = `800 ${Math.max(7, r * 0.82)}px "Barlow Condensed", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(a.num), sx, hy + h * 0.58);
      drawn.push([i, sx, hy + h * 0.5]);
    } else {
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath();
      ctx.arc(sx + 1.5, sy + 2, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = offense ? c1 : "#f4f4f4";
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = Math.max(1.5, r * 0.2);
      ctx.strokeStyle = offense ? c2 : c1;
      ctx.stroke();
      ctx.fillStyle = offense ? "#fff" : c1;
      ctx.font = `800 ${Math.max(7, r * 1.05)}px "Barlow Condensed", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(a.num), sx, sy + 0.5);
      drawn.push([i, sx, sy]);
    }
    if (i === s.spot || focus.has(i)) {
      ctx.strokeStyle = i === s.spot ? "rgba(120,220,255,1)" : "rgba(255,214,0,0.95)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(sx, sy, r * 1.5, cam === "broadcast" ? r * 0.6 : r * 1.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // The ball when he has it (drawn with him so depth order holds).
    if (Math.abs(bfx - fx) < 1 && Math.abs(bfy - fy) < 1 && bz < 2.5) drawBall(ctx, P, bfx, bfy, bz, cam);
  }
  // Ball in the air or on the ground.
  if (!order.some(({ fx, fy }) => Math.abs(bfx - fx) < 1 && Math.abs(bfy - fy) < 1) || bz >= 2.5) drawBall(ctx, P, bfx, bfy, bz, cam);
  // Labels for the players who decided the play.
  ctx.font = `700 13px "Barlow Condensed", sans-serif`;
  ctx.textBaseline = "middle";
  const labeled = new Set<number>([...clip.focus.slice(0, 3), ...(s.spot >= 0 ? [s.spot] : [])]);
  for (const [i, sx, sy] of drawn) {
    if (!labeled.has(i) || t < snapT - 0.2) continue;
    const a = clip.actors[i]!;
    const text = `${a.name} #${a.num}`;
    const w = ctx.measureText(text).width + 10;
    const lx = Math.min(W - w - 4, Math.max(4, sx + 12)), ly = Math.max(12, sy - 20);
    ctx.fillStyle = "rgba(5,9,16,0.82)";
    roundRect(ctx, lx, ly - 10, w, 20, 3);
    ctx.fill();
    ctx.fillStyle = i === s.spot ? "#8fe3ff" : "#fff";
    ctx.textAlign = "left";
    ctx.fillText(text, lx + 5, ly);
  }
  return drawn;
}

function drawBall(ctx: CanvasRenderingContext2D, P: Proj, x: number, y: number, z: number, cam: FilmCam) {
  const [gx, gy, k] = P.p(x, y, 0);
  const [sx, sy] = cam === "broadcast" ? P.p(x, y, z) : [gx, gy - z * k * 0.5];
  const scale = 1 + (cam === "all22" ? Math.min(1.2, z / 12) : 0);
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(gx + (cam === "all22" ? z * k * 0.15 : 0), gy, k * 0.45, k * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#8a4b22";
  ctx.strokeStyle = "#f5e6d0";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(sx, sy, Math.max(3.5, k * 0.42 * scale), Math.max(2.4, k * 0.27 * scale), -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
