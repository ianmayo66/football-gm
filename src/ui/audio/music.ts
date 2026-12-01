// The two music loops (Ian 2026-11-29 picked "Both"): Front office, a calm beat with warm keys, plays in
// menus; Game day, drumline and brass, plays while games sim, in a live game and in the Draft Room.
// Both are played note by note as they go, so there's no recording and no repeat seam.
import { SOUND } from "../../config/config";
import { midi, noise, soundRng, tone, type Engine, type NoiseOpts, type ToneOpts } from "./engine";

export type Track = "office" | "gameday";

/** Which loop fits where the player is. None while the weekly recap plays: it has its own music bed. */
export function musicFor(where: { path: string; simOpen: boolean; recapOpen?: boolean }): Track | null {
  if (where.recapOpen) return null;
  if (where.simOpen) return "gameday";
  const p = where.path;
  if (p === "/draft" || p.startsWith("/draft/")) return "gameday";
  if (/^\/game\/[^/]+\/(live|coach)$/.test(p)) return "gameday";
  return "office";
}

type Step = (e: Engine, out: AudioNode, s: number, T: number, sd: number, r: () => number) => void;

const OFFICE: Step = (e, out, s, T, sd, r) => {
  const mt = (t: number, o: ToneOpts) => tone(e, t, { ...o, out, rv: e.mverb });
  const mn = (t: number, o: NoiseOpts) => noise(e, t, { ...o, out, rv: e.mverb });
  const bar = Math.floor(s / 16) % 4;
  const i = s % 16;
  // Fmaj7, Em7, Dm7, Cmaj7
  const chords = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]][bar]!;
  const root = [41, 40, 38, 36][bar]!;
  const keys = (t: number, m: number, len: number, v = 1) => {
    mt(t, { f: midi(m), a: 0.01, d: len, peak: 0.045 * v, send: 0.3 });
    mt(t, { f: midi(m) * 2, type: "triangle", d: len * 0.3, peak: 0.01 * v });
  };
  if (i === 0) chords.forEach((m, k) => keys(T + k * 0.014, m + 12, sd * 14));
  if (i === 10) chords.slice(1).forEach((m) => keys(T, m + 12, sd * 5, 0.55));
  if (i === 0 || i === 10) mt(T, { f: midi(root), type: "triangle", a: 0.01, hold: sd * (i ? 3 : 5), d: sd * 3, peak: 0.16, lp: 500 });
  if (i === 0 || i === 7 || i === 10) mt(T, { f: 110, f2: 45, glide: 0.15, d: 0.3, peak: 0.32 });
  if (i === 4 || i === 12) {
    mn(T, { type: "bandpass", f: 1800, q: 0.8, d: 0.16, peak: 0.08, send: 0.3 });
    mt(T, { f: 190, d: 0.08, peak: 0.05 });
  }
  if (i % 2 === 0) mn(T + (i % 4 === 2 ? sd * 0.33 : 0), { type: "highpass", f: 7500, d: 0.03, peak: i % 4 === 0 ? 0.035 : 0.022 });
  if (i % 4 === 2 && r() < 0.3) {
    const pent = [72, 74, 77, 79, 81, 84];
    mt(T, { f: midi(pent[Math.floor(r() * pent.length)]!), type: "triangle", d: sd * 6, peak: 0.03, send: 0.5 });
  }
  if (r() < 0.2) mn(T + r() * sd, { type: "highpass", f: 3000, d: 0.006, peak: 0.02 + r() * 0.03 });
};

