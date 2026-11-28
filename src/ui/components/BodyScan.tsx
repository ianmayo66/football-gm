// The Player Scan's 3D wireframe body (specs/13-player-scan-and-readiness.md section 7), drawn live on
// a canvas with no libraries: ellipsoids and tapered tubes, projected and stroked each frame. Shaped by
// his height, weight and position group; colored by strain; injured areas pulse red.
import { useEffect, useRef } from "react";
import type { BodyArea, BodyGroup } from "../../config/config";

type V3 = [number, number, number];
interface Part { g: BodyArea | "_"; side: number; lines: V3[][]; c: V3; ex: V3 }

export interface ScanAreaInput { id: BodyArea; name: string; strain: number; injured: boolean }
export type ScanViewMode = "auto" | "front" | "side" | "back" | "manual";

export interface BodyScanProps {
  areas: ScanAreaInput[];
  selected: BodyArea | null;
  onSelect: (id: BodyArea) => void;
  view: ScanViewMode;
  onManual: () => void;
  explode: boolean;
  heat: boolean;
  shape: { group: BodyGroup; heightIn: number; weightLb: number };
  /** Bumped to replay the scan sweep. */
  scanKey: number;
}

// Explode directions per area (x is mirrored by side).
const EXP: Record<BodyArea, V3> = {
  HEAD: [0, 26, 0], SHOULDERS: [22, 12, 4], CHEST: [8, 6, 24], ARMS: [36, 6, 0], BACK: [6, 2, -30], HIPS: [14, 0, 24], GROIN: [7, -14, 6],
  GLUTES: [16, -4, -28], QUADS: [24, -6, 20], HAMSTRINGS: [24, -6, -24], KNEES: [26, -12, 14], CALVES: [20, -16, -20], ANKLES: [14, -26, 12],
};

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const crs = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a: V3): V3 => mul(a, 1 / (Math.hypot(...a) || 1));

