// Rival GMs, the pure part: personalities, feelings, prices and memories (specs/16-rival-gms.md).
// The league steps that use them are in core/league/gmSteps.ts.
import { GM_PERSONALITIES, GM_RELATION } from "../../config/config";
import type { Gm, GmMemory, GmMemoryKind, GmPersonality } from "./types";

export type { Gm, GmMemory, GmMemoryKind, GmPersonality, GmState, PhoneCall, CallKind, CallChoice, CallAction, GmStint } from "./types";
export { callScript } from "./lines";

export const PERSONALITIES = Object.keys(GM_PERSONALITIES) as GmPersonality[];

/** Section 2: the name and one line the screens show for each personality. */
export const PERSONALITY_INFO: Record<GmPersonality, { name: string; blurb: string }> = {
  SHARK: { name: "The Shark", blurb: "Wants to win every deal. Asks a little more, and smells blood." },
  HOTHEAD: { name: "The Hothead", blurb: "Takes everything personally. Never forgets a slight." },
  HANDSHAKE: { name: "The Handshake", blurb: "Old-school dealmaker. Rewards a fair partner, forgives fast." },
  SPREADSHEET: { name: "The Spreadsheet", blurb: "All numbers, no feelings. Hard to anger, hard to charm." },
  GAMBLER: { name: "The Gambler", blurb: "Loves the action. Calls often, deals fast, gives a little to get it done." },
  RAIDER: { name: "The Raider", blurb: "Builds by taking from others: your coaches, your free agents." },
};

/** Section 3: the label for a relation value. */
export function relationLabel(r: number): string {
  return GM_RELATION.labels.find((l) => r >= l.floor)?.label ?? "Feud";
}

export const clampRelation = (r: number) => Math.max(GM_RELATION.min, Math.min(GM_RELATION.max, Math.round(r)));

/** Section 3: he won't take the user's calls. */
export function isFrozen(gm: Pick<Gm, "relation">): boolean {
  return gm.relation <= GM_RELATION.frozen;
}

export function isFeud(gm: Pick<Gm, "relation">): boolean {
  return gm.relation <= GM_RELATION.feud;
}

/**
 * Section 4: the multiplier on the margin he asks of the user in a trade. His personality's extra, plus
 * up to ±priceSwing from how he feels (scaled by how much feelings move him). 1 = the normal price.
 */
export function priceMult(gm: Pick<Gm, "relation" | "personality">): number {
  const p = GM_PERSONALITIES[gm.personality];
  const m = 1 + p.marginAdj - (gm.relation / 100) * GM_RELATION.priceSwing * p.relationWeight;
  return Math.round(m * 1000) / 1000;
}

/** Section 3: the points a memory moves him, after his temper (bad) or warmth (good). */
export function feltDelta(personality: GmPersonality, base: number): number {
  const p = GM_PERSONALITIES[personality];
  return Math.round(base < 0 ? base * p.temper : base * p.warmth);
}

/** Section 3: remember something about the user. Returns the points it moved him. */
export function remember(gm: Gm, kind: GmMemoryKind, base: number, text: string, when: { season: number; phase: string; week: number }): number {
  const delta = feltDelta(gm.personality, base);
  gm.relation = clampRelation(gm.relation + delta);
  const m: GmMemory = { season: when.season, phase: when.phase, week: when.week, kind, delta, text, teamId: gm.teamId };
  gm.memories.push(m);
  if (gm.memories.length > GM_RELATION.keepMemories) gm.memories.splice(0, gm.memories.length - GM_RELATION.keepMemories);
  return delta;
}

/** Section 3: a new league year: each GM lets go of part of how he feels (his personality's forgive share). */
export function forgive(gm: Gm): void {
  const share = GM_PERSONALITIES[gm.personality].forgive;
  gm.relation = clampRelation(gm.relation * (1 - share));
}

/** A short "asks 8% more" / "gives you 5% off" / "normal price" line for a price multiplier. */
export function priceText(mult: number): string {
  const pct = Math.round((mult - 1) * 100);
  if (pct === 0) return "Normal trade price";
  return pct > 0 ? `Asks ${pct}% more from you` : `Gives you ${-pct}% off`;
}
