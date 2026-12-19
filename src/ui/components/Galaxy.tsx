// League galaxy (spec 11 section 5.20b; Ian, 2026-12-18): every finished season as a star map. Each
// starter is a star orbiting his team, players who changed teams fly across as comets, and the champion
// bursts in gold. Pure drawing from the worker's galaxy view; visual randomness is a hash of ids.
import { useEffect, useRef, useState } from "react";
import type { GalaxyView } from "../../worker/views/galaxy";
import { go, href } from "../router";

const GROUPS: [string, string][] = [["Quarterbacks", "#ffd23f"], ["Backs and receivers", "#5fe3ff"], ["Offensive line", "#cfe0ff"], ["Defensive line", "#ff6b4a"], ["Linebackers", "#ff9f3a"], ["Secondary", "#c58bff"], ["Kickers", "#8a96ad"]];
const SEASON = 7; // seconds per season while playing
const CHAMP = 4; // when the champion bursts
const TRAVEL = 2; // comet flight time

function hash(n: number): number {
  n = Math.imul(n ^ 61 ^ (n >>> 16), 9);
  n ^= n >>> 4;
  n = Math.imul(n, 0x27d4eb2d);
  n ^= n >>> 15;
  return (n >>> 0) / 4294967296;
}
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

interface Move { p: number; from: number; to: number; level: number; group: number; d: number }

/** Who stays, who moves, who is new and who is gone between two seasons. */
function transitions(v: GalaxyView, k: number): Move[] {
  const now = new Map(v.seasons[k]!.stars.map((s) => [s[0], s]));
  const before = k > 0 ? new Map(v.seasons[k - 1]!.stars.map((s) => [s[0], s])) : new Map<number, (typeof v.seasons)[0]["stars"][0]>();
  const out: Move[] = [];
  for (const [p, s] of now) out.push({ p, from: before.get(p)?.[1] ?? -1, to: s[1], level: s[2], group: s[3], d: hash(p * 31 + k) });
  for (const [p, s] of before) if (!now.has(p)) out.push({ p, from: s[1], to: -1, level: s[2], group: s[3], d: hash(p * 31 + k) });
  return out;
}

