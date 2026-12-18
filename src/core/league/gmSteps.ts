// Rival GMs in the league (specs/16-rival-gms.md): 31 AI general managers with personalities and a
// memory of the user's dealings. Their feelings move trade prices, start feuds (no calls, revenge in free
// agency, raids on the user's coordinators), and come with them when they're fired and hired elsewhere.
// Every random draw has its own seeded stream, so the rest of the league plays out exactly as before.
import { COORDINATOR_DEAL, GM_CALLS, GM_JOBS, GM_MEMORY, GM_PERSONALITIES, GM_RAID, GM_REVENGE, STORIES } from "../../config/config";
import { teamInfo } from "../../config/teams";
import { TIERS } from "../coaching/styles";
import { drawIdentity } from "../draft/generate";
import type { FaContext } from "../freeAgency/context";
import { aiContract } from "../freeAgency/ai";
import { offerProblem, offersFor, placeOffer } from "../freeAgency/offers";
import { apy } from "../contracts/money";
import {
  callScript, clampRelation, forgive, isFeud, isFrozen, PERSONALITIES, priceMult, remember,
  type CallKind, type Gm, type GmMemoryKind, type GmState, type PhoneCall,
} from "../gms";
import { generateFace } from "../model/face";
import { rngFor, type Rng } from "../rng";
import { pairKey, storyState } from "../stories";
import type { Coordinator } from "../staff/types";
import { cmdAnswerPoach, coordinatorById, placeCoordinator, raidRaise, release, refreshStaff, teamStaff } from "./staffSteps";
import type { League } from "./league";

const nick = (teamId: string | null | undefined) => (teamId ? teamInfo(teamId)?.nickname ?? teamId : "");
const when = (l: League) => ({ season: l.season, phase: l.phase, week: l.phase === "REGULAR_SEASON" ? l.week : 0 });

export function newGmState(): GmState {
  return { gms: [], calls: [], seq: 0, seenTx: 0, seenProposals: [], step: { key: "", n: 0 } };
}

/** Section 1: the league's GMs, made the first time they're needed (older saves get them on load). */
export function gmState(league: League): GmState {
  if (!league.gms) {
    league.gms = newGmState();
    setupGms(league);
  }
  return league.gms;
}

function newGm(st: GmState, rng: Rng, personality = rng.pick(PERSONALITIES)): Gm {
  const id = drawIdentity("QB", rng);
  return {
    id: `GM${++st.seq}`,
    name: `${id.firstName} ${id.lastName}`,
    age: rng.int(GM_JOBS.age[0], GM_JOBS.age[1]),
    face: generateFace(rng),
    personality,
    teamId: null,
    relation: 0,
    memories: [],
    heat: 0,
    career: [],
    retired: false,
  };
}

/**
 * Section 1: a GM for every AI team, the six personalities spread evenly in a seeded order, with a few
 * seasons already in the job, and a small pool of out-of-work GMs with past jobs.
 */
export function setupGms(league: League): void {
  const st = (league.gms ??= newGmState());
  if (st.gms.length) return;
  const rng = rngFor(league.seed, "gm-setup");
  const deck: (typeof PERSONALITIES)[number][] = [];
  for (const team of league.teams) {
    if (team.id === league.userTeamId) continue;
    if (!deck.length) {
      deck.push(...PERSONALITIES);
      for (let i = deck.length - 1; i > 0; i--) {
        const j = rng.int(0, i);
        [deck[i], deck[j]] = [deck[j]!, deck[i]!];
      }
    }
    const gm = newGm(st, rng, deck.pop()!);
    gm.teamId = team.id;
    gm.career.push({ teamId: team.id, from: league.season - rng.int(GM_JOBS.openingTenure[0], GM_JOBS.openingTenure[1]), to: null, fired: false });
    st.gms.push(gm);
  }
  const others = league.teams.map((t) => t.id);
  for (let i = 0; i < GM_JOBS.openingPool; i++) {
    const gm = newGm(st, rng);
    const teamId = rng.pick(others);
    const to = league.season - rng.int(1, 3);
    gm.career.push({ teamId, from: to - rng.int(2, 6), to, fired: true });
    gm.outSince = to;
    st.gms.push(gm);
  }
}

