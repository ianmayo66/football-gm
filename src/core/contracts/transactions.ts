// Contract moves and their cap checks: specs/05-contracts-and-cap.md sections 4-8, 10 and 11.
import { EXTENSION_MAX_YEARS_LEFT, POST_JUNE1_DESIGNATIONS, TRADE_DEADLINE_AFTER_WEEK, UFA_ACCRUED } from "../../config/config";
import type { Contract, Player, Team } from "../model/types";
import { fitsUnderCap, addCash } from "./cap";
import { assumedContract, departureCharges } from "./deadMoney";
import { contractProblems, covers, lastSeason, minimumSalary, prorationFor, teamCapHit } from "./money";
import { inRookieWindow } from "./rookie";
import { faStatus } from "./status";
import { tagContract, tagSalary, tenderCompensationRound, tenderContract, tenderSalary } from "./tags";
import type { CapClock, LeagueMoney, TenderLevel } from "./types";
import { logTransaction, terms } from "../history/transactions";
import type { TransactionLog } from "../history/types";

/** Everything a contract move reads or changes. */
export interface MoneyContext {
  players: Player[];
  teams: Team[];
  money: LeagueMoney;
  clock: CapClock;
  /** The league's transaction log (spec 10 section 2); left out by unit tests that build contexts by hand. */
  log?: TransactionLog;
}

/** Why a move was refused, or null if it went through. */
export type MoveResult = string | null;

export function teamOf(ctx: MoneyContext, id: string): Team {
  const team = ctx.teams.find((t) => t.id === id);
  if (!team) throw new Error(`No team ${id}`);
  return team;
}

/** The hit a new contract adds this league year (one starting later adds nothing now). */
function hitNow(c: Contract, clock: CapClock): number {
  if (!covers(c, clock.season)) return 0;
  const joined = clock.inSeason && clock.weeksPaid > 0 && c.startSeason === clock.season ? { ...c, joined: { season: clock.season, week: clock.weeksPaid } } : c;
  return teamCapHit(joined, clock.season);
}

/** The first league year a player sits unsigned after leaving a team now (spec 04 section 6). */
function unsignedFrom(clock: CapClock): number {
  return clock.weeksPaid === 0 && !clock.inSeason ? clock.season : clock.season + 1;
}

/**
 * Sign a free agent (or re-sign one of the team's own whose deal has run out). Checks the terms,
 * his minimum (when signed only: QUESTIONS spec 05 item 1) and the hard cap (section 10).
 * `minimum` overrides his minimum (the practice squad pays everyone the rookie minimum: spec 07 section 11a).
 */
export function signPlayer(ctx: MoneyContext, player: Player, team: Team, contract: Contract, opts: { minimum?: number } = {}): MoveResult {
  const problems = contractProblems(contract, opts.minimum ?? minimumSalary(ctx.money, player.creditedSeasons, contract.startSeason));
  if (contract.type === "FRANCHISE_TAG" || contract.type === "RFA_TENDER") problems.length = 0;
  if (problems.length) return problems.join("; ");
  const removeIds = player.teamId === team.id ? new Set([player.id]) : undefined;
  if (!fitsUnderCap(team, ctx.players, ctx.money, ctx.clock, { add: [hitNow(contract, ctx.clock)], removeIds })) return "over the cap";
  if (ctx.clock.inSeason && ctx.clock.weeksPaid > 0 && contract.startSeason === ctx.clock.season) contract = { ...contract, joined: { season: ctx.clock.season, week: ctx.clock.weeksPaid } };
  const kind = contract.type === "FRANCHISE_TAG" ? "TAG" : contract.type === "RFA_TENDER" ? "TENDER_SIGNED" : player.teamId === team.id ? "RESIGN" : "SIGN";
  logTransaction(ctx.log, ctx.clock, { kind, playerId: player.id, teamId: team.id, fromTeamId: player.teamId, contract: terms(contract) });
  if (player.teamId !== team.id) player.seasonsWithTeam = 0;
  player.contract = contract;
  player.extension = null;
  player.teamId = team.id;
  player.freeAgentSince = null;
  addCash(team, ctx.clock.season, contract.signingBonus);
  return null;
}

