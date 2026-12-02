// Tactician game-day boosts and signatures: specs/09-coaching-mood-owner.md section 5a, feeding spec
// 03's effective ratings. Boosts exist only inside a game: they never change ratings or OVR, so they
// disappear the moment the coach leaves or the player is traded.
import { STACK_CAP, STYLE_VALUES } from "../../config/config";
import { RATING_GROUP_OF, RATING_KEYS, type RatingKey } from "../model/ratings";
import type { Player, Team } from "../model/types";
import { ARCHETYPES } from "../ratings/archetypes";
import { starterIds } from "../progression/weekly";
import { connoisseurFor, rankOf, signature, tierOf, type CoachPerks } from "./perks";
import { CONNOISSEURS } from "./styles";

export type RatingBoosts = Partial<Record<RatingKey, number>>;

/** The Diamond signatures as multipliers for the sim engine (1 = off). */
export interface SimSignatures {
  intUnderPressure: number;
  fumbles: number;
  drops: number;
  contestedCatch: number;
  olPenalties: number;
  pressure: number;
  missedTackles: number;
  explosivePlays: number;
  longFg: number;
  /** Spec 14 section 5b: Blitz Happy coordinators. */
  blitz: number;
}

export const NO_SIGNATURES: SimSignatures = {
  intUnderPressure: 1, fumbles: 1, drops: 1, contestedCatch: 1, olPenalties: 1, pressure: 1, missedTackles: 1, explosivePlays: 1, longFg: 1, blitz: 1,
};

export interface CoachGameInput {
  /** Boosts for the whole game, by player id. */
  boosts: Map<string, RatingBoosts>;
  /** Two-Minute Drill extras, on only in the last 2:00 of each half. */
  twoMinute: Map<string, RatingBoosts>;
  /** Coordinator key-spot extras (spec 14 section 5a). */
  keySpot?: Map<string, RatingBoosts>;
  signatures: SimSignatures;
}

/** Coach boosts never touch the Physical group (Ian 2026-10-21; specs 01, 03). */
export const BOOSTABLE: ReadonlySet<RatingKey> = new Set(RATING_KEYS.filter((k) => RATING_GROUP_OF[k] !== "PHYSICAL"));

/** His main archetype's key ratings that coaches may boost. */
export function coreRatings(player: Pick<Player, "mainArchetype">): RatingKey[] {
  return ARCHETYPES[player.mainArchetype].keyRatings.filter((k) => BOOSTABLE.has(k));
}

const OFFENSE = new Set(["QB", "HB", "FB", "WR", "TE", "LT", "LG", "C", "RG", "RT"]);
const TV = STYLE_VALUES.TACTICIAN;

/** The cap on coach boosts for one rating once scheme fit is counted (section 1). */
export function capBoost(boost: number, fit: number): number {
  return Math.max(0, Math.min(boost, STACK_CAP - fit));
}

/**
 * Every Tactician boost for one team's game (5a): the tier's core boost for starters and backups,
 * Diamond's +1 to starters' other non-physical ratings, each Connoisseur rank for its group (Special
 * Teams Ace also covers the starting KR and PR), and the Two-Minute Drill. Before the +4 cap, which
 * the engine applies with scheme fit.
 */
export function tacticianBoosts(perks: CoachPerks, team: Pick<Team, "depthChart">, roster: readonly Player[]): CoachGameInput {
  const boosts = new Map<string, RatingBoosts>();
  const twoMinute = new Map<string, RatingBoosts>();
  const signatures = signaturesOf(perks);
  const tier = tierOf(perks, "TACTICIAN");
  const tm = rankOf(perks, "TWO_MINUTE_DRILL");
  const anyConnoisseur = CONNOISSEURS.some((c) => rankOf(perks, c.id) >= 0);
  if (tier < 0 && tm < 0 && !anyConnoisseur) return { boosts, twoMinute, signatures };
  const starters = starterIds(team as Team);
  const returners = new Set([team.depthChart.KR?.[0], team.depthChart.PR?.[0]].filter((id): id is string => !!id));
  for (const p of roster) {
    const starter = starters.has(p.id);
    const core = coreRatings(p);
    const add: RatingBoosts = {};
    const plus = (keys: readonly RatingKey[], n: number) => { if (n > 0) for (const k of keys) add[k] = (add[k] ?? 0) + n; };
    if (tier >= 0) {
      const t = TV.tier[tier]!;
      plus(core, starter ? t.starters : t.backups);
      if (starter && t.startersOther) plus([...BOOSTABLE].filter((k) => !core.includes(k)), t.startersOther);
    }
    const conn = connoisseurFor(p.position);
    const connRank = conn ? rankOf(perks, conn) : -1;
    const stRank = returners.has(p.id) ? rankOf(perks, "SPECIAL_TEAMS_ACE") : -1;
    const rank = Math.max(connRank, stRank);
    if (rank >= 0) {
      const c = TV.connoisseur[rank]!;
      plus(core, starter || stRank >= 0 ? c.starters : c.backups);
    }
    if (Object.keys(add).length) boosts.set(p.id, add);
    if (tm >= 0 && OFFENSE.has(p.position) && (tm > 0 || p.position === "QB")) {
      const extra: RatingBoosts = {};
      for (const k of core) extra[k] = TV.twoMinute[tm]!;
      twoMinute.set(p.id, extra);
    }
  }
  return { boosts, twoMinute, signatures };
}

export function signaturesOf(perks: CoachPerks): SimSignatures {
  const s = TV.signatures;
  return {
    intUnderPressure: signature(perks, "QB_CONNOISSEUR") ? s.intUnderPressure : 1,
    fumbles: signature(perks, "BACKFIELD_BOSS") ? s.fumbles : 1,
    drops: signature(perks, "ROUTE_MASTER") ? s.drops : 1,
    contestedCatch: signature(perks, "SEAM_SPECIALIST") ? s.contestedCatch : 1,
    olPenalties: signature(perks, "TRENCH_GENERAL") ? s.olPenalties : 1,
    pressure: signature(perks, "PASS_RUSH_GURU") ? s.pressure : 1,
    missedTackles: signature(perks, "SIGNAL_CALLER") ? s.missedTackles : 1,
    explosivePlays: signature(perks, "NO_FLY_ZONE") ? s.explosivePlays : 1,
    longFg: signature(perks, "SPECIAL_TEAMS_ACE") ? s.longFg : 1,
    blitz: 1,
  };
}
