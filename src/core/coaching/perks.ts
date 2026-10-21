// What a coach's tiers and ranks are worth to his team: specs/09-coaching-mood-owner.md sections 5
// and 7b. A team carries its coach's perks (`Team.coachPerks`), refreshed whenever the coach changes
// or buys something, so every earlier spec's hook reads them from the team it already has.
import { CAMPS, COACH_PRESTIGE_DEFAULT, PRESTIGE, STYLE_VALUES } from "../../config/config";
import type { Aggressiveness } from "../sim/types";
import type { Coach, CoachStyle, Player, SubUpgradeId, Team } from "../model/types";
import type { Position } from "../model/positions";
import { CONNOISSEURS, MENTOR_OF, PULL_OF, SCOUT_POSITIONS, STYLES, unitOf } from "./styles";
import { rankIndex, styleTierOf } from "./tree";
import { TIER_INDEX } from "./styles";

export interface CoachPerks {
  /** Tier index (0 Bronze - 3 Diamond) of each style held, own or borrowed. */
  styles: Partial<Record<CoachStyle, number>>;
  /** Rank index (0-3) of each sub-upgrade bought. */
  ranks: Partial<Record<SubUpgradeId, number>>;
  /** coachPrestige, 0-1 (section 7b). */
  prestige: number;
  /** His 4th-down and 2-point leaning (spec 03 section 6). */
  aggressiveness: Aggressiveness;
}

/** A team with no coach yet (tests, a fresh team record): nothing on, the spec 07 stand-in prestige. */
export const NO_PERKS: CoachPerks = { styles: {}, ranks: {}, prestige: COACH_PRESTIGE_DEFAULT, aggressiveness: "NORMAL" };

const TIER_SHARE = [0, 0.33, 0.67, 1];

/** coachPrestige = 0.15 + 0.5 × min(level, 60)/60 + 0.35 × tierShare (section 7b). */
export function prestigeOf(coach: Pick<Coach, "level" | "styleTier">): number {
  return PRESTIGE.BASE + PRESTIGE.LEVEL * Math.min(coach.level, PRESTIGE.LEVEL_CAP) / PRESTIGE.LEVEL_CAP + PRESTIGE.TIER * TIER_SHARE[TIER_INDEX[coach.styleTier]]!;
}

export function computePerks(coach: Coach): CoachPerks {
  const styles: CoachPerks["styles"] = {};
  for (const style of STYLES) {
    const tier = styleTierOf(coach, style);
    if (tier) styles[style] = TIER_INDEX[tier];
  }
  const ranks: CoachPerks["ranks"] = {};
  for (const id of Object.keys(coach.ranks) as SubUpgradeId[]) {
    const r = rankIndex(coach, id);
    if (r >= 0) ranks[id] = r;
  }
  return { styles, ranks, prestige: prestigeOf(coach), aggressiveness: coach.aggressiveness };
}

export function perksOf(team: Pick<Team, "coachPerks"> | null | undefined): CoachPerks {
  return team?.coachPerks ?? NO_PERKS;
}

/** The value at a tier or rank index, or `none` when it isn't held. */
const at = <T>(values: readonly T[], idx: number | undefined, none: T): T => (idx === undefined || idx < 0 ? none : values[idx]!);
export const tierOf = (perks: CoachPerks, style: CoachStyle) => perks.styles[style] ?? -1;
export const rankOf = (perks: CoachPerks, id: SubUpgradeId) => perks.ranks[id] ?? -1;

// --- Godfather (5b) ------------------------------------------------------------------------------

const GF = STYLE_VALUES.GODFATHER;

/**
 * coachMult for one player's weekly XP: 1 + tier bonus + every sub-upgrade bonus that applies,
 * added together (5b). Bench Builder is apart (practice XP only, QUESTIONS spec 09 item 9).
 */
