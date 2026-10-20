// Franchise tags and RFA tenders: specs/05-contracts-and-cap.md sections 4 and 5.
import {
  RFA_TENDER_RAISE, RFA_TENDERS_2026, TAG_FIRST_RAISE, TAG_REPEAT, TAG_SEED_2026, TAG_TOP_N,
} from "../../config/config";
import type { Contract, Player } from "../model/types";
import { capHit, grown, salaryFor } from "./money";
import { tagGroupOf } from "./positions";
import { TAG_GROUPS, type LeagueMoney, type TagGroup, type TenderLevel } from "./types";

/** Every rostered player's cap hit for a league year, by tag group, highest first. */
export function salaryRanks(players: readonly Player[], season: number): Record<TagGroup, number[]> {
  const ranks = Object.fromEntries(TAG_GROUPS.map((g) => [g, [] as number[]])) as Record<TagGroup, number[]>;
  for (const p of players) {
    if (!p.teamId || p.retired || !p.contract) continue;
    const hit = capHit(p.contract, season);
    if (hit > 0) ranks[tagGroupOf(p.position)].push(hit);
  }
  for (const g of TAG_GROUPS) ranks[g].sort((a, b) => b - a);
  return ranks;
}

/** Average of ranks `from` to `to` (1 = highest) of a sorted list; whatever exists if it's short. */
export function averageOfRanks(sorted: readonly number[], from: number, to: number): number {
  const slice = sorted.slice(from - 1, to);
  const use = slice.length ? slice : sorted;
  return use.length ? Math.round(use.reduce((a, b) => a + b, 0) / use.length) : 0;
}

/**
 * Position tag amounts (section 5): the average of the 5 highest cap hits at each group in the
 * league year just ended (QUESTIONS spec 05 item 9). The seed values cover the first league year.
 */
export function tagAmounts(ranks: Record<TagGroup, number[]> | null): Record<TagGroup, number> {
  if (!ranks) return { ...TAG_SEED_2026 };
  return Object.fromEntries(TAG_GROUPS.map((g) => [g, averageOfRanks(ranks[g], 1, TAG_TOP_N) || TAG_SEED_2026[g]])) as Record<TagGroup, number>;
}

/**
 * Tag salary (section 5): max(position amount, 120% of last year's cap hit); a 2nd consecutive
 * tag uses 120% of the previous tag salary, a 3rd (and later, item 10) 144%.
 */
export function tagSalary(player: Pick<Player, "tags" | "position" | "contract">, money: Pick<LeagueMoney, "tagAmounts">, season: number): number {
  const amount = money.tagAmounts[tagGroupOf(player.position)];
  let streak = 0;
  for (let s = season - 1; player.tags.some((t) => t.season === s); s--) streak++;
  if (streak === 0) {
    const last = player.contract ? capHit(player.contract, season - 1) : 0;
    return Math.max(amount, Math.round(last * TAG_FIRST_RAISE));
  }
  const previous = player.tags.find((t) => t.season === season - 1)!.salary;
  const raise = TAG_REPEAT[Math.min(streak, TAG_REPEAT.length) - 1]!;
  return Math.max(amount, Math.round(previous * raise));
}

/** The tag itself: one year, fully guaranteed, all salary (section 5). */
export function tagContract(salary: number, season: number): Contract {
  return { startSeason: season, years: 1, salaryPerYear: salary, signingBonus: 0, guaranteed: salary, noTradeClause: false, type: "FRANCHISE_TAG" };
}

/**
 * RFA tender salary (section 4): the level's amount (grown with the cap), or 110% of last year's
 * salary if higher (item 18: his salary, not his cap hit). Right of first refusal is flat.
 */
export function tenderSalary(level: TenderLevel, lastContract: Contract | null, money: Pick<LeagueMoney, "baseCap">, season: number): number {
  const base = grown(money, RFA_TENDERS_2026[level], season);
  if (level === "ROFR") return base;
  const last = lastContract ? salaryFor(lastContract, season - 1) : 0;
  return Math.max(base, Math.round(last * RFA_TENDER_RAISE));
}

/** One-year tender contract (section 4). */
export function tenderContract(salary: number, season: number): Contract {
  return { startSeason: season, years: 1, salaryPerYear: salary, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "RFA_TENDER" };
}

/** The pick a team gets for losing a tendered RFA to an offer sheet it doesn't match (section 4), or null. */
export function tenderCompensationRound(level: TenderLevel, player: Pick<Player, "draft">): number | null {
  if (level === "FIRST") return 1;
  if (level === "SECOND") return 2;
  if (level === "ORIGINAL") return player.draft?.round ?? null;
  return null;
}

/**
 * AI offer sheet decision (section 4; stand-in until trade value exists, QUESTIONS spec 05 item 6):
 * match when his market value is at least the offer's APY. Matching gives him the exact offer.
 */
export function aiMatchesOfferSheet(marketApy: number, offerApy: number): boolean {
  return marketApy >= offerApy;
}