export function gmOf(league: League, teamId: string | null | undefined): Gm | undefined {
  if (!teamId || teamId === league.userTeamId) return undefined;
  return gmState(league).gms.find((g) => g.teamId === teamId && !g.retired);
}

export const gmById = (league: League, id: string) => gmState(league).gms.find((g) => g.id === id);

// --- Trade prices (section 4) ------------------------------------------------------------------------

/** What the trade rules need: each AI team's price multiplier for the user, and teams that won't take calls. */
export function gmTradeTerms(league: League): { margin: Map<string, number>; frozen: Map<string, string> } {
  const margin = new Map<string, number>();
  const frozen = new Map<string, string>();
  if (!league.userTeamId) return { margin, frozen };
  for (const gm of gmState(league).gms) {
    if (!gm.teamId || gm.retired) continue;
    margin.set(gm.teamId, priceMult(gm));
    if (isFrozen(gm)) frozen.set(gm.teamId, `${gm.name} isn't taking your calls`);
  }
  return { margin, frozen };
}

// --- Phone calls (section 5) -------------------------------------------------------------------------

/**
 * Place a call to the user. Past GM_CALLS.perStep in one sim step, the call goes straight to the log
 * as missed, and so do calls still ringing from an earlier step. Returns the call (null with no user team).
 */
export function placeCall(league: League, gm: Gm, kind: CallKind, extra: Partial<PhoneCall> & { vars?: Record<string, string>; direct?: boolean } = {}): PhoneCall | null {
  if (!league.userTeamId) return null;
  const st = gmState(league);
  const key = `${league.season}|${league.phase}|${league.week}|${league.phaseStep ?? "w"}`;
  if (st.step.key !== key) {
    // A new sim step: calls still ringing from earlier steps (a long sim) go to the log as missed.
    for (const c of st.calls) if (!c.heard) Object.assign(c, { heard: true, missed: true });
    st.step = { key, n: 0 };
  }
  const rng = rngFor(league.seed, "gm-call", gm.id, kind, league.season, league.phase, league.week, st.seq);
  const vars = { team: nick(gm.teamId), you: nick(league.userTeamId), ...(extra.vars ?? {}) };
  const script = callScript(kind, gm.personality, vars, rng);
  // A call answering the user's own move (a trade he just made) always rings and doesn't count toward the step.
  const missed = !extra.direct && st.step.n >= GM_CALLS.perStep;
  if (!extra.direct) st.step.n++;
  const { vars: _v, direct: _d, ...rest } = extra;
  const call: PhoneCall = {
    id: `CALL${++st.seq}`, gmId: gm.id, teamId: gm.teamId, ...when(league), kind,
    lines: script.lines, choices: script.choices, answered: null, heard: missed, ...(missed ? { missed: true } : {}), ...rest,
  };
  st.calls.push(call);
  if (st.calls.length > GM_CALLS.keep) st.calls.splice(0, st.calls.length - GM_CALLS.keep);
  return call;
}

/** Calls waiting to ring, oldest first. */
export function ringingCalls(league: League): PhoneCall[] {
  if (!league.gms) return [];
  return league.gms.calls.filter((c) => !c.heard);
}

/**
 * The user answers a call. Moves the GM's feelings and does the answer's action. Returns an error, or
 * where the screen should go next (a trade offer, a player) and the result line.
 */