export function coachXpMult(perks: CoachPerks, player: Pick<Player, "position" | "contract">, focus: boolean): number {
  const tier = tierOf(perks, "GODFATHER");
  let bonus = at(GF.tierXp, tier, 0);
  if (focus) bonus += at(GF.focusFactory, rankOf(perks, "FOCUS_FACTORY"), 0) + (tier === 3 ? GF.focusExtra : 0);
  const unit = unitOf(player.position);
  if (unit) bonus += at(GF.mentor, rankOf(perks, MENTOR_OF[unit]), 0);
  if (player.contract?.type === "ROOKIE") bonus += at(GF.rookieScale, rankOf(perks, "ROOKIE_SCALE"), 0);
  return 1 + bonus;
}

/** Bench Builder: backups' practice XP ×1.25-×2.0. */
export function benchPracticeMult(perks: CoachPerks): number {
  return 1 + at(GF.benchBuilder, rankOf(perks, "BENCH_BUILDER"), 0);
}

/** Veteran's Touch: regression × (1 − 5-20%). */
export function regressionMult(perks: CoachPerks): number {
  return 1 - at(GF.veteransTouch, rankOf(perks, "VETERANS_TOUCH"), 0);
}

/** Camp slots: 5, Godfather 5/6/7/7, Camp Director Diamond +1 (8 at most). */
export function campSlotsFor(perks: CoachPerks): number {
  const base = at(GF.campSlots, tierOf(perks, "GODFATHER"), CAMPS.slots);
  return base + (rankOf(perks, "CAMP_DIRECTOR") === 3 ? GF.campDirectorSlot : 0);
}

/** Camp Director effects by rank: B hidden-rookie +3 upgrades, S dev boost adds an archetype upgrade, G reveal is free. */
export function campDirector(perks: CoachPerks): { hiddenUpgrades: number | null; devBoostUpgrade: boolean; freeReveal: boolean } {
  const r = rankOf(perks, "CAMP_DIRECTOR");
  return { hiddenUpgrades: r >= 0 ? GF.campDirectorHiddenUpgrades : null, devBoostUpgrade: r >= 1, freeReveal: r >= 2 };
}

/** Godfather Gold+: the Pro Bowl XP bonus. */
export function proBowlBonus(perks: CoachPerks): boolean {
  return tierOf(perks, "GODFATHER") >= 2;
}

// --- Eagle Eye (5c) ------------------------------------------------------------------------------

const EE = STYLE_VALUES.EAGLE_EYE;

export function scoutingPointsBonus(perks: CoachPerks): number {
  return at(EE.tierPoints, tierOf(perks, "EAGLE_EYE"), 0);
}

/** Scouting cost discount for a prospect at this position. */
export function scoutDiscount(perks: CoachPerks, position: Position): number {
  const scout = SCOUT_POSITIONS.find((s) => s.positions.includes(position));
  return scout ? at(EE.scoutDiscount, rankOf(perks, scout.id), 0) : 0;
}

export function sleeperRadar(perks: CoachPerks): { flags: number; accuracy: number } {
  const r = rankOf(perks, "SLEEPER_RADAR");
  return { flags: at(EE.sleeperFlags, r, 0), accuracy: at(EE.sleeperAccuracy, r, 0) };
}

/** Film Room rank, -1 when unbought. */
export const filmRoomRank = (perks: CoachPerks) => rankOf(perks, "FILM_ROOM");

/** Pro Scout: whether trend arrows show for another team's player; Diamond also shows hidden rookie dev tiers. */
export function proScoutSees(perks: CoachPerks, ovr: number): boolean {
  const r = rankOf(perks, "PRO_SCOUT");
  return r >= 0 && ovr >= EE.proScoutOvr[r]!;
}

export function udfaHunterMult(perks: CoachPerks): number {
  return at(EE.udfaHunter, rankOf(perks, "UDFA_HUNTER"), 1);
}

/** Eagle Eye Gold+: combine physical ranges ±2; Diamond: drafted rookies' dev tiers revealed on draft day. */
export const narrowCombine = (perks: CoachPerks) => tierOf(perks, "EAGLE_EYE") >= 2;
export const revealDraftedTiers = (perks: CoachPerks) => tierOf(perks, "EAGLE_EYE") >= 3;