/** True after the trade deadline (section 8: anyone cut then goes on waivers). */
function afterDeadline(clock: CapClock): boolean {
  return clock.inSeason && clock.weeksPaid >= TRADE_DEADLINE_AFTER_WEEK;
}

/**
 * Cut a player (sections 7, 8). His team keeps dead money by the June 1 flag, or by a post-June 1
 * designation (2 per team per league year, flag off only). Players with under 4 accrued seasons,
 * or anyone cut after the deadline, go on waivers; the rest become free agents.
 */
export function cutPlayer(ctx: MoneyContext, player: Player, opts: { postJune1?: boolean } = {}): MoveResult {
  const team = teamOf(ctx, player.teamId ?? "");
  const s = ctx.clock.season;
  const designate = !!opts.postJune1 && !ctx.clock.postJune1;
  if (designate && (team.june1Used[s] ?? 0) >= POST_JUNE1_DESIGNATIONS) return "no post-June 1 designations left";
  const contracts = [player.contract, player.extension].filter((c): c is Contract => !!c && lastSeason(c) >= s);
  team.ledger.push(...departureCharges(player.id, contracts, ctx.clock, designate ? "POST_JUNE1" : "CUT"));
  if (designate) team.june1Used[s] = (team.june1Used[s] ?? 0) + 1;
  const live = player.contract && lastSeason(player.contract) >= s ? player.contract : null;
  if (live && (player.accruedSeasons < UFA_ACCRUED || afterDeadline(ctx.clock))) {
    ctx.money.waivers.push({ playerId: player.id, fromTeamId: team.id, contract: live });
  }
  logTransaction(ctx.log, ctx.clock, { kind: "CUT", playerId: player.id, teamId: team.id });
  player.teamId = null;
  player.contract = null;
  player.extension = null;
  player.freeAgentSince = unsignedFrom(ctx.clock);
  return null;
}

/**
 * The money side of a trade (section 7): the receiving team takes on his remaining salary and
 * unpaid guarantees and must fit them under its cap; the sending team keeps the bonus proration.
 */
export function tradePlayer(ctx: MoneyContext, player: Player, to: Team): MoveResult {
  const from = teamOf(ctx, player.teamId ?? "");
  if (!player.contract) return "no contract";
  const s = ctx.clock.season;
  const contracts = [player.contract, player.extension].filter((c): c is Contract => !!c);
  const assumed = contracts.map((c) => assumedContract(c, ctx.clock));
  const add = assumed.map((c) => (covers(c, s) ? teamCapHit(c, s) : 0));
  if (!fitsUnderCap(to, ctx.players, ctx.money, ctx.clock, { add })) return "over the cap";
  from.ledger.push(...departureCharges(player.id, contracts, ctx.clock, "TRADE"));
  logTransaction(ctx.log, ctx.clock, { kind: "TRADE", playerId: player.id, teamId: to.id, fromTeamId: from.id });
  player.contract = assumed[0]!;
  player.extension = assumed[1] ?? null;
  player.teamId = to.id;
  player.seasonsWithTeam = 0;
  return null;
}

/**
 * A waiver claim (section 8): the new team takes over his remaining salary and guarantees; the old
 * team keeps the bonus proration but no longer owes the guaranteed salary.
 */
export function claimPlayer(ctx: MoneyContext, player: Player, team: Team): MoveResult {
  const i = ctx.money.waivers.findIndex((w) => w.playerId === player.id);
  if (i < 0) return "not on waivers";
  const entry = ctx.money.waivers[i]!;
  const contract = assumedContract(entry.contract, ctx.clock);
  if (!fitsUnderCap(team, ctx.players, ctx.money, ctx.clock, { add: [hitNow(contract, ctx.clock)] })) return "over the cap";
  const from = teamOf(ctx, entry.fromTeamId);
  from.ledger = from.ledger.filter((c) => !(c.playerId === player.id && c.kind === "GUARANTEE" && c.season >= ctx.clock.season));
  ctx.money.waivers.splice(i, 1);
  logTransaction(ctx.log, ctx.clock, { kind: "CLAIM", playerId: player.id, teamId: team.id, fromTeamId: entry.fromTeamId, contract: terms(contract) });
  player.contract = contract;
  player.teamId = team.id;
  player.freeAgentSince = null;
  player.seasonsWithTeam = 0;
  return null;
}