export function answerCall(league: League, callId: string, choice: number | null): { error?: string; go?: string; note?: string } {
  const st = gmState(league);
  const call = st.calls.find((c) => c.id === callId);
  if (!call) return { error: "That call has ended" };
  call.heard = true;
  if (choice === null || call.answered !== null) return {};
  const pick = call.choices[choice];
  const gm = gmById(league, call.gmId);
  if (!pick || !gm) return {};
  call.answered = choice;
  let go: string | undefined;
  let note: string | undefined;
  switch (pick.action) {
    case "OPEN_TRADE":
      go = "/trade?tab=offers";
      break;
    case "REJECT_PROPOSAL": {
      const p = league.trades.proposals.find((x) => x.id === call.proposalId && x.status === "PROPOSED");
      if (p) p.status = "REJECTED";
      break;
    }
    case "OPEN_PLAYER":
      if (call.playerId) go = `/player/${call.playerId}`;
      break;
    case "KEEP_STAFF":
    case "LET_GO_STAFF": {
      const offer = league.coaching.staff?.poach.find((o) => o.coordinatorId === call.coordinatorId && o.raid && o.answer === null);
      const c = offer ? coordinatorById(league, offer.coordinatorId) : undefined;
      if (!offer || !c) break;
      const err = cmdAnswerPoach(league, c.id, pick.action === "KEEP_STAFF" ? "KEEP" : "LET_GO");
      if (err) {
        call.answered = null;
        call.heard = false;
        return { error: err.charAt(0).toUpperCase() + err.slice(1) };
      }
      note = pick.action === "KEEP_STAFF" ? `${c.name} stays, with a raise` : `${c.name} will leave for the ${nick(offer.teamId)}`;
      break;
    }
    case "RIVALRY":
      if (gm.teamId && league.userTeamId) {
        const r = (storyState(league).rivalries[pairKey(gm.teamId, league.userTeamId)] ??= { heat: STORIES.rivalryStartHeat, meetings: 0 });
        r.heat += GM_MEMORY.replyNice * 3;
      }
      break;
  }
  if (pick.delta) remember(gm, "CALL", pick.delta, `You told him: "${pick.label}"`, when(league));
  return { go, note };
}

/** Close every ringing call without answering (the pop-up's "Ignore all"). */
export function dismissCalls(league: League): void {
  for (const c of ringingCalls(league)) c.heard = true;
}

// --- Memories (section 3) ----------------------------------------------------------------------------

function note(league: League, gm: Gm, kind: GmMemoryKind, base: number, text: string): number {
  return remember(gm, kind, base, text, when(league));
}

/**
 * A trade with the user went through. `neutralGet` and `neutralGive` are his side's neutral values (no
 * team's needs): far under, the media calls it a heist and he takes it personally; well over, he's
 * pleased; anything else is a fair deal. He phones about it. When the deal was his own proposal
 * (`theirIdea`), it never counts as a heist.
 */
export function noteUserTrade(league: League, aiTeamId: string, neutralGet: number, neutralGive: number, label: string, theirIdea = false): void {
  const gm = gmOf(league, aiTeamId);
  if (!gm || !league.userTeamId) return;
  const share = neutralGive > 0 ? neutralGet / neutralGive : 2;
  // His own proposal is never a heist: he asked for it.
  if (share < GM_MEMORY.fleeceShare && neutralGive - neutralGet >= GM_MEMORY.heistMinGap && !theirIdea) {
    const extra = Math.floor(((GM_MEMORY.fleeceShare - share) / 0.1)) * GM_MEMORY.fleecedPerTenth;
    note(league, gm, "TRADE_FLEECED", Math.max(GM_MEMORY.fleecedMax, GM_MEMORY.fleeced + extra), `Got fleeced in the ${label} trade (${Math.round(share * 100)}% of the value back)`);
    placeCall(league, gm, "HEIST", { direct: true });
  } else if (share >= GM_MEMORY.wonShare) {
    note(league, gm, "TRADE_WON", GM_MEMORY.wonTrade, `Came out ahead in the ${label} trade`);
    placeCall(league, gm, "THANKS", { direct: true });
  } else {
    note(league, gm, "TRADE_FAIR", GM_MEMORY.fairTrade, `A fair ${label} trade`);
    placeCall(league, gm, "THANKS", { direct: true });
  }
}