// --- Negotiator (5d) -----------------------------------------------------------------------------

const NG = STYLE_VALUES.NEGOTIATOR;

/** Trades: the other team values what this team sends this much higher (spec 08 userSideBonus). */
export const tradeBonus = (perks: CoachPerks) => at(NG.tierTrade, tierOf(perks, "NEGOTIATOR"), 0);
/** Free agency: the player scores this team's money as if its APY were this much higher. */
export const faMoneyBonus = (perks: CoachPerks) => at(NG.tierFa, tierOf(perks, "NEGOTIATOR"), 0);
export const latePickDiscount = (perks: CoachPerks) => at(NG.lateRoundBargains, rankOf(perks, "LATE_ROUND_BARGAINS"), 0);
export const tradeUpDiscount = (perks: CoachPerks) => at(NG.draftDayWheeler, rankOf(perks, "DRAFT_DAY_WHEELER"), 0);
export const hometownDiscount = (perks: CoachPerks) => at(NG.hometownDiscount, rankOf(perks, "HOMETOWN_DISCOUNT"), 0);
export const capRelief = (perks: CoachPerks) => at(NG.capRelief, rankOf(perks, "CAP_RELIEF"), 0);
export const deadlineDealer = (perks: CoachPerks) => at(NG.deadlineDealer, rankOf(perks, "DEADLINE_DEALER"), 0);

/** FA interest from the Pulls (by unit) and Media Darling (all positions): the offer score × (1 + this), capped at 1. */
export function faInterest(perks: CoachPerks, position: Position): number {
  const unit = unitOf(position);
  const pull = unit ? at(NG.pull, rankOf(perks, PULL_OF[unit]), 0) : 0;
  return pull + at(STYLE_VALUES.HOT_SHOT.mediaDarling, rankOf(perks, "MEDIA_DARLING"), 0);
}

// --- Hot Shot (5e) -------------------------------------------------------------------------------

const HS = STYLE_VALUES.HOT_SHOT;

export type CoachXpSource = "SEASON" | "WIN" | "TIE" | "PLAYOFF_WIN" | "SUPER_BOWL" | "GOAL";

/** Coach XP multiplier for one source: 1 + Hot Shot tier + Big Stage / Goal Getter / Giant Killer, added (item 14). */
export function coachXpSourceMult(perks: CoachPerks, source: CoachXpSource, opts: { giant?: boolean } = {}): number {
  let bonus = at(HS.tierXp, tierOf(perks, "HOT_SHOT"), 0);
  if (source === "PLAYOFF_WIN") bonus += at(HS.bigStage, rankOf(perks, "BIG_STAGE"), 0);
  if (source === "GOAL") bonus += at(HS.goalGetter, rankOf(perks, "GOAL_GETTER"), 0);
  if (opts.giant && (source === "WIN" || source === "PLAYOFF_WIN")) bonus += at(HS.giantKiller, rankOf(perks, "GIANT_KILLER"), 0);
  return 1 + bonus;
}

/** Résumé Builder: +1 CSP in a season with at least this many wins, or null. */
export const resumeBuilderWins = (perks: CoachPerks) => at<number | null>(HS.resumeBuilderWins, rankOf(perks, "RESUME_BUILDER"), null);
export const ownersFavoriteSeasons = (perks: CoachPerks) => at(HS.ownersFavorite, rankOf(perks, "OWNERS_FAVORITE"), 0);

// --- Tactician (5a): the groups ------------------------------------------------------------------

/** The Connoisseur covering a position. */
export function connoisseurFor(position: Position): SubUpgradeId | null {
  return CONNOISSEURS.find((c) => c.positions.includes(position))?.id ?? null;
}

/** A Diamond-rank signature is on. */
export const signature = (perks: CoachPerks, id: SubUpgradeId) => rankOf(perks, id) === 3;
