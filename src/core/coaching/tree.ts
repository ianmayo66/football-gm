// Coach XP, levels, CSP, and buying tiers, ranks and borrowed styles: specs/09-coaching-mood-owner.md
// sections 3 and 4. Coaches are updated in place; each buy returns why it was refused, or null.
import { BORROW_COSTS, COACH_LEVEL_XP, HOTSHOT_BORROW_COSTS, RANK_COST, TIER_COST, TIER_GATE } from "../../config/config";
import type { Coach, CoachStyle, SubUpgradeId, Tier } from "../model/types";
import { NOT_IN_V1, STYLE_OF, SUB_UPGRADES, TIER_INDEX, TIERS } from "./styles";

export type BuyResult = string | null;

// --- XP, levels and CSP (section 3) -------------------------------------------------------------

/** Add coach XP: every COACH_LEVEL_XP is a level and a CSP. Returns the levels gained. */
export function addCoachXp(coach: Coach, xp: number, season: number): number {
  if (xp <= 0) return 0;
  coach.xp += Math.round(xp);
  let levels = 0;
  while (coach.xp >= COACH_LEVEL_XP) {
    coach.xp -= COACH_LEVEL_XP;
    coach.level++;
    levels++;
  }
  if (levels) addCsp(coach, levels, season);
  return levels;
}

/** CSP from levels or Résumé Builder, counted for the season it was earned in. */
export function addCsp(coach: Coach, csp: number, season: number): void {
  coach.cspAvailable += csp;
  coach.cspBySeason[season] = (coach.cspBySeason[season] ?? 0) + csp;
}

// --- Ranks and gates (section 4) ----------------------------------------------------------------

/** A sub-upgrade's current rank as 0-3 (Bronze-Diamond), or -1 if unbought. */
export function rankIndex(coach: Pick<Coach, "ranks">, id: SubUpgradeId): number {
  const r = coach.ranks[id];
  return r ? TIER_INDEX[r] : -1;
}

/** Ranks owned in the coach's own tree: Bronze 1, Silver 2, Gold 3, Diamond 4 (gates count these). */
export function ownRankPoints(coach: Pick<Coach, "ranks" | "style">): number {
  return SUB_UPGRADES[coach.style].reduce((sum, id) => sum + rankIndex(coach, id) + 1, 0);
}

/** The highest tier a style is held at: own style tier, a borrowed tier, or null. */
export function styleTierOf(coach: Pick<Coach, "style" | "styleTier" | "borrowed">, style: CoachStyle): Tier | null {
  if (style === coach.style) return coach.styleTier;
  return coach.borrowed.find((b) => b.style === style)?.tier ?? null;
}

/** CSP for the next rank of a sub-upgrade (1, 2, 3, 4), or null at Diamond. */
export function nextRankCost(coach: Pick<Coach, "ranks">, id: SubUpgradeId): number | null {
  const next = TIERS[rankIndex(coach, id) + 1];
  return next ? RANK_COST[next] : null;
}

/** Why the next rank of this sub-upgrade can't be bought, or null. */
export function rankBlock(coach: Coach, id: SubUpgradeId): BuyResult {
  if (NOT_IN_V1.has(id)) return "Coming soon";
  const cap = styleTierOf(coach, STYLE_OF[id]);
  if (!cap) return "that style isn't yours or borrowed";
  const next = rankIndex(coach, id) + 1;
  if (next > 3) return "already Diamond";
  if (next > TIER_INDEX[cap]) return `can't rank above your ${cap.toLowerCase()} tier`;
  if (coach.cspAvailable < RANK_COST[TIERS[next]!]) return "not enough CSP";
  return null;
}

export function buyRank(coach: Coach, id: SubUpgradeId): BuyResult {
  const block = rankBlock(coach, id);
  if (block) return block;
  const next = TIERS[rankIndex(coach, id) + 1]!;
  spend(coach, RANK_COST[next]);
  coach.ranks[id] = next;
  return null;
}

/** Why the coach's next own style tier can't be bought, or null. */
export function tierBlock(coach: Coach): BuyResult {
  const next = TIERS[TIER_INDEX[coach.styleTier] + 1] as Exclude<Tier, "BRONZE"> | undefined;
  if (!next) return "already Diamond";
  if (ownRankPoints(coach) < TIER_GATE[next]) return `needs ${TIER_GATE[next]} ranks in your own tree`;
  if (coach.cspAvailable < TIER_COST[next]) return "not enough CSP";
  return null;
}

export function buyStyleTier(coach: Coach, season: number): BuyResult {
  const block = tierBlock(coach);
  if (block) return block;
  const next = TIERS[TIER_INDEX[coach.styleTier] + 1] as Exclude<Tier, "BRONZE">;
  spend(coach, TIER_COST[next]);
  coach.styleTier = next;
  coach.tierSeasons[next] ??= season;
  (coach.cspAtTier ??= {})[next] ??= coach.cspSpent;
  return null;
}

function spend(coach: Coach, csp: number): void {
  coach.cspAvailable -= csp;
  coach.cspSpent += csp;
}

