// The top bar on every screen (specs/11-ui.md section 3; mockup Home.dc.html; QUESTIONS spec 11 item 24).
import { ringingView, type CallView } from "./gms";
import { ADVANCE_LABELS, BYE_WEEK_LABEL, DRAFT_LABELS, FRENZY_TICKS, GAME_NAME, PRESEASON_GAMES, ROSTER_MAX_SEASON, SEASON_WEEKS, TRADE_DEADLINE_AFTER_WEEK, SIM_TO_DEADLINE_STOPS_AFTER_WEEK } from "../../config/config";
import { userActive, userStillPlaying } from "../../core/league/userRoster";
import { TEAMS, logoOf } from "../../config/teams";
import type { TeamLogo } from "../../core/model/types";
import { shownOvr } from "../../core/ratings/ovr";
import { hasWeekToPlay, PHASES, userGameDone, userGameThisWeek, userPracticeDone } from "../../core/league/league";
import { weeksLeft } from "./simProgress";
import { onClock } from "../../core/draft";
import { liveDraftRun, userOnClock } from "../../core/league/draftSteps";
import type { ViewContext } from "./context";
import { money, ordinal, phaseLabel, record, STYLE_NAMES, title } from "./format";
import { gameLink, playerLink, screenLink, seasonLink, teamLink, type Link } from "./links";
import { assetView, type AssetView } from "./assets";
import { lastUpgradeStep, readyPlayers, type ReadyPlayer, type UpgradeLine } from "./upgrades";
import { canSpendCsp } from "../../core/coaching/tree";
import { bigEvent, type BigEvent } from "./events";
import { nextLabel } from "./simProgress";
import { rosterGateView, type RosterGateView } from "./rosterMoves";

/**
 * A blocking event (section 3): opens as a pop-up over any screen. Every one has a way to let the
 * game decide (QUESTIONS spec 11 item 21).
 */
export type BlockingView = DraftBlocking | RosterGateView | {
  key: string;
  kind: "OFFER";
  title: string;
  from: Link;
  get: AssetView[];
  give: AssetView[];
  hint: string | null;
  /** The offer's id, for the accept and decline commands. */
  id: string;
};

/** The user's draft pick is up (spec 11 section 5.13). */
export type DraftBlocking = { key: string; kind: "DRAFT" | "CAMP"; title: string; line: string };

export type AdvanceTarget = "nextWeek" | "game" | "week" | "weekAndAdvance" | "deadline" | "regularSeasonEnd" | "phase" | "draftPick" | "myPick" | "roundEnd" | "draftEnd";

/** A sim choice on the week clock. `broadcast`: it plays only the user's next game, so the UI shows
 * that game as a TV broadcast instead of the league light show (Ian, 2026-12-03, idea 1). */
export interface ClockButton {
  target: AdvanceTarget;
  label: string;
  broadcast: boolean;
  /** Said before it runs (Ian, 2026-12-09): what it will sim, and practice not yet run. */
  confirm?: SimConfirm | null;
}

/**
 * Ian, 2026-12-09: "if it is going to sim the week it should tell you that". Shown before a sim that
 * plays more than the label might suggest, or while this week's practice hasn't been run.
 */
export interface SimConfirm {
  title: string;
  lines: string[];
  /** The button that runs it. */
  go: string;
  /** This week's practice hasn't been run: offer "Go to Practice" too. */
  practice: boolean;
}

export interface WeekClock {
  /** "Week 3", "Preseason game 2", "Wild Card round". */
  title: string;
  steps: { label: string; state: "done" | "now" | "next" }[];
  primary: ClockButton;
  secondary: ClockButton | null;
}

/** One game on the league score strip (Sports Desk look, Ian 2026-12-01). */
export interface StripGame {
  id: string;
  away: { abbrev: string; score: number | null; won: boolean };
  home: { abbrev: string; score: number | null; won: boolean };
  mine: boolean;
  link: Link;
}

