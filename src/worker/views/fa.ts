// Free Agency (specs/11-ui.md section 5.14; mockup Frenzy.dc.html; spec 07): the timed Frenzy
// (countdown, Pause, offer cooldown, interest bars, the live signing feed) and the open market,
// with the 5-choice contract dialog. The user sees interest labels, never offer scores (spec 07 section 5).
import { situationFromInterest, talkQuote, type TalkQuote } from "./quotes";
import { contractYears, money2, spaceBySeason, type OfferYear } from "./cap";
import { apy, totalValue } from "../../core/contracts/money";
import { minimumSalary } from "../../core/contracts/money";
import { interestLabel, type InterestLabel } from "../../core/freeAgency/score";
import { offerContract, scoreOffer } from "../../core/freeAgency/offers";
import { faContext, getFrenzyView } from "../../core/league/faSteps";
import type { Contract } from "../../core/model/types";
import { POSITIONS } from "../../core/model/positions";
import { ROSTER_MAX_OFFSEASON, ROSTER_MAX_SEASON } from "../../config/config";
import type { ViewContext } from "./context";
import { money } from "./format";
import { playerLink, teamLink, type Link } from "./links";
import { archetypeName } from "./players";
import { shownOvr } from "../../core/ratings/ovr";
import type { FitLevel } from "../../core/staff/types";
import { userFit } from "./staff";

/** How full the interest bar is for each label (not from spec: the labels are all spec 07 shows). */
export const INTEREST_PCT: Record<InterestLabel, number> = { "Loves it": 90, Interested: 68, Lukewarm: 42, "Not interested": 15 };

const terms = (t: { apy: number; years: number }) => `${money(t.apy)} × ${t.years}`;

export interface FaRow {
  key: string;
  player: Link;
  pos: string;
  /** Fit with the user's schemes (spec 14 section 2). */
  fit: FitLevel | null;
  ovr: number;
  age: number;
  status: string;
  lead: string | null;
  leadTeam: Link | null;
  mine: string | null;
  interest: { pct: number; label: InterestLabel } | null;
  state: "LEAD" | "BEHIND" | "NONE";
}

