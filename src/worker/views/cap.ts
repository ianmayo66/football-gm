// Contracts & Cap (specs/11-ui.md section 5.16): cap bars for this year and the next 3, every
// contract with its actions, expiring players with "willing to re-sign %", and the 5-choice offer.
import { CAP_GROWTH, POST_JUNE1_DESIGNATIONS } from "../../config/config";
import { capTotal, teamCap, teamCharges, playerHits } from "../../core/contracts/cap";
import { apy, capHit, guaranteedSalaryFor, lastSeason, minimumSalary, totalValue } from "../../core/contracts/money";
import { tagSalary } from "../../core/contracts/tags";
import { isExpiring } from "../../core/contracts/transactions";
import { moneyContext } from "../../core/league/contractSteps";
import { selfManagedContracts } from "../../core/league/settings";
import { extensionTerms, offerValue } from "../../core/league/userContracts";
import type { Contract, Player } from "../../core/model/types";
import type { ViewContext } from "./context";
import { money } from "./format";
import { playerLink, seasonLink, teamLink, type Link } from "./links";

export interface CapYear {
  key: string;
  season: Link;
  cap: string;
  used: string;
  dead: string;
  space: string;
  /** Shares of the cap, 0-100, for the bar. */
  usedPct: number;
  deadPct: number;
  projected: boolean;
}

export interface CapRow {
  key: string;
  link: Link;
  pos: string;
  age: number;
  ovr: number;
  hit: string;
  hitValue: number;
  apy: string;
  apyValue: number;
  yearsLeft: number;
  guaranteedLeft: string;
  guaranteedValue: number;
  note: string;
  expiring: boolean;
  willing: number | null;
  canExtend: boolean;
  extendWhy: string | null;
  tag: string | null;
}

export interface CapView {
  team: Link;
  isUser: boolean;
  years: CapYear[];
  rows: CapRow[];
  expiring: CapRow[];
  june1Left: number;
  autoContracts: boolean;
  tagUsed: boolean;
  teams: { value: string; label: string }[];
}

export function capView(ctx: ViewContext, params: { team?: string } = {}): CapView {
  const l = ctx.league;
  const tid = params.team ?? l.userTeamId ?? l.teams[0]!.id;
  const team = ctx.team(tid);
  const isUser = tid === l.userTeamId;
  const mc = moneyContext(l);
  const s = l.season;
  const years: CapYear[] = [];
  for (let y = s; y <= s + 3; y++) {
    const known = l.money.baseCap[y] !== undefined;
    const cap = y === s ? teamCap(team, l.money, y) : (l.money.baseCap[y] ?? Math.round((l.money.baseCap[s] ?? 0) * (1 + CAP_GROWTH.mean) ** (y - s)));
    const dead = teamCharges(team, l.money, y);
    const used = y === s ? capTotal(team, l.players, l.money, mc.clock) - dead : playerHits(tid, l.players, y).reduce((a, h) => a + h.hit, 0);
    const pct = (x: number) => Math.max(0, Math.min(100, Math.round((100 * x) / cap)));
    years.push({ key: String(y), season: seasonLink(y), cap: money(cap), used: money(used), dead: money(dead), space: money(cap - used - dead), usedPct: pct(used), deadPct: pct(dead), projected: !known });
  }
  const rows = ctx.roster(tid).filter((p) => p.contract).map((p) => capRow(ctx, p, isUser)).sort((a, b) => b.hitValue - a.hitValue);
  return {
    team: teamLink(tid),
    isUser,
    years,
    rows: rows.filter((r) => !r.expiring),
    expiring: rows.filter((r) => r.expiring),
    june1Left: Math.max(0, POST_JUNE1_DESIGNATIONS - (team.june1Used[s] ?? 0)),
    autoContracts: selfManagedContracts(l) === null,
    tagUsed: team.tagSeason === s,
    teams: l.teams.map((t) => ({ value: t.id, label: `${t.city} ${t.nickname}` })).sort((a, b) => a.label.localeCompare(b.label)),
  };
}

function capRow(ctx: ViewContext, p: Player, isUser: boolean): CapRow {
  const l = ctx.league;
  const s = l.season;
  const c = p.contract!;
  const expiring = isExpiring(p, s);
  const hit = expiring ? 0 : capHit(c, s);
  const deals = [c, p.extension].filter((x): x is Contract => !!x);
  let guaranteed = 0;
  for (const d of deals) for (let y = s; y <= lastSeason(d); y++) guaranteed += guaranteedSalaryFor(d, y);
  const terms = isUser ? extensionTerms(l, p.id) : null;
  const team = ctx.team(p.teamId!);
  const tag = isUser && expiring && l.phase === "PRE_OFFSEASON" && team.tagSeason !== s ? money(tagSalary(p, l.money, s)) : null;
  const note = c.type === "FRANCHISE_TAG" ? "Tagged" : c.type === "ROOKIE" ? "Rookie deal" : p.extension ? `Extended through ${lastSeason(p.extension)}` : c.noTradeClause ? "No-trade clause" : "";
  return {
    key: p.id,
    link: playerLink(p),
    pos: p.position,
    age: p.age,
    ovr: p.ovr,
    hit: money(hit),
    hitValue: hit,
    apy: money(apy(p.extension ?? c)),
    apyValue: apy(p.extension ?? c),
    yearsLeft: Math.max(0, lastSeason(p.extension ?? c) - s + 1),
    guaranteedLeft: money(guaranteed),
    guaranteedValue: guaranteed,
    note,
    expiring,
    willing: p.willingness ?? null,
    canExtend: !!terms?.ask,
    extendWhy: terms?.blocked ?? null,
    tag,
  };
}

// --- The 5-choice offer (spec 05 section 2) -----------------------------------------------------

export interface OfferView {
  player: Link;
  pos: string;
  ovr: number;
  age: number;
  /** When the new deal starts, e.g. "2027". */
  starts: string;
  /** His ask, also the form's starting values. */
  form: Contract | null;
  askLine: string | null;
  blocked: string | null;
  minimum: number;
  /** The offer being drafted, judged against his ask. */
  verdict: { signs: boolean; text: string; capHits: string[]; total: string } | null;
}

export function offerView(ctx: ViewContext, params: { id: string; offer?: Contract }): OfferView {
  const l = ctx.league;
  const p = ctx.player(params.id);
  if (!p) throw new Error("No such player");
  const terms = extensionTerms(l, p.id);
  const ask = terms.ask;
  const askLine = ask ? `${ask.years} yr · ${money(apy(ask))} / yr · ${money(ask.guaranteed)} guaranteed (${money(ask.signingBonus)} bonus)` : null;
  let verdict: OfferView["verdict"] = null;
  const o = params.offer;
  if (o && ask) {
    const signs = offerValue(o, ask) >= apy(ask);
    const pct = Math.round((100 * offerValue(o, ask)) / apy(ask));
    verdict = {
      signs,
      text: signs ? "He'll sign this." : `${pct}% of what he wants. Raise the salary or guarantee, or match his ${ask.years} years.`,
      capHits: Array.from({ length: o.years }, (_, i) => `${o.startSeason + i} ${money(capHit(o, o.startSeason + i))}`),
      total: money(totalValue(o)),
    };
  }
  return {
    player: playerLink(p),
    pos: p.position,
    ovr: p.ovr,
    age: p.age,
    starts: String(terms.startSeason),
    form: ask,
    askLine,
    blocked: terms.blocked,
    minimum: minimumSalary(l.money, p.creditedSeasons, terms.startSeason),
    verdict,
  };
}
