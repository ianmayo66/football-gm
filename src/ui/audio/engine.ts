// The sound engine (specs/11-ui.md section 5.23). Every sound is made live with Web Audio: there are no
// sound files to license or download. Music, effects and voice each have a bus under one master volume,
// and a compressor on the master keeps a busy moment from clipping. Browsers only allow sound after the
// player clicks or taps something, so the engine starts on the first press.
import { busLevels, type SoundPrefs } from "./prefs";

export interface Engine {
  ctx: BaseAudioContext;
  master: GainNode;
  music: GainNode;
  sfx: GainNode;
  /** Spare bus for spoken lines (the recap host voice and, later, negotiation voices). */
  voice: GainNode;
  /** Lowers the music while a voice talks. */
  duck: GainNode;
  /** Stadium echo for effects, and a smaller room for music. */
  verb: ConvolverNode;
  mverb: ConvolverNode;
  noise: AudioBuffer;
}

/** A small seeded generator for sound texture (noise, crowd shouts, music fills). It's not game logic,
 * but it follows the house rule anyway: no Math.random. */
export function soundRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function impulse(c: BaseAudioContext, sec: number, decay: number, seed: number): AudioBuffer {
  const n = Math.floor(c.sampleRate * sec);
  const b = c.createBuffer(2, n, c.sampleRate);
  const r = soundRng(seed);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < n; i++) d[i] = (r() * 2 - 1) * Math.pow(1 - i / n, decay);
  }
  return b;
}

export function buildEngine(c: BaseAudioContext): Engine {
  const master = c.createGain();
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.knee.value = 8;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.25;
  master.connect(comp);
  comp.connect(c.destination);
  const music = c.createGain();
  const sfx = c.createGain();
  const voice = c.createGain();
  const duck = c.createGain();
  music.connect(duck);
  duck.connect(master);
  sfx.connect(master);
  voice.connect(master);
  const verb = c.createConvolver();
  verb.buffer = impulse(c, 2.6, 2.6, 11);
  verb.connect(sfx);
  const mverb = c.createConvolver();
  mverb.buffer = impulse(c, 1.8, 3.2, 12);
  mverb.connect(music);
  const len = c.sampleRate * 2;
  const noise = c.createBuffer(1, len, c.sampleRate);
  const d = noise.getChannelData(0);
  const r = soundRng(7);
  for (let i = 0; i < len; i++) d[i] = r() * 2 - 1;
  return { ctx: c, master, music, sfx, voice, duck, verb, mverb, noise };
}

export function applyLevels(e: Engine, p: SoundPrefs, instant = false): void {
  const t = e.ctx.currentTime;
  const lv = busLevels(p);
  const set = (g: GainNode, v: number) => (instant ? g.gain.setValueAtTime(v, t) : g.gain.setTargetAtTime(v, t, 0.04));
  set(e.master, lv.master);
  set(e.music, lv.music);
  set(e.sfx, lv.effects);
  set(e.voice, lv.effects);
}

// ---- building blocks: a shaped tone and a shaped burst of filtered noise ----

let texture = soundRng(20261129);

function shape(p: AudioParam, T: number, a: number, hold: number, d: number, peak: number): void {
  const top = Math.max(peak, 0.0002);
  p.setValueAtTime(0.0001, T);
  p.exponentialRampToValueAtTime(top, T + a);
  if (hold) p.setValueAtTime(top, T + a + hold);
  p.exponentialRampToValueAtTime(0.0001, T + a + hold + d);
}

function finish(e: Engine, g: GainNode, out: AudioNode, send: number, rv: AudioNode, T: number, end: number, pan?: number, pan2?: number): void {
  const c = e.ctx;
  let last: AudioNode = g;
  if (pan !== undefined || pan2 !== undefined) {
    const p = c.createStereoPanner();
    p.pan.setValueAtTime(pan ?? 0, T);
    if (pan2 !== undefined) p.pan.linearRampToValueAtTime(pan2, end);
    g.connect(p);
    last = p;
  }
  last.connect(out);
  if (send) {
    const s = c.createGain();
    s.gain.value = send;
    last.connect(s);
    s.connect(rv);
  }
}

export interface ToneOpts {
  f: number;
  f2?: number;
  glide?: number;
  type?: OscillatorType;
  a?: number;
  hold?: number;
  d?: number;
  peak?: number;
  detune?: number;
  lp?: number;
  lp2?: number;
  lpTime?: number;
  send?: number;
  pan?: number;
  vib?: { rate: number; depth: number };
  out?: AudioNode;
  rv?: AudioNode;
}

export function tone(e: Engine, T: number, o: ToneOpts): void {
  const c = e.ctx;
  const { f, f2, glide, type = "sine", a = 0.005, hold = 0, d = 0.3, peak = 0.3, detune = 0, lp, lp2, lpTime, send = 0, pan, vib } = o;
  const out = o.out ?? e.sfx;
  const rv = o.rv ?? e.verb;
  const end = T + a + hold + d;
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f, T);
  if (f2) osc.frequency.exponentialRampToValueAtTime(f2, T + (glide ?? a + hold + d));
  osc.detune.value = detune;
  if (vib) {
    const l = c.createOscillator();
    l.frequency.value = vib.rate;
    const lg = c.createGain();
    lg.gain.value = vib.depth;
    l.connect(lg);
    lg.connect(osc.frequency);
    l.start(T);
    l.stop(end + 0.1);
  }
  let n: AudioNode = osc;
  if (lp) {
    const fl = c.createBiquadFilter();
    fl.type = "lowpass";
    fl.frequency.setValueAtTime(lp, T);
    if (lp2) fl.frequency.exponentialRampToValueAtTime(lp2, T + (lpTime ?? a + hold + d));
    fl.Q.value = 0.7;
    n.connect(fl);
    n = fl;
  }
  const g = c.createGain();
  shape(g.gain, T, a, hold, d, peak);
  n.connect(g);
  finish(e, g, out, send, rv, T, end, pan);
  osc.start(T);
  osc.stop(end + 0.05);
}

export interface NoiseOpts {
  a?: number;
  hold?: number;
  d?: number;
  peak?: number;
  type?: BiquadFilterType;
  f?: number;
  f2?: number;
  q?: number;
  send?: number;
  pan?: number;
  pan2?: number;
  out?: AudioNode;
  rv?: AudioNode;
}

export function noise(e: Engine, T: number, o: NoiseOpts): void {
  const c = e.ctx;
  const { a = 0.005, hold = 0, d = 0.2, peak = 0.2, type = "bandpass", f = 1000, f2, q = 1, send = 0, pan, pan2 } = o;
  const out = o.out ?? e.sfx;
  const rv = o.rv ?? e.verb;
  const end = T + a + hold + d;
  const s = c.createBufferSource();
  s.buffer = e.noise;
  s.loop = true;
  const fl = c.createBiquadFilter();
  fl.type = type;
  fl.frequency.setValueAtTime(f, T);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, end);
  fl.Q.value = q;
  const g = c.createGain();
  shape(g.gain, T, a, hold, d, peak);
  s.connect(fl);
  fl.connect(g);
  finish(e, g, out, send, rv, T, end, pan, pan2);
  s.start(T, texture() * 1.5);
  s.stop(end + 0.05);
}

/** Random-looking texture for crowd shouts and music fills. */
export const rand = () => texture();
/** Reset the texture so an offline render is the same every time (tests and the sound check script). */
export function resetTexture(seed: number): void {
  texture = soundRng(seed);
}

export const midi = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
