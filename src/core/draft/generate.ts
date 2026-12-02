// Draft class generation: specs/06-scouting-and-draft.md section 2.
import {
  BASE_WEIGHTS, CLASS_DEV_ODDS, CLASS_MOD_MAX, CLASS_MOD_SD, CLASS_OVR_BANDS, CLASS_POSITIONS, CLASS_RARE_TOP, CLASS_KP_BONUS, CLASS_K_EXTRA, CLASS_SIZE,
  COMBINE_MEASURABLES, DEEP_DRAW_WEIGHT, DEEP_POSITIONS, DEEP_TOP, MEDICAL_GRADES, PERSONALITY_GROUPS, POSITION_ADJ,
  PROSPECT_AGES, PROSPECT_ARCHETYPE_WEIGHT, PROSPECT_BODY, SCAT_BODY, ROOKIE_OVR_CAP, TOP_PROSPECT_DEV_ODDS,
} from "../../config/config";
import { COLLEGES, FIRST_NAMES, LAST_NAMES } from "../../config/names";
import { generateFace } from "../model/face";
import { createPlayer, refreshOvr } from "../model/player";
import { weightGroupOf, type Position } from "../model/positions";
import type { RatingKey, Ratings } from "../model/ratings";
import type { DevTier, Player } from "../model/types";
import { setDevTier, TIERS_DESC } from "../progression/devTiers";
import { ARCHETYPES, archetypesFor, type ArchetypeId } from "../ratings/archetypes";
import { generateTestRatings, isPhysicalRating } from "../ratings/testGenerator";
import type { Rng } from "../rng";
import { setBoardStage } from "./board";
import {
  CLASS_GROUPS, GROUP_POSITIONS, type ClassGroup, type ClassPersonality, type DraftClass, type Measurables, type MedicalGrade, type Prospect,
} from "./types";

const GROUP_NAMES: Record<ClassGroup, string> = {
  QB: "QB", HB: "running back", FB: "fullback", WR: "receiver", TE: "tight end", OL: "offensive line", EDGE: "edge rusher",
  DT: "defensive tackle", LB: "linebacker", CB: "corner", S: "safety", K: "kicker", P: "punter",
};

/** Class strength and its deep and thin groups (section 2b). */
export function rollPersonality(rng: Rng): ClassPersonality {
  const classMod = Math.max(-CLASS_MOD_MAX, Math.min(CLASS_MOD_MAX, rng.normal(0, CLASS_MOD_SD)));
  const pool = [...PERSONALITY_GROUPS];
  const take = () => pool.splice(rng.int(0, pool.length - 1), 1)[0]!;
  const deep = Array.from({ length: rng.int(DEEP_POSITIONS[0], DEEP_POSITIONS[1]) }, take);
  const thin = take();
  const strength = classMod >= 1.5 ? "A loaded draft class" : classMod <= -1.5 ? "A weak draft class" : null;
  const headlines = [
    ...(strength ? [strength] : []),
    ...deep.map((g) => `A deep ${GROUP_NAMES[g]} class`),
    `Thin at ${GROUP_NAMES[thin]}`,
  ];
  return { classMod, deep, thin, headlines };
}

/** The class's target OVRs, best first (section 2d): classMod added, capped at 84, and the rare 85 (about one class in three). */
export function talentTargets(classMod: number, rng: Rng): number[] {
  const targets: number[] = [];
  let first = 1;
  for (const band of CLASS_OVR_BANDS) {
    for (let r = first; r <= band.lastRank; r++) targets.push(rng.int(band.ovr[0], band.ovr[1]));
    first = band.lastRank + 1;
  }
  const capped = targets.map((t) => Math.min(CLASS_RARE_TOP.otherCap, Math.round(t + classMod)));
  if (rng.next() < CLASS_RARE_TOP.chance) capped[rng.int(0, CLASS_OVR_BANDS[0]!.lastRank - 1)] = CLASS_RARE_TOP.ovr;
  return capped.sort((a, b) => b - a);
}

/**
 * A position group for each talent slot, best slot first (section 2a): the class mix, drawn without
 * replacement, with deep groups weighted up and the thin one down in the top DEEP_TOP slots (2b).
 */
export function slotGroups(personality: ClassPersonality, rng: Rng): ClassGroup[] {
  const left = { ...CLASS_POSITIONS };
  const groups: ClassGroup[] = [];
  for (let slot = 1; slot <= CLASS_SIZE; slot++) {
    const weight = (g: ClassGroup) => {
      if (slot > DEEP_TOP) return left[g];
      if (personality.deep.includes(g)) return left[g] * DEEP_DRAW_WEIGHT.deep;
      if (personality.thin === g) return left[g] * DEEP_DRAW_WEIGHT.thin;
      return left[g];
    };
    let roll = rng.next() * CLASS_GROUPS.reduce((a, g) => a + weight(g), 0);
    let chosen: ClassGroup = CLASS_GROUPS.find((g) => left[g] > 0)!;
    for (const g of CLASS_GROUPS) {
      if (roll < weight(g)) {
        chosen = g;
        break;
      }
      roll -= weight(g);
    }
    left[chosen]--;
    groups.push(chosen);
  }
  return groups;
}