export interface ShellView {
  /** The league score strip: the latest round of finals, or the next round's games before any are played. */
  scores: { label: string; final: boolean; games: StripGame[] } | null;
  gameName: string;
  team: { link: Link; colors: [string, string]; logo: TeamLogo; line: string; abbrev: string; city: string; name: string } | null;
  season: Link;
  when: string;
  capSpace: string | null;
  coach: string | null;
  /** Playtest 4: unspent CSP he can use now, shown as a badge in the top bar that opens the Coach screen. */
  coachUpgrade: { csp: number; link: Link } | null;
  advance: { label: string; options: { target: AdvanceTarget; label: string; confirm?: SimConfirm | null }[] };
  /** The week clock on the team banner (Ian, 2026-12-03, idea 4): where you are in the week, and the
   * week's two choices as two buttons. Null outside game weeks (the offseason keeps the one button). */
  weekClock: WeekClock | null;
  blocking: BlockingView | null;
  /** Teams with a logo other than their default (relocated or redesigned), for every logo on screen. */
  customLogos: Record<string, { logo: TeamLogo; abbrev: string; colors: [string, string] }>;
  /** The weekly upgrade pop-up (playtest 1 item 15; week-to-week notes v1): points earned and players ready. */
  upgrades: { key: string; step: number; lines: UpgradeLine[]; ready: ReadyPlayer[] } | null;
  /** Ian's UI notes v1: who has upgrades is easy to miss, so the top bar shows a badge on every screen. */
  upgradesReady: { players: number; points: number; link: Link } | null;
  /** Ian's UI notes v1: a pop-up when a free agent signs with you during a sim. */
  signings: SigningsPopup | null;
  /** The Frenzy bar under the top bar on every screen while free agency's Frenzy is on (Ian, 2026-12-02). */
  frenzy: ShellFrenzy | null;
  /** Draft Night, Super Bowl week or Awards Night, when one can be watched now (spec 11 section 3e). */
  bigEvent: BigEvent | null;
  /** Rival GMs on the phone (spec 15 section 5), oldest first; empty when Settings turns calls off. */
  calls: CallView[];
}

export interface SigningsPopup {
  key: string;
  when: string;
  signed: { key: string; player: Link; pos: string; ovr: number; age: number; deal: string; claim: boolean }[];
  missed: { key: string; player: Link; pos: string; ovr: number; team: string }[];
}

/** What the global Frenzy clock needs: the clock runs in the page, the ticks run in the worker. */
export interface ShellFrenzy {
  stage: "PRIVATE" | "LIVE";
  /** Ties the page's clock to this league year's Frenzy. */
  key: string;
  ticksRemaining: number;
  secondsPerTick: number;
  paused: boolean;
  /** How far into the current Frenzy minute the clock was when paused (ms), so Resume carries on. */
  tickElapsedMs: number;
  canAct: boolean;
  /** An RFA offer sheet waiting for the user's Match or Decline (the Frenzy is paused until then). */
  pendingMatch: boolean;
  /** The user's live offers, and Settings → Auto free agency. */
  offers: number;
  auto: boolean;
}

function frenzyBar(ctx: ViewContext, uid: string | null): ShellFrenzy | null {
  const l = ctx.league;
  const fa = l.fa;
  if (!uid || l.phase !== "FA_FRENZY" || !fa || fa.season !== l.season || fa.frenzy.stage === "DONE") return null;
  const f = fa.frenzy;
  return {
    stage: f.stage === "LIVE" ? "LIVE" : "PRIVATE",
    key: `${l.seed}-${fa.season}`,
    ticksRemaining: f.ticksRemaining,
    secondsPerTick: (f.lengthMinutes * 60) / FRENZY_TICKS,
    paused: f.paused,
    tickElapsedMs: f.paused ? (f.tickElapsedMs ?? 0) : 0,
    canAct: f.stage !== "LIVE" || (f.lastActionTick[uid] !== f.ticksRemaining && !fa.queuedUser),
    pendingMatch: !!f.pendingMatch,
    offers: fa.offers.filter((o) => o.status === "ACTIVE" && o.teamId === uid).length,
    auto: l.settings?.autoFreeAgency === true,
  };
}

