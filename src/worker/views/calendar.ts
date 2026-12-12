// The season strip at the top of Home (Ian's UI notes v1, 2026-12-02): "a week by week mini schedule on
// the top of the home page... instead of the scores from around the week. It should also have things like
// trade deadline, scouting things, and anything else of notice." One chip per week of the user's season
// (preseason, regular season, playoffs), each with the opponent or result, plus the dates that matter:
// the trade deadline, scouting steps, mock drafts, and the offseason calendar.
import {
  MOCK_DRAFT_WEEKS, PRESEASON_GAMES, SCOUT_FOCUS_WEEK, SCOUT_NATIONAL_WEEK, SCOUT_REGIONAL_WEEK, SEASON_WEEKS, TRADE_DEADLINE_AFTER_WEEK,
} from "../../config/config";
import type { ViewContext } from "./context";
import { record } from "./format";
import { gameLink, screenLink, type Link } from "./links";
import { byeWeek, postGame } from "./shell";

export interface CalendarEvent {
  /** Short, for the chip: "Trade deadline". */
  label: string;
  kind: "deadline" | "scouting" | "draft" | "league" | "offseason";
  link: Link | null;
}

export interface CalendarChip {
  key: string;
  /** "PRE 2", "WK 5", "WILD CARD", "DRAFT". */
  label: string;
  /** done: played or over; now: the week you're in (or just played, in the post-game); next: the one after. */
  state: "done" | "now" | "future";
  opp: { abbrev: string; at: boolean; colors: [string, string] } | null;
  bye: boolean;
  result: { wl: "W" | "L" | "T"; score: string } | null;
  /** The user's record after this game. */
  record: string | null;
  link: Link | null;
  /** The weekly recap for this week, when it can be watched (regular-season weeks played this season). */
  recapWeek: number | null;
  events: CalendarEvent[];
}

export interface CalendarView {
  title: string;
  chips: CalendarChip[];
  /** The chip to scroll into view. */
  focus: string | null;
}

const PLAYOFF_LABEL: Record<string, string> = { WILD_CARD: "Wild Card", DIVISIONAL: "Divisional", CONFERENCE: "Conf. title", SUPER_BOWL: "Super Bowl" };
const PLAYOFF_ORDER = ["WILD_CARD", "DIVISIONAL", "CONFERENCE", "SUPER_BOWL"];

/** The events in a regular-season week (they happen when that week is played). */
export function weekEvents(week: number): CalendarEvent[] {
  const out: CalendarEvent[] = [];
  if (week === 1) out.push({ label: "Scout hiring closes", kind: "scouting", link: screenLink("/scouting", "Scouting") });
  if (week === SCOUT_REGIONAL_WEEK) out.push({ label: "Regional scouts start", kind: "scouting", link: screenLink("/scouting", "Scouting") });
  if (week === SCOUT_NATIONAL_WEEK) out.push({ label: "National scout starts", kind: "scouting", link: screenLink("/scouting", "Scouting") });
  if (MOCK_DRAFT_WEEKS.includes(week)) out.push({ label: "Mock draft", kind: "draft", link: screenLink("/draft", "Draft") });
  if (week === TRADE_DEADLINE_AFTER_WEEK) out.push({ label: "Trade deadline", kind: "deadline", link: screenLink("/trade", "Trades") });
  if (week === TRADE_DEADLINE_AFTER_WEEK) out.push({ label: "Draft board update", kind: "scouting", link: screenLink("/draft", "Draft") });
  if (week === SCOUT_FOCUS_WEEK) out.push({ label: "Scouting focus picks", kind: "scouting", link: screenLink("/scouting", "Scouting") });
  if (week === SEASON_WEEKS) out.push({ label: "Regular season ends", kind: "league", link: screenLink("/standings", "Standings") });
  return out;
}

const OFFSEASON: [string, string, string, CalendarEvent["kind"], string][] = [
  ["PRE_OFFSEASON", "Re-sign", "Re-sign & tag", "offseason", "/cap"],
  ["FA_FRENZY", "Free agency", "Free agency Frenzy", "offseason", "/fa"],
  ["COMBINE", "Combine", "Combine & workouts", "scouting", "/scouting"],
  ["DRAFT", "Draft", "The draft", "draft", "/draft"],
  ["TRAINING_CAMP", "Camp", "Training camp", "offseason", "/camp"],
];

