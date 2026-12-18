// Free Agency (specs/11-ui.md section 5.14; mockup Frenzy.dc.html; spec 07): the timed Frenzy
// (countdown, Pause, offer cooldown, interest bars, the live signing feed) and the open market,
// with the 5-choice contract dialog. The user sees interest labels, never offer scores (spec 07 section 5).
import { agentInfo, type AgentInfo } from "./agentInfo";
import { situationFromInterest, talkQuote, type TalkQuote } from "./quotes";
import { contractYears, money2, spaceBySeason, type OfferYear } from "./cap";
import { apy, totalValue } from "../../core/contracts/money";
import { minimumSalary } from "../../core/contracts/money";
import { interestLabel, type InterestLabel } from "../../core/freeAgency/score";
import { offerContract, offerHit, roomAfterOffers, scoreOffer, teamOffers } from "../../core/freeAgency/offers";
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

/**
 * Where a free agent stands for the user (Ian, 2026-12-02): Offered (your offer is out), Signed (with
 * you), Available (no offer from you yet) and Gone (another team signed him). The table sorts in
 * that order by default.
 */
export type FaStatus = "OFFERED" | "SIGNED" | "AVAILABLE" | "GONE";
export const FA_STATUS_ORDER: readonly FaStatus[] = ["OFFERED", "SIGNED", "AVAILABLE", "GONE"];
export const FA_STATUS_LABEL: Record<FaStatus, string> = { OFFERED: "Offered", SIGNED: "Signed", AVAILABLE: "Available", GONE: "Gone" };

export interface FaRow {
  key: string;
  /** Offered / Signed / Available / Gone, and its place in that order for sorting. */
  where: FaStatus;
  whereRank: number;
  /** For a signed player: who signed him and for what. */
  signed: { team: Link; terms: string } | null;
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
  /** Your live offers and the cap space left if they all signed (the cap rule for new offers), or null with none. */
  openOffers: { count: number; hits: string; spaceAfter: string; over: boolean } | null;
  roster: string;
  positions: { value: string; label: string }[];
  rows: FaRow[];
  feed: { key: string; when: string; text: string; tone: "good" | "bad" | "gold" | "dim" }[];
  pendingMatch: { player: Link; team: Link; terms: string } | null;
  /** The status filter in use ("" = all) and how many players are in each status (at the position chosen). */
  show: FaStatus | "";
  counts: Record<FaStatus, number>;
  /** Settings → Auto free agency: the staff bids for the user in Phase 1 and the Frenzy. */
  auto: boolean;
  /**
   * Your offers, best player first, each with a Withdraw button (Ian, 2026-12-16). "SENDING" is an
   * offer or raise waiting for the current Frenzy minute; withdrawing it cancels it.
   */
  myOffers: MyOffer[];
}