export function shellView(ctx: ViewContext): ShellView {
  const l = ctx.league;
  const uid = l.userTeamId;
  let team: ShellView["team"] = null;
  if (uid) {
    const info = TEAMS.find((t) => t.id === uid)!;
    const st = ctx.standings.get(uid)!;
    team = {
      link: teamLink(uid),
      colors: [...ctx.team(uid).colors] as [string, string],
      logo: logoOf(ctx.team(uid)),
      abbrev: ctx.team(uid).abbrev,
      city: ctx.team(uid).city,
      name: ctx.team(uid).nickname,
      // Before anyone has played a regular-season game every team is 0-0, so a division place means nothing.
      line: st.overall.w + st.overall.l + st.overall.t === 0 && !ctx.league.games.some((g) => g.season === ctx.league.season && g.kind === "REGULAR" && g.result) ? `${record(st.overall)} · ${info.conference} ${title(info.division)}` : `${record(st.overall)} · ${ordinal(ctx.divisionPlace(uid))} ${info.conference} ${title(info.division)}`,
    };
  }
  const coach = uid ? ctx.coachOf(uid) : undefined;
  return {
    gameName: GAME_NAME,
    scores: scoreStrip(ctx),
    team,
    season: seasonLink(l.season),
    when: weekLabel(ctx),
    capSpace: uid ? money(ctx.capRoom(uid)) : null,
    coach: coach ? `Coach Lv ${coach.level} · ${STYLE_NAMES[coach.style]} ${title(coach.styleTier)}` : null,
    coachUpgrade: coach && canSpendCsp(coach) ? { csp: coach.cspAvailable, link: screenLink("/coach", `Upgrade ready · ${coach.cspAvailable} CSP`) } : null,
    advance: advanceMenu(ctx),
    weekClock: weekClock(ctx),
    blocking: uid ? blockingEvent(ctx, uid) : null,
    customLogos: Object.fromEntries(l.teams.filter((t) => t.logo || t.relocations?.length).map((t) => [t.id, { logo: logoOf(t), abbrev: t.abbrev, colors: [...t.colors] as [string, string] }])),
    upgrades: uid ? lastUpgradeStep(ctx) : null,
    upgradesReady: uid ? upgradesBadge(ctx) : null,
    signings: uid ? signingsPopup(ctx) : null,
    frenzy: frenzyBar(ctx, uid),
    bigEvent: bigEvent(ctx),
    calls: l.settings?.gmCalls === false ? [] : ringingView(ctx),
  };
}

function signingsPopup(ctx: ViewContext): SigningsPopup | null {
  const n = ctx.league.signingNews;
  if (!n || !n.key.startsWith(`${ctx.league.season}-`)) return null;
  const byId = new Map(ctx.league.players.map((p) => [p.id, p]));
  const signed: SigningsPopup["signed"] = [];
  for (const s of n.signed) {
    const p = byId.get(s.playerId);
    if (!p) continue;
    signed.push({
      key: p.id, player: playerLink(p), pos: p.position, ovr: shownOvr(p.ovr), age: p.age,
      // Average per year with the signing bonus, as the free agency screen shows it.
      deal: `${s.years} yr${s.years === 1 ? "" : "s"}, ${money(s.salaryPerYear + Math.round((s.signingBonus ?? 0) / Math.max(1, s.years)))}/yr`, claim: s.kind === "CLAIM",
    });
  }
  const missed: SigningsPopup["missed"] = [];
  for (const m of n.missed) {
    const p = byId.get(m.playerId);
    if (!p) continue;
    const t = ctx.team(m.teamId);
    missed.push({ key: p.id, player: playerLink(p), pos: p.position, ovr: shownOvr(p.ovr), team: `${t.city} ${t.nickname}` });
  }
  if (!signed.length && !missed.length) return null;
  return { key: n.key, when: n.when, signed, missed };
}