export function calendarView(ctx: ViewContext): CalendarView {
  const l = ctx.league;
  const uid = l.userTeamId;
  const chips: CalendarChip[] = [];
  const offseason = OFFSEASON.some(([p]) => p === l.phase);
  const mine = (g: { homeId: string; awayId: string }) => !!uid && (g.homeId === uid || g.awayId === uid);
  const oppOf = (g: { homeId: string; awayId: string }) => {
    const at = g.awayId === uid;
    const t = ctx.team(at ? g.homeId : g.awayId);
    return { abbrev: t.abbrev, at, colors: [...t.colors] as [string, string] };
  };
  const resultOf = (g: { homeId: string; result: { homeScore: number; awayScore: number } | null }) => {
    if (!g.result) return null;
    const home = g.homeId === uid;
    const us = home ? g.result.homeScore : g.result.awayScore;
    const them = home ? g.result.awayScore : g.result.homeScore;
    return { wl: (us > them ? "W" : us < them ? "L" : "T") as "W" | "L" | "T", score: `${us}-${them}` };
  };

  if (offseason) {
    // The offseason: the steps to next season, then its preseason and Week 1.
    const at = OFFSEASON.findIndex(([p]) => p === l.phase);
    OFFSEASON.forEach(([phase, label, event, kind, route], i) => {
      chips.push({
        key: phase, label, state: i < at ? "done" : i === at ? "now" : "future", opp: null, bye: false, result: null, record: null,
        link: screenLink(route, label), recapWeek: null, events: [{ label: event, kind, link: screenLink(route, label) }],
      });
    });
    chips.push({ key: "PRESEASON", label: "Preseason", state: "future", opp: null, bye: false, result: null, record: null, link: null, recapWeek: null, events: [{ label: `${PRESEASON_GAMES} games, then cut to 53`, kind: "league", link: null }] });
    chips.push({ key: "WEEK1", label: `${l.season} Week 1`, state: "future", opp: null, bye: false, result: null, record: null, link: null, recapWeek: null, events: [{ label: "Season opener", kind: "league", link: null }] });
    return { title: `${l.season} offseason`, chips, focus: l.phase };
  }

  // Where the calendar stands: the week being played next, or the one just played in the post-game.
  const pre = l.phase === "PRESEASON";
  const preNext = pre ? (l.preWeek ?? 0) + 1 : null;
  const regNow = l.phase === "REGULAR_SEASON" ? (postGame(ctx) ? l.week : l.week + 1) : null;

  // Preseason.
  for (let w = 1; w <= PRESEASON_GAMES; w++) {
    const g = l.preseasonGames.find((x) => x.season === l.season && x.week === w && mine(x));
    const state = !pre ? "done" : w < preNext! ? "done" : w === preNext ? "now" : "future";
    chips.push({
      key: `PRE${w}`, label: `Pre ${w}`, state, opp: g ? oppOf(g) : null, bye: false, result: g ? resultOf(g) : null, record: null,
      link: g ? gameLink(g.id, g.result ? "Box score" : "Preview", !!g.result) : null, recapWeek: null,
      events: w === PRESEASON_GAMES ? [{ label: "Cut-down to 53", kind: "league", link: screenLink("/roster", "Roster") }] : [],
    });
  }

  // Regular season, with the record after each game.
  let w = 0, lo = 0, t = 0;
  const after = !pre && l.phase !== "REGULAR_SEASON";
  for (let week = 1; week <= SEASON_WEEKS; week++) {
    const g = l.games.find((x) => x.season === l.season && x.kind === "REGULAR" && x.week === week && mine(x));
    const res = g ? resultOf(g) : null;
    if (res) res.wl === "W" ? w++ : res.wl === "L" ? lo++ : t++;
    const played = l.games.some((x) => x.season === l.season && x.kind === "REGULAR" && x.week === week && x.result);
    const state = after || (regNow !== null && week < regNow) ? "done" : regNow === week ? "now" : played ? "done" : "future";
    chips.push({
      key: `W${week}`, label: `Wk ${week}`, state, opp: g ? oppOf(g) : null, bye: !g, result: res,
      record: res ? `${w}-${lo}${t ? `-${t}` : ""}` : null,
      link: g ? gameLink(g.id, g.result ? "Box score" : "Preview", !!g.result) : null,
      recapWeek: played ? week : null,
      events: weekEvents(week),
    });
  }

  // Playoffs: the user's games, or the round as a league date.
  const inPlayoffs = l.phase === "PLAYOFFS" || l.phase === "SUPER_BOWL";
  for (const kind of PLAYOFF_ORDER) {
    const games = l.games.filter((x) => x.season === l.season && x.kind === kind);
    const g = games.find(mine);
    const anyPlayed = games.some((x) => x.result);
    const allPlayed = games.length > 0 && games.every((x) => x.result);
    const state = allPlayed ? "done" : inPlayoffs && (anyPlayed || games.length > 0) ? "now" : "future";
    chips.push({
      key: kind, label: PLAYOFF_LABEL[kind]!, state, opp: g ? oppOf(g) : null, bye: false, result: g ? resultOf(g) : null, record: null,
      link: g ? gameLink(g.id, g.result ? "Box score" : "Preview", !!g.result) : screenLink("/standings", "Playoffs"), recapWeek: null,
      events: kind === "WILD_CARD" ? [{ label: "Playoffs begin", kind: "league", link: screenLink("/standings", "Standings") }] : [],
    });
  }
  // Only one chip may say "now": the earliest.
  let seen = false;
  for (const c of chips) if (c.state === "now") (seen ? (c.state = "future") : (seen = true));
  // Between steps (after Week 18, before the Super Bowl is set) no chip is "now": keep the next one in view
  // anyway (bug hunt 3: the strip jumped back to the preseason).
  const focus = chips.find((c) => c.state === "now")?.key ?? chips.find((c) => c.state === "future")?.key ?? chips[chips.length - 1]?.key ?? null;
  const st = uid ? ctx.standings.get(uid) : undefined;
  const bye = byeWeek(ctx);
  return { title: `${l.season} season${st ? ` · ${record(st.overall)}` : ""}${bye ? ` · Week ${bye} bye` : ""}`, chips, focus };
}