/** Whether a player can be extended or re-signed now (section 11, as widened by Ian 2026-10-19). */
export function extensionBlock(player: Player, clock: CapClock): MoveResult {
  if (!player.contract || !player.teamId) return "not under contract";
  if (clock.phase === "FA_FRENZY") return "no extensions during the Frenzy";
  if (inRookieWindow(player, clock.season)) return "rookie deal can't be renegotiated yet";
  const lateInYear = clock.phase === "PRESEASON" || clock.inSeason;
  if (player.contract.type === "FRANCHISE_TAG" && player.contract.startSeason === clock.season && lateInYear) return "a tagged player can't be extended after Training Camp";
  if (player.extension) return "already extended";
  const left = yearsLeft(player.contract, clock.season);
  if (left > EXTENSION_MAX_YEARS_LEFT) return `he has ${left} years left on his deal; extensions open in its last ${EXTENSION_MAX_YEARS_LEFT}`;
  return null;
}

/** League years left on a deal, this one included (1 = his final year). */
export function yearsLeft(contract: Contract, season: number): number {
  return Math.max(0, lastSeason(contract) - season + 1);
}

/**
 * Re-sign or extend (section 11). A deal that ran out last league year is replaced at once (in
 * PRE_OFFSEASON). Otherwise the new deal starts the league year after this one: this season stays
 * on the old terms, the old deal's later bonus proration stays on the books on its schedule.
 */
export function extendPlayer(ctx: MoneyContext, player: Player, contract: Contract): MoveResult {
  const blocked = extensionBlock(player, ctx.clock);
  if (blocked) return blocked;
  if (!willTalk(player, ctx.clock.season)) return "he won't negotiate this league year";
  const team = teamOf(ctx, player.teamId!);
  const s = ctx.clock.season;
  const old = player.contract!;
  if (lastSeason(old) < s) {
    if (contract.startSeason !== s) return "a re-signing starts this league year";
    return signPlayer(ctx, player, team, contract);
  }
  if (contract.startSeason !== s + 1) return "an extension starts next league year";
  const problems = contractProblems(contract, minimumSalary(ctx.money, player.creditedSeasons, contract.startSeason));
  if (problems.length) return problems.join("; ");
  for (let y = s + 1; y <= lastSeason(old); y++) {
    const amount = prorationFor(old, y);
    if (amount > 0) team.ledger.push({ playerId: player.id, season: y, amount, kind: "PRORATION" });
  }
  old.endSeason = s;
  logTransaction(ctx.log, ctx.clock, { kind: "EXTEND", playerId: player.id, teamId: team.id, contract: terms(contract) });
  player.extension = contract;
  addCash(team, s, contract.signingBonus);
  return null;
}

/**
 * Spec 09 section 7e: the stored "will he talk" roll for his team and contract window. Only
 * negotiated re-signings and extensions are blocked; tags, tenders and options still work (item 26).
 */
export function willTalk(player: Player, season: number): boolean {
  const roll = player.resignRoll;
  if (!roll || !player.contract || roll.teamId !== player.teamId) return true;
  return roll.leagueYear !== Math.min(season, lastSeason(player.contract)) || roll.willing;
}

/** On entering PRE_OFFSEASON: an extension starting this league year becomes the contract. */
export function startExtensions(players: readonly Player[], season: number): void {
  for (const p of players) {
    if (p.extension && p.extension.startSeason <= season) {
      p.contract = p.extension;
      p.extension = null;
    }
  }
}

/** True when his deal ran out at the end of last league year (he's waiting to expire at the Frenzy). */
export function isExpiring(p: Player, season: number): boolean {
  return !!p.teamId && !p.retired && !!p.contract && lastSeason(p.contract) < season;
}

/** The franchise tag (section 5): one per team per league year, on an expiring player, accepted at once. */
export function applyTag(ctx: MoneyContext, player: Player): MoveResult {
  const team = teamOf(ctx, player.teamId ?? "");
  const s = ctx.clock.season;
  if (ctx.clock.phase !== "PRE_OFFSEASON") return "tags are applied in the Pre-Offseason";
  if (team.tagSeason === s) return "tag already used";
  if (!isExpiring(player, s)) return "only an expiring player can be tagged";
  const salary = tagSalary(player, ctx.money, s);
  const result = signPlayer(ctx, player, team, tagContract(salary, s));
  if (result) return result;
  player.tags.push({ season: s, salary });
  team.tagSeason = s;
  return null;
}