function upgradesBadge(ctx: ViewContext): ShellView["upgradesReady"] {
  const ready = readyPlayers(ctx);
  if (!ready.length) return null;
  const points = ready.reduce((a, r) => a + r.points, 0);
  return { players: ready.length, points, link: screenLink("/upgrades", `${ready.length} upgrade${ready.length === 1 ? "" : "s"} ready`) };
}

export function blockingEvent(ctx: ViewContext, uid: string): BlockingView | null {
  // Playtest 5: injured reserve and over-53 pop-ups hold the sim until the roster is legal.
  const gate = rosterGateView(ctx);
  if (gate) return gate;
  const camp = ctx.league.userCamp;
  if (ctx.league.phase === "TRAINING_CAMP" && camp && !camp.ran && camp.season === ctx.league.season) {
    return { key: `camp-${camp.season}`, kind: "CAMP", title: "Training camp is open", line: "Assign your camps in Training Camp, or let your staff fill your slots by the AI's priority list. Advancing without running camp auto-fills and runs it." };
  }
  const run = liveDraftRun(ctx.league);
  if (run && userOnClock(ctx.league)) {
    const { slot } = onClock(run);
    return { key: `draft-${slot.overall}`, kind: "DRAFT", title: "You're on the clock", line: `Round ${slot.round}, pick ${slot.overall}. Make your pick in the Draft Room, or let the game pick for you.` };
  }
  const offer = !ctx.league.tradingOpen ? undefined : ctx.league.trades.proposals.find((p) => p.status === "PROPOSED" && p.createdBy === "AI" && p.teamIds.includes(uid));
  if (offer) {
    const other = offer.teamIds.find((t) => t !== uid)!;
    return {
      key: `offer-${offer.id}`, kind: "OFFER", id: offer.id, title: `Trade offer: ${ctx.team(other).city} ${ctx.team(other).nickname}`, from: teamLink(other),
      get: offer.assets.filter((a) => a.toTeamId === uid).map((a) => assetView(ctx, a)),
      give: offer.assets.filter((a) => a.fromTeamId === uid).map((a) => assetView(ctx, a)),
      hint: offer.evaluation.hint ?? null,
    };
  }
  return null;
}

/** The calendar in the top bar: a week is either before its games or in its post-game (playtest 1 item 5). */
function weekLabel(ctx: ViewContext): string {
  const l = ctx.league;
  if (l.phase === "PRESEASON" && l.preWeek !== undefined) return hasWeekToPlay(l) ? `Preseason Week ${l.preWeek + 1}` : "Preseason · Cut-down day";
  if (l.phase !== "REGULAR_SEASON") return phaseLabel(l.phase);
  if (postGame(ctx)) return `Week ${l.week} · ${hadBye(ctx, l.week) ? "Bye" : "Post-game"}`;
  if (byeWeek(ctx)) return `Week ${byeWeek(ctx)}: Bye`;
  // Bug hunt 3: after Week 18 there is no "Week 19".
  if (l.week >= SEASON_WEEKS) return "Regular season over";
  return `Week ${l.week + 1}`;
}

/**
 * The week's games are played and the user hasn't advanced yet (playtest 1 item 5): results, scouting
 * and the depth chart wait here until "Advance to Week N+1".
 */
export function postGame(ctx: ViewContext): boolean {
  const l = ctx.league;
  return l.phase === "REGULAR_SEASON" && l.week > 0 && l.week < SEASON_WEEKS && !l.weekStarted;
}

/** The coming week, when the user's team has it off (null otherwise). */
/** The user's team had no game in this (played) regular-season week. */
function hadBye(ctx: ViewContext, week: number): boolean {
  const uid = ctx.league.userTeamId;
  return !!uid && week > 0 && !ctx.league.games.some((g) => g.kind === "REGULAR" && g.week === week && (g.homeId === uid || g.awayId === uid));
}

