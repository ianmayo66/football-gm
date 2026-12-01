// The game's look (Ian, 2026-12-01): Sports Desk by default, with Stadium and Prime Time as Settings
// choices. Saved on this device, not in the league, like the sim style. The look is a data-look attribute
// on <html>; styles/looks.css holds each look's colors, type and shapes.
import { useSyncExternalStore } from "react";

export type Look = "desk" | "stadium" | "primetime";
export const LOOKS: { value: Look; label: string; help: string }[] = [
  { value: "desk", label: "Sports Desk", help: "A daylight sports app: a league score strip across the top, a masthead in your team colors and clean white cards." },
  { value: "stadium", label: "Stadium", help: "Game night at the stadium: a jumbotron, LED scoreboard numbers, chalk lines and turf green under the lights." },
  { value: "primetime", label: "Prime Time", help: "The Sunday night broadcast: slanted TV graphics in navy, red and gold, with the league scores crawling along the bottom." },
];

const KEY = "fgm-look";
export const DEFAULT_LOOK: Look = "desk";

/** A saved look, or the default for anything missing or unknown. */
export function parseLook(raw: string | null): Look {
  return LOOKS.some((l) => l.value === raw) ? (raw as Look) : DEFAULT_LOOK;
}

function load(): Look {
  try {
    return parseLook(localStorage.getItem(KEY));
  } catch {
    return DEFAULT_LOOK;
  }
}

let look = load();
const listeners = new Set<() => void>();

function apply(): void {
  if (typeof document !== "undefined") document.documentElement.dataset.look = look;
}
apply();

export function getLook(): Look {
  return look;
}

export function setLook(next: Look): void {
  look = parseLook(next);
  try {
    localStorage.setItem(KEY, look);
  } catch {
    // storage blocked: the look lasts until reload
  }
  apply();
  for (const l of listeners) l();
}

export function useLook(): Look {
  return useSyncExternalStore(
    (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    () => look,
    () => look,
  );
}