/** Natural spots for a group's prospects: as even as possible, shuffled (section 2a). */
function spotQueue(group: ClassGroup, rng: Rng): Position[] {
  const spots = GROUP_POSITIONS[group];
  const queue = Array.from({ length: CLASS_POSITIONS[group] }, (_, i) => spots[i % spots.length]!);
  for (let i = queue.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [queue[i], queue[j]] = [queue[j]!, queue[i]!];
  }
  return queue;
}

function pickArchetype(position: Position, rng: Rng): ArchetypeId {
  const options = archetypesFor(position);
  const weights = options.map((id) => PROSPECT_ARCHETYPE_WEIGHT[id] ?? 1);
  let roll = rng.next() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < options.length; i++) {
    if (roll < weights[i]!) return options[i]!;
    roll -= weights[i]!;
  }
  return options.at(-1)!;
}

/**
 * Nudge the ratings in his base weights by ±1 at a time until his OVR is within `lo`-`hi` (section
 * 2f). `skip` ratings are left alone (the Diamond bonus's key ratings).
 */
function nudgeOvr(player: Player, lo: number, hi: number, skip: ReadonlySet<RatingKey> = new Set()): Player {
  // Physical ratings come from his athletic profile (playtest 4) and stay put.
  const keys = (Object.keys(BASE_WEIGHTS[weightGroupOf(player.position)]) as RatingKey[]).filter((k) => !skip.has(k) && !isPhysicalRating(k));
  let p = player;
  for (let i = 0; i < 60 && (p.ovr < lo || p.ovr > hi); i++) {
    const step = p.ovr < lo ? 1 : -1;
    const ratings: Ratings = { ...p.ratings };
    for (const k of keys) ratings[k] = Math.max(20, Math.min(99, ratings[k] + step));
    p = refreshOvr({ ...p, ratings });
  }
  return p;
}

function ageFor(group: ClassGroup, rng: Rng): number {
  const shares = PROSPECT_AGES.olderGroups.includes(group) ? PROSPECT_AGES.older : PROSPECT_AGES.default;
  let roll = rng.next() * shares.reduce((a, b) => a + b, 0);
  for (let i = 0; i < shares.length; i++) {
    if (roll < shares[i]!) return 21 + i;
    roll -= shares[i]!;
  }
  return 21 + shares.length - 1;
}

/** Combine numbers from his ratings plus a little noise (section 2f; item 9). */
export function measurablesFor(ratings: Ratings, rng: Rng): Measurables {
  const out = {} as Measurables;
  for (const [name, m] of Object.entries(COMBINE_MEASURABLES) as [keyof Measurables, (typeof COMBINE_MEASURABLES)[keyof Measurables]][]) {
    const raw = m.base + m.perPoint * (ratings[m.rating] - 50) + rng.normal(0, m.sd);
    out[name] = Math.max(0, Math.round(raw / m.step) * m.step);
    out[name] = Math.round(out[name] * 100) / 100;
  }
  return out;
}

/** Medical grade A-F from the average of INJ and TGH (item 9). */
export function medicalGrade(ratings: Ratings): MedicalGrade {
  const avg = (ratings.INJ + ratings.TGH) / 2;
  return MEDICAL_GRADES.find(([min]) => avg >= min)?.[1] ?? "F";
}

/** Dev tier odds by true rank (section 2e). */
export function devOddsFor(trueRank: number, ovr = 0): Record<DevTier, number> {
  if (ovr >= TOP_PROSPECT_DEV_ODDS.minOvr) return TOP_PROSPECT_DEV_ODDS.odds;
  return CLASS_DEV_ODDS.find((b) => trueRank <= b.lastRank)!.odds;
}

function rollTier(odds: Record<DevTier, number>, rng: Rng): DevTier {
  let roll = rng.next() * 100;
  for (const tier of TIERS_DESC) {
    if (roll < odds[tier]) return tier;
    roll -= odds[tier];
  }
  return "BRONZE";
}

/**
 * A name, college, height and weight for a player of this position, drawn like a prospect's
 * (section 2f). The opening league's players get these too (QUESTIONS spec 11 item 29), until
 * spec 12's opening packs re-roll every identity.
 */
export function drawIdentity(position: Position, rng: Rng, archetype?: ArchetypeId): Pick<Player, "firstName" | "lastName" | "college" | "heightIn" | "weightLb"> {
  const body = bodyRange(position, archetype);
  return {
    firstName: rng.pick(FIRST_NAMES), lastName: rng.pick(LAST_NAMES), college: rng.pick(COLLEGES),
    heightIn: rng.int(body.height[0], body.height[1]), weightLb: rng.int(body.weight[0], body.weight[1]),
  };
}