/** The user sent an insulting proposal (under GM_MEMORY.lowballApproval): one memory per GM per week. */
export function noteLowball(league: League, aiTeamId: string, approval: number): void {
  const gm = gmOf(league, aiTeamId);
  if (!gm || approval >= GM_MEMORY.lowballApproval) return;
  const key = `${league.season}|${league.phase}|${league.week}`;
  if (gm.lowballKey === key) return;
  gm.lowballKey = key;
  note(league, gm, "LOWBALL", GM_MEMORY.lowball, `Called your offer an insult (${Math.floor(approval * 100)}%)`);
}

/** The user turned down his trade offer. */
export function noteDeclined(league: League, aiTeamId: string): void {
  const gm = gmOf(league, aiTeamId);
  if (gm) note(league, gm, "OFFER_DECLINED", GM_MEMORY.declinedOffer, "You turned down his offer");
}

/** New signings since the last look: the user signing a GM's own free agent (75+) is a grudge and a call. */
function scanSignings(league: League): void {
  const st = gmState(league);
  const uid = league.userTeamId;
  const byId = new Map(league.players.map((p) => [p.id, p]));
  for (const t of league.transactions.entries) {
    if (t.n <= st.seenTx) continue;
    st.seenTx = t.n;
    if (!uid || t.kind !== "SIGN" || t.teamId !== uid) continue;
    const p = byId.get(t.playerId);
    const from = league.money.expiredFrom[t.playerId] ?? league.fa?.pool[t.playerId]?.formerTeamId ?? null;
    if (!p || !from || from === uid || p.ovr < GM_MEMORY.tookPlayerOvr || t.season !== league.season) continue;
    const gm = gmOf(league, from);
    if (!gm) continue;
    const name = `${p.firstName} ${p.lastName}`;
    note(league, gm, "TOOK_PLAYER", GM_MEMORY.tookPlayer, `You signed away ${name}`);
    placeCall(league, gm, "THREAT", { playerId: p.id, vars: { player: name } });
  }
}

/** New AI offers to the user: a GM may phone about his (his personality's callRate), one call a step. */
function pitchCalls(league: League): void {
  const st = gmState(league);
  const uid = league.userTeamId;
  if (!uid) return;
  let rang = false;
  for (const p of league.trades.proposals) {
    if (p.status !== "PROPOSED" || st.seenProposals.includes(p.id)) continue;
    st.seenProposals.push(p.id);
    const gm = gmOf(league, p.teamIds.find((id) => id !== uid));
    if (!gm || rang) continue;
    if (rngFor(league.seed, "gm-pitch", p.id).next() >= GM_PERSONALITIES[gm.personality].callRate) continue;
    rang = !!placeCall(league, gm, "TRADE_PITCH", { proposalId: p.id });
  }
  if (st.seenProposals.length > 200) st.seenProposals.splice(0, st.seenProposals.length - 200);
}

