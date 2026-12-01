// Sound settings (specs/11-ui.md section 5.23). They belong to the device, not the league: kept in
// localStorage like the other UI-only preferences, so a new league keeps your levels.
import { SOUND } from "../../config/config";

export interface SoundPrefs {
  /** Slider positions 0-100. */
  master: number;
  music: number;
  effects: number;
  mute: boolean;
  /** A soft tick on every button. */
  taps: boolean;
  /** Everything goes quiet when the game isn't on screen. */
  quietHidden: boolean;
}

export const PREFS_KEY = "fgm-sound";
/** The single volume slider an earlier build kept; read once so that level carries over. */
export const OLD_VOLUME_KEY = "fgm-sound-volume";

type Store = Pick<Storage, "getItem" | "setItem">;

const level = (x: unknown, fallback: number) => (typeof x === "number" && Number.isFinite(x) ? Math.max(0, Math.min(100, Math.round(x))) : fallback);
const flag = (x: unknown, fallback: boolean) => (typeof x === "boolean" ? x : fallback);

/** Read the saved settings, filling gaps with the defaults. Bad or missing data never throws. */
export function readPrefs(store: Store | null): SoundPrefs {
  const d = SOUND.defaults;
  let raw: Record<string, unknown> = {};
  let old: string | null = null;
  try {
    raw = JSON.parse(store?.getItem(PREFS_KEY) ?? "null") ?? {};
    old = store?.getItem(OLD_VOLUME_KEY) ?? null;
  } catch {
    raw = {};
  }
  const carried = old !== null && raw.master === undefined ? Number(old) : undefined;
  return {
    master: level(raw.master ?? carried, d.master),
    music: level(raw.music, d.music),
    effects: level(raw.effects, d.effects),
    mute: flag(raw.mute, d.mute),
    taps: flag(raw.taps, d.taps),
    quietHidden: flag(raw.quietHidden, d.quietHidden),
  };
}

export function writePrefs(store: Store | null, p: SoundPrefs): void {
  try {
    store?.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    // Private windows can refuse storage; the levels still apply for this visit.
  }
}

/** Slider position to loudness: the square, so each step sounds about as big as the last. */
export const loudness = (slider: number) => (Math.max(0, Math.min(100, slider)) / 100) ** 2;

/** What each bus is set to for these settings. */
export function busLevels(p: SoundPrefs): { master: number; music: number; effects: number } {
  return { master: p.mute ? 0 : loudness(p.master), music: loudness(p.music) * SOUND.musicTrim, effects: loudness(p.effects) };
}