export interface MyOffer {
  key: string;
  player: Link;
  pos: string;
  ovr: number;
  terms: string;
  state: "LEAD" | "BEHIND" | "SENDING";
  interest: InterestLabel | null;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

export function faView(ctx: ViewContext, params: { pos?: string; all?: boolean; show?: FaStatus | ""; fit?: boolean } = {}): FaView {
  const l = ctx.league;
  const uid = l.userTeamId;
  const counts: Record<FaStatus, number> = { OFFERED: 0, SIGNED: 0, AVAILABLE: 0, GONE: 0 };
  const show = params.show && FA_STATUS_ORDER.includes(params.show) ? params.show : "";
  const empty: FaView = {
    open: false, stage: null, frenzy: false, secondsLeft: 0, secondsPerTick: 0, paused: false, canAct: false, capSpace: "", openOffers: null, roster: "", positions: [], rows: [], feed: [], pendingMatch: null,
    show, counts, auto: l.settings?.autoFreeAgency === true, myOffers: [],
  };
  if (!uid || !l.fa) return empty;
  const v = getFrenzyView(l);
  const frenzy = l.phase === "FA_FRENZY" && v.stage !== "DONE";
  const offseason = !["REGULAR_SEASON", "PLAYOFFS", "PRESEASON"].includes(l.phase);
  // Roster order, not the alphabet (playtest 4).
  // Players signed this free agency period: from the signing log, with the contract they took.
  const signedRows = signedThisPeriod(ctx, uid);
  const positions = [...new Set([...v.players.map((r) => r.position), ...signedRows.map((r) => r.pos)])]
    .sort((a, b) => (POSITIONS as readonly string[]).indexOf(a) - (POSITIONS as readonly string[]).indexOf(b));
  const poolRows: FaRow[] = v.players
    .filter((r) => !params.pos || r.position === params.pos)
    .map((r) => {
      const p = ctx.player(r.playerId)!;
      const leading = r.leading?.teamId === uid;
      const sending = v.stage === "LIVE" && l.fa!.queuedUser?.playerId === r.playerId;
      const where: FaStatus = r.mine || sending ? "OFFERED" : "AVAILABLE";
      return {
        key: r.playerId,
        where,
        whereRank: FA_STATUS_ORDER.indexOf(where),
        signed: null,
        player: playerLink(p),
        pos: `${r.position} · ${archetypeName(p.mainArchetype)}`,
        fit: userFit(ctx, p),
        ovr: shownOvr(r.ovr),
        age: r.age,
        status: r.status === "RFA_TENDERED" ? "RFA" : r.status,
        lead: r.leading ? terms(r.leading) : null,
        leadTeam: r.leading ? teamLink(r.leading.teamId, "city") : null,
        mine: sending ? "Sending…" : r.mine ? terms(r.mine) : null,
        interest: r.mine ? { pct: INTEREST_PCT[r.mine.label], label: r.mine.label } : null,
        state: leading ? "LEAD" : r.mine || sending ? "BEHIND" : "NONE",
      };
    });
  const all = [...poolRows, ...signedRows.filter((r) => !params.pos || r.pos === params.pos).map((r) => r.row)]
    // "Fits my scheme" (spec 14 section 6): Great or Good fits only.
    .filter((r) => !params.fit || r.fit === "GREAT" || r.fit === "GOOD");
  for (const r of all) counts[r.where]++;
  // Offered, Signed, Available, Gone; best first inside each (Ian, 2026-12-02).
  const rows = all
    .filter((r) => !show || r.where === show)
    .sort((a, b) => a.whereRank - b.whereRank || b.ovr - a.ovr || (a.key < b.key ? -1 : 1))
    .slice(0, params.all ? 600 : 300);
  const name = (id: string) => {
    const p = ctx.player(id);
    return p ? `${p.position} ${p.firstName} ${p.lastName}` : "a player";
  };
  const city = (id: string) => (id === uid ? "You" : ctx.team(id).city);
  // Phase 1 offers are private (spec 07 section 6): until the Frenzy starts the feed shows only the user's own.
  const feed = [...v.feed].filter((e) => v.stage !== "PRIVATE" || e.teamId === uid).reverse().slice(0, 30).map((e, i) => {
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
  const myOffers: MyOffer[] = v.players.filter((r) => r.mine).map((r) => {
    const p = ctx.player(r.playerId)!;
    return {
      key: r.playerId, player: playerLink(p), pos: r.position, ovr: shownOvr(r.ovr), terms: terms(r.mine!),
      state: r.leading?.teamId === uid ? "LEAD" : "BEHIND", interest: r.mine!.label,
    };
  });
  // An offer sent this Frenzy minute goes in when the minute ends: show it so it can be cancelled.
  const queued = l.fa.queuedUser;
  if (queued && v.stage === "LIVE") {
    const p = ctx.player(queued.playerId);
    const row = myOffers.find((o) => o.key === queued.playerId);
    const sending = terms({ apy: apy(queued.contract), years: queued.contract.years });
    if (row) Object.assign(row, { state: "SENDING", terms: sending });
    else if (p) myOffers.push({ key: p.id, player: playerLink(p), pos: p.position, ovr: shownOvr(p.ovr), terms: sending, state: "SENDING", interest: null });
  }
  myOffers.sort((a, b) => b.ovr - a.ovr || (a.key < b.key ? -1 : 1));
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
    openOffers: v.openOffers.count ? { count: v.openOffers.count, hits: money(v.openOffers.hits), spaceAfter: money(v.openOffers.spaceAfter), over: v.openOffers.spaceAfter < 0 } : null,
    roster: `${v.rosterCount} / ${offseason ? ROSTER_MAX_OFFSEASON : ROSTER_MAX_SEASON}`,
    positions: [{ value: "", label: "All positions" }, ...positions.map((p) => ({ value: p, label: p }))],
    rows,
    feed,
    pendingMatch: pending ? { player: playerLink(ctx.player(pending.playerId)!), team: teamLink(pending.teamId), terms: terms(pending) } : null,
    show,
    counts,
    auto: l.settings?.autoFreeAgency === true,
    myOffers,
  };
}

/** Everyone who signed out of this free agency period's pool, as Signed (with the user) or Gone rows. */
function signedThisPeriod(ctx: ViewContext, uid: string): { pos: string; row: FaRow }[] {
  const fa = ctx.league.fa!;
  const out: { pos: string; row: FaRow }[] = [];
  const seen = new Set<string>();
  for (const e of fa.frenzy.log) {
    if ((e.kind !== "SIGN" && e.kind !== "MATCH") || seen.has(e.playerId)) continue;
    const p = ctx.player(e.playerId);
    if (!p) continue;
    seen.add(e.playerId);
    const taken = fa.offers.find((o) => o.playerId === e.playerId && (o.status === "ACCEPTED" || o.status === "MATCHED"));
    const mine = fa.offers.filter((o) => o.playerId === e.playerId && o.teamId === uid && o.status !== "WITHDRAWN").at(-1);
    const where: FaStatus = e.teamId === uid ? "SIGNED" : "GONE";
    const deal = taken ? { apy: apy(taken.contract), years: taken.contract.years } : { apy: e.apy ?? 0, years: p.contract?.years ?? 1 };
    out.push({
      pos: p.position,
      row: {
        key: p.id, where, whereRank: FA_STATUS_ORDER.indexOf(where), signed: { team: teamLink(e.teamId, "city"), terms: terms(deal) },
        player: playerLink(p), pos: `${p.position} · ${archetypeName(p.mainArchetype)}`, fit: userFit(ctx, p), ovr: shownOvr(p.ovr), age: p.age, status: "UFA",
        lead: null, leadTeam: null, mine: mine && where === "GONE" ? terms({ apy: apy(mine.contract), years: mine.contract.years }) : null,
        interest: null, state: "NONE",
      },
    });
  }
  return out;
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
  /** Your other live offers, which count against this year's cap space with this one (spec 07 section 3), or null with none. */
  otherOffers: string | null;
  /** What he says about it, by his personality (spec 11 section 5.16 talk quotes). */
  quote: TalkQuote;
  /** Spec 15 section 6: his agent talks (trait, your pitch this year). */
  agent: AgentInfo;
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
  // This year's space counts your other live offers as if they signed, the same rule the offer must pass (Ian, 2026-12-02).
  const base = spaceBySeason(ctx, l.userTeamId!);
  const others = teamOffers(fc, l.userTeamId!).filter((x) => x !== mine);
  const offerSpace = (y: number, hit = 0) => (y === season ? roomAfterOffers(fc, l.userTeamId!, hit ? [hit] : [], mine) : base(y) - hit);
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
    years: contractYears(o ?? mine?.contract ?? ask, offerSpace),
    total: money2(totalValue(o ?? mine?.contract ?? ask)),
    minimum,
    interest,
    quote: talkQuote(p.id, p.trait, situationFromInterest(interest?.label ?? null)),
    agent: agentInfo(l, p),
    current: mine ? `Your offer: ${money(apy(mine.contract))} × ${mine.contract.years}` : null,
    otherOffers: others.length ? `Your ${others.length} other open offer${others.length === 1 ? "" : "s"} (${money(others.reduce((a, x) => a + offerHit(x.contract, season), 0))} this year) count against your ${season} cap space too` : null,
  };
}