/** Build the body for a shape: width and depth scale with weight (and the group's build), height with height. */
function buildBody(shape: BodyScanProps["shape"]): Part[] {
  const parts: Part[] = [];
  const build = { OL: 1.12, DL: 1.08, TE: 1.04, LB: 1.03, RB: 1, QB: 0.98, WR: 0.94, DB: 0.93, K: 0.95 }[shape.group] ?? 1;
  const wx = Math.max(0.82, Math.min(1.45, (0.9 + (shape.weightLb - 200) / 330) * build));
  const hy = Math.max(0.9, Math.min(1.1, shape.heightIn / 74));
  const S3 = (p: V3): V3 => [p[0] * wx, p[1] * hy, p[2] * (0.5 + 0.5 * wx)];
  function push(g: Part["g"], lines: V3[][], side: number): void {
    const scaled = lines.map((l) => l.map(S3));
    let c: V3 = [0, 0, 0];
    let n = 0;
    for (const l of scaled) for (const p of l) { c = add(c, p); n++; }
    c = mul(c, 1 / n);
    const e = g === "_" ? ([0, 0, 0] as V3) : EXP[g];
    parts.push({ g, side, lines: scaled, c, ex: [e[0] * side, e[1], e[2]] });
  }
  function seg(g: Part["g"], a: V3, b: V3, r1: number, r2: number, o: { N?: number; M?: number; sx?: number; sz?: number; bul?: number; pk?: number; side?: number } = {}): void {
    const N = o.N ?? 10, M = o.M ?? 14, sx = o.sx ?? 1, sz = o.sz ?? 1, bul = o.bul ?? 0, pk = o.pk ?? 0.5;
    const d = sub(b, a), L = Math.hypot(...d), dn = nrm(d);
    let u = crs(dn, [0, 0, 1]);
    if (Math.hypot(...u) < 0.2) u = crs(dn, [1, 0, 0]);
    u = nrm(u);
    const v = nrm(crs(u, dn));
    const ring = (t: number): V3[] => {
      const r = (r1 + (r2 - r1) * t) * (1 + bul * Math.exp(-((t - pk) ** 2) / 0.06));
      const c = add(a, mul(dn, t * L));
      const pts: V3[] = [];
      for (let k = 0; k <= M; k++) {
        const th = (k / M) * Math.PI * 2;
        pts.push(add(c, add(mul(u, Math.cos(th) * r * sx), mul(v, Math.sin(th) * r * sz))));
      }
      return pts;
    };
    const rings: V3[][] = [];
    for (let i = 0; i <= N; i++) rings.push(ring(i / N));
    const lines = rings.slice();
    for (let k = 0; k < M; k++) lines.push(rings.map((r) => r[k]!));
    push(g, lines, o.side ?? 0);
  }
  function ell(g: Part["g"], c: V3, rx: number, ry: number, rz: number, o: { la?: number; lo?: number; side?: number } = {}): void {
    const la = o.la ?? 8, lo = o.lo ?? 14;
    const lines: V3[][] = [];
    const at = (ph: number, th: number): V3 => [c[0] + Math.cos(ph) * Math.cos(th) * rx, c[1] + Math.sin(ph) * ry, c[2] + Math.cos(ph) * Math.sin(th) * rz];
    for (let i = 1; i < la; i++) {
      const ph = -Math.PI / 2 + (i / la) * Math.PI;
      const pts: V3[] = [];
      for (let k = 0; k <= lo; k++) pts.push(at(ph, (k / lo) * Math.PI * 2));
      lines.push(pts);
    }
    for (let k = 0; k < lo; k++) {
      const th = (k / lo) * Math.PI * 2;
      const pts: V3[] = [];
      for (let i = 0; i <= la; i++) pts.push(at(-Math.PI / 2 + (i / la) * Math.PI, th));
      lines.push(pts);
    }
    push(g, lines, o.side ?? 0);
  }
  for (const s of [-1, 1]) {
    const X = (x: number) => x * s;
    ell("SHOULDERS", [X(19.5), 141, 0], 6.6, 7, 6.2, { side: s });
    ell("CHEST", [X(7.6), 133, 6.6], 8.2, 6.2, 2.6, { side: s, la: 6 });
    ell("BACK", [X(8.5), 131, -6.2], 9.5, 12, 3.6, { side: s });
    seg("ARMS", [X(21), 136, 0], [X(23.6), 111, -1], 4.6, 3.6, { N: 8, M: 12, side: s, bul: 0.12, pk: 0.4 });
    seg("ARMS", [X(23.6), 110, -1], [X(25.4), 88, 2], 3.5, 2.5, { N: 8, M: 12, side: s, bul: 0.1, pk: 0.3 });
    ell("ARMS", [X(25.8), 84, 2.6], 2.5, 4, 1.7, { la: 6, lo: 10, side: s });
    ell("HIPS", [X(8), 92, 7.2], 4.5, 6.5, 3, { side: s });
    ell("GLUTES", [X(7.6), 88, -7.4], 7.8, 8.4, 5.2, { side: s });
    seg("QUADS", [X(9.2), 84, 2.6], [X(8.6), 53, 2.6], 6.8, 4.4, { sz: 0.82, bul: 0.12, pk: 0.35, side: s });
    seg("HAMSTRINGS", [X(9.2), 83, -3.2], [X(8.6), 54, -2.6], 5.8, 3.8, { sz: 0.85, bul: 0.1, pk: 0.4, side: s });
    seg("GROIN", [X(4.6), 82, 0.4], [X(7.2), 58, 0], 3.1, 1.8, { side: s });
    seg("_", [X(14.8), 86, 0], [X(11.8), 53, 0], 1.8, 1.4, { M: 10, side: s });
    ell("KNEES", [X(8.6), 49, 1.6], 4.4, 4.6, 4.4, { la: 6, lo: 10, side: s });
    seg("CALVES", [X(8.4), 45, -1.6], [X(7.6), 12, -1.1], 4.5, 2.2, { bul: 0.38, pk: 0.25, sx: 1.05, side: s });
    seg("CALVES", [X(8.3), 45, 3.4], [X(7.6), 9, 2.7], 2.3, 1.6, { M: 10, side: s });
    seg("ANKLES", [X(7.6), 3.2, -2.5], [X(7.9), 2.6, 12], 3, 2.2, { sx: 1.25, sz: 0.55, M: 12, side: s });
  }
  ell("BACK", [0, 106, -5.6], 10.5, 10, 3.6);
  seg("HEAD", [0, 146, 0], [0, 156, 0.6], 5.2, 4.8, { N: 6, M: 12 });
  ell("HEAD", [0, 166, 1], 9.6, 11.6, 10.6, { la: 10, lo: 16 });
  seg("_", [0, 96, 0], [0, 146, 0], 13.2, 16, { N: 12, M: 18, sz: 0.56 });
  ell("_", [0, 112, 6.2], 8.6, 14, 3.2, { la: 8, lo: 12 });
  ell("_", [0, 90, 0], 14.6, 7.6, 8.6, { la: 6, lo: 14 });
  // Paired areas explode outward by side; the head and lower back straight out.
  for (const p of parts) if (p.g !== "_" && p.side) p.ex = [EXP[p.g][0] * p.side, EXP[p.g][1], EXP[p.g][2]];
  return parts;
}

