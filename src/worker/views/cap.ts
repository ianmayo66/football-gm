// Contracts & Cap (specs/11-ui.md section 5.16): cap bars for this year and the next 3, every
// contract with its actions, expiring players with "willing to re-sign %", and the 5-choice offer.
import { agentInfo, type AgentInfo } from "./agentInfo";
import { situationFromPct, talkQuote, type TalkQuote } from "./quotes";
import { CAP_GROWTH, POST_JUNE1_DESIGNATIONS } from "../../config/config";
import { capTotal, teamCap, teamCharges, playerHits } from "../../core/contracts/cap";
import { departureCharges } from "../../core/contracts/deadMoney";
import { capClock } from "../../core/league/contractSteps";
import { apy, capHit, guaranteedSalaryFor, lastSeason, minimumSalary, prorationFor, salaryFor, totalValue } from "../../core/contracts/money";
import { tagSalary } from "../../core/contracts/tags";
import { isExpiring } from "../../core/contracts/transactions";
import { moneyContext } from "../../core/league/contractSteps";
import { selfManagedContracts } from "../../core/league/settings";
import { extensionTerms, guaranteeToSign, offerBreakdown, offerShare, salaryToSign, signsOffer } from "../../core/league/userContracts";
import type { Contract, Player } from "../../core/model/types";
import type { ViewContext } from "./context";
import { money } from "./format";
import { playerLink, seasonLink, teamLink, type Link } from "./links";
import { shownOvr } from "../../core/ratings/ovr";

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
  /** Effects item 3 (Ian 2026-12-14): this season's cap hit split into base and bonus, and the dead money if cut today. */
  split: { base: string; bonus: string; bonusNote: string; dead: string; deadNote: string; basePct: number } | null;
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

/** A team's cap, dead money and committed salary in a season (later seasons on the cap's expected growth). */
export function capYear(ctx: ViewContext, tid: string, y: number, mc = moneyContext(ctx.league)): { cap: number; dead: number; used: number } {
  const l = ctx.league;
  const s = l.season;
  const team = ctx.team(tid);
  const cap = y === s ? teamCap(team, l.money, y) : (l.money.baseCap[y] ?? Math.round((l.money.baseCap[s] ?? 0) * (1 + CAP_GROWTH.mean) ** (y - s)));
  const dead = teamCharges(team, l.money, y);
  const used = y === s ? capTotal(team, l.players, l.money, mc.clock) - dead : playerHits(tid, l.players, y).reduce((a, h) => a + h.hit, 0);
  return { cap, dead, used };
}

/** Playtest 4: what a new deal does to a team's cap space, season by season. */
export function spaceBySeason(ctx: ViewContext, tid: string): (season: number, hit?: number) => number {
  const mc = moneyContext(ctx.league);
  const memo = new Map<number, number>();
  return (y, hit = 0) => {
    if (!memo.has(y)) {
      const { cap, dead, used } = capYear(ctx, tid, y, mc);
      memo.set(y, cap - used - dead);
    }
    return memo.get(y)! - hit;
  };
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
    const { cap, dead, used } = capYear(ctx, tid, y, mc);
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
    ovr: shownOvr(p.ovr),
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
    split: hit > 0 ? capSplit(l, p, c, hit) : null,
  };
}

function capSplit(l: ViewContext["league"], p: Player, c: Contract, hit: number): NonNullable<CapRow["split"]> {
  const s = l.season;
  const bonus = prorationFor(c, s);
  const contracts = [p.contract, p.extension].filter((x): x is Contract => !!x && lastSeason(x) >= s);
  const charges = departureCharges(p.id, contracts, capClock(l), "CUT").filter((x) => x.kind !== "EARNED" && x.kind !== "JUNE1_HOLD");
  const now = charges.filter((x) => x.season === s).reduce((a, x) => a + x.amount, 0);
  const later = charges.filter((x) => x.season > s).reduce((a, x) => a + x.amount, 0);
  return {
    base: money(hit - bonus),
    bonus: money(bonus),
    bonusNote: c.signingBonus > 0 ? `${money(c.signingBonus)} spread over ${c.years} yrs` : "No signing bonus",
    dead: money(now + later),
    deadNote: now + later === 0 ? "Nothing owed" : later > 0 ? `${money(now)} now, ${money(later)} next year` : "Bonus and guaranteed pay left",
    basePct: Math.round(((hit - bonus) / hit) * 100),
  };
}

// --- The 5-choice offer (spec 05 section 2; playtest 2 item 3) ---------------------------------

/** $13.62M: the offer screen shows money to the $10,000, so small gaps are visible. */
export function money2(dollars: number): string {
  if (Math.abs(dollars) < 1_000_000) return money(dollars);
  return `${dollars < 0 ? "−" : ""}$${(Math.abs(dollars) / 1_000_000).toFixed(2)}M`;
}

/** One year of a contract, for the year-by-year table. */
export interface OfferYear {
  /** "2027": a label beside the season's numbers, not a link. */
  year: string;
  salary: string;
  bonus: string;
  capHit: string;
  guaranteed: string;
  /** Your cap space that season before and after this deal (playtest 4), when the team is known. */
  spaceBefore?: string;
  spaceAfter?: string;
  over?: boolean;
}

/** A side-by-side line: his ask and your offer. */
export interface OfferLine {
  label: string;
  his: string;
  yours: string;
  /** What this part does to his view of the offer, in percentage points (+1.5 = 1.5% better for him). */
  effect: number | null;
  help: string;
}