/** Section 3: games against the user. Regular season blowouts; playoff exits either way (with a call). */
function scanGames(league: League, games: readonly League["games"][number][]): void {
  const uid = league.userTeamId;
  if (!uid) return;
  for (const g of games) {
    if (!g.result || (g.homeId !== uid && g.awayId !== uid)) continue;
    const opp = g.homeId === uid ? g.awayId : g.homeId;
    const gm = gmOf(league, opp);
    if (!gm) continue;
    const mine = g.homeId === uid ? g.result.homeScore : g.result.awayScore;
    const theirs = g.homeId === uid ? g.result.awayScore : g.result.homeScore;
    if (g.kind === "REGULAR") {
      const a = teamInfo(uid);
      const b = teamInfo(opp);
      const division = !!a && !!b && a.conference === b.conference && a.division === b.division;
      if (mine - theirs >= GM_MEMORY.blowoutMargin) note(league, gm, "BLOWOUT", GM_MEMORY.blowout, `Lost ${theirs}-${mine} to you`);
      else if (mine > theirs && division) note(league, gm, "DIVISION_LOSS", GM_MEMORY.divisionLoss, `Lost ${theirs}-${mine} to you in the division`);
      else if (theirs > mine) note(league, gm, "BEAT_YOU", GM_MEMORY.beatYou, `Beat you ${theirs}-${mine}`);
    } else if (g.kind !== "PRESEASON") {
      if (mine > theirs) {
        note(league, gm, "PLAYOFF_LOSS", GM_MEMORY.playoffLoss, `You knocked him out of the playoffs, ${mine}-${theirs}`);
        placeCall(league, gm, "SORE");
      } else if (theirs > mine) {
        note(league, gm, "PLAYOFF_WIN", GM_MEMORY.playoffWin, `Knocked you out of the playoffs, ${theirs}-${mine}`);
        placeCall(league, gm, "GLOAT");
      }
    }
  }
}

/** Trash talk before next week's game against a GM this cold or colder. */
function trashTalk(league: League): void {
  const uid = league.userTeamId;
  if (!uid || league.phase !== "REGULAR_SEASON") return;
  const next = league.games.find((g) => g.kind === "REGULAR" && g.week === league.week + 1 && (g.homeId === uid || g.awayId === uid));
  if (!next) return;
  const gm = gmOf(league, next.homeId === uid ? next.awayId : next.homeId);
  if (gm && gm.relation <= GM_CALLS.trashTalkRelation) placeCall(league, gm, "TRASH_TALK");
}

/** An ally tips the user off about a player on his team's block, once a season. */
function allyTip(league: League): void {
  if (!league.userTeamId || !league.tradingOpen) return;
  const allies = gmState(league).gms.filter((g) => g.teamId && g.relation >= GM_CALLS.tipRelation && g.tipSeason !== league.season);
  for (const gm of allies) {
    const best = league.players
      .filter((p) => p.teamId === gm.teamId && !p.practiceSquad && !p.injury)
      .sort((a, b) => b.ovr - a.ovr || (a.id < b.id ? -1 : 1))
      .find((p) => p.age >= 27 && p.ovr >= 75);
    if (!best) continue;
    gm.tipSeason = league.season;
    placeCall(league, gm, "TIP", { playerId: best.id, vars: { player: `${best.firstName} ${best.lastName}` } });
    return;
  }
}

/** Section 9: the weekly step (after the stories): memories from the week, then calls. */
export function gmWeek(league: League): void {
  if (!league.userTeamId) return;
  gmState(league);
  scanSignings(league);
  scanGames(league, league.games.filter((g) => g.kind === "REGULAR" && g.week === league.week));
  pitchCalls(league);
  trashTalk(league);
  if (league.week % 4 === 2) allyTip(league);
}

/** After each playoff round. */
export function gmPlayoffRound(league: League, games: readonly League["games"][number][]): void {
  if (!league.userTeamId) return;
  gmState(league);
  scanGames(league, games);
}

/** Offseason steps (after AI trades and free agency days): signings and offer calls. */
export function gmNotice(league: League): void {
  if (!league.userTeamId) return;
  gmState(league);
  scanSignings(league);
  pitchCalls(league);
}

// --- Jobs (section 8) -----------------------------------------------------------------------------------

function leaveJob(league: League, gm: Gm, fired: boolean): void {
  const stint = gm.career.find((c) => c.to === null);
  if (stint) {
    stint.to = league.season;
    stint.fired = fired;
  }
  gm.teamId = null;
  gm.outSince = league.season;
  gm.heat = 0;
}

function news(league: League, text: string, links: { kind: "team"; id: string; label: string }[]): void {
  league.coaching.news.push({ season: league.season, kind: "GM", text, links });
}

