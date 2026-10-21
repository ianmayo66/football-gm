// New coaches and AI coaches spending CSP: specs/09-coaching-mood-owner.md sections 2 and 6.
import {
  COACH_AGE, COACH_AGGRESSIVENESS_ODDS, COACH_RETIRE, COACH_START_LEVEL, COACH_STYLE_ODDS, PATIENCE,
} from "../../config/config";
import { FIRST_NAMES, LAST_NAMES } from "../../config/names";
import type { Position } from "../model/positions";
import type { Coach, CoachStyle, SubUpgradeId, Tier } from "../model/types";
import type { Rng } from "../rng";
import type { Aggressiveness } from "../sim/types";
import { AI_BORROWS, AI_PRIORITY, MENTOR_OF, NOT_IN_V1, PULL_OF, SCOUT_POSITIONS, STYLES, unitOf, type PriorityItem, type Unit } from "./styles";
import {
  borrowBlock, borrowLimits, borrowStyle, buyRank, buyStyleTier, nextBorrowCost, nextRankCost, ownRankPoints,
  raiseBlock, raiseBorrowed, rankBlock, tierBlock,
} from "./tree";
import { RANK_COST, TIER_COST, TIER_GATE } from "../../config/config";
import { SUB_UPGRADES, TIER_INDEX, TIERS } from "./styles";

export interface NewCoachOpts {
  id: string;
  season: number;
  isUser?: boolean;
  /** The user's picks; AI coaches draw these. */
  style?: CoachStyle;
  aggressiveness?: Aggressiveness;
  age?: number;
  /** AI style by the hiring team's situation (section 2); null for a coach made for the pool. */
  situation?: "CONTENDING" | "REBUILDING" | null;
}

/** A blank coach at level 1, Bronze, with no CSP. */
export function blankCoach(id: string, name: string, style: CoachStyle, age: number, aggressiveness: Aggressiveness, isUser: boolean, season: number): Coach {
  return {
    id, name, isUser, age, style, styleTier: "BRONZE", level: 1, xp: 0, cspAvailable: 0, cspSpent: 0, ranks: {}, borrowed: [],
    aggressiveness, teamId: null, seasonsWithTeam: 0, patience: PATIENCE.START, ownerGoal: null, superBowlShield: 0, missStreak: 0,
    retired: false, cspBySeason: {}, tierSeasons: { BRONZE: season }, firings: [], awards: [], career: [],
  };
}

/**
 * AI style by situation (section 2; QUESTIONS spec 09 item 15): under 42 rolls Hot Shot 30% first;
 * otherwise rebuilding teams lean Godfather 35% / Eagle Eye 25%, contenders Tactician 35% / Negotiator
 * 25%, and the rest is split evenly over the other three styles. With no situation, all five evenly.
 */
export function aiStyle(age: number, situation: "CONTENDING" | "REBUILDING" | null, rng: Rng): CoachStyle {
  if (age < COACH_STYLE_ODDS.hotShotUnderAge && rng.next() < COACH_STYLE_ODDS.hotShotChance) return "HOT_SHOT";
  if (!situation) return rng.pick(STYLES);
  const lean: Partial<Record<CoachStyle, number>> = COACH_STYLE_ODDS[situation];
  const rest = STYLES.filter((s) => lean[s] === undefined);
  const restShare = (1 - Object.values(lean).reduce((a, b) => a + b, 0)) / rest.length;
  let roll = rng.next();
  for (const s of STYLES) {
    roll -= lean[s] ?? restShare;
    if (roll < 0) return s;
  }
  return STYLES.at(-1)!;
}

function aiAggressiveness(rng: Rng): Aggressiveness {
  const roll = rng.next();
  if (roll < COACH_AGGRESSIVENESS_ODDS.AGGRESSIVE) return "AGGRESSIVE";
  if (roll < COACH_AGGRESSIVENESS_ODDS.AGGRESSIVE + COACH_AGGRESSIVENESS_ODDS.NORMAL) return "NORMAL";
  return "CONSERVATIVE";
}