export function byeWeek(ctx: ViewContext): number | null {
  const l = ctx.league;
  const uid = l.userTeamId;
  if (!uid || l.phase !== "REGULAR_SEASON" || l.week >= SEASON_WEEKS) return null;
  const week = l.week + 1;
  return l.games.some((g) => g.kind === "REGULAR" && g.week === week && (g.homeId === uid || g.awayId === uid)) ? null : week;
}

/** Section 3: the label follows the calendar; the menu lists only the targets that make sense now. */
export function advanceMenu(ctx: ViewContext): ShellView["advance"] {
  const l = ctx.league;
  const labels = ADVANCE_LABELS[l.phase];
  const weeks = hasWeekToPlay(l);
  const options: ShellView["advance"]["options"] = [];
  const bye = byeWeek(ctx);
  if (l.liveDraft) {
    // The draft is open (spec 11 section 5.13): on the clock, Advance lets the game pick for you.
    const label = userOnClock(l) ? DRAFT_LABELS.autoPick : DRAFT_LABELS.toMyPick;
    if (!userOnClock(l)) options.push({ target: "draftPick", label: DRAFT_LABELS.onePick });
    options.push({ target: "myPick", label }, { target: "roundEnd", label: DRAFT_LABELS.toRoundEnd }, { target: "draftEnd", label: DRAFT_LABELS.toEnd });
    options.push({ target: "phase", label: `To next phase (${phaseLabel(nextPhase(l.phase))})` });
    return { label, options };
  }
  // Ian's week-to-week notes v1: two clear steps. "Sim game" plays this week's game and stops in the
  // post-game (next week's matchup stays hidden); "Advance week" moves the calendar on. Advancing before
  // the game is played sims it first, then advances.
  if (postGame(ctx)) {
    const label = `Advance to Week ${l.week + 1}`;
    options.push({ target: "nextWeek", label });
    if (l.week < SIM_TO_DEADLINE_STOPS_AFTER_WEEK) options.push({ target: "deadline", label: "Sim to the trade deadline" });
    options.push({ target: "regularSeasonEnd", label: "Sim to end of regular season" });
    options.push({ target: "phase", label: `To next phase (${phaseLabel(nextPhase(l.phase))})` });
    return { label, options };
  }
  // Ian, 2026-12-09: "Play my game" plays only his game; the week's other games are their own step,
  // and every choice says what it sims.
  const mine = userGameThisWeek(l);
  const mid = userGameDone(l);
  const name = nextLabel(l);
  const vs = mine ? `${mine.homeId === l.userTeamId ? "vs" : "at"} ${ctx.team(mine.homeId === l.userTeamId ? mine.awayId : mine.homeId).nickname}` : "";
  const add = (target: AdvanceTarget, label: string) => options.push({ target, label, confirm: simConfirm(ctx, target) });
  if (weeks && (l.phase === "REGULAR_SEASON" || l.phase === "PRESEASON" || l.phase === "PLAYOFFS")) {
    const week = l.week + 1;
    if (mine) add("game", `Play my game only (${vs})`);
    add("week", mid ? `Sim rest of ${name}` : bye ? `Sim ${name} (bye)` : `Sim all ${name} games${mine ? " (yours too)" : ""}`);
    if (l.phase === "REGULAR_SEASON") {
      if (week < SEASON_WEEKS) add("weekAndAdvance", `${mid ? `Sim rest of ${name}` : `Sim all ${name} games`} and go to Week ${week + 1}`);
      if (l.week < SIM_TO_DEADLINE_STOPS_AFTER_WEEK) add("deadline", "Sim to the trade deadline");
      add("regularSeasonEnd", "Sim to end of regular season");
    }
  }
  options.push({ target: "phase", label: `To next phase (${phaseLabel(nextPhase(l.phase))})` });
  if (l.phase === "REGULAR_SEASON" && weeks) return { label: options[0]!.label, options };
  // Cut-down day with the roster already at 53: there's nothing left to cut.
  if (l.phase === "PRESEASON" && !weeks && l.userTeamId && userActive(l).length <= ROSTER_MAX_SEASON) return { label: "Start the season", options };
  return { label: bye && weeks ? BYE_WEEK_LABEL : weeks && labels.inWeeks ? labels.inWeeks : labels.done, options };
}