/**
 * Section 8, after the owner review: each GM's job heat from the season (record, playoffs, a fired head
 * coach), firings, then the yearly aging and retirements. A fired GM who feels strongly about the user calls.
 */
export function gmReview(league: League): void {
  const st = gmState(league);
  const s = league.season;
  const H = GM_JOBS.heat;
  for (const gm of st.gms) {
    if (gm.retired || !gm.teamId) continue;
    const r = league.coaching.teamSeasons[gm.teamId];
    if (!r || r.season !== s) continue;
    const games = r.w + r.l + r.t;
    const pct = games ? (r.w + r.t / 2) / games : 0.5;
    let add = 0;
    if (r.l > r.w) add += H.losing;
    if (pct < H.awfulPct) add += H.awful;
    add += r.playoffs ? H.playoffs : H.missed;
    if (r.confGame) add += H.confGame;
    if (league.championId === gm.teamId) add += H.champion;
    if (league.coaching.openings.includes(gm.teamId)) add += H.coachFired;
    gm.heat = Math.max(0, Math.round(gm.heat * GM_JOBS.heatCarry + add));
    const stint = gm.career.find((c) => c.to === null);
    const tenure = stint ? s - stint.from + 1 : 99;
    if (tenure < GM_JOBS.minTenure) continue;
    const rng = rngFor(league.seed, "gm-fire", gm.id, s);
    const fire = gm.heat >= GM_JOBS.fireHeat || (gm.heat >= GM_JOBS.hotSeatHeat && rng.next() < GM_JOBS.hotSeatChance);
    if (!fire) continue;
    const teamId = gm.teamId;
    news(league, `The ${teamName(teamId)} fired general manager ${gm.name}`, [{ kind: "team", id: teamId, label: teamName(teamId) }]);
    if (Math.abs(gm.relation) >= GM_CALLS.farewellRelation) placeCall(league, gm, "FAREWELL");
    leaveJob(league, gm, true);
  }
  for (const gm of st.gms) {
    if (gm.retired) continue;
    gm.age++;
    const out = gm.teamId === null && gm.outSince !== undefined ? s - gm.outSince : 0;
    const rng = rngFor(league.seed, "gm-retire", gm.id, s);
    if (gm.teamId === null && (out >= GM_JOBS.maxSeasonsOut || (gm.age >= GM_JOBS.retireAge && rng.next() < GM_JOBS.retireChance))) gm.retired = true;
    else if (gm.teamId && gm.age >= GM_JOBS.retireAge + 4 && rng.next() < GM_JOBS.retireChance) {
      const teamId = gm.teamId;
      news(league, `${gm.name} retired as general manager of the ${teamName(teamId)}`, [{ kind: "team", id: teamId, label: teamName(teamId) }]);
      leaveJob(league, gm, false);
      gm.retired = true;
    }
  }
}

const teamName = (id: string) => {
  const t = teamInfo(id);
  return t ? `${t.city} ${t.nickname}` : id;
};

/** Section 3: the new league year: every GM lets go of part of what he feels. */
export function gmNewYear(league: League): void {
  if (!league.gms) return;
  for (const gm of league.gms.gms) forgive(gm);
}

/** Hire a GM for an opening: an out-of-work GM at GM_JOBS.rehireChance (never one this team fired lately), else a new one. */
function hireGm(league: League, teamId: string, rng: Rng): Gm {
  const st = gmState(league);
  const s = league.season;
  const pool = st.gms
    .filter((g) => !g.retired && g.teamId === null && g.age <= GM_JOBS.retireAge - 2)
    .filter((g) => !g.career.some((c) => c.teamId === teamId && c.fired && c.to !== null && s - c.to < GM_JOBS.noReturnSeasons))
    .map((g) => ({ g, score: careerScore(league, g) + (g.memories.length ? 0.1 : 0) }))
    .sort((a, b) => b.score - a.score || (a.g.id < b.g.id ? -1 : 1));
  let gm: Gm;
  if (pool.length && rng.next() < GM_JOBS.rehireChance) gm = pool[0]!.g;
  else {
    gm = newGm(st, rng);
    st.gms.push(gm);
  }
  gm.teamId = teamId;
  gm.heat = 0;
  delete gm.outSince;
  gm.career.push({ teamId, from: s, to: null, fired: false });
  return gm;
}

