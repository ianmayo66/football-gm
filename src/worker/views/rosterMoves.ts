// Playtest 5 (Blake): the user's in-season roster moves. The Roster screen's Release tab (release several
// players at once, with the staff's suggested cuts), the injured reserve list, and the pop-ups that hold
// the sim: "sign a player" when one goes on IR, "cut to 53" when the roster is over.
import { ROSTER_MAX_OFFSEASON, ROSTER_MAX_SEASON } from "../../config/config";
import { apy, lastSeason } from "../../core/contracts/money";
import { departureCharges } from "../../core/contracts/deadMoney";
import { cutSaving } from "../../core/freeAgency";
import { faContext } from "../../core/league/faSteps";
import { capClock } from "../../core/league/contractSteps";
import { playerHits } from "../../core/contracts/cap";
import {
  cutDownDay, signingOptions, suggestedCuts, userActive, userInjuredReserve, userRosterGate, type RosterGate,
} from "../../core/league/userRoster";
import type { Contract, Player } from "../../core/model/types";
import type { Position } from "../../core/model/positions";
import { shownOvr } from "../../core/ratings/ovr";
import { starterIds } from "../../core/progression/weekly";
import type { ViewContext } from "./context";
import { money } from "./format";
import { playerLink, type Link } from "./links";
import { injuryText } from "./players";

const IN_SEASON = new Set(["REGULAR_SEASON", "PLAYOFFS"]);

export interface ReleaseRow {
  id: string;
  link: Link;
  pos: Position;
  age: number;
  ovr: number;
  apy: string;
  apyValue: number;
  /** Cap space his release frees this season, after dead money. */
  saves: string;
  savesValue: number;
  /** Dead money his release leaves this season. */
  dead: string;
  deadValue: number;
  /** His cap hit this league year, and what his release charges (dead money) this year: for the group total. */
  hitValue: number;
  chargeValue: number;
  starter: boolean;
  injury: string | null;
}

export interface IrRow {
  id: string;
  link: Link;
  pos: Position;
  ovr: number;
  injury: string;
  weeksOut: number;
}

export interface SignRow {
  id: string;
  link: Link;
  pos: Position;
  age: number;
  ovr: number;
  from: "PS" | "FA";
  deal: string;
  fillsIr: boolean;
}

export interface ReleaseView {
  rows: ReleaseRow[];
  /** Players counting against the limit now, and the limit (53 in season and on cut-down day, 90 before). */
  count: number;
  limit: number;
  /** The staff's picks to reach the limit, by the AI's cut rule (empty when at or under it). */
  suggested: string[];
  /** Post-June 1 designations only matter in the offseason. */
  june1Allowed: boolean;
  /** Text on what releasing costs right now (waivers, dead money). */
  note: string;
  /**
   * Every contracted player's hit this league year, and whether only the top 51 count (the offseason,
   * camp and preseason). A group's saving is the change in counted hits, not the sum of each cut's
   * saving (bug hunt 2: 36 minimum-salary camp cuts showed "saves $40.9M" and freed $5.8M).
   */
  capHits: { id: string; hit: number }[];
  top51: boolean;
}

export interface RosterGateView {
  key: string;
  kind: "ROSTER";
  gate: RosterGate["kind"];
  title: string;
  line: string;
  ir: IrRow[];
  /** SHORT: who he can add (practice squad first in each position, then free agents he can afford). */
  options: SignRow[];
  /** OVER: his players, with the staff's suggested cuts. */
  release: ReleaseView | null;
  need: number;
}

export function rosterLimit(ctx: ViewContext): number {
  const l = ctx.league;
  return IN_SEASON.has(l.phase) || cutDownDay(l) ? ROSTER_MAX_SEASON : ROSTER_MAX_OFFSEASON;
}

export function irRows(ctx: ViewContext): IrRow[] {
  return userInjuredReserve(ctx.league).map((p) => ({
    id: p.id, link: playerLink(p), pos: p.position, ovr: shownOvr(p.ovr), injury: injuryText(ctx, p) ?? "", weeksOut: p.injury?.weeksOut ?? 0,
  }));
}