/** The user's unplayed game in the coming week or round, if they have one. */
export function nextUserGame(ctx: ViewContext): import("../../core/league/types").Game | null {
  const l = ctx.league;
  const uid = l.userTeamId;
  if (!uid || !hasWeekToPlay(l)) return null;
  const mine = (g: { homeId: string; awayId: string; result?: unknown }) => !g.result && (g.homeId === uid || g.awayId === uid);
  if (l.phase === "PRESEASON") return l.preseasonGames.find((g) => g.week === (l.preWeek ?? 0) + 1 && mine(g)) ?? null;
  if (l.phase === "REGULAR_SEASON") return postGame(ctx) ? null : (l.games.find((g) => g.kind === "REGULAR" && g.week === l.week + 1 && mine(g)) ?? null);
  if (l.phase === "PLAYOFFS") return l.games.find((g) => g.kind !== "REGULAR" && mine(g)) ?? null;
  return null;
}

/**
 * The week clock (Ian, 2026-12-03; reworked 2026-12-09): Practice, Your game, League games, next week.
 * Before the game the banner offers "Kick off vs X" (only your game, as a broadcast) and "Sim all Week N
 * games"; after your game, "Sim rest of Week N"; after the week, "Advance to Week N+1". Bye weeks and
 * rounds without the user sim the week. Practice is its own step: run it on the Practice screen.
 */
export function weekClock(ctx: ViewContext): WeekClock | null {
  const l = ctx.league;
  const uid = l.userTeamId;
  if (!uid || l.liveDraft) return null;
  const btn = (target: AdvanceTarget, label: string, broadcast = false): ClockButton => ({ target, label, broadcast, confirm: simConfirm(ctx, target) });
  const practiced = userPracticeDone(l);
  // How far into the week: 0 practice, 1 your game, 2 the league's games, 3 the week is done.
  const steps = (at: 0 | 1 | 2 | 3, game: string, next: string): WeekClock["steps"] =>
    ["Practice", game, "League games", next].map((label, i) => ({
      label,
      state: i < at || (i === 0 && practiced) ? "done" : i === at ? "now" : "next",
    }));
  const g = userGameThisWeek(l);
  const mid = userGameDone(l);
  const name = nextLabel(l);
  const kick = (): ClockButton | null => {
    if (!g) return null;
    const home = g.homeId === uid;
    return btn("game", `Kick off ${home ? "vs" : "at"} ${ctx.team(home ? g.awayId : g.homeId).nickname}`, true);
  };
  const at = (): 0 | 1 | 2 => (mid ? 2 : practiced ? 1 : 0);
  if (l.phase === "REGULAR_SEASON") {
    if (postGame(ctx)) {
      return { title: `Week ${l.week}`, steps: steps(3, hadBye(ctx, l.week) ? "Bye" : "Your game", `Week ${l.week + 1}`).map((x) => ({ ...x, state: x.label.startsWith("Week") ? "now" : "done" })), primary: { target: "nextWeek", label: `Advance to Week ${l.week + 1}`, broadcast: false }, secondary: null };
    }
    if (!hasWeekToPlay(l)) return null;
    const week = l.week + 1;
    const next = week < SEASON_WEEKS ? `Week ${week + 1}` : "Playoffs";
    const bye = byeWeek(ctx);
    if (bye) {
      const skip = week < SEASON_WEEKS ? btn("weekAndAdvance", `Sim bye and go to Week ${week + 1}`) : null;
      return { title: `Week ${week} · Bye`, steps: steps(practiced ? 2 : 0, "Bye", next), primary: btn("week", `Sim Week ${week} (bye)`), secondary: skip };
    }
    if (mid) {
      const skip = week < SEASON_WEEKS ? btn("weekAndAdvance", `Sim rest and go to Week ${week + 1}`) : null;
      return { title: `Week ${week}`, steps: steps(2, "Your game", next), primary: btn("week", `Sim rest of Week ${week}`), secondary: skip };
    }
    return { title: `Week ${week}`, steps: steps(at(), "Your game", next), primary: kick()!, secondary: btn("week", `Sim all Week ${week} games`) };
  }
  if (l.phase === "PRESEASON" && hasWeekToPlay(l)) {
    const n = (l.preWeek ?? 0) + 1;
    const next = n < PRESEASON_GAMES ? `Preseason ${n + 1}` : "Cut-down day";
    const primary = mid ? btn("week", `Sim rest of preseason week ${n}`) : (kick() ?? btn("week", `Sim preseason week ${n}`));
    return { title: `Preseason game ${n}`, steps: steps(at(), "Your game", next), primary, secondary: { target: "phase", label: "Skip to the regular season", broadcast: false } };
  }
  if (l.phase === "PLAYOFFS" && hasWeekToPlay(l)) {
    const primary = mid ? btn("week", `Sim rest of the ${name} round`) : (kick() ?? btn("week", `Sim the ${name} round`));
    // Bug hunt 3: a team out of the playoffs (or on a first-round bye) has no game to tick off.
    return { title: name, steps: steps(g || mid ? at() : 2, g || mid ? "Your game" : userStillPlaying(l) ? "Bye" : "No game", "Next round"), primary, secondary: g ? btn("week", `Sim the whole ${name} round`) : null };
  }
  return null;
}

