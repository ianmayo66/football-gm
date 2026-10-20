// Rookie contracts and the fifth-year option: specs/05-contracts-and-cap.md section 6.
import { FIFTH_YEAR_OPTION, MIN_SALARY_2026, ROOKIE_BONUS_SHARE, ROOKIE_SCALE } from "../../config/config";
import type { Contract, Player } from "../model/types";
import type { Rng } from "../rng";
import { grown, minimumSalary } from "./money";
import { averageOfRanks } from "./tags";
import type { LeagueMoney, TagGroup } from "./types";

/** Geometric step between two values over `steps` steps. */
function geometric(first: number, last: number, steps: number, i: number): number {
  return first * Math.pow(last / first, i / steps);
}

/**
 * Total 4-year slot value in 2026 dollars for an overall pick (section 6). `lastPick` is the last
 * pick of the whole draft, comp picks included (item 17).
 */
export function slotValue2026(pick: number, lastPick: number): number {
  const s = ROOKIE_SCALE;
  if (pick <= 32) return Math.round(geometric(s.pick1, s.pick32, 31, pick - 1));
  if (pick <= 64) return Math.round(geometric(s.pick33, s.pick64, 31, pick - 33));
  if (pick <= 100) return Math.round(geometric(s.pick65, s.pick100, 35, pick - 65));
  const end = s.years * MIN_SALARY_2026[0]! + s.lastPickExtra;
  if (lastPick <= 100) return end;
  return Math.round(s.pick100 + ((end - s.pick100) * (pick - 100)) / (lastPick - 100));
}

function bonusShare(round: number): number {
  return round === 1 ? ROOKIE_BONUS_SHARE[1] : round === 2 ? ROOKIE_BONUS_SHARE[2] : round === 3 ? ROOKIE_BONUS_SHARE[3] : ROOKIE_BONUS_SHARE.late;
}

/**
 * A drafted rookie's contract (section 6): slot value grown with the cap, bonus share by round,
 * flat salary never below the minimum (item 17). Round 1 is fully guaranteed with a fifth-year
 * option; round 2 guarantees the bonus and 2 years' salary; later rounds the bonus only.
 */
export function rookieContract(pick: number, round: number, lastPick: number, season: number, money: Pick<LeagueMoney, "baseCap">): Contract {
  const years = ROOKIE_SCALE.years;
  const total = grown(money, slotValue2026(pick, lastPick), season);
  const signingBonus = Math.round(total * bonusShare(round));
  const salaryPerYear = Math.max(minimumSalary(money, 0, season), Math.round((total - signingBonus) / years));
  const guaranteed = round === 1 ? signingBonus + years * salaryPerYear : round === 2 ? signingBonus + 2 * salaryPerYear : signingBonus;
  return {
    startSeason: season, years, salaryPerYear, signingBonus, guaranteed, noTradeClause: false, type: "ROOKIE",
    ...(round === 1 ? { fifthYearOption: { eligible: true, exercised: false } } : {}),
  };
}

/** An undrafted rookie's deal (section 6): 3 years at the minimum with a $0-25K bonus. */
export function undraftedContract(season: number, money: Pick<LeagueMoney, "baseCap">, rng: Rng): Contract {
  const signingBonus = rng.int(0, ROOKIE_SCALE.undraftedBonusMax / 1000) * 1000;
  return {
    startSeason: season, years: ROOKIE_SCALE.undraftedYears, salaryPerYear: minimumSalary(money, 0, season),
    signingBonus, guaranteed: signingBonus, noTradeClause: false, type: "ROOKIE",
  };
}

/** No renegotiation or extension of a rookie deal until after his 3rd regular season (2nd if undrafted). */
export function inRookieWindow(player: Pick<Player, "contract" | "draft" | "entrySeason">, season: number): boolean {
  if (player.contract?.type !== "ROOKIE") return false;
  const seasons = player.draft ? ROOKIE_SCALE.noRenegotiateSeasons : ROOKIE_SCALE.noRenegotiateSeasonsUndrafted;
  return season < player.entrySeason + seasons;
}

export type OptionTier = "BASIC" | "PLAYTIME" | "ONE_PRO_BOWL" | "PRO_BOWLS";

/** Regular-season snap share by season: his snaps on his busier side ÷ his team's snaps on that side. */
export type SnapShare = (player: Player, season: number) => number;

/**
 * Fifth-year option tier (section 6) from his first 3 seasons: Pro Bowls first, then playtime
 * (75%+ in 2 of 3, or 75%+ average, or 50%+ in all 3). Pro Bowls come with spec 09.
 */
export function optionTier(player: Player, snapShare: SnapShare): OptionTier {
  const seasons = [0, 1, 2].map((i) => player.entrySeason + i);
  const proBowls = player.awards.filter((a) => a.type === "PRO_BOWL" && seasons.includes(a.season)).length;
  if (proBowls >= 2) return "PRO_BOWLS";
  if (proBowls === 1) return "ONE_PRO_BOWL";
  const shares = seasons.map((s) => snapShare(player, s));
  const o = FIFTH_YEAR_OPTION;
  const avg = shares.reduce((a, b) => a + b, 0) / shares.length;
  if (shares.filter((s) => s >= o.playtimeShare).length >= o.playtimeSeasons || avg >= o.playtimeShare || shares.every((s) => s >= o.playtimeEachShare)) return "PLAYTIME";
  return "BASIC";
}

/** Option salary for a tier, from last league year's cap hits at his tag group (item 9). */
export function optionSalary(tier: OptionTier, group: TagGroup, money: Pick<LeagueMoney, "salaryRanks" | "tagAmounts">): number {
  if (tier === "PRO_BOWLS") return money.tagAmounts[group];
  const ranks = money.salaryRanks?.[group] ?? [];
  const [from, to] = tier === "ONE_PRO_BOWL" ? FIFTH_YEAR_OPTION.oneProBowlRanks : tier === "PLAYTIME" ? FIFTH_YEAR_OPTION.playtimeRanks : FIFTH_YEAR_OPTION.basicRanks;
  return averageOfRanks(ranks, from, to) || money.tagAmounts[group];
}

/** Whether his option is up for decision this league year: after his 3rd season, still unexercised. */
export function optionDue(player: Player, season: number): boolean {
  const c = player.contract;
  return !!c?.fifthYearOption?.eligible && !c.fifthYearOption.exercised && c.type === "ROOKIE" && season === c.startSeason + 3;
}

/** Exercise the option: a 5th year at the option salary, fully guaranteed (item 2). */
export function exerciseOption(player: Player, salary: number): void {
  const c = player.contract!;
  c.fifthYearOption = { eligible: true, exercised: true, salary };
}