/** A GM's playoff-weighted record across his jobs, from the team seasons kept in history. */
function careerScore(league: League, gm: Gm): number {
  let w = 0;
  let g = 0;
  for (const stint of gm.career) {
    for (const row of league.teamHistory) {
      if (row.teamId !== stint.teamId || row.season < stint.from || (stint.to !== null && row.season > stint.to)) continue;
      w += row.w + (row.playoffs !== "MISSED" ? 2 : 0);
      g += row.w + row.l + row.t;
    }
  }
  return g ? w / g : 0.4;
}

/**
 * Section 8, at the coaching hires: every team without a GM hires one. A GM with a history with the user
 * phones him from his new office.
 */
export function gmHiring(league: League): void {
  // The user took another team's job: its GM steps aside (he goes to the pool with his memories).
  for (const gm of gmState(league).gms) if (gm.teamId && gm.teamId === league.userTeamId) leaveJob(league, gm, false);
  for (const team of league.teams) {
    if (team.id === league.userTeamId || gmOf(league, team.id)) continue;
    const gm = hireGm(league, team.id, rngFor(league.seed, "gm-hire", team.id, league.season));
    const back = gm.career.length > 1;
    news(league, `The ${teamName(team.id)} hired ${gm.name} as general manager${back ? `, his ${ordinal(gm.career.length)} GM job` : ""}`, [{ kind: "team", id: team.id, label: teamName(team.id) }]);
    if (back && gm.memories.length) placeCall(league, gm, "NEW_JOB");
  }
}