/**
 * What a sim choice says before it runs (Ian, 2026-12-09). Asked when this week's practice hasn't been
 * run (unless the staff runs it, Settings), when "play my game" must sim a bye week first, when a week
 * sim includes his own game, and before multi-week sims.
 */
export function simConfirm(ctx: ViewContext, target: AdvanceTarget): SimConfirm | null {
  const l = ctx.league;
  const uid = l.userTeamId;
  if (!uid || !hasWeekToPlay(l) || postGame(ctx)) return null;
  const name = nextLabel(l);
  const mine = userGameThisWeek(l);
  const mid = userGameDone(l);
  // Bug hunt 3: a team knocked out (or never in) the playoffs has no practice to run.
  const askPractice = !l.settings?.autoPractice && !userPracticeDone(l) && !mid && !(l.phase === "PLAYOFFS" && !userStillPlaying(l));
  const practiceLine = `${name} practice hasn't been run. Run it on the Practice screen, or let your staff run it with your current settings.`;
  const lines: string[] = [];
  let title = "";
  let go = "";
  if (target === "game") {
    if (!mine) {
      title = `Sim ${mid ? `the rest of ${name}` : name} first?`;
      lines.push(`${mid ? `Your ${name} game is already played.` : `Your team has no game in ${name}.`} Playing your next game sims ${mid ? "the rest" : "all"} of ${name} first (every game, injuries, XP, free agency and trades), moves on to the next week, then plays only your game.`);
      go = `Sim ${name}, then play my game`;
    } else {
      if (!askPractice) return null;
      title = `Kick off: ${name}`;
      lines.push(`This plays only your game. The other ${name} games wait until you sim them.`);
      go = "Kick off";
    }
  } else if (target === "week" || target === "weekAndAdvance") {
    const after = target === "weekAndAdvance" ? ` Then the calendar moves on to Week ${l.week + 2}.` : "";
    if (mine) {
      title = `Sim all of ${name}?`;
      lines.push(`This plays your game too, without the broadcast, along with every other ${name} game, then runs the week: injuries, XP, free agency and trades.${after}`);
      go = target === "weekAndAdvance" ? `Sim ${name} and advance` : `Sim all of ${name}`;
    } else if (target === "weekAndAdvance") {
      title = `Sim ${name} and advance?`;
      lines.push(`This plays ${mid ? `the rest of ${name}` : `all of ${name}`} and runs the week.${after}`);
      go = `Sim and go to Week ${l.week + 2}`;
    } else {
      if (!askPractice || mid) return null;
      title = `Sim ${name}`;
      lines.push(`This plays every ${name} game and runs the week.`);
      go = `Sim ${name}`;
    }
  } else if (target === "deadline" || target === "regularSeasonEnd") {
    const weeks = target === "deadline" ? Math.max(0, SIM_TO_DEADLINE_STOPS_AFTER_WEEK - l.week) : weeksLeft(l);
    title = target === "deadline" ? "Sim to the trade deadline?" : "Sim to the end of the regular season?";
    lines.push(`This sims ${weeks} week${weeks === 1 ? "" : "s"}: every game, yours included, and each week's injuries, XP, free agency and trades.`);
    if (target === "deadline") lines.push(`It stops before Week ${TRADE_DEADLINE_AFTER_WEEK}, the last week you can trade. The deadline passes after Week ${TRADE_DEADLINE_AFTER_WEEK}'s games.`);
    if (!l.settings?.autoPractice) lines.push("Your staff runs your practice each week with your current settings.");
    go = `Sim ${weeks} week${weeks === 1 ? "" : "s"}`;
    return { title, lines, go, practice: false };
  } else return null;
  if (askPractice && (target !== "game" || mine)) lines.unshift(practiceLine);
  else if (target === "game" && !mine) return { title, lines, go, practice: false };
  return { title, lines, go: askPractice ? `${go} (staff runs practice)` : go, practice: askPractice };
}