/** Starting level for a generated AI coach (Ian 2026-10-21): 1 + 1 a year over 35, capped at 15. */
export function startingLevel(age: number): number {
  const s = COACH_START_LEVEL;
  return Math.min(s.max, s.base + Math.max(0, age - s.perYearOver) * s.perYear);
}

/**
 * A new coach (section 2). The user's starts at level 1, Bronze. An AI coach gets a style for the
 * team's situation, a starting level by age with its CSP, and spends them with section 6's rules.
 */
export function newCoach(opts: NewCoachOpts, rng: Rng, spendCtx?: SpendContext): Coach {
  const age = opts.age ?? rng.int(COACH_AGE.min, COACH_AGE.max);
  const name = `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;
  const style = opts.style ?? aiStyle(age, opts.situation ?? null, rng);
  const aggressiveness = opts.aggressiveness ?? aiAggressiveness(rng);
  const coach = blankCoach(opts.id, name, style, age, aggressiveness, !!opts.isUser, opts.season);
  if (!opts.isUser) {
    const level = startingLevel(age);
    coach.level = level;
    if (level > 1) coach.cspAvailable = level - 1; // career CSP before this league, not counted as earned this season
    aiSpend(coach, opts.season, spendCtx ?? {});
  }
  coach.startLevel = coach.level;
  return coach;
}

/** AI coaches 65+ retire 20% of the time each PRE_OFFSEASON (40% at 70+, always at 75+); the user's never does. */
export function retires(coach: Coach, rng: Rng): boolean {
  if (coach.isUser || coach.age < COACH_RETIRE.AGE) return false;
  if (coach.age >= COACH_RETIRE.AGE_MAX) return true;
  return rng.next() < (coach.age >= COACH_RETIRE.AGE_HIGH ? COACH_RETIRE.CHANCE_HIGH : COACH_RETIRE.CHANCE);
}

// --- AI spending (section 6) ---------------------------------------------------------------------

export interface SpendContext {
  /** The group with the lowest average starter OVR, for "the mentor for its weakest unit". */
  weakUnit?: Unit;
  /** A position in the team's biggest need group, for "the scout / the Pull for its biggest need group". */
  needPosition?: Position;
}

function resolveItem(item: PriorityItem, ctx: SpendContext): SubUpgradeId | null {
  if (item === "UNIT_MENTOR") return MENTOR_OF[ctx.weakUnit ?? "SKILL"];
  if (item === "NEED_SCOUT") return SCOUT_POSITIONS.find((s) => s.positions.includes(ctx.needPosition ?? "QB"))!.id;
  if (item === "NEED_PULL") return PULL_OF[unitOf(ctx.needPosition ?? "QB") ?? "SKILL"];
  return item;
}

/** Own-tree sub-upgrades an AI coach can buy (Unleash aside). */
const buyable = (style: CoachStyle) => SUB_UPGRADES[style].filter((id) => !NOT_IN_V1.has(id));

/** CSP needed now to buy the next own tier: the cheapest rank steps that reach the gate, plus the tier; null if it can't be reached at this tier. */
export function cspToNextTier(coach: Coach): number | null {
  const next = TIERS[TIER_INDEX[coach.styleTier] + 1] as Exclude<Tier, "BRONZE"> | undefined;
  if (!next) return null;
  let missing = Math.max(0, TIER_GATE[next] - ownRankPoints(coach));
  const steps: number[] = [];
  for (const id of buyable(coach.style)) {
    const from = coach.ranks[id] ? TIER_INDEX[coach.ranks[id]!] + 1 : 0;
    for (let r = from; r <= TIER_INDEX[coach.styleTier]; r++) steps.push(RANK_COST[TIERS[r]!]);
  }
  steps.sort((a, b) => a - b);
  let total = TIER_COST[next];
  for (const c of steps) {
    if (missing <= 0) break;
    total += c;
    missing--;
  }
  return missing > 0 ? null : total;
}

/** The next rank to buy among the style's priority list: cheapest first, ties by priority (section 6 step 2). */
function nextRank(coach: Coach, style: CoachStyle, ctx: SpendContext): SubUpgradeId | null {
  const ids = [...new Set([...AI_PRIORITY[style].map((i) => resolveItem(i, ctx)).filter((i): i is SubUpgradeId => !!i), ...buyable(style)])];
  let best: { id: SubUpgradeId; cost: number } | null = null;
  for (const id of ids) {
    if (rankBlock(coach, id)) continue;
    const cost = nextRankCost(coach, id)!;
    if (!best || cost < best.cost) best = { id, cost };
  }
  return best?.id ?? null;
}

/** The next borrowing step by the style's preference: a new style, else raise one already borrowed. */
function borrowStep(coach: Coach): (() => void) | null {
  for (const style of AI_BORROWS[coach.style]) {
    if (!borrowBlock(coach, style)) return () => borrowStyle(coach, style);
  }
  for (const b of coach.borrowed) {
    if (!raiseBlock(coach, b.style)) return () => raiseBorrowed(coach, b.style);
  }
  return null;
}

/** Is there any borrowing step left at this tier, affordable or not? */
function borrowingLeft(coach: Coach): boolean {
  if (nextBorrowCost(coach) === null) return false;
  const limits = borrowLimits(coach);
  if (coach.borrowed.length < limits.styles && AI_BORROWS[coach.style].some((s) => !coach.borrowed.some((b) => b.style === s) && s !== coach.style)) return true;
  return coach.borrowed.some((b) => TIER_INDEX[b.tier] < limits.maxTier || (limits.oneGold && b.tier === "SILVER" && !coach.borrowed.some((x) => x.tier === "GOLD")));
}

/**
 * Spend every CSP it can (section 6; QUESTIONS spec 09 items 18, 46): the next tier when the gate is
 * met and it's affordable; borrow at Diamond (or at Gold when its own ranks can't reach Diamond; Hot
 * Shot whenever its next tier is out of reach this offseason) when the step is affordable; otherwise
 * ranks in its own priority list, cheapest first. At Diamond it saves for borrowing, then buys
 * borrowed-style ranks, then the rest of its own tree.
 */
export function aiSpend(coach: Coach, season: number, ctx: SpendContext): void {
  for (let guard = 0; guard < 200; guard++) {
    if (!tierBlock(coach)) {
      buyStyleTier(coach, season);
      continue;
    }
    const diamond = coach.styleTier === "DIAMOND";
    const reach = cspToNextTier(coach);
    const outOfReach = diamond || reach === null || reach > coach.cspAvailable;
    const borrow = borrowStep(coach);
    // Borrow at Diamond, or at Gold only when Diamond can't be reached with its own ranks at all;
    // Hot Shot borrows whenever its next tier is out of reach this offseason (QUESTIONS spec 09 item 46).
    const borrowNow = diamond || (coach.style === "HOT_SHOT" ? outOfReach : TIER_INDEX[coach.styleTier] >= 2 && reach === null);
    if (borrowNow && borrow) {
      borrow();
      continue;
    }
    if (diamond && borrowingLeft(coach)) return; // saving for the next borrowing step
    // Gate met but the tier isn't affordable yet: no rank moves it toward the gate, so it saves (section 6 step 2).
    const nextTier = TIERS[TIER_INDEX[coach.styleTier] + 1] as Exclude<Tier, "BRONZE"> | undefined;
    if (nextTier && ownRankPoints(coach) >= TIER_GATE[nextTier]) return;
    const own = nextRank(coach, coach.style, ctx);
    const borrowed = coach.borrowed.map((b) => nextRank(coach, b.style, ctx)).find((id) => !!id) ?? null;
    const pick = diamond ? (borrowed ?? own) : (own ?? borrowed);
    if (!pick) return;
    buyRank(coach, pick);
  }
}