const GAMEDAY: Step = (e, out, s, T, sd) => {
  const mt = (t: number, o: ToneOpts) => tone(e, t, { ...o, out, rv: e.mverb });
  const mn = (t: number, o: NoiseOpts) => noise(e, t, { ...o, out, rv: e.mverb });
  const bar = Math.floor(s / 16) % 4;
  const i = s % 16;
  const snare = (t: number, v: number) => {
    mn(t, { type: "bandpass", f: 3200, q: 0.7, d: 0.09, peak: 0.11 * v, send: 0.15 });
    mn(t, { type: "highpass", f: 6000, d: 0.05, peak: 0.05 * v });
    mt(t, { f: 250, d: 0.05, peak: 0.05 * v });
  };
  const sn = bar === 3 ? [1, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1] : [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 1];
  if (sn[i]) snare(T, i % 4 === 0 ? 1 : 0.55);
  if (bar === 3 && i >= 12) snare(T + sd / 2, 0.4);
  const bd: Record<number, number> = { 0: 45, 3: 45, 6: 50, 8: 45, 11: 52, 14: 50 };
  const drum = bd[i];
  if (drum !== undefined && bar !== 3) mt(T, { f: midi(drum) * 0.8, f2: midi(drum) * 0.55, glide: 0.2, d: 0.3, peak: 0.3 });
  if (i === 0 && bar === 0) mn(T, { type: "highpass", f: 5000, d: 1.4, peak: 0.07, send: 0.3 });
  // B-flat, G minor, E-flat, F
  const chords = [[58, 62, 65], [55, 58, 62], [51, 55, 58], [53, 57, 60]][bar]!;
  const stab = (t: number, ms: number[], len: number) =>
    ms.forEach((m) => [-6, 6].forEach((dt) => mt(t, { f: midi(m), type: "sawtooth", a: 0.02, hold: len, d: 0.12, peak: 0.032, detune: dt, lp: 900, lp2: 3500, lpTime: 0.06, send: 0.2 })));
  if (i === 0) stab(T, chords, sd * 3);
  if (i === 6 && bar !== 3) stab(T, chords, sd * 2);
  if (bar === 3 && i === 12) stab(T, [65, 69, 72], sd * 4);
  if (i === 4 || i === 12) mn(T, { type: "bandpass", f: 1200, q: 1.2, d: 0.08, peak: 0.07 });
};

const STEPS: Record<Track, Step> = { office: OFFICE, gameday: GAMEDAY };

/** Plays one loop until stopped. Notes are scheduled a moment ahead so a busy page doesn't stutter them. */
export class MusicPlayer {
  private timer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private next = 0;
  private out: GainNode | null = null;
  private r = soundRng(99);
  track: Track | null = null;

  constructor(private e: Engine) {}

  start(track: Track): void {
    if (this.track === track) return;
    this.stop();
    const c = this.e.ctx;
    this.track = track;
    this.step = 0;
    this.next = c.currentTime + 0.08;
    this.r = soundRng(99);
    const out = c.createGain();
    out.gain.setValueAtTime(0.0001, c.currentTime);
    out.gain.exponentialRampToValueAtTime(1, c.currentTime + SOUND.musicFadeSec);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = SOUND.musicTone[track];
    out.connect(lp);
    lp.connect(this.e.music);
    this.out = out;
    this.timer = setInterval(() => this.schedule(), 25);
    this.schedule();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const out = this.out;
    if (out) {
      out.gain.setTargetAtTime(0, this.e.ctx.currentTime, SOUND.musicFadeSec / 3);
      setTimeout(() => out.disconnect(), SOUND.musicFadeSec * 3000);
    }
    this.out = null;
    this.track = null;
  }

  private schedule(): void {
    if (!this.track || !this.out) return;
    const sd = 60 / SOUND.bpm[this.track] / 4;
    while (this.next < this.e.ctx.currentTime + 0.15) {
      STEPS[this.track](this.e, this.out, this.step, this.next, sd, this.r);
      this.next += sd;
      this.step++;
    }
  }
}

/** For the sound check script: every note of a few bars, scheduled at once. */
export function renderBars(e: Engine, track: Track, seconds: number): void {
  const sd = 60 / SOUND.bpm[track] / 4;
  const r = soundRng(99);
  for (let s = 0, t = 0.05; t < seconds - 0.5; s++, t += sd) STEPS[track](e, e.music, s, t, sd, r);
}