function ordinal(n: number): string {
  return `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;
}

// --- Staff raids (section 6) ------------------------------------------------------------------------------

/**
 * After the staff review: a feuding GM always goes after one of the user's coordinators; others at their
 * personality's raid chance. One raid a season. The user answers Keep (a raise) or Let go on the call or
 * the Staff screen; the move happens at the coaching hires.
 */
export function gmRaids(league: League): void {
  const uid = league.userTeamId;
  const staff = league.coaching.staff;
  if (!uid || !staff) return;
  const mine = Object.values(teamStaff(league, uid)).filter((c): c is Coordinator => !!c && TIERS.indexOf(c.tier) >= GM_RAID.minTier);
  if (!mine.length) return;
  const taken = new Set(staff.poach.map((o) => o.coordinatorId));
  const gms = gmState(league).gms.filter((g) => g.teamId && !g.retired).sort((a, b) => a.relation - b.relation || (a.id < b.id ? -1 : 1));
  for (const gm of gms) {
    const rng = rngFor(league.seed, "gm-raid", gm.id, league.season);
    if (!isFeud(gm) && rng.next() >= GM_PERSONALITIES[gm.personality].raid) continue;
    const target = [...mine].sort((a, b) => TIERS.indexOf(b.tier) - TIERS.indexOf(a.tier) || (a.id < b.id ? -1 : 1)).find((c) => !taken.has(c.id));
    if (!target) return;
    staff.poach.push({ coordinatorId: target.id, teamId: gm.teamId!, season: league.season, answer: null, raid: true });
    placeCall(league, gm, "RAID", { coordinatorId: target.id, vars: { coord: `${target.role} ${target.name}` } });
    return;
  }
}

/** Section 6, at the coaching hires: settle raids. Let go (the default): he joins the raider with his raise. */
export function settleRaids(league: League): void {
  const st = league.coaching.staff;
  if (!st) return;
  for (const offer of st.poach.filter((o) => o.raid)) {
    const c = coordinatorById(league, offer.coordinatorId);
    const gm = gmOf(league, offer.teamId);
    const team = league.teams.find((t) => t.id === offer.teamId);
    if (!c || !team || c.retired || c.teamId !== league.userTeamId) continue;
    if (offer.answer === "KEEP") {
      if (gm) note(league, gm, "KEPT_STAFF", GM_MEMORY.keptStaff, `You kept ${c.name} from him`);
      continue;
    }
    const raise = raidRaise(c);
    const theirs = teamStaff(league, team.id)[c.role];
    if (theirs) release(league, theirs, false);
    release(league, c, false);
    c.salary += raise;
    placeCoordinator(league, c, team, COORDINATOR_DEAL.userYears);
    if (gm) note(league, gm, "LET_STAFF_GO", GM_MEMORY.letStaffGo, `You let ${c.name} join his staff`);
    news(league, `The ${teamName(team.id)} hired ${c.role} ${c.name} away from the ${teamName(league.userTeamId!)}`, [{ kind: "team", id: team.id, label: teamName(team.id) }]);
  }
  st.poach = st.poach.filter((o) => !o.raid);
  refreshStaff(league);
}

// --- Revenge in free agency (section 7) -------------------------------------------------------------------

/** Feuding GMs whose personality takes revenge (Shark, Hothead, Raider). */
function avengers(league: League): Gm[] {
  if (!league.userTeamId || !league.gms) return [];
  return league.gms.gms.filter((g) => g.teamId && !g.retired && isFeud(g) && GM_PERSONALITIES[g.personality].revenge);
}

/** At the Frenzy's start: each avenger phones the user. */
export function gmFrenzyStart(league: League): void {
  for (const gm of avengers(league)) placeCall(league, gm, "REVENGE");
}

/** Section 7: offer score interest for avengers' offers on players the user is bidding on (scoreOffer reads it). */
export function revengeInterest(league: League): Map<string, number> {
  return new Map(avengers(league).map((g) => [g.teamId!, GM_REVENGE.interest]));
}

/**
 * Section 7, each Frenzy tick (after the AI's own moves): an avenger with no offer on the user's best
 * target tops the user's offer (×overbid, at most maxMarketShare of market), up to perFrenzy players a Frenzy.
 */
export function revengeTick(league: League): (fc: FaContext, tick: number) => void {
  return (fc, tick) => {
    const uid = league.userTeamId;
    const teams = avengers(league);
    if (!uid || !teams.length) return;
    const st = gmState(league);
    if (st.revenge?.season !== league.season) st.revenge = { season: league.season, playerIds: [] };
    const done = st.revenge;
    const targets = Object.values(fc.fa.pool)
      .map((s) => ({ s, mine: offersFor(fc, s.playerId).find((o) => o.teamId === uid) }))
      .filter((x) => !!x.mine && !done.playerIds.includes(x.s.playerId))
      .sort((a, b) => (fc.byId.get(b.s.playerId)?.ovr ?? 0) - (fc.byId.get(a.s.playerId)?.ovr ?? 0));
    for (const { s, mine } of targets) {
      if (done.playerIds.length >= GM_REVENGE.perFrenzy) return;
      for (const gm of teams) {
        if (offersFor(fc, s.playerId).some((o) => o.teamId === gm.teamId)) continue;
        const want = Math.floor(Math.min(apy(mine!.contract) * GM_REVENGE.overbid, s.marketAPY * GM_REVENGE.maxMarketShare));
        const c = aiContract(fc, s, want);
        if (offerProblem(fc, gm.teamId!, s, c)) continue;
        if (placeOffer(fc, gm.teamId!, s.playerId, c, tick) === null) {
          done.playerIds.push(s.playerId);
          break;
        }
      }
    }
  };
}

// --- The user's moves to a new team ------------------------------------------------------------------------

/** For tests and the GM screen: clamp and set a GM's relation directly. */
export function setRelation(gm: Gm, r: number): void {
  gm.relation = clampRelation(r);
}