/** An RFA tender (section 4): made in PRE_OFFSEASON, counting against the cap at once until he signs it. */
export function makeTender(ctx: MoneyContext, player: Player, level: TenderLevel): MoveResult {
  const team = teamOf(ctx, player.teamId ?? "");
  const s = ctx.clock.season;
  if (ctx.clock.phase !== "PRE_OFFSEASON") return "tenders are made in the Pre-Offseason";
  if (!isExpiring(player, s) || faStatus(player) !== "RFA") return "only an expiring RFA can be tendered";
  if (ctx.money.tenders.some((t) => t.playerId === player.id)) return "already tendered";
  const salary = tenderSalary(level, player.contract, ctx.money, s);
  if (!fitsUnderCap(team, ctx.players, ctx.money, ctx.clock, { charges: salary })) return "over the cap";
  ctx.money.tenders.push({ playerId: player.id, teamId: team.id, season: s, level, salary });
  logTransaction(ctx.log, ctx.clock, { kind: "TENDER", playerId: player.id, teamId: team.id, contract: { years: 1, salaryPerYear: salary } });
  return null;
}

/** He signs his tender (no offer sheet came, or his team matched one at the tender's terms). */
export function signTender(ctx: MoneyContext, player: Player): void {
  const i = ctx.money.tenders.findIndex((t) => t.playerId === player.id);
  if (i < 0) return;
  const t = ctx.money.tenders.splice(i, 1)[0]!;
  const c = tenderContract(t.salary, t.season);
  logTransaction(ctx.log, ctx.clock, { kind: "TENDER_SIGNED", playerId: player.id, teamId: t.teamId, contract: terms(c) });
  player.contract = c;
  player.teamId = t.teamId;
  player.freeAgentSince = null;
}

/** An ERFA offer (section 4): 1 year at his minimum; he must accept. */
export function erfaOffer(ctx: MoneyContext, player: Player): MoveResult {
  const team = teamOf(ctx, player.teamId ?? "");
  const s = ctx.clock.season;
  if (!isExpiring(player, s) || faStatus(player) !== "ERFA") return "only an expiring ERFA";
  const salary = minimumSalary(ctx.money, player.creditedSeasons, s);
  return signPlayer(ctx, player, team, { startSeason: s, years: 1, salaryPerYear: salary, signingBonus: 0, guaranteed: 0, noTradeClause: false, type: "ERFA" });
}

/**
 * Who may negotiate with a player (sections 4, 5): a tagged player is locked to his team, and a
 * tendered RFA can only sign an offer sheet with another team.
 */
export function negotiationBlock(ctx: MoneyContext, player: Player, team: Team): MoveResult {
  const s = ctx.clock.season;
  if (player.teamId && player.teamId !== team.id && player.contract?.type === "FRANCHISE_TAG" && player.contract.startSeason === s) return "tagged players can't talk to other teams";
  if (player.teamId && player.teamId !== team.id) return "under contract with another team";
  return null;
}

/**
 * An offer sheet to a tendered RFA (section 4): the signing team must own the compensation pick;
 * his old team then matches (he gets the offer's exact contract with them) or takes the pick.
 */
export function offerSheet(ctx: MoneyContext, player: Player, to: Team, offer: Contract, oldTeamMatches: boolean, ownsPick: (team: Team, round: number) => boolean): MoveResult {
  const tender = ctx.money.tenders.find((t) => t.playerId === player.id);
  if (!tender) return "not a tendered RFA";
  const round = tenderCompensationRound(tender.level, player);
  if (round !== null && !ownsPick(to, round)) return "the signing team doesn't own the compensation pick";
  ctx.money.tenders.splice(ctx.money.tenders.indexOf(tender), 1);
  const from = teamOf(ctx, tender.teamId);
  const team = oldTeamMatches ? from : to;
  const before = { teamId: player.teamId, contract: player.contract };
  player.teamId = null;
  player.contract = null;
  const result = signPlayer(ctx, player, team, { ...offer });
  if (result) {
    ctx.money.tenders.push(tender);
    Object.assign(player, before);
  }
  return result;
}