export interface FaView {
  open: boolean;
  stage: "PRIVATE" | "LIVE" | "DONE" | null;
  frenzy: boolean;
  secondsLeft: number;
  secondsPerTick: number;
  paused: boolean;
  canAct: boolean;
  capSpace: string;
  roster: string;
  positions: { value: string; label: string }[];
  rows: FaRow[];
  feed: { key: string; when: string; text: string; tone: "good" | "bad" | "gold" | "dim" }[];
  pendingMatch: { player: Link; team: Link; terms: string } | null;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

export function faView(ctx: ViewContext, params: { pos?: string; all?: boolean; fit?: boolean } = {}): FaView {
  const l = ctx.league;
  const uid = l.userTeamId;
  const empty: FaView = { open: false, stage: null, frenzy: false, secondsLeft: 0, secondsPerTick: 0, paused: false, canAct: false, capSpace: "", roster: "", positions: [], rows: [], feed: [], pendingMatch: null };
  if (!uid || !l.fa) return empty;
  const v = getFrenzyView(l);
  const frenzy = l.phase === "FA_FRENZY" && v.stage !== "DONE";
  const offseason = !["REGULAR_SEASON", "PLAYOFFS", "PRESEASON"].includes(l.phase);
  // Roster order, not the alphabet (playtest 4).
  const positions = [...new Set(v.players.map((r) => r.position))].sort((a, b) => (POSITIONS as readonly string[]).indexOf(a) - (POSITIONS as readonly string[]).indexOf(b));
  const rows: FaRow[] = v.players
    .filter((r) => !params.pos || r.position === params.pos)
    // "Fits my scheme" (spec 14 section 6): Great or Good fits only.
    .filter((r) => !params.fit || ["GREAT", "GOOD"].includes(userFit(ctx, ctx.player(r.playerId)!) ?? ""))
    .slice(0, params.all ? 400 : 120)
    .map((r) => {
      const p = ctx.player(r.playerId)!;
      const leading = r.leading?.teamId === uid;
      return {
        key: r.playerId,
        player: playerLink(p),
        pos: `${r.position} · ${archetypeName(p.mainArchetype)}`,
        fit: userFit(ctx, p),
        ovr: shownOvr(r.ovr),
        age: r.age,
        status: r.status === "RFA_TENDERED" ? "RFA" : r.status,
        lead: r.leading ? terms(r.leading) : null,
        leadTeam: r.leading ? teamLink(r.leading.teamId, "city") : null,
        mine: r.mine ? terms(r.mine) : null,
        interest: r.mine ? { pct: INTEREST_PCT[r.mine.label], label: r.mine.label } : null,
        state: leading ? "LEAD" : r.mine ? "BEHIND" : "NONE",
      };
    });
  const name = (id: string) => {
    const p = ctx.player(id);
    return p ? `${p.position} ${p.firstName} ${p.lastName}` : "a player";
  };
  const city = (id: string) => (id === uid ? "You" : ctx.team(id).city);
  const feed = [...v.feed].reverse().slice(0, 30).map((e, i) => {
    const who = name(e.playerId);
    const money$ = e.apy ? `${money(e.apy)} a year` : "";
    const text = {
      SIGN: `${city(e.teamId)} ${e.teamId === uid ? "sign" : "signs"} ${who}${money$ ? `: ${money$}` : ""}.`,
      OFFER: `${city(e.teamId)} ${e.teamId === uid ? "offer" : "offers"} ${who}${money$ ? ` ${money$}` : ""}.`,
      RAISE: `${city(e.teamId)} ${e.teamId === uid ? "raise" : "raises"} the offer on ${who}${money$ ? ` to ${money$}` : ""}.`,
      LEAD: e.teamId === uid ? `Your offer to ${who} is now the leader.` : `${city(e.teamId)} takes the lead for ${who}.`,
      WITHDRAW: `${city(e.teamId)} ${e.teamId === uid ? "withdraw" : "withdraws"} an offer to ${who}.`,
      MATCH: `${city(e.teamId)} ${e.teamId === uid ? "match" : "matches"} the offer sheet for ${who}.`,
      DECLINE: `${who} turns down ${e.teamId === uid ? "your" : `${city(e.teamId)}'s`} offer.`,
    }[e.kind];
    const tone = e.kind === "SIGN" ? (e.teamId === uid ? "gold" : "good") : e.kind === "LEAD" && e.teamId === uid ? "gold" : e.kind === "DECLINE" ? "bad" : "dim";
    return { key: `${e.tick}-${i}`, when: e.tick >= 0 ? mmss(e.tick * v.secondsPerTick) : e.tick === -1 ? "Phase 1" : "Market", text, tone } as const;
  });
  const pending = v.pendingMatch;
  return {
    open: true,
    stage: v.stage,
    frenzy,
    secondsLeft: Math.round(v.ticksRemaining * v.secondsPerTick),
    secondsPerTick: v.secondsPerTick,
    paused: v.paused,
    canAct: v.canActThisTick,
    capSpace: money(v.capSpace),
    roster: `${v.rosterCount} / ${offseason ? ROSTER_MAX_OFFSEASON : ROSTER_MAX_SEASON}`,
    positions: [{ value: "", label: "All positions" }, ...positions.map((p) => ({ value: p, label: p }))],
    rows,
    feed,
    pendingMatch: pending ? { player: playerLink(ctx.player(pending.playerId)!), team: teamLink(pending.teamId), terms: terms(pending) } : null,
  };
}

export interface FaOfferView {
  player: Link;
  pos: string;
  fit: FitLevel | null;
  ovr: number;
  age: number;
  askLine: string;
  form: Contract;
  /** His ask as a contract (the middle of his years), for the side-by-side form (playtest 2 item 3). */
  ask: Contract;
  /** The offer being edited, year by year. */
  years: OfferYear[];
  total: string;
  minimum: number;
  /** His reaction to the offer being edited: a label, never the score. */
  interest: { pct: number; label: InterestLabel } | null;
  current: string | null;
  /** What he says about it, by his personality (spec 11 section 5.16 talk quotes). */
  quote: TalkQuote;
}

export function faOfferView(ctx: ViewContext, params: { id: string; offer?: Contract }): FaOfferView {
  const l = ctx.league;
  const fc = faContext(l);
  const state = fc.fa.pool[params.id];
  const p = ctx.player(params.id);
  if (!state || !p) throw new Error("He's not a free agent");
  const season = l.season;
  const minimum = minimumSalary(l.money, p.creditedSeasons, season);
  const years = Math.round((state.askYears[0] + state.askYears[1]) / 2);
  const ask = offerContract(state.askAPY, years, state.askGuaranteeShare, 0.5, season, minimum);
  const o = params.offer;
  const mine = fc.fa.offers.find((x) => x.status === "ACTIVE" && x.playerId === p.id && x.teamId === l.userTeamId);
  const interest = o ? (({ label }) => ({ label, pct: INTEREST_PCT[label] }))({ label: interestLabel(scoreOffer(fc, state, l.userTeamId!, o), state.bar) }) : null;
  return {
    player: playerLink(p),
    pos: `${p.position} · ${archetypeName(p.mainArchetype)}`,
    fit: userFit(ctx, p),
    ovr: shownOvr(p.ovr),
    age: p.age,
    askLine: `Wants about ${money(state.askAPY)} a year for ${state.askYears[0]}-${state.askYears[1]} years, ${Math.round(state.askGuaranteeShare * 100)}% guaranteed`,
    form: mine?.contract ?? ask,
    ask,
    years: contractYears(o ?? mine?.contract ?? ask, spaceBySeason(ctx, l.userTeamId!)),
    total: money2(totalValue(o ?? mine?.contract ?? ask)),
    minimum,
    interest,
    quote: talkQuote(p.id, p.trait, situationFromInterest(interest?.label ?? null)),
    current: mine ? `Your offer: ${money(apy(mine.contract))} × ${mine.contract.years}` : null,
  };
}