export function releaseView(ctx: ViewContext): ReleaseView {
  const l = ctx.league;
  const uid = l.userTeamId!;
  const limit = rosterLimit(ctx);
  const inSeason = IN_SEASON.has(l.phase);
  const fc = faContext(l, { inSeason });
  const starters = starterIds(ctx.team(uid));
  const active = userActive(l);
  const s = l.season;
  const clock = capClock(l);
  const capHits = playerHits(uid, l.players, clock.season).map((h) => ({ id: h.player.id, hit: h.hit }));
  const hitOf = new Map(capHits.map((h) => [h.id, h.hit]));
  const row = (p: Player): ReleaseRow => {
    const saves = cutSaving(fc, p);
    const hitValue = hitOf.get(p.id) ?? 0;
    const hit = p.contract ? apy(p.contract) : 0;
    return {
      id: p.id, link: playerLink(p), pos: p.position, age: p.age, ovr: shownOvr(p.ovr),
      apy: p.contract ? money(apy(p.contract)) : "—", apyValue: hit,
      saves: money(saves), savesValue: saves, dead: money(deadNow(ctx, p, s)), deadValue: deadNow(ctx, p, s),
      hitValue, chargeValue: hitValue - saves,
      starter: starters.has(p.id), injury: injuryText(ctx, p),
    };
  };
  return {
    rows: active.map(row),
    count: active.length,
    limit,
    suggested: active.length > limit ? suggestedCuts(l, limit) : [],
    // Only before June 1 in the offseason (never in camp, the preseason or the season).
    capHits,
    top51: !clock.inSeason,
    june1Allowed: !inSeason && l.phase !== "PRESEASON" && l.phase !== "TRAINING_CAMP" && !l.postJune1,
    note: inSeason
      ? "Released players with fewer than 4 seasons go on waivers, where other teams can claim them. Guaranteed money stays on your cap as dead money."
      : "Guaranteed money stays on your cap as dead money. A post-June 1 release spreads it over two seasons.",
  };
}

/** This season's dead money from cutting him now (as the Player Card's release dialog counts it). */
function deadNow(ctx: ViewContext, p: Player, season: number): number {
  const contracts = [p.contract, p.extension].filter((c): c is Contract => !!c && lastSeason(c) >= season);
  return departureCharges(p.id, contracts, capClock(ctx.league), "CUT")
    .filter((c) => c.kind !== "EARNED" && c.kind !== "JUNE1_HOLD" && c.season === season)
    .reduce((a, c) => a + c.amount, 0);
}

export function signRows(ctx: ViewContext): SignRow[] {
  return signingOptions(ctx.league).map((o) => ({
    id: o.player.id, link: playerLink(o.player), pos: o.player.position, age: o.player.age, ovr: shownOvr(o.player.ovr), from: o.from,
    deal: o.from === "PS" ? `Promote · ${money(o.salary)}` : `1 yr · ${money(o.salary)}`, fillsIr: o.fillsIr,
  }));
}

/** The pop-up that holds the sim until the user's roster is legal (playtest 5). */
export function rosterGateView(ctx: ViewContext): RosterGateView | null {
  const l = ctx.league;
  const gate = userRosterGate(l);
  if (!gate) return null;
  const ir = irRows(ctx);
  if (gate.kind === "SHORT") {
    const need = gate.limit - gate.active;
    const hurt = ir.slice(0, 2).map((r) => r.link.label).join(ir.length > 2 ? ", " : " and ");
    return {
      key: `roster-short-${l.season}-${l.week}-${gate.active}`, kind: "ROSTER", gate: "SHORT", need, ir, release: null,
      title: ir.length ? `${hurt}${ir.length > 2 ? ` and ${ir.length - 2} more` : ""} on injured reserve` : `You have ${gate.active} players`,
      line: `Players on IR don't count against the 53, so you have ${gate.active} of ${gate.limit}. Sign ${need === 1 ? "a player" : `${need} players`} before the next game: promote from your practice squad or sign a free agent for the rest of the season.`,
      options: signRows(ctx),
    };
  }
  const need = gate.active - gate.limit;
  return {
    key: `roster-over-${l.season}-${l.phase}-${l.week}-${gate.active}`, kind: "ROSTER", gate: "OVER", need, ir, options: [],
    title: gate.cutDown ? `Cut-down day: release ${need} player${need === 1 ? "" : "s"}` : `You have ${gate.active} players: release ${need}`,
    line: gate.cutDown
      ? `Rosters must be at ${gate.limit} before Week 1. Your staff checked their ${need} suggested cuts below (never a starter). Change any you like, then release them.`
      : `A player back from injured reserve (or a trade) put you over ${gate.limit}. Release ${need === 1 ? "one player" : `${need} players`} before the next game. Your staff's suggestion is checked.`,
    release: releaseView(ctx),
  };
}