export function nextPhase(phase: (typeof PHASES)[number]): string {
  return PHASES[(PHASES.indexOf(phase) + 1) % PHASES.length]!;
}

const ROUND_NAMES: Record<string, string> = { PRESEASON: "Preseason", WILD_CARD: "Wild Card", DIVISIONAL: "Divisional", CONFERENCE: "Conference", SUPER_BOWL: "Super Bowl" };

/** The latest round of this season with a final score, or the first round still to play when none has one. */
export function scoreStrip(ctx: ViewContext): ShellView["scores"] {
  const l = ctx.league;
  const order: Record<string, number> = { PRESEASON: 0, REGULAR: 1, WILD_CARD: 2, DIVISIONAL: 3, CONFERENCE: 4, SUPER_BOWL: 5 };
  const games = [...l.preseasonGames, ...l.games].filter((g) => g.season === l.season);
  const roundOf = (g: (typeof games)[number]) => order[g.kind]! * 100 + g.week;
  const played = games.filter((g) => g.result);
  const round = played.length ? Math.max(...played.map(roundOf)) : games.length ? Math.min(...games.map(roundOf)) : null;
  if (round === null) return null;
  const these = games.filter((g) => roundOf(g) === round);
  const first = these[0]!;
  const final = these.some((g) => g.result);
  const name = first.kind === "REGULAR" ? `Week ${first.week}` : first.kind === "PRESEASON" ? `Preseason ${first.week}` : ROUND_NAMES[first.kind]!;
  const uid = l.userTeamId;
  return {
    label: name,
    final,
    games: these
      .filter((g) => !final || g.result)
      .map((g) => {
        const r = g.result;
        const side = (id: string, score: number | null, other: number | null) => ({ abbrev: ctx.team(id).abbrev, score, won: score !== null && other !== null && score > other });
        return {
          id: g.id,
          away: side(g.awayId, r ? r.awayScore : null, r ? r.homeScore : null),
          home: side(g.homeId, r ? r.homeScore : null, r ? r.awayScore : null),
          mine: !!uid && (g.homeId === uid || g.awayId === uid),
          link: gameLink(g.id, r ? "Box score" : "Preview", !!r),
        };
      })
      .sort((a, b) => Number(b.mine) - Number(a.mine)),
  };
}