export interface OfferVerdict {
  signs: boolean;
  /** How close to his bar, 0-100+ (never shows 100 unless he signs). */
  pct: number;
  headline: string;
  /** What to change, in plain words, with the exact amounts. */
  tips: string[];
  /** One-click fixes: the salary or the guarantee that gets him to sign, other terms kept. */
  fixSalary: number | null;
  fixGuarantee: number | null;
  lines: OfferLine[];
  years: OfferYear[];
  total: string;
}

/** `space(season)` is the team's cap space that season, `space(season, hit)` what's left with a hit added. */
export function contractYears(c: Contract, space?: (season: number, hit?: number) => number): OfferYear[] {
  return Array.from({ length: c.years }, (_, i) => {
    const season = c.startSeason + i;
    const before = space?.(season);
    const after = before === undefined ? undefined : space!(season, capHit(c, season));
    return {
      year: String(season),
      salary: money2(salaryFor(c, season)),
      bonus: money2(prorationFor(c, season)),
      capHit: money2(capHit(c, season)),
      guaranteed: money2(guaranteedSalaryFor(c, season) + prorationFor(c, season)),
      ...(before === undefined ? {} : { spaceBefore: money2(before), spaceAfter: money2(after!), over: after! < 0 }),
    };
  });
}

const gtdShare = (c: Contract) => (totalValue(c) ? c.guaranteed / totalValue(c) : 0);
const pts = (x: number) => Math.round(x * 1000) / 10;

/** How an offer compares with his ask (playtest 2 item 3): the lines, the verdict and the fixes. */
export function offerVerdict(o: Contract, ask: Contract, space?: (season: number, hit?: number) => number): OfferVerdict {
  const signs = signsOffer(o, ask);
  const share = offerShare(o, ask);
  const pct = signs ? Math.max(100, Math.floor(share * 100)) : Math.min(99, Math.floor(share * 100));
  const b = offerBreakdown(o, ask);
  const fixSalary = signs ? null : salaryToSign(o, ask);
  const fixGuarantee = signs ? null : guaranteeToSign(o, ask);
  const tips: string[] = [];
  if (!signs) {
    if (o.years !== ask.years) tips.push(`He wants ${ask.years} years. Matching that is worth ${pts(-b.years)}% to him.`);
    if (fixSalary !== null) tips.push(`Raise the salary to ${money2(fixSalary)} a year (+${money2(fixSalary - o.salaryPerYear)}) and he signs.`);
    if (fixGuarantee !== null && fixGuarantee > o.guaranteed) tips.push(`Or keep the salary and guarantee ${money2(fixGuarantee)} in total (+${money2(fixGuarantee - o.guaranteed)}).`);
  }
  const effect = (x: number) => (Math.abs(x) < 0.0005 ? 0 : pts(x));
  return {
    signs,
    pct,
    headline: signs
      ? share >= 1.05 ? `He'll sign this. You're offering about ${Math.floor((share - 1) * 100)}% more than he needs.` : "He'll sign this."
      : `Not enough yet: ${pct}% of what he needs.`,
    tips,
    fixSalary,
    fixGuarantee,
    lines: [
      { label: "Average per year", his: money2(apy(ask)), yours: money2(apy(o)), effect: effect(b.money), help: "(Salary × years + bonus) ÷ years. The number he looks at first." },
      { label: "Guaranteed share", his: `${Math.round(gtdShare(ask) * 100)}%`, yours: `${Math.round(gtdShare(o) * 100)}%`, effect: effect(b.guarantee), help: "Guaranteed money ÷ the whole deal. Security is worth money to him." },
      { label: "Years", his: String(ask.years), yours: String(o.years), effect: effect(b.years), help: "Each year away from what he wants costs 3%." },
    ],
    years: contractYears(o, space),
    total: money2(totalValue(o)),
  };
}

export interface OfferView {
  player: Link;
  pos: string;
  ovr: number;
  age: number;
  /** When the new deal starts, e.g. "2027". */
  starts: string;
  /** His ask, also the form's starting values. */
  form: Contract | null;
  ask: Contract | null;
  askLine: string | null;
  blocked: string | null;
  minimum: number;
  /** The offer being drafted, judged against his ask. */
  verdict: OfferVerdict | null;
  /** What he says about it, by his personality (spec 11 section 5.16 talk quotes). */
  quote: TalkQuote;
  /** Spec 15 section 6: his agent talks (trait, your pitch this year). */
  agent: AgentInfo;
}

export function offerView(ctx: ViewContext, params: { id: string; offer?: Contract }): OfferView {
  const l = ctx.league;
  const p = ctx.player(params.id);
  if (!p) throw new Error("No such player");
  const terms = extensionTerms(l, p.id);
  const ask = terms.ask;
  const askLine = ask
    ? `${ask.years} ${ask.years === 1 ? "year" : "years"} · ${money2(apy(ask))} a year on average · ${money2(ask.guaranteed)} guaranteed, including a ${money2(ask.signingBonus)} signing bonus`
    : null;
  const o = params.offer;
  const verdict = o && ask ? offerVerdict(o, ask, p.teamId ? spaceBySeason(ctx, p.teamId) : undefined) : null;
  const situation = terms.blocked ? "walk" : situationFromPct(verdict?.pct ?? null, verdict?.signs ?? false);
  return {
    player: playerLink(p),
    pos: p.position,
    ovr: shownOvr(p.ovr),
    age: p.age,
    starts: String(terms.startSeason),
    form: ask,
    ask,
    askLine,
    blocked: terms.blocked,
    minimum: minimumSalary(l.money, p.creditedSeasons, terms.startSeason),
    verdict,
    quote: talkQuote(p.id, p.trait, situation),
    agent: agentInfo(l, p),
  };
}
