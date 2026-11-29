// Sound effects made live with Web Audio (no sound files). Volume is a per-browser setting (Settings → Sound),
// kept in localStorage like the other UI-only preferences. Sounds only start after the player clicks something.
const KEY = "fgm-sound-volume";
let ctx: AudioContext | null = null;
let master: GainNode | null = null;

export function getVolume(): number {
  try {
    const v = localStorage.getItem(KEY);
    return v === null ? 70 : Math.max(0, Math.min(100, Number(v)));
  } catch {
    return 70;
  }
}

export function setVolume(v: number): void {
  try {
    localStorage.setItem(KEY, String(Math.round(v)));
  } catch {
    // Private windows can refuse storage; the volume still applies for this visit.
  }
  if (master) master.gain.value = (v / 100) ** 2;
}

function audio(): AudioContext | null {
  if (getVolume() === 0) return null;
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    master = ctx.createGain();
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  master!.gain.value = (getVolume() / 100) ** 2;
  return ctx;
}

function tone(o: { f: number; f2?: number; t?: number; d?: number; type?: OscillatorType; g?: number; a?: number }): void {
  const c = audio();
  if (!c || !master) return;
  const { f, f2, t = 0, d = 0.3, type = "sine", g = 0.3, a = 0.01 } = o;
  const osc = c.createOscillator();
  const v = c.createGain();
  const s = c.currentTime + t;
  osc.type = type;
  osc.frequency.setValueAtTime(f, s);
  if (f2) osc.frequency.exponentialRampToValueAtTime(f2, s + d);
  v.gain.setValueAtTime(0.0001, s);
  v.gain.exponentialRampToValueAtTime(g, s + a);
  v.gain.exponentialRampToValueAtTime(0.0001, s + d);
  osc.connect(v);
  v.connect(master);
  osc.start(s);
  osc.stop(s + d + 0.05);
}

function noise(o: { t?: number; d?: number; g?: number; f?: number; f2?: number; q?: number }): void {
  const c = audio();
  if (!c || !master) return;
  const { t = 0, d = 0.5, g = 0.2, f = 400, f2, q = 1 } = o;
  const len = Math.ceil(c.sampleRate * (d + 0.1));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const ch = buf.getChannelData(0);
  // Noise is sound texture, not game logic, so it doesn't use the seeded RNG.
  let x = 12345;
  for (let i = 0; i < len; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    ch[i] = (x / 0x3fffffff) - 1;
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  const fl = c.createBiquadFilter();
  fl.type = "bandpass";
  fl.Q.value = q;
  const s = c.currentTime + t;
  fl.frequency.setValueAtTime(f, s);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, s + d);
  const v = c.createGain();
  v.gain.setValueAtTime(0.0001, s);
  v.gain.exponentialRampToValueAtTime(g, s + 0.05);
  v.gain.exponentialRampToValueAtTime(0.0001, s + d);
  src.connect(fl);
  fl.connect(v);
  v.connect(master);
  src.start(s);
  src.stop(s + d + 0.1);
}

export const sfx = {
  whoosh(t = 0): void {
    noise({ t, d: 0.55, g: 0.18, f: 300, f2: 3000, q: 1.2 });
  },
  shimmer(t = 0): void {
    const notes = [2093, 2637, 3136, 3520, 2349, 2794, 3951, 2637, 3136, 4186, 2794, 3520];
    notes.forEach((f, i) => tone({ f, t: t + i * 0.06, d: 0.25, g: 0.035 }));
  },
  reveal(big: boolean): void {
    const chord = big ? [659.3, 830.6, 987.8, 1318.5] : [587.3, 740, 880, 1174.7];
    chord.forEach((f, i) => tone({ f, t: i * 0.035, d: 1.4, g: 0.07 }));
    tone({ f: 98, f2: 49, d: 0.6, g: 0.3 });
  },
  tick(): void {
    tone({ f: 1320, d: 0.08, type: "square", g: 0.03 });
  },
};
