// The top bar on every screen (specs/11-ui.md section 3; mockup Home.dc.html; QUESTIONS spec 11 item 24).
import { ADVANCE_LABELS, BYE_WEEK_LABEL, DRAFT_LABELS, GAME_NAME, SEASON_WEEKS, TRADE_DEADLINE_AFTER_WEEK } from "../../config/config";
import { TEAMS } from "../../config/teams";
import { hasWeekToPlay, PHASES } from "../../core/league/league";
import { onClock } from "../../core/draft";
import { liveDraftRun, userOnClock } from "../../core/league/draftSteps";
import type { ViewContext } from "./context";
import { money, ordinal, phaseLabel, record, STYLE_NAMES, title } from "./format";
import { screenLink, seasonLink, teamLink, type Link } from "./links";
import { assetView, type AssetView } from "./assets";
import { lastUpgradeStep, type UpgradeLine } from "./upgrades";
import { canSpendCsp } from "../../core/coaching/tree";

/**
 * A blocking event (section 3): opens as a pop-up over any screen. Every one has a way to let the
 * game decide (QUESTIONS spec 11 item 21).
 */
export type BlockingView = DraftBlocking | {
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

export type AdvanceTarget = "nextWeek" | "game" | "week" | "deadline" | "regularSeasonEnd" | "phase" | "draftPick" | "myPick" | "roundEnd" | "draftEnd";

export interface ShellView {
  gameName: string;
  team: { link: Link; colors: [string, string]; line: string } | null;
  season: Link;
  when: string;
  capSpace: string | null;
  coach: string | null;
  /** Playtest 4: unspent CSP he can use now, shown as a badge in the top bar that opens the Coach screen. */
  coachUpgrade: { csp: number; link: Link } | null;
  advance: { label: string; options: { target: AdvanceTarget; label: string }[] };
  blocking: BlockingView | null;
  /** The last sim step's upgrade points, shown once as a pop-up (playtest 1 item 15). */
  upgrades: { step: number; lines: UpgradeLine[] } | null;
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
      line: `${record(st.overall)} · ${ordinal(ctx.divisionPlace(uid))} ${info.conference} ${title(info.division)}`,
    };
  }
  const coach = uid ? ctx.coachOf(uid) : undefined;
  return {
    gameName: GAME_NAME,
    team,
    season: seasonLink(l.season),
    when: weekLabel(ctx),
    capSpace: uid ? money(ctx.capRoom(uid)) : null,
    coach: coach ? `Coach Lv ${coach.level} · ${STYLE_NAMES[coach.style]} ${title(coach.styleTier)}` : null,
    coachUpgrade: coach && canSpendCsp(coach) ? { csp: coach.cspAvailable, link: screenLink("/coach", `Upgrade ready · ${coach.cspAvailable} CSP`) } : null,
    advance: advanceMenu(ctx),
    blocking: uid ? blockingEvent(ctx, uid) : null,
    upgrades: uid ? lastUpgradeStep(ctx) : null,
  };
}

export function blockingEvent(ctx: ViewContext, uid: string): BlockingView | null {
  const camp = ctx.league.userCamp;
  if (ctx.league.phase === "TRAINING_CAMP" && camp && !camp.ran && camp.season === ctx.league.season) {
    return { key: `camp-${camp.season}`, kind: "CAMP", title: "Training camp is open", line: "Assign your camps in Training Camp, or let your staff fill your slots by the AI's priority list. Advancing without running camp auto-fills and runs it." };
  }
  const run = liveDraftRun(ctx.league);
  if (run && userOnClock(ctx.league)) {
    const { slot } = onClock(run);
    return { key: `draft-${slot.overall}`, kind: "DRAFT", title: "You're on the clock", line: `Round ${slot.round}, pick ${slot.overall}. Make your pick in the Draft Room, or let the game pick for you.` };
  }
  const offer = ctx.league.trades.proposals.find((p) => p.status === "PROPOSED" && p.createdBy === "AI" && p.teamIds.includes(uid));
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
  if (postGame(ctx)) return `Week ${l.week} · Post-game`;
  if (byeWeek(ctx)) return `Week ${byeWeek(ctx)}: Bye`;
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
  if (postGame(ctx)) {
    const label = `Advance to Week ${l.week + 1}`;
    options.push({ target: "nextWeek", label }, { target: "game", label: "Sim to next game" }, { target: "week", label: "Sim next week" });
    if (l.week < TRADE_DEADLINE_AFTER_WEEK) options.push({ target: "deadline", label: "To the trade deadline" });
    options.push({ target: "regularSeasonEnd", label: "To end of regular season" });
    options.push({ target: "phase", label: `To next phase (${phaseLabel(nextPhase(l.phase))})` });
    return { label, options };
  }
  if (l.phase === "REGULAR_SEASON" && weeks) {
    if (bye) options.push({ target: "week", label: "Bye week" }, { target: "game", label: "Next game" });
    else options.push({ target: "game", label: "Next game" }, { target: "week", label: "Next week" });
    if (l.week < TRADE_DEADLINE_AFTER_WEEK) options.push({ target: "deadline", label: "To the trade deadline" });
    options.push({ target: "regularSeasonEnd", label: "To end of regular season" });
  } else if (l.phase === "PRESEASON" && weeks) {
    // Playtest 3: the preseason is played a week at a time.
    options.push({ target: "game", label: `Play preseason game ${(l.preWeek ?? 0) + 1}` });
  } else if (l.phase === "PLAYOFFS" && weeks) {
    options.push({ target: "week", label: "Next round" });
  }
  options.push({ target: "phase", label: `To next phase (${phaseLabel(nextPhase(l.phase))})` });
  return { label: bye && weeks ? BYE_WEEK_LABEL : weeks && labels.inWeeks ? labels.inWeeks : labels.done, options };
}

function nextPhase(phase: (typeof PHASES)[number]): string {
  return PHASES[(PHASES.indexOf(phase) + 1) % PHASES.length]!;
}
