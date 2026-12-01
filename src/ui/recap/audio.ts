// The recap's music bed and stings (specs/11-ui.md section 3c), made live with Web Audio: no sound
// files, nothing to license. The music is a minor-key broadcast loop at 96 bpm; the stings are a
// whoosh between segments, a bell on big scores, a low boom and a crowd roar on big moments.
import { masterLevel, onSoundPrefs } from "../audio";
import type { RecapPrefs } from "./prefs";

export interface RecapAudio {
  start(): void;
  stop(): void;
  pause(): void;
  resume(): void;
  setVolume(v: number): void;
  duck(on: boolean): void;
  whoosh(): void;
  ding(hi: boolean): void;
  boom(): void;
  roar(): void;
}

export function createRecapAudio(prefs: () => RecapPrefs): RecapAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let music: GainNode | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let step = 0;
  let volume = prefs().volume;
  let noiseBuf: AudioBuffer | null = null;

  const init = () => {
    if (ctx) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.connect(ctx.destination);
    music = ctx.createGain();
    music.gain.value = 0.55;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1400;
    music.connect(lp);
    lp.connect(master);
    // White noise from a fixed generator (sound only; game randomness never comes through here).
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let x = 12345;
    for (let i = 0; i < d.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; d[i] = x / 1073741824 - 1; }
    onSoundPrefs(() => apply());
    apply();
  };
  const apply = () => {
    if (!ctx || !master) return;
    const on = prefs().music;
    // Settings → Sound's master level and mute cover the recap too (spec 11 section 5.23).
    master.gain.setTargetAtTime(on ? (volume / 100) * 0.5 * masterLevel() : 0, ctx.currentTime, 0.05);
  };
  const tone = (freq: number, t: number, dur: number, type: OscillatorType, gain: number, dest: AudioNode | null) => {
    if (!ctx || !dest) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.03, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  };
  const noise = (t: number, dur: number, gain: number, from: number, to: number, dest: AudioNode | null) => {
    if (!ctx || !dest || !noiseBuf) return;
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass"; f.Q.value = 0.9;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t); s.stop(t + dur);
  };
  const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

  return {
    start() {
      init();
      if (!ctx) return;
      void ctx.resume();
      if (timer) return;
      const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
      const beat = 60 / 96;
      let next = ctx.currentTime + 0.1;
      const tick = () => {
        if (!ctx) return;
        while (next < ctx.currentTime + 0.4) {
          const bar = Math.floor(step / 8), pos = step % 8;
          const ch = chords[bar % 4]!;
          if (pos === 0) {
            for (const m of ch) { tone(mtof(m), next, beat * 4.2, "sawtooth", 0.035, music); tone(mtof(m) * 1.004, next, beat * 4.2, "sawtooth", 0.03, music); }
            tone(mtof(ch[0]! - 24), next, beat * 3.8, "triangle", 0.18, music);
          }
          if (pos % 2 === 0 && music) {
            const o = ctx.createOscillator(), g = ctx.createGain();
            o.frequency.setValueAtTime(120, next);
            o.frequency.exponentialRampToValueAtTime(42, next + 0.18);
            g.gain.setValueAtTime(0.35, next);
            g.gain.exponentialRampToValueAtTime(0.0001, next + 0.22);
            o.connect(g); g.connect(music);
            o.start(next); o.stop(next + 0.25);
          }
          if (pos % 2 === 1) noise(next, 0.05, 0.05, 8000, 9000, music);
          if (pos === 6 && bar % 2 === 1) tone(mtof(ch[2]! + 12), next, beat * 1.5, "sine", 0.05, music);
          next += beat / 2;
          step++;
        }
      };
      tick();
      timer = setInterval(tick, 100);
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
      void ctx?.close();
      ctx = null;
    },
    pause() { void ctx?.suspend(); },
    resume() { void ctx?.resume(); },
    setVolume(v: number) { volume = v; apply(); },
    duck(on: boolean) { if (ctx && music) music.gain.setTargetAtTime(on ? 0.3 : 0.55, ctx.currentTime, 0.2); },
    whoosh() { if (ctx) noise(ctx.currentTime, 0.6, 0.35, 300, 4000, master); },
    ding(hi: boolean) { if (!ctx) return; const t = ctx.currentTime; tone(hi ? 1318 : 880, t, 0.6, "sine", 0.12, master); tone(hi ? 1976 : 1320, t + 0.02, 0.5, "sine", 0.05, master); },
    boom() { if (!ctx) return; const t = ctx.currentTime; tone(55, t, 1.4, "sine", 0.5, master); noise(t, 1.1, 0.25, 2000, 200, master); },
    roar() { if (!ctx) return; const t = ctx.currentTime; noise(t, 2.2, 0.22, 500, 900, master); noise(t + 0.1, 2, 0.12, 1400, 1100, master); },
  };
}
