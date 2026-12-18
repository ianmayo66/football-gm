// The Stadium sound set (Ian 2026-12-01: "stadium sounds best"): crowd, referee whistle, air horn,
// PA chime and ballpark organ. One recipe for each moment in the game (spec 11 section 5.23).
import { midi, noise, rand, tone, type Engine } from "./engine";

export type SoundEvent =
  | "tap" | "screen" | "signed" | "rejected" | "trade" | "draftPick" | "onClock" | "upgrade"
  | "simStart" | "weekDone" | "win" | "loss" | "bigPlay" | "injury" | "news" | "phone";

/** Where each sound plays, in plain words (shown in Settings and the spec). */
export const SOUND_EVENTS: Record<SoundEvent, string> = {
  tap: "Any button",
  screen: "Moving to another screen",
  signed: "A player signs with you",
  rejected: "A player turns your offer down",
  trade: "A trade goes through",
  draftPick: "A pick is in, in the Draft Room",
  onClock: "You're on the clock",
  upgrade: "Spending upgrade points",
  simStart: "Play week or any sim starts",
  weekDone: "A simmed week finishes",
  win: "Your team wins",
  loss: "Your team loses",
  bigPlay: "A touchdown or takeaway in a live game",
  injury: "One of your players is hurt",
  news: "Something needs your answer (a trade offer, a holdout)",
  phone: "A rival GM is calling",
};

const tick = (e: Engine, T: number, f = 2300, p = 0.2) => {
  noise(e, T, { type: "bandpass", f, q: 7, d: 0.035, peak: p });
  tone(e, T, { f: f / 2.7, type: "triangle", d: 0.04, peak: p * 0.4 });
};
const whistle = (e: Engine, T: number, len = 0.35, p = 0.1) => {
  tone(e, T, { f: 2850, a: 0.012, hold: len, d: 0.06, peak: p, vib: { rate: 34, depth: 190 }, send: 0.25 });
  noise(e, T, { type: "bandpass", f: 2900, q: 4, a: 0.012, hold: len, d: 0.05, peak: p * 0.3 });
};
const horn = (e: Engine, T: number, len = 0.6, p = 0.085) => {
  for (const [f, dt] of [[233, -9], [294, 7], [349, -5], [466, 10]] as const)
    tone(e, T, { f: f * 0.93, f2: f, glide: 0.07, type: "sawtooth", a: 0.03, hold: len, d: 0.2, peak: p, detune: dt, lp: 2600, send: 0.35 });
};
const crowd = (e: Engine, T: number, len = 1.5, p = 0.22, bright = 1) => {
  noise(e, T, { type: "bandpass", f: 650 * bright, q: 0.7, a: 0.35, hold: len * 0.45, d: len * 0.75, peak: p, send: 0.5, pan: -0.3 });
  noise(e, T, { type: "bandpass", f: 1500 * bright, q: 1.1, a: 0.4, hold: len * 0.35, d: len * 0.75, peak: p * 0.55, send: 0.5, pan: 0.3 });
  for (let i = 0; i < 9; i++)
    noise(e, T + rand() * len * 0.8, { type: "bandpass", f: 500 + rand() * 1400, q: 7, a: 0.05, d: 0.22 + rand() * 0.3, peak: p * 0.4, send: 0.6, pan: rand() * 1.6 - 0.8 });
};
const groan = (e: Engine, T: number, len = 1.4, p = 0.2) => {
  noise(e, T, { type: "bandpass", f: 520, f2: 240, q: 1.6, a: 0.18, hold: 0.25, d: len, peak: p, send: 0.5 });
  noise(e, T, { type: "lowpass", f: 700, f2: 280, q: 1, a: 0.2, hold: 0.2, d: len, peak: p * 0.6, send: 0.4 });
};
/** Ballpark organ: [midi note, start, length] in seconds. */
const organ = (e: Engine, T: number, seq: [number, number, number][], p = 0.075) => {
  for (const [m, s, l] of seq) {
    const f = midi(m);
    [1, 2, 3, 4].forEach((h, j) => tone(e, T + s, { f: f * h, a: 0.008, hold: l, d: 0.09, peak: p * [1, 0.6, 0.32, 0.22][j]!, send: 0.35 }));
  }
};
const boom = (e: Engine, T: number, p = 0.5) => {
  tone(e, T, { f: 140, f2: 42, glide: 0.35, d: 0.45, peak: p, send: 0.3 });
  noise(e, T, { type: "lowpass", f: 900, d: 0.08, peak: p * 0.3 });
};
const pa = (e: Engine, T: number, p = 0.18) => {
  for (const [f, dt] of [[midi(76), 0], [midi(72), 0.42]] as const) {
    tone(e, T + dt, { f, d: 1.4, peak: p, send: 0.7 });
    tone(e, T + dt, { f: f * 2, d: 0.6, peak: p * 0.2, send: 0.7 });
  }
};
/** The old bugle "Charge!" call (public domain), on the organ. */
const CHARGE: [number, number, number][] = [[67, 0, 0.14], [72, 0.17, 0.14], [76, 0.34, 0.14], [79, 0.51, 0.3], [76, 0.92, 0.12], [79, 1.08, 0.6]];
const SCALE_UP: [number, number, number][] = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79].map((m, i) => [m, i * 0.05, i === 11 ? 0.6 : 0.05]);