/** Height and weight ranges for his position; a scat back is small (playtest 4). */
export function bodyRange(position: Position, archetype?: ArchetypeId): { height: [number, number]; weight: [number, number] } {
  if (archetype === "HB_SCAT") return SCAT_BODY;
  return PROSPECT_BODY[CLASS_GROUPS.find((g) => GROUP_POSITIONS[g].includes(position))!];
}

/** One prospect built to his target OVR ±1, never over the rookie cap (section 2f). */
function buildProspect(id: string, position: Position, target: number, draftYear: number, rng: Rng): Player {
  const group = CLASS_GROUPS.find((g) => GROUP_POSITIONS[g].includes(position))!;
  const { ratings } = generateTestRatings(position, target, rng, pickArchetype(position, rng));
  const age = ageFor(group, rng);
  const base = createPlayer({
    id, position, ratings, age, season: draftYear, entrySeason: draftYear, teamId: null,
    firstName: rng.pick(FIRST_NAMES), lastName: rng.pick(LAST_NAMES), face: generateFace(rng),
  });
  // The rare 85 lands exactly on 85; everyone else stays within ±1 of his target and at most 84.
  const player = target >= ROOKIE_OVR_CAP ? nudgeOvr(base, ROOKIE_OVR_CAP, ROOKIE_OVR_CAP) : nudgeOvr(base, target - 1, Math.min(CLASS_RARE_TOP.otherCap, target + 1));
  const body = bodyRange(position, player.mainArchetype);
  return {
    ...player,
    heightIn: rng.int(body.height[0], body.height[1]),
    weightLb: rng.int(body.weight[0], body.weight[1]),
    college: rng.pick(COLLEGES),
    devRevealed: false,
  };
}

/**
 * A full class for the draft of `draftYear` (section 2): personality, talent targets, positions,
 * players, true value and rank, hidden dev tiers, combine numbers, and the big board at stage 0
 * with its steals and busts (section 3).
 */
export function generateClass(draftYear: number, seed: string, rng: Rng): DraftClass {
  const personality = rollPersonality(rng);
  const targets = talentTargets(personality.classMod, rng);
  const groups = slotGroups(personality, rng);
  const spots = Object.fromEntries(CLASS_GROUPS.map((g) => [g, spotQueue(g, rng)])) as Record<ClassGroup, Position[]>;
  const prospects: Prospect[] = targets.map((target, i) => {
    const group = groups[i]!;
    const kp = group === "K" || group === "P" ? CLASS_KP_BONUS + (group === "K" ? CLASS_K_EXTRA : 0) : 0;
    const player = buildProspect(`R${draftYear}-${i + 1}`, spots[group].pop()!, target >= ROOKIE_OVR_CAP ? target : Math.min(CLASS_RARE_TOP.otherCap, target + kp), draftYear, rng);
    return {
      player, group, talentRank: i + 1, trueValue: 0, trueRank: 0, boardZ: rng.normal(0, 1), placement: null,
      perceivedValue: 0, boardRank: 0, measurables: measurablesFor(player.ratings, rng), medical: medicalGrade(player.ratings), invited: false,
    };
  });
  rankByTrueValue(prospects);
  for (const p of prospects) {
    const tier = rollTier(devOddsFor(p.trueRank, p.player.ovr), rng);
    if (tier !== "DIAMOND") {
      p.player = { ...p.player, devTier: tier };
      continue;
    }
    // The Diamond bonus is part of his drafted OVR: the rest of his ratings come down to keep it.
    const ovr = p.player.ovr;
    const withBonus = setDevTier(p.player, tier);
    const kept = nudgeOvr(withBonus, ovr, ovr, new Set(ARCHETYPES[withBonus.mainArchetype].keyRatings));
    // K and P are almost all key ratings, so if the others can't bring him back, every rating comes down.
    p.player = kept.ovr === ovr ? kept : nudgeOvr(kept, ovr, ovr);
  }
  rankByTrueValue(prospects);
  const cls: DraftClass = { draftYear, seed, personality, prospects, stage: 0, mocks: [], aiViews: {} };
  setBoardStage(cls, 0, rng);
  return cls;
}

/** trueValue = OVR + position adjustment; trueRank 1 = best, ties by talent rank (section 2c). */
function rankByTrueValue(prospects: Prospect[]): void {
  for (const p of prospects) p.trueValue = p.player.ovr + POSITION_ADJ[p.player.position];
  [...prospects].sort((a, b) => b.trueValue - a.trueValue || a.talentRank - b.talentRank).forEach((p, i) => (p.trueRank = i + 1));
}