export function Galaxy({ v }: { v: GalaxyView }) {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const last = v.seasons.length - 1;
  const [cur, setCur] = useState(0);
  const [playing, setPlaying] = useState(true);
  const st = useRef({ cur: 0, pt: 0, playing: true, champShown: false });
  const [caption, setCaption] = useState("");

  useEffect(() => {
    st.current.cur = cur;
    st.current.pt = 0;
    st.current.champShown = false;
    setCaption("");
  }, [cur]);
  useEffect(() => {
    st.current.playing = playing;
  }, [playing]);

  useEffect(() => {
    const canvas = cv.current!;
    const g = canvas.getContext("2d")!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0, H = 0, K = 1, CX = 0, CY = 0, RAD = 0, raf = 0, lastT = performance.now();
    const teamXY: [number, number, number][] = [];
    let trans = transitions(v, st.current.cur), transFor = st.current.cur;
    let stars: { x: number; y: number; m: Move }[] = [];
    let hover: { x: number; y: number; m: Move } | null = null;
    let nebula: HTMLCanvasElement | null = null;

    function layout() {
      const order: number[] = [];
      for (const conf of ["AFC", "NFC"]) for (const div of ["EAST", "NORTH", "SOUTH", "WEST"]) v.teams.forEach((t, i) => t.conf === conf && t.div === div && order.push(i));
      let pos = 0;
      const slots: [number, number][] = [];
      order.forEach((i, k) => {
        if (k) {
          const a = v.teams[order[k - 1]!]!, b = v.teams[i]!;
          pos += a.conf !== b.conf ? 2.2 : a.div !== b.div ? 0.9 : 0;
        }
        slots.push([i, pos]);
        pos += 1;
      });
      const tot = pos + 2.2;
      for (const [i, p] of slots) {
        const a = -Math.PI / 2 + ((p + 1.1) / tot) * Math.PI * 2;
        teamXY[i] = [CX + Math.cos(a) * RAD, CY + Math.sin(a) * RAD, a];
      }
    }
    function size() {
      const dpr = Math.min(2, devicePixelRatio || 1);
      W = wrap.current!.clientWidth;
      H = Math.round(Math.max(380, Math.min(680, W * (W < 700 ? 1.05 : 0.6))));
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      canvas.style.height = `${H}px`;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      K = Math.min(W, H * 1.15) / 900;
      CX = W / 2;
      CY = H / 2;
      RAD = Math.min(W * 0.4, H * 0.38);
      layout();
      nebula = document.createElement("canvas");
      nebula.width = W * dpr;
      nebula.height = H * dpr;
      const n = nebula.getContext("2d")!;
      n.scale(dpr, dpr);
      n.fillStyle = "#03050c";
      n.fillRect(0, 0, W, H);
      for (const [x, y, c] of [[0.3, 0.35, "60,40,140"], [0.72, 0.3, "20,70,150"], [0.55, 0.7, "120,30,110"], [0.2, 0.75, "20,90,120"]] as const) {
        const r = Math.max(W, H) * 0.45;
        const gr = n.createRadialGradient(x * W, y * H, 0, x * W, y * H, r);
        gr.addColorStop(0, `rgba(${c},.2)`);
        gr.addColorStop(1, `rgba(${c},0)`);
        n.fillStyle = gr;
        n.fillRect(0, 0, W, H);
      }
      for (let i = 0; i < 900; i++) {
        const s = hash(i * 3 + 3);
        n.fillStyle = `rgba(255,255,255,${0.15 + s * 0.5})`;
        n.fillRect(hash(i * 3 + 1) * W, hash(i * 3 + 2) * H, s > 0.97 ? 2 : 1, s > 0.97 ? 2 : 1);
      }
    }
    const orbit = (p: number, team: number, level: number, t: number): [number, number] => {
      const [x, y] = teamXY[team]!;
      const r = (14 + (4 - level) * 7 + hash(p + 7) * 16) * K;
      const a = hash(p) * Math.PI * 2 + (reduced ? 0 : t * 0.12 * (hash(p + 5) < 0.5 ? 1 : -1) * (22 * K / r));
      return [x + Math.cos(a) * r, y + Math.sin(a) * r * 0.82];
    };
    const bez = (a: [number, number], b: [number, number], c: [number, number], u: number): [number, number] => {
      const w = 1 - u;
      return [w * w * a[0] + 2 * w * u * c[0] + u * u * b[0], w * w * a[1] + 2 * w * u * c[1] + u * u * b[1]];
    };

    function draw(t: number) {
      const s = st.current;
      if (transFor !== s.cur) {
        trans = transitions(v, s.cur);
        transFor = s.cur;
      }
      const pt = reduced ? SEASON : s.pt;
      const season = v.seasons[s.cur]!;
      g.drawImage(nebula!, 0, 0, W, H);
      const titles = v.teams.map(() => 0);
      for (let k = 0; k < s.cur; k++) if (v.seasons[k]!.champ >= 0) titles[v.seasons[k]!.champ]!++;
      if (pt > CHAMP && season.champ >= 0) titles[season.champ]!++;
      // team suns
      g.save();
      g.globalCompositeOperation = "lighter";
      v.teams.forEach((tm, i) => {
        const [x, y] = teamXY[i]!;
        const r = (7 + season.wins[i]! * 0.75) * K;
        const gr = g.createRadialGradient(x, y, 0, x, y, r * 4);
        gr.addColorStop(0, rgba(tm.c2, 0.5));
        gr.addColorStop(0.25, rgba(tm.c1, 0.32));
        gr.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = gr;
        g.beginPath();
        g.arc(x, y, r * 4, 0, 7);
        g.fill();
        for (let k = 0; k < titles[i]!; k++) {
          g.strokeStyle = "rgba(255,210,63,.55)";
          g.lineWidth = 1.5 * K;
          g.beginPath();
          g.arc(x, y, r * 1.6 + k * 5 * K, 0, 7);
          g.stroke();
        }
      });
      g.restore();
      v.teams.forEach((tm, i) => {
        const [x, y, a] = teamXY[i]!;
        const r = (7 + season.wins[i]! * 0.75) * K;
        g.fillStyle = tm.c1;
        g.beginPath();
        g.arc(x, y, r, 0, 7);
        g.fill();
        g.lineWidth = 2 * K;
        g.strokeStyle = i === v.user ? "#ffd23f" : tm.c2;
        g.stroke();
        const off = r + 22 * K + titles[i]! * 5 * K;
        g.font = `700 ${Math.max(11, 15 * K)}px var(--cond, "Barlow Condensed"), sans-serif`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillStyle = i === v.user ? "#ffd23f" : "#e8edf6";
        g.fillText(tm.abbrev, x + Math.cos(a) * off, y + Math.sin(a) * off);
      });
      // stars and comets
      g.save();
      g.globalCompositeOperation = "lighter";
      stars = [];
      for (const m of trans) {
        const c = GROUPS[m.group]![1];
        let p: [number, number], alpha = 1, moving = false, u = 1, p0: [number, number] = [0, 0], p1: [number, number] = [0, 0], ctrl: [number, number] = [0, 0];
        if (m.from === m.to) p = orbit(m.p, m.to, m.level, t);
        else {
          u = ease((pt - 0.2 - m.d * 1.4) / TRAVEL);
          if (m.to < 0) {
            const q = orbit(m.p, m.from, m.level, t), [x, y] = teamXY[m.from]!;
            p = [q[0] + (q[0] - x) * u * 2.5, q[1] + (q[1] - y) * u * 2.5];
            alpha = 1 - u;
          } else {
            p1 = orbit(m.p, m.to, m.level, t);
            p0 = m.from < 0 ? [CX, CY] : orbit(m.p, m.from, m.level, t);
            ctrl = m.from < 0 ? [(CX + p1[0]) / 2, (CY + p1[1]) / 2] : [CX + (p0[0] + p1[0] - 2 * CX) * 0.18, CY + (p0[1] + p1[1] - 2 * CY) * 0.18];
            p = bez(p0, p1, ctrl, u);
            alpha = m.from < 0 ? Math.min(1, u * 3) : 1;
            moving = u > 0 && u < 1;
          }
        }
        if (alpha <= 0.01) continue;
        const r = (m.level === 3 ? 2.6 : m.level === 2 ? 1.9 : 1.3) * K * (moving ? 1.5 : 1);
        if (moving) {
          const tail = bez(p0, p1, ctrl, Math.max(0, u - 0.22));
          g.beginPath();
          for (let k = 0; k <= 12; k++) {
            const q = bez(p0, p1, ctrl, Math.max(0, u - 0.22 + (0.22 * k) / 12));
            if (k) g.lineTo(q[0], q[1]);
            else g.moveTo(q[0], q[1]);
          }
          const lg = g.createLinearGradient(tail[0], tail[1], p[0], p[1]);
          lg.addColorStop(0, "rgba(0,0,0,0)");
          lg.addColorStop(1, rgba(m.from < 0 ? "#ffffff" : c, 0.8 * alpha));
          g.strokeStyle = lg;
          g.lineWidth = (m.from < 0 ? 1.2 : 2) * K;
          g.stroke();
        }
        const gr = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], r * 5);
        gr.addColorStop(0, rgba(c, 0.95 * alpha));
        gr.addColorStop(0.3, rgba(c, 0.28 * alpha));
        gr.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = gr;
        g.beginPath();
        g.arc(p[0], p[1], r * 5, 0, 7);
        g.fill();
        g.fillStyle = `rgba(255,255,255,${0.9 * alpha})`;
        g.beginPath();
        g.arc(p[0], p[1], r * 0.7, 0, 7);
        g.fill();
        if (m.level === 3) {
          g.strokeStyle = rgba(c, 0.5 * alpha);
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(p[0] - r * 7, p[1]);
          g.lineTo(p[0] + r * 7, p[1]);
          g.moveTo(p[0], p[1] - r * 7);
          g.lineTo(p[0], p[1] + r * 7);
          g.stroke();
        }
        stars.push({ x: p[0], y: p[1], m });
      }
      // champion burst
      if (pt > CHAMP && season.champ >= 0 && !reduced) {
        const k = pt - CHAMP, [x, y] = teamXY[season.champ]!;
        const beam = Math.max(0, 1 - k / 2);
        if (beam > 0) {
          const lg = g.createLinearGradient(CX, CY, x, y);
          lg.addColorStop(0, "rgba(255,230,160,0)");
          lg.addColorStop(1, `rgba(255,215,90,${0.8 * beam})`);
          g.strokeStyle = lg;
          g.lineWidth = 5 * K;
          g.beginPath();
          g.moveTo(CX, CY);
          g.lineTo(x, y);
          g.stroke();
        }
        for (let j = 0; j < 3; j++) {
          const kk = k - j * 0.25;
          if (kk < 0 || kk > 2.2) continue;
          g.strokeStyle = `rgba(255,210,63,${0.7 * (1 - kk / 2.2)})`;
          g.lineWidth = (3 - j) * K;
          g.beginPath();
          g.arc(x, y, kk * 150 * K, 0, 7);
          g.stroke();
        }
        const fl = Math.max(0, 1 - k / 1.4);
        if (fl > 0) {
          const gr = g.createRadialGradient(x, y, 0, x, y, 120 * K);
          gr.addColorStop(0, `rgba(255,240,200,${fl})`);
          gr.addColorStop(0.2, `rgba(255,200,80,${0.6 * fl})`);
          gr.addColorStop(1, "rgba(0,0,0,0)");
          g.fillStyle = gr;
          g.beginPath();
          g.arc(x, y, 120 * K, 0, 7);
          g.fill();
        }
      }
      const pulse = 0.6 + 0.4 * Math.sin(t * 1.3);
      const cg = g.createRadialGradient(CX, CY, 0, CX, CY, 55 * K);
      cg.addColorStop(0, `rgba(255,240,210,${0.5 * pulse})`);
      cg.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = cg;
      g.beginPath();
      g.arc(CX, CY, 55 * K, 0, 7);
      g.fill();
      g.restore();
      // season label in the core
      g.fillStyle = "rgba(255,255,255,.92)";
      g.font = `800 ${Math.max(28, 54 * K)}px var(--cond, "Barlow Condensed"), sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(String(season.year), CX, CY - 8 * K);
      g.font = `700 ${Math.max(11, 14 * K)}px var(--cond, "Barlow Condensed"), sans-serif`;
      g.fillStyle = "rgba(220,228,245,.6)";
      g.fillText("NFC", CX - RAD * 0.6, CY);
      g.fillText("AFC", CX + RAD * 0.6, CY);
      if (hover) {
        g.strokeStyle = "#fff";
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(hover.x, hover.y, 8, 0, 7);
        g.stroke();
      }
    }

    function frame(now: number) {
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      const s = st.current;
      if (s.playing) {
        s.pt += dt;
        if (s.pt > CHAMP && !s.champShown) {
          s.champShown = true;
          const sz = v.seasons[s.cur]!;
          const c = sz.champ >= 0 ? v.teams[sz.champ]! : null;
          const moved = trans.filter((m) => m.from >= 0 && m.to >= 0 && m.from !== m.to).length;
          setCaption(`${sz.year}: ${c ? `${c.city} ${c.nick} win the Super Bowl` : "season over"} · ${moved} starters changed teams · ${trans.filter((m) => m.from < 0).length} new`);
        }
        if (s.pt > SEASON) {
          if (s.cur < last) setCur(s.cur + 1);
          else setPlaying(false);
        }
      }
      draw(now / 1000);
      raf = requestAnimationFrame(frame);
    }
    size();
    const ro = new ResizeObserver(size);
    ro.observe(wrap.current!);
    raf = requestAnimationFrame(frame);

    const near = (e: PointerEvent) => {
      const b = canvas.getBoundingClientRect();
      const x = e.clientX - b.left, y = e.clientY - b.top;
      let best: (typeof stars)[0] | null = null, bd = 144;
      for (const s of stars) {
        const d = (s.x - x) ** 2 + (s.y - y) ** 2;
        if (d < bd) { bd = d; best = s; }
      }
      let team = -1, td = (26 * K) ** 2;
      teamXY.forEach(([tx, ty], i) => {
        const d = (tx - x) ** 2 + (ty - y) ** 2;
        if (d < td) { td = d; team = i; }
      });
      return { best, team, x, y };
    };
    const onMove = (e: PointerEvent) => {
      const { best, team, x, y } = near(e);
      hover = best;
      const el = tip.current!;
      canvas.style.cursor = best || team >= 0 ? "pointer" : "default";
      if (best) {
        const pl = v.players[best.m.p]!, tm = v.teams[best.m.to >= 0 ? best.m.to : best.m.from]!;
        const moved = best.m.from >= 0 && best.m.to >= 0 && best.m.from !== best.m.to ? ` · from ${v.teams[best.m.from]!.abbrev}` : best.m.from < 0 ? " · new" : best.m.to < 0 ? " · gone" : "";
        el.textContent = `${pl.name} · ${pl.pos} · ${tm.abbrev}${moved}${best.m.level === 3 ? " · All-Pro or award" : best.m.level === 2 ? " · Pro Bowl" : ""}`;
      } else if (team >= 0) {
        const tm = v.teams[team]!;
        el.textContent = `${tm.city} ${tm.nick} · ${v.seasons[st.current.cur]!.wins[team]} wins · open team history`;
      } else {
        el.style.display = "none";
        return;
      }
      el.style.display = "block";
      el.style.left = `${Math.min(x + 14, W - 240)}px`;
      el.style.top = `${y + 14}px`;
    };
    const onClick = (e: PointerEvent) => {
      const { best, team } = near(e);
      if (best) go(href(`/player/${v.players[best.m.p]!.id}`));
      else if (team >= 0) go(href(`/history/team/${v.teams[team]!.id}`));
    };
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("click", onClick as (e: MouseEvent) => void);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("click", onClick as (e: MouseEvent) => void);
    };
  }, [v, last]);

  return (
    <section className="panel flush" style={{ overflow: "hidden" }}>
      <div ref={wrap} style={{ position: "relative", background: "#03050c" }}>
        <canvas ref={cv} style={{ display: "block", width: "100%" }} aria-label="League galaxy: every finished season as a star map" />
        <div ref={tip} style={{ position: "absolute", display: "none", pointerEvents: "none", background: "rgba(6,10,22,.92)", color: "#eef2f8", border: "1px solid #33456a", borderRadius: 4, padding: "5px 9px", fontSize: 13, whiteSpace: "nowrap" }} />
      </div>
      <div style={{ padding: "10px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn" onClick={() => { if (!playing && cur === last) setCur(0); setPlaying(!playing || cur === last); }} style={{ minWidth: 76 }}>
            {playing ? "Pause" : cur === last ? "Replay" : "Play"}
          </button>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap", flex: 1 }}>
            {v.seasons.map((s, i) => (
              <button key={s.year} className={`btn small${i === cur ? " gold" : ""}`} onClick={() => { setCur(i); setPlaying(true); }} title={s.champ >= 0 ? `Champion: ${v.teams[s.champ]!.abbrev}` : undefined}>
                {s.year}
              </button>
            ))}
          </div>
        </div>
        <div className="dim" style={{ minHeight: 20 }}>{caption || "Every light is a player who started that season, coloured by position. Brighter stars won a Pro Bowl, All-Pro spot or award. Comets are starters who changed teams. Gold rings are titles."}</div>
        <div style={{ display: "flex", gap: "4px 14px", flexWrap: "wrap", fontSize: 13 }}>
          {GROUPS.map(([label, c]) => (
            <span key={label} className="dim"><i style={{ display: "inline-block", width: 9, height: 9, borderRadius: "50%", background: c, marginRight: 5, boxShadow: `0 0 6px ${c}` }} />{label}</span>
          ))}
        </div>
      </div>
    </section>
  );
}