export const STADIUM: Record<SoundEvent, (e: Engine, T: number, tapTrim: number) => void> = {
  tap: (e, T, trim) => tick(e, T, 2300, 0.2 * trim),
  screen: (e, T, trim) => (tick(e, T, 2000, 0.16 * trim), tick(e, T + 0.07, 2800, 0.11 * trim)),
  signed: (e, T) => (organ(e, T, [[60, 0, 0.1], [64, 0.12, 0.1], [67, 0.24, 0.1], [72, 0.36, 0.45]]), crowd(e, T + 0.3, 1.6, 0.2)),
  rejected: (e, T) => (organ(e, T, [[55, 0, 0.28], [54, 0.32, 0.28], [53, 0.64, 0.28], [52, 0.96, 0.7]], 0.06), groan(e, T + 0.1, 1.2, 0.13)),
  trade: (e, T) => (horn(e, T, 0.22), horn(e, T + 0.4, 0.55), crowd(e, T + 0.2, 1.2, 0.14)),
  draftPick: (e, T) => (pa(e, T), crowd(e, T + 0.55, 1.3, 0.15)),
  onClock: (e, T) => (organ(e, T, CHARGE), crowd(e, T + 1.2, 1.3, 0.22)),
  upgrade: (e, T) => (organ(e, T, SCALE_UP, 0.06), crowd(e, T + 0.3, 2, 0.22, 1.2), horn(e, T + 0.62, 0.7)),
  simStart: (e, T) => (whistle(e, T, 0.45), boom(e, T + 0.6), boom(e, T + 1.05, 0.4), boom(e, T + 1.5, 0.35)),
  weekDone: (e, T) => (horn(e, T, 0.9), crowd(e, T, 2.2, 0.24)),
  win: (e, T) => (crowd(e, T, 2.6, 0.28, 1.15), horn(e, T + 0.1, 0.25), horn(e, T + 0.5, 0.25), horn(e, T + 0.9, 0.9)),
  loss: (e, T) => (groan(e, T, 1.6, 0.2), organ(e, T + 0.2, [[67, 0, 0.3], [66, 0.35, 0.3], [65, 0.7, 0.3], [64, 1.05, 0.9]], 0.05)),
  bigPlay: (e, T) => (boom(e, T), crowd(e, T, 2.4, 0.3, 1.2), horn(e, T + 0.2, 0.8)),
  injury: (e, T) => (whistle(e, T, 0.16), whistle(e, T + 0.28, 0.16), groan(e, T + 0.45, 1.1, 0.12)),
  news: (e, T) => pa(e, T, 0.15),
  // Spec 15: an old desk phone's double ring (two short trills, 440 and 480 Hz warbled together).
  phone: (e, T) => {
    for (const k of [0, 0.48]) {
      tone(e, T + k, { f: 440, a: 0.01, hold: 0.36, d: 0.05, peak: 0.05, vib: { rate: 20, depth: 30 } });
      tone(e, T + k, { f: 480, a: 0.01, hold: 0.36, d: 0.05, peak: 0.04, vib: { rate: 20, depth: 30 } });
    }
  },
};
