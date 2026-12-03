// The big-event shows' backdrop (specs/11-ui.md section 3f): the weekly recap's stadium light beams
// through haze, plus slow sweeping searchlights in the event's colors, a glow on the floor and gold
// confetti for the big reveals. Plain canvas, one draw per frame. Nothing here touches the league, and
// its particle "randomness" is a fixed sequence (sound and visuals only; game randomness never comes here).

export interface Stage {
  draw(dt: number): void;
  /** A flash of the lights (0-1). */
  flare(amount: number): void;
  /** Light colors: [beam tint, second beam tint]. */
  setTint(a: string, b?: string): void;
  /** Gold (or team-colored) confetti from the top of the screen. */
  confetti(colors?: string[]): void;
  destroy(): void;
}

const hexA = (h: string, a: number) => {
  const n = parseInt(h.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

/** A repeatable 0-1 hash, so the confetti looks the same every time without falling in lines. */
function seq(i: number): number {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function createStage(cv: HTMLCanvasElement): Stage {
  const cx = cv.getContext("2d");
  let W = 0, H = 0, DPR = 1, t = 0, flare = 0;
  let tintA = "#f1d39a", tintB = "#cfe0ff";
  const small = () => W < 700;
  const resize = () => {
    W = innerWidth; H = innerHeight;
    DPR = Math.min(2, devicePixelRatio || 1) * (small() ? 0.75 : 1);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  };
  resize();
  addEventListener("resize", resize);
  const motes = Array.from({ length: 110 }, (_, i) => ({ x: seq(i + 1), y: (i * 0.3819) % 1, z: 0.3 + ((i * 7) % 10) / 14, s: 0.5 + ((i * 13) % 7) / 6 }));
  let bits: { x: number; y: number; vx: number; vy: number; r: number; spin: number; c: string; life: number }[] = [];
  let burst = 0;

  const draw = (dt: number) => {
    if (!cx) return;
    t += dt;
    cx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const g = cx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#06070b"); g.addColorStop(0.6, "#040506"); g.addColorStop(1, "#0b0d10");
    cx.fillStyle = g; cx.fillRect(0, 0, W, H);
    // The floor: a soft glow of the tint, like a lit stage.
    const fg = cx.createRadialGradient(W / 2, H * 1.12, 10, W / 2, H * 1.12, H * 0.95);
    fg.addColorStop(0, hexA(tintA, 0.22 + flare * 0.2)); fg.addColorStop(1, hexA(tintA, 0));
    cx.fillStyle = fg; cx.fillRect(0, 0, W, H);
    cx.globalCompositeOperation = "lighter";
    // Stadium banks: beams from the top.
    [0.08, 0.32, 0.68, 0.92].forEach((bx, i) => {
      const sx = bx * W, sy = -20;
      const ang = Math.PI / 2 + Math.sin(t * 0.18 + i * 1.7) * 0.28 + (bx - 0.5) * -0.6;
      const len = H * 1.35, spread = 0.11 + 0.03 * Math.sin(t * 0.3 + i);
      const ex1 = sx + Math.cos(ang - spread) * len, ey1 = sy + Math.sin(ang - spread) * len;
      const ex2 = sx + Math.cos(ang + spread) * len, ey2 = sy + Math.sin(ang + spread) * len;
      const bg = cx.createLinearGradient(sx, sy, (ex1 + ex2) / 2, (ey1 + ey2) / 2);
      const a = (i % 2 ? 0.07 : 0.1) + flare * 0.14;
      const c = i % 2 ? tintB : tintA;
      bg.addColorStop(0, hexA(c, a * 1.6)); bg.addColorStop(0.5, hexA(c, a * 0.5)); bg.addColorStop(1, "rgba(0,0,0,0)");
      cx.fillStyle = bg; cx.beginPath(); cx.moveTo(sx, sy); cx.lineTo(ex1, ey1); cx.lineTo(ex2, ey2); cx.closePath(); cx.fill();
      const hg = cx.createRadialGradient(sx, 6, 0, sx, 6, 70 + flare * 70);
      hg.addColorStop(0, `rgba(255,248,230,${0.55 + flare * 0.4})`); hg.addColorStop(1, "rgba(255,248,230,0)");
      cx.fillStyle = hg; cx.fillRect(sx - 160, -60, 320, 220);
    });
    // Two searchlights from the floor, crossing slowly.
    [0.22, 0.78].forEach((bx, i) => {
      const sx = bx * W, sy = H + 30;
      const ang = -Math.PI / 2 + Math.sin(t * 0.35 + i * Math.PI) * 0.45;
      const len = H * 1.4, spread = 0.035;
      const ex1 = sx + Math.cos(ang - spread) * len, ey1 = sy + Math.sin(ang - spread) * len;
      const ex2 = sx + Math.cos(ang + spread) * len, ey2 = sy + Math.sin(ang + spread) * len;
      const bg = cx.createLinearGradient(sx, sy, (ex1 + ex2) / 2, (ey1 + ey2) / 2);
      bg.addColorStop(0, hexA(i ? tintB : tintA, 0.16 + flare * 0.1)); bg.addColorStop(1, "rgba(0,0,0,0)");
      cx.fillStyle = bg; cx.beginPath(); cx.moveTo(sx, sy); cx.lineTo(ex1, ey1); cx.lineTo(ex2, ey2); cx.closePath(); cx.fill();
    });
    for (const m of motes) {
      const x = ((m.x + t * 0.006 * m.z) % 1) * W, y = ((m.y + Math.sin(t * 0.2 + m.x * 9) * 0.02 + 1) % 1) * H;
      cx.fillStyle = `rgba(255,240,210,${0.05 + 0.1 * m.z})`;
      cx.beginPath(); cx.arc(x, y, m.s * m.z * 1.4, 0, Math.PI * 2); cx.fill();
    }
    cx.globalCompositeOperation = "source-over";
    // Confetti.
    if (bits.length) {
      for (const b of bits) {
        b.vy += 120 * dt; b.vx *= 0.99; b.x += b.vx * dt; b.y += b.vy * dt; b.spin += dt * 6; b.life -= dt;
        const w = b.r * Math.abs(Math.cos(b.spin));
        cx.fillStyle = b.c;
        cx.globalAlpha = Math.max(0, Math.min(1, b.life));
        cx.fillRect(b.x - w / 2, b.y - b.r / 2, w, b.r * 0.6);
      }
      cx.globalAlpha = 1;
      bits = bits.filter((b) => b.life > 0 && b.y < H + 20);
    }
    flare = Math.max(0, flare - dt * 1.1);
  };

  return {
    draw,
    flare: (a) => (flare = Math.min(1, flare + a)),
    setTint: (a, b) => {
      tintA = a;
      tintB = b ?? "#cfe0ff";
    },
    confetti: (colors = ["#f1d39a", "#fff0cc", "#d9a441", "#ffffff"]) => {
      const n = small() ? 90 : 180;
      for (let i = 0; i < n; i++) {
        const k = burst * 997 + i;
        bits.push({
          x: seq(k) * W, y: -20 - seq(k + 7) * H * 0.4, vx: (seq(k + 3) - 0.5) * 160, vy: 60 + seq(k + 5) * 140,
          r: 6 + seq(k + 11) * 8, spin: seq(k + 13) * 6, c: colors[i % colors.length]!, life: 3.5 + seq(k + 17) * 2,
        });
      }
      burst++;
      flare = 1;
    },
    destroy: () => removeEventListener("resize", resize),
  };
}
