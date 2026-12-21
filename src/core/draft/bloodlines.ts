// Bloodlines (specs/09-coaching-mood-owner.md section 9b; Ian, 2026-12-21): sons, brothers and nephews of
// the league's famous players turn up in later draft classes. The class is generated as usual first; this
// only chooses which prospect is family, then gives him the family name and some of the relative's face.
// Ratings are never touched, so the league's talent is exactly what the class generator made.
import { BLOODLINES } from "../../config/config";
import type { Award, AwardType, Player } from "../model/types";
import type { Rng } from "../rng";
import { classGroupOf, type DraftClass, type Prospect } from "./types";

export type Relation = "SON" | "BROTHER" | "NEPHEW";
export interface Bloodline {
  relation: Relation;
  /** The famous relative (a player id; retired players stay in the league forever). */
  relativeId: string;
}

const FAME: Partial<Record<AwardType, number>> = { HALL_OF_FAME: 10, MVP: 5, OPOY: 3, DPOY: 3, ALL_PRO_1: 3, ALL_PRO_2: 2, PRO_BOWL: 1 };

/** How famous a player is: honours plus a long career (section 9b). */
export function fameOf(p: Pick<Player, "awards" | "stats">): number {
  const honours = (p.awards as readonly Award[]).reduce((n, a) => n + (FAME[a.type] ?? 0), 0);
  const seasons = new Set(p.stats.filter((r) => !r.playoffs && (r.gp ?? 0) > 0).map((r) => r.season)).size;
  return honours + (seasons >= 8 ? 2 : 0);
}

/** Father, uncle or older brother, from how much older the relative is (null: too close in age). */
export function relationFor(relativeAge: number, prospectAge: number, relativeRetired: boolean): Relation | null {
  const gap = relativeAge - prospectAge;
  if (gap >= BLOODLINES.sonGap && relativeRetired) return "SON";
  if (gap >= BLOODLINES.nephewGap) return "NEPHEW";
  return gap >= 1 ? "BROTHER" : null;
}

/** "Hill" → "Hill Jr."; a junior's son is "II" (kept simple: no III). */
function juniorName(last: string): string {
  return / Jr\.$/.test(last) ? `${last.replace(/ Jr\.$/, "")} II` : `${last} Jr.`;
}

/** Last name without a suffix, for brothers and nephews of a junior. */
function familyName(last: string): string {
  return last.replace(/ (Jr\.|II|III)$/, "");
}

/** How much a prospect looks like the relative: the prospect's ratings in the relative's five best ratings. */
function likeness(prospect: Player, relative: Player): number {
  const top = (Object.entries(relative.ratings) as [keyof Player["ratings"], number][]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 5);
  return top.reduce((n, [k]) => n + prospect.ratings[k], 0);
}

/**
 * Gives up to three prospects in the class a famous relative (section 9b). `players` is the league's
 * players (retired ones included). Returns the ties made, in order.
 */
export function addBloodlines(cls: DraftClass, players: readonly Player[], rng: Rng): { prospect: Prospect; relative: Player; relation: Relation }[] {
  const used = new Map<string, number>();
  for (const p of players) if (p.bloodline) used.set(p.bloodline.relativeId, (used.get(p.bloodline.relativeId) ?? 0) + 1);
  const famous = players
    .filter((p) => (used.get(p.id) ?? 0) < BLOODLINES.maxPerRelative && fameOf(p) >= BLOODLINES.minFame)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const made: { prospect: Prospect; relative: Player; relation: Relation }[] = [];
  for (const chance of BLOODLINES.chances) {
    if (rng.next() >= chance) break;
    const pool = famous.filter((p) => !made.some((m) => m.relative.id === p.id));
    if (!pool.length) break;
    // Weighted by fame: Hall of Famers' families show up far more often than a two-time Pro Bowler's.
    const total = pool.reduce((n, p) => n + fameOf(p), 0);
    let roll = rng.next() * total;
    const relative = pool.find((p) => (roll -= fameOf(p)) < 0) ?? pool[pool.length - 1]!;
    const relAge = cls.draftYear - relative.birthYear;
    const group = classGroupOf(relative.position);
    const candidates = cls.prospects
      .filter((pr) => pr.group === group && !pr.player.bloodline && !made.some((m) => m.prospect === pr) && relationFor(relAge, pr.player.age, relative.retired))
      .sort((a, b) => likeness(b.player, relative) - likeness(a.player, relative) || a.talentRank - b.talentRank);
    if (!candidates.length) continue;
    const prospect = rng.pick(candidates.slice(0, BLOODLINES.similarPool));
    const relation = relationFor(relAge, prospect.player.age, relative.retired)!;
    const junior = relation === "SON" && rng.next() < BLOODLINES.juniorChance;
    const sameName = relation !== "NEPHEW" || rng.next() < BLOODLINES.nephewSameName;
    const f = relative.face, own = prospect.player.face;
    prospect.player = {
      ...prospect.player,
      firstName: junior ? relative.firstName : prospect.player.firstName,
      lastName: junior ? juniorName(relative.lastName) : sameName ? familyName(relative.lastName) : prospect.player.lastName,
      // Family resemblance: skin, head shape, eyes, nose, ears and brows from the relative; hair and the rest his own.
      face: { ...own, body: { ...own.body, color: f.body.color }, head: f.head, eye: f.eye, nose: f.nose, ear: f.ear, eyebrow: f.eyebrow },
      bloodline: { relation, relativeId: relative.id },
    };
    made.push({ prospect, relative, relation });
  }
  return made;
}

/** "Son of", "Brother of", "Nephew of". */
export function relationLabel(r: Relation): string {
  return r === "SON" ? "Son of" : r === "BROTHER" ? "Brother of" : "Nephew of";
}

/** The other way round, on the famous player's page: "Father of", "Brother of", "Uncle of". */
export function reverseLabel(r: Relation): string {
  return r === "SON" ? "Father of" : r === "BROTHER" ? "Brother of" : "Uncle of";
}