// --- Borrowing (sections 4 and 5e) --------------------------------------------------------------

/** How many styles he may borrow and how high (Gold: 1 at Bronze; Diamond: 2 to Silver; Hot Shot earlier). */
export function borrowLimits(coach: Pick<Coach, "style" | "styleTier">): { styles: number; maxTier: number; oneGold: boolean } {
  const t = TIER_INDEX[coach.styleTier];
  if (coach.style === "HOT_SHOT") return [{ styles: 1, maxTier: 0, oneGold: false }, { styles: 2, maxTier: 0, oneGold: false }, { styles: 2, maxTier: 1, oneGold: false }, { styles: 2, maxTier: 1, oneGold: true }][t]!;
  return [{ styles: 0, maxTier: -1, oneGold: false }, { styles: 0, maxTier: -1, oneGold: false }, { styles: 1, maxTier: 0, oneGold: false }, { styles: 2, maxTier: 1, oneGold: false }][t]!;
}

/** The next borrowing step's cost (each step costs more than the last), or null when none is left. */
export function nextBorrowCost(coach: Pick<Coach, "style" | "borrowed">): number | null {
  const steps = coach.borrowed.reduce((sum, b) => sum + TIER_INDEX[b.tier] + 1, 0);
  const costs = coach.style === "HOT_SHOT" ? HOTSHOT_BORROW_COSTS : BORROW_COSTS;
  return costs[steps] ?? null;
}

export function borrowBlock(coach: Coach, style: CoachStyle): BuyResult {
  if (style === coach.style) return "that's your own style";
  if (coach.borrowed.some((b) => b.style === style)) return "already borrowed";
  if (coach.borrowed.length >= borrowLimits(coach).styles) return "no borrowing slot at your tier";
  const cost = nextBorrowCost(coach);
  if (cost === null || coach.cspAvailable < cost) return "not enough CSP";
  return null;
}

export function borrowStyle(coach: Coach, style: CoachStyle): BuyResult {
  const block = borrowBlock(coach, style);
  if (block) return block;
  spend(coach, nextBorrowCost(coach)!);
  coach.borrowed.push({ style, tier: "BRONZE" });
  return null;
}

export function raiseBlock(coach: Coach, style: CoachStyle): BuyResult {
  const b = coach.borrowed.find((x) => x.style === style);
  if (!b) return "not borrowed";
  const next = TIER_INDEX[b.tier] + 1;
  const limits = borrowLimits(coach);
  const goldAllowed = limits.oneGold && next === 2 && !coach.borrowed.some((x) => x !== b && x.tier === "GOLD");
  if (next > limits.maxTier && !goldAllowed) return "can't raise it higher at your tier";
  const cost = nextBorrowCost(coach);
  if (cost === null || coach.cspAvailable < cost) return "not enough CSP";
  return null;
}

export function raiseBorrowed(coach: Coach, style: CoachStyle): BuyResult {
  const block = raiseBlock(coach, style);
  if (block) return block;
  spend(coach, nextBorrowCost(coach)!);
  const b = coach.borrowed.find((x) => x.style === style)!;
  b.tier = TIERS[TIER_INDEX[b.tier] + 1]!;
  return null;
}

// --- Hot Shot respec (5e) -----------------------------------------------------------------------

/** CSP spent on sub-upgrade ranks (own and borrowed). */
export function rankSpend(coach: Pick<Coach, "ranks">): number {
  let total = 0;
  for (const tier of Object.values(coach.ranks)) {
    if (!tier) continue;
    for (let i = 0; i <= TIER_INDEX[tier]; i++) total += RANK_COST[TIERS[i]!];
  }
  return total;
}

/**
 * Hot Shot Gold+: once per PRE_OFFSEASON, every CSP spent on ranks comes back to spend again.
 * Tiers and borrowed styles are kept (gates are only checked when buying a tier).
 */
export function respec(coach: Coach, season: number): BuyResult {
  if (coach.style !== "HOT_SHOT" || TIER_INDEX[coach.styleTier] < 2) return "respec needs Hot Shot Gold";
  if (coach.lastRespecSeason === season) return "already used this offseason";
  const refund = rankSpend(coach);
  coach.cspAvailable += refund;
  coach.cspSpent -= refund;
  coach.ranks = {};
  coach.lastRespecSeason = season;
  return null;
}

// --- Upgrade available (playtest 4: "coach upgrades should notify you") ---------------------------

/** Something the coach can buy right now with his unspent CSP: a rank, his next tier, or a borrow. */
export function canSpendCsp(coach: Coach): boolean {
  if (coach.cspAvailable <= 0) return false;
  if (!tierBlock(coach)) return true;
  for (const style of Object.keys(SUB_UPGRADES) as CoachStyle[]) {
    if (SUB_UPGRADES[style].some((id) => !rankBlock(coach, id))) return true;
    if (!borrowBlock(coach, style) || !raiseBlock(coach, style)) return true;
  }
  return false;
}