/** Strain color: cyan → amber → red (the demo's ramp). */
export function strainColor(st: number, a: number): string {
  const t = Math.max(0, Math.min(1, st / 100));
  let r: number, g: number, b: number;
  if (t < 0.5) {
    const k = t / 0.5;
    r = 79 + (255 - 79) * k; g = 227 + (181 - 227) * k; b = 255 + (71 - 255) * k;
  } else {
    const k = (t - 0.5) / 0.5;
    r = 255; g = 181 + (77 - 181) * k; b = 71 + (109 - 71) * k;
  }
  return `rgba(${r | 0},${g | 0},${b | 0},${a})`;
}

const CENTER_Y = 92;

export function BodyScan(props: BodyScanProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const live = useRef(props);
  live.current = props;
  const state = useRef({ yaw: 0.5, pitch: -0.08, tYaw: null as number | null, explode: 0, scan: 0, hover: null as BodyArea | null, drag: false });
  const shapeKey = `${props.shape.group}-${props.shape.heightIn}-${props.shape.weightLb}`;

  // Replay the sweep on rescan.
  useEffect(() => {
    state.current.scan = 0;
  }, [props.scanKey, shapeKey]);

  // Turn to a preset view.
  useEffect(() => {
    const s = state.current;
    if (props.view === "front") s.tYaw = 0;
    else if (props.view === "back") s.tYaw = Math.PI;
    else if (props.view === "side") s.tYaw = Math.PI / 2;
  }, [props.view]);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const parts = buildBody(live.current.shape);
    const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const s = state.current;
    if (reduce) s.scan = 1;
    let W = 0, H = 0;
    const resize = () => {
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(2, devicePixelRatio || 1);
      W = r.width; H = r.height;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(cv);
    resize();
    const byId = () => new Map(live.current.areas.map((a) => [a.id, a]));
    const proj = (p: V3, part: Part | null, ey: number): V3 => {
      let x = p[0], y = p[1] - CENTER_Y, z = p[2];
      if (part) { x += part.ex[0] * ey; y += part.ex[1] * ey; z += part.ex[2] * ey; }
      const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw);
      const X = x * cy + z * sy;
      let Z = -x * sy + z * cy;
      const cp = Math.cos(s.pitch), sp = Math.sin(s.pitch);
      const Y = y * cp - Z * sp;
      Z = y * sp + Z * cp;
      const sc = Math.min(W * 1.05, H * 0.98) / (190 + s.explode * 70);
      const f = 420 / (420 - Z);
      return [W / 2 + X * sc * f, H * 0.52 - Y * sc * f, Z];
    };
    let last = performance.now();
    let tt = 0;
    let raf = 0;
    const frame = (now: number) => {
      const p = live.current;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      tt += dt;
      if (p.view === "auto" && !s.drag && !reduce) s.yaw += dt * 0.35 * (1 - s.explode * 0.6);
      if (s.tYaw !== null) {
        const d = ((((s.tYaw - s.yaw + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
        s.yaw += d * Math.min(1, dt * 5);
        if (Math.abs(d) < 0.002) { s.yaw = s.tYaw; s.tYaw = null; }
      }
      const target = p.explode ? 1 : 0;
      s.explode += (target - s.explode) * Math.min(1, reduce ? 1 : dt * 4);
      if (s.scan < 1) s.scan = Math.min(1, s.scan + dt * 0.5);
      const ey = s.explode * (reduce ? 1 : 1 - 0.1 * Math.sin(tt * 1.4));
      const areas = byId();
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = "lighter";
      ctx.lineJoin = "round";
      const scanY = -10 + s.scan * 195;
      // Floor rings.
      for (let r = 1; r <= 3; r++) {
        ctx.strokeStyle = `rgba(79,227,255,${0.18 / r})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let k = 0; k <= 48; k++) {
          const th = (k / 48) * Math.PI * 2;
          const q = proj([Math.cos(th) * r * 16, 0, Math.sin(th) * r * 16], null, 0);
          if (k) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]);
        }
        ctx.stroke();
      }
      for (const part of parts) {
        const inert = part.g === "_";
        const area = inert ? null : areas.get(part.g as BodyArea) ?? null;
        const isSel = !inert && part.g === p.selected;
        const isHov = !inert && part.g === s.hover;
        const hurt = !!area?.injured;
        const st = area?.strain ?? 0;
        let a = inert ? 0.14 * (1 - s.explode * 0.55) : p.heat ? 0.55 : 0.42;
        if (isSel) a = 1;
        else if (isHov) a = 0.85;
        const pulse = hurt ? 0.6 + 0.4 * Math.sin(tt * 6) : 1;
        for (const l of part.lines) {
          const P: V3[] = [];
          for (const pt of l) {
            if (pt[1] > scanY) continue;
            P.push(proj(pt, inert ? null : part, ey));
          }
          if (P.length < 2) continue;
          let z = 0;
          for (const q of P) z += q[2];
          z /= P.length;
          const depth = Math.max(0.18, Math.min(1, (z + 40) / 70));
          let stroke: string;
          if (inert) stroke = `rgba(79,227,255,${a * depth})`;
          else if (hurt) stroke = `rgba(255,77,109,${a * depth * pulse + 0.15})`;
          else if (isSel) stroke = `rgba(235,252,255,${0.9 * depth})`;
          else if (p.heat) stroke = strainColor(st, a * depth);
          else stroke = `rgba(79,227,255,${a * depth})`;
          ctx.strokeStyle = stroke;
          ctx.lineWidth = isSel ? 1.4 : 1;
          ctx.beginPath();
          P.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])));
          ctx.stroke();
        }
      }
      // The scan plane sweeping up.
      if (s.scan < 1) {
        ctx.strokeStyle = "rgba(169,243,255,.9)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let k = 0; k <= 60; k++) {
          const th = (k / 60) * Math.PI * 2;
          const q = proj([Math.cos(th) * 36, scanY, Math.sin(th) * 24], null, 0);
          if (k) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]);
        }
        ctx.stroke();
        ctx.fillStyle = "rgba(79,227,255,.06)";
        ctx.fill();
      }
      // Labels: every area when broken down, else the selected and hovered ones.
      ctx.globalCompositeOperation = "source-over";
      const show = s.explode > 0.35 ? [...areas.keys()] : [p.selected, s.hover].filter((x): x is BodyArea => !!x);
      const lab: [BodyArea, V3][] = [];
      for (const id of new Set(show)) {
        let best: V3 | null = null;
        for (const part of parts) {
          if (part.g !== id) continue;
          const q = proj(part.c, part, ey);
          if (!best || Math.abs(q[0] - W / 2) > Math.abs(best[0] - W / 2)) best = q;
        }
        if (best) lab.push([id, best]);
      }
      const la = s.explode > 0.35 ? Math.min(1, (s.explode - 0.35) / 0.4) : 1;
      const small = W < 480;
      for (const sideKey of ["L", "R"] as const) {
        const arr = lab.filter((l) => (sideKey === "L" ? l[1][0] < W / 2 : l[1][0] >= W / 2)).sort((x, y) => x[1][1] - y[1][1]);
        let prevY = -99;
        for (const [id, q] of arr) {
          const y = Math.min(H - 56, Math.max(prevY + (small ? 26 : 30), q[1], 64));
          prevY = y;
          const x = sideKey === "L" ? 10 : W - 10;
          const area = areas.get(id)!;
          const c = id === p.selected ? "#EBFCFF" : area.injured ? "#FF4D6D" : p.heat ? strainColor(area.strain, 1) : "#4FE3FF";
          ctx.globalAlpha = la;
          ctx.strokeStyle = c;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(q[0], q[1]);
          const elbow = sideKey === "L" ? x + (small ? 70 : 118) : x - (small ? 70 : 118);
          ctx.lineTo(elbow, y);
          ctx.lineTo(x, y);
          ctx.stroke();
          ctx.fillStyle = c;
          ctx.beginPath();
          ctx.arc(q[0], q[1], 2.6, 0, 7);
          ctx.fill();
          ctx.textAlign = sideKey === "L" ? "left" : "right";
          ctx.font = `600 ${small ? 10 : 12}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          ctx.fillText(area.name.toUpperCase(), x, y - 5);
          ctx.fillStyle = "rgba(221,247,255,.7)";
          ctx.font = `${small ? 9.5 : 11}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          ctx.fillText(area.injured ? "INJURED" : `STRAIN ${area.strain}`, x, y + 10);
          ctx.globalAlpha = 1;
        }
      }
      ctx.textAlign = "start";
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    // Picking, dragging.
    const pick = (mx: number, my: number): BodyArea | null => {
      let best: BodyArea | null = null;
      let bd = 1e9;
      for (const part of parts) {
        if (part.g === "_") continue;
        for (const l of part.lines) for (let i = 0; i < l.length; i += 2) {
          const q = proj(l[i]!, part, s.explode);
          const d = Math.hypot(q[0] - mx, q[1] - my) - q[2] * 0.08;
          if (d < bd) { bd = d; best = part.g as BodyArea; }
        }
      }
      return bd < 22 ? best : null;
    };
    let dx0 = 0, ly = 0, moved = 0;
    const down = (e: PointerEvent) => { s.drag = true; moved = 0; dx0 = e.clientX; ly = e.clientY; cv.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      if (s.drag) {
        const d = e.clientX - dx0;
        moved += Math.abs(d) + Math.abs(e.clientY - ly);
        s.yaw += d * 0.01;
        s.pitch = Math.max(-0.5, Math.min(0.4, s.pitch + (e.clientY - ly) * 0.004));
        dx0 = e.clientX; ly = e.clientY; s.tYaw = null;
        if (moved > 6 && live.current.view !== "manual") live.current.onManual();
        return;
      }
      const h = pick(mx, my);
      s.hover = h;
      const t = tip.current;
      if (!t) return;
      if (h) {
        const a = byId().get(h)!;
        t.style.display = "block";
        t.style.left = `${mx}px`;
        t.style.top = `${my}px`;
        t.textContent = `${a.name} · ${a.injured ? "injured" : `strain ${a.strain}`}`;
      } else t.style.display = "none";
    };
    const up = (e: PointerEvent) => {
      s.drag = false;
      if (moved < 6) {
        const r = cv.getBoundingClientRect();
        const h = pick(e.clientX - r.left, e.clientY - r.top);
        if (h) live.current.onSelect(h);
      }
    };
    const leave = () => { s.hover = null; if (tip.current) tip.current.style.display = "none"; };
    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointermove", move);
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      cv.removeEventListener("pointerdown", down);
      cv.removeEventListener("pointermove", move);
      cv.removeEventListener("pointerup", up);
      cv.removeEventListener("pointerleave", leave);
    };
  }, [shapeKey]);

  return (
    <>
      <canvas ref={canvas} className="scan-canvas" aria-label="3D body scan. Drag to rotate, tap a body area." />
      <div ref={tip} className="scan-tip" />
    </>
  );
}
