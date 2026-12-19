// The Home Hub (specs/11-ui.md section 5.2; mockup Home.dc.html).
import { pressOpen } from "../../core/league/pressSteps";
import { PRESS } from "../../config/config";
import { coordinatorById, pendingPoach } from "../../core/league/staffSteps";
import { teamFitPct } from "../../core/staff/fit";
import { relocationBlockers } from "../../core/owner/relocation";
import { logoOf } from "../../config/teams";
import type { TeamLogo } from "../../core/model/types";
import { goalProgressView, type GoalProgressView } from "./ownerGoal";
import { lowReadinessStarters } from "./scan";
import { isHoldingOut } from "../../core/stories";
import { SCREEN_ABOUT } from "./screenHelp";
import { classScoutedPct } from "../../core/scouting";
import { HOME_ALERTS_MAX, HOME_NEWS_MAX, ROSTER_MAX_SEASON, SEASON_WEEKS, WEEKLY_XP } from "../../config/config";
import { lastSeason } from "../../core/contracts/money";
import { weatherFor } from "../../core/sim/weather";
import { rngFor } from "../../core/rng";
import type { ViewContext } from "./context";
import { phaseLabel, record, title, injuryName , plural } from "./format";
import { gameLink, playerLink, screenLink, teamLink, type Link } from "./links";
import { weeksLeft } from "./players";
import { byeWeek, postGame } from "./shell";
import { upcomingGames, userGameDone } from "../../core/league/league";
import { userActive } from "../../core/league/userRoster";
import { seedConference } from "../../core/league/playoffs";
import type { Game } from "../../core/league/types";
import { newsItems, type NewsItem, type RichText } from "./news";
import { shownOvr } from "../../core/ratings/ovr";
import { canSpendCsp } from "../../core/coaching/tree";
import { faceForDisplay, type FaceConfig } from "../../core/model/face";
import type { PlayerStatLine } from "../../core/sim/types";
import { dayPhrase, dayScore, gameHeadline } from "./recap";

export interface HomeTile {
  key: string;
  title: string;
  sub: string;
  /** What the screen is for (playtest 2 item 1). */
  about: string;
  color: string;
  link: Link;
  dim: boolean;
}

export interface HomeAlert {
  key: string;
  parts: RichText;
  color: string;
  link: Link | null;
}

/** One side of the next game, for the Home matchup card (Sports Desk look, Ian 2026-12-01). */
export interface MatchupSide {
  colors: [string, string];
  logo: TeamLogo;
  ovr: number;
  abbrev: string;
  city: string;
  name: string;
  record: string;
  offense: number;
  defense: number;
}

export interface NextGameTile {
  link: Link;
  eyebrow: string;
  title: string;
  line: string;
  /** The user's bye week, when it's still ahead ("Week 9: Bye"), else null. */
  byeLine?: string | null;
  /** "Week 10", "Preseason game 2", "Wild Card". */
  kind: string;
  /** Whether the user's team is the home team. */
  home: boolean;
  neutral: boolean;
  stadium: string;
  forecast: string;
  ours: MatchupSide;
  theirs: MatchupSide;
}

/** The user's last game told as a short story (Sports Desk Home). */
export interface HomeStory {
  label: string;
  headline: string;
  body: string;
  win: boolean | null;
  lines: { abbrev: string; name: string; colors: [string, string]; logo: TeamLogo; quarters: number[]; score: number; mine: boolean }[];
  star: { name: string; face: FaceConfig; colors: [string, string] } | null;
  box: Link;
}

/** One league leader on Home. */
export interface HomeLeader {
  key: string;
  stat: string;
  player: Link;
  pos: string;
  team: string;
  abbrev: string;
  colors: [string, string];
  logo: TeamLogo;
  value: string;
  mine: boolean;
}

/**
 * The week's game once it's played and before the user advances (Ian's week-to-week notes v1): the final
 * score where the next matchup was, so next week's opponent isn't shown until he advances.
 */
export interface FinalTile extends NextGameTile {
  ourScore: number;
  theirScore: number;
  result: "W" | "L" | "T";
  ot: boolean;
  /** The week advancing opens. */
  nextWeek: number;
  box: Link;
  /**
   * Ian, 2026-12-09: his game was played on its own and the rest of the week wasn't. The card offers
   * "Sim rest of Week N" (the other games, injuries, XP, trades) instead of the advance.
   */
  rest: { label: string; week: string } | null;
}

export interface HomeView {
  next: NextGameTile | null;
  /** In the post-game: this week's final (null on a bye or outside the post-game). */
  final: FinalTile | null;
  /** In the post-game: the week just played and the one advancing opens (also on a bye). */
  postGame: { week: number; nextWeek: number } | null;
  /** The user's last played game: its result, the box score and the schedule. */
  last: { text: string; win: boolean | null; box: Link; schedule: Link } | null;
  /** When there's no game to play: what the calendar is up to. */
  phaseTile: { title: string; line: string; link: Link } | null;
  tiles: HomeTile[];
  alerts: HomeAlert[];
  news: NewsItem[];
  owner: { patience: number; goal: string; color: string } | null;
  /** The owner goal progress bar (New Ideas v1); shown even when firing is off. */
  goal: GoalProgressView | null;
  story: HomeStory | null;
  leaders: HomeLeader[];
}

const C = { gold: "#F5B83D", blue: "#4FB6D6", green: "#5FD38A", purple: "#C08CFF", white: "#E8ECF3", gray: "#7F8BA3", red: "#FF8A7A" };

const WEATHER_TEXT: Record<string, string> = {
  CLEAR: "clear", RAIN: "rain", SNOW: "snow", WIND: "windy", COLD: "bitter cold", HEAT: "heat", STORM: "storms",
};

export function homeView(ctx: ViewContext): HomeView {
  const l = ctx.league;
  const uid = l.userTeamId;
  const news = newsItems(ctx).slice(0, HOME_NEWS_MAX);
  if (!uid) return { next: null, final: null, postGame: null, phaseTile: phaseTile(ctx), last: null, tiles: tiles(ctx), alerts: [], news, owner: null, goal: null, story: null, leaders: leaders(ctx, null) };
  const post = postGame(ctx);
  const mid = !post && userGameDone(l);
  return {
    next: post || mid ? null : nextGame(ctx, uid),
    final: post ? finalTile(ctx, uid) : mid ? midTile(ctx, uid) : null,
    postGame: post ? { week: l.week, nextWeek: l.week + 1 } : null,
    last: lastGame(ctx, uid), phaseTile: phaseTile(ctx), tiles: tiles(ctx), alerts: alerts(ctx, uid), news, owner: owner(ctx, uid), goal: goalProgressView(ctx, uid), story: story(ctx, uid), leaders: leaders(ctx, uid) };
}

/** Preseason games come before the regular season's, which come before the playoffs'. */
export function gameOrder(g: { kind: string; week: number }): number {
  return g.kind === "PRESEASON" ? g.week - 10 : g.week;
}

function lastGame(ctx: ViewContext, uid: string): HomeView["last"] {
  const l = ctx.league;
  const g = [...l.preseasonGames, ...l.games].filter((x) => x.season === l.season && x.result && (x.homeId === uid || x.awayId === uid)).sort((a, b) => gameOrder(b) - gameOrder(a))[0];
  if (!g?.result) return null;
  const home = g.homeId === uid;
  const us = home ? g.result.homeScore : g.result.awayScore;
  const them = home ? g.result.awayScore : g.result.homeScore;
  const opp = ctx.team(home ? g.awayId : g.homeId);
  const kind = g.kind === "REGULAR" ? `Week ${g.week}` : g.kind === "PRESEASON" ? "Preseason" : title(g.kind.replace("_", " "));
  return {
    text: `Last game · ${kind}: ${us > them ? "W" : us < them ? "L" : "T"} ${us}-${them} ${home ? "vs" : "at"} ${opp.nickname}`,
    win: us === them ? null : us > them, box: gameLink(g.id, "Box score", true), schedule: screenLink("/schedule", "Schedule"),
  };
}

function nextGame(ctx: ViewContext, uid: string): NextGameTile | null {
  const l = ctx.league;
  const g = [...(l.phase === "PRESEASON" ? l.preseasonGames : []), ...l.games].filter((x) => !x.result && (x.homeId === uid || x.awayId === uid)).sort((a, b) => gameOrder(a) - gameOrder(b))[0];
  if (!g) return null;
  const home = g.homeId === uid;
  const oppId = home ? g.awayId : g.homeId;
  const opp = ctx.team(oppId);
  const stadium = ctx.team(g.homeId).stadium;
  // The forecast is the game's own weather: the engine's first draw from the game's seed (spec 03 section 9).
  const weather = weatherFor(stadium, g.week, rngFor(l.seed, "game", g.id));
  const forecast = stadium.roof === "DOME" ? "Indoors" : stadium.roof === "RETRACTABLE" && weather === "CLEAR" ? `Retractable roof · ${WEATHER_TEXT[weather]!.replace(/^./, (c) => c.toUpperCase())}` : `Forecast: ${WEATHER_TEXT[weather]}`;
  const kind = g.kind === "REGULAR" ? `Week ${g.week}` : g.kind === "PRESEASON" ? `Preseason game ${g.week}` : title(g.kind.replace("_", " "));
  const ours = ctx.team(uid);
  const bye = byeWeek(ctx);
  return {
    link: gameLink(g.id, "Game plan", false),
    eyebrow: `${bye ? `Week ${bye}: Bye · ` : ""}Next game · ${kind}`,
    title: `${ours.nickname} ${home ? "vs" : "at"} ${opp.nickname}`,
    line: `${g.neutralSite ? "Neutral site" : home ? "Home" : "Away"} · ${forecast} · ${opp.nickname} ${record(ctx.standings.get(oppId)!.overall)}`,
    byeLine: bye ? `Week ${bye}: Bye` : null,
    kind,
    home,
    neutral: !!g.neutralSite,
    stadium: stadium.name,
    forecast: stadium.roof === "DOME" ? "Indoors" : WEATHER_TEXT[weather]!.replace(/^./, (c) => c.toUpperCase()),
    ours: side(ctx, uid),
    theirs: side(ctx, oppId),
  };
}

/** This week's played game, for the post-game Home card (Ian's week-to-week notes v1). */
function finalTile(ctx: ViewContext, uid: string): FinalTile | null {
  const l = ctx.league;
  const g = l.games.find((x) => x.kind === "REGULAR" && x.week === l.week && x.result && (x.homeId === uid || x.awayId === uid));
  return g ? gameFinal(ctx, uid, g, null) : null;
}

/** His game is final and the rest of the week isn't played yet (Ian, 2026-12-09). */
function midTile(ctx: ViewContext, uid: string): FinalTile | null {
  const g = upcomingGames(ctx.league).find((x) => x.result && (x.homeId === uid || x.awayId === uid));
  if (!g) return null;
  const week = g.kind === "REGULAR" ? `Week ${g.week}` : g.kind === "PRESEASON" ? `Preseason week ${g.week}` : `the ${title(g.kind.replace("_", " "))} round`;
  return gameFinal(ctx, uid, g, { label: `Sim rest of ${week}`, week });
}

function gameFinal(ctx: ViewContext, uid: string, g: Game, rest: FinalTile["rest"]): FinalTile | null {
  const l = ctx.league;
  if (!g.result) return null;
  const home = g.homeId === uid;
  const oppId = home ? g.awayId : g.homeId;
  const stadium = ctx.team(g.homeId).stadium;
  const us = home ? g.result.homeScore : g.result.awayScore;
  const them = home ? g.result.awayScore : g.result.homeScore;
  const opp = ctx.team(oppId);
  const ours = ctx.team(uid);
  const result = us > them ? "W" : us < them ? "L" : "T";
  const ot = (g.result.details?.homeByQuarter.length ?? 4) > 4;
  return {
    link: gameLink(g.id, "Box score", true),
    box: gameLink(g.id, "Box score", true),
    eyebrow: `${g.kind === "REGULAR" ? `Week ${g.week}` : g.kind === "PRESEASON" ? `Preseason ${g.week}` : title(g.kind.replace("_", " "))} · Final${ot ? "/OT" : ""}`,
    title: `${ours.nickname} ${home ? "vs" : "at"} ${opp.nickname}`,
    line: `${result === "W" ? "Win" : result === "L" ? "Loss" : "Tie"} ${us}-${them}. ${rest ? `The rest of ${rest.week} isn't played yet` : `Week ${l.week + 1}'s game shows here when you advance`}`,
    kind: `Week ${g.week}`,
    home,
    neutral: !!g.neutralSite,
    stadium: stadium.name,
    forecast: "Final",
    ours: side(ctx, uid),
    theirs: side(ctx, oppId),
    ourScore: us,
    theirScore: them,
    result,
    ot,
    nextWeek: l.week + 1,
    rest,
  };
}

function side(ctx: ViewContext, id: string): MatchupSide {
  const t = ctx.team(id);
  const o = ctx.teamOvr(id);
  return {
    colors: [...t.colors] as [string, string], logo: logoOf(t), ovr: shownOvr(o.team), abbrev: t.abbrev, city: t.city, name: t.nickname,
    record: record(ctx.standings.get(id)!.overall), offense: shownOvr(o.offense), defense: shownOvr(o.defense),
  };
}

/** The user's last game as a story: the headline, what his best players did, the line score. */
function story(ctx: ViewContext, uid: string): HomeStory | null {
  const l = ctx.league;
  const g = [...l.preseasonGames, ...l.games].filter((x) => x.season === l.season && x.result?.details && (x.homeId === uid || x.awayId === uid)).sort((a, b) => gameOrder(b) - gameOrder(a))[0];
  if (!g?.result?.details) return null;
  const r = g.result;
  const d = r.details!;
  const home = g.homeId === uid;
  const us = home ? r.homeScore : r.awayScore;
  const them = home ? r.awayScore : r.homeScore;
  const kind = g.kind === "REGULAR" ? `Week ${g.week}` : g.kind === "PRESEASON" ? "Preseason" : title(g.kind.replace("_", " "));
  const ours = Object.entries(d.players).filter(([, x]) => x.teamId === uid).sort((a, b) => dayScore(b[1]) - dayScore(a[1]));
  // Bug hunt 3: after a win the headline already tells the top player's day; don't repeat it below.
  const won = us > them;
  const sentences = ours.slice(won ? 1 : 0, won ? 3 : 2).map(([id, line]) => {
    const p = ctx.player(id);
    return p ? `${p.firstName} ${p.lastName} ${dayPhrase(line as PlayerStatLine)}.` : "";
  }).filter(Boolean);
  const starP = ours[0] ? ctx.player(ours[0][0]) : undefined;
  const team = ctx.team(uid);
  const lineOf = (id: string, q: number[], score: number) => {
    const t = ctx.team(id);
    return { abbrev: t.abbrev, name: t.nickname, colors: [...t.colors] as [string, string], logo: logoOf(t), quarters: q, score, mine: id === uid };
  };
  return {
    label: `${kind} recap · Final`,
    headline: gameHeadline(ctx, g, null),
    body: sentences.join(" "),
    win: us === them ? null : us > them,
    lines: [lineOf(g.awayId, d.awayByQuarter, r.awayScore), lineOf(g.homeId, d.homeByQuarter, r.homeScore)],
    star: starP ? { name: `${starP.firstName} ${starP.lastName}`, face: faceForDisplay(starP.face, team.colors), colors: [...team.colors] as [string, string] } : null,
    box: gameLink(g.id, "Box score", true),
  };
}

const LEADER_STATS: [keyof PlayerStatLine, string][] = [
  ["passYds", "Passing yards"], ["passTD", "Passing TDs"], ["rushYds", "Rushing yards"], ["recYds", "Receiving yards"], ["sacks", "Sacks"], ["ints", "Interceptions"],
];

/** This regular season's leader in a few stats (Sports Desk Home). Empty before Week 1 is played. */
function leaders(ctx: ViewContext, uid: string | null): HomeLeader[] {
  const l = ctx.league;
  const out: HomeLeader[] = [];
  for (const [key, stat] of LEADER_STATS) {
    let best: { p: (typeof l.players)[number]; v: number; teamId: string } | null = null;
    for (const p of l.players) {
      let v = 0;
      let teamId = "";
      for (const s of p.stats) if (s.season === l.season && !s.playoffs) (v += s[key] ?? 0), (teamId = s.teamId);
      if (v > 0 && (!best || v > best.v)) best = { p, v, teamId: p.teamId ?? teamId };
    }
    if (!best || !best.teamId) continue;
    const t = ctx.team(best.teamId);
    out.push({
      key, stat, player: playerLink(best.p), pos: best.p.position, team: t.nickname, abbrev: t.abbrev, colors: [...t.colors] as [string, string], logo: logoOf(t),
      value: Number.isInteger(best.v) ? best.v.toLocaleString("en-US") : best.v.toFixed(1), mine: best.teamId === uid,
    });
  }
  return out;
}

function phaseTile(ctx: ViewContext): HomeView["phaseTile"] {
  const l = ctx.league;
  const lines: Record<string, [string, string, string]> = {
    PRESEASON: ["Preseason", "Three preseason games to look at your rookies and backups, then the cut to 53. Set your depth chart before Week 1.", "/depth"],
    REGULAR_SEASON: ["Regular season", "No game left this season.", "/standings"],
    PLAYOFFS: ["Playoffs", "Your season is over. The playoffs go on.", "/standings"],
    SUPER_BOWL: ["Super Bowl", "The season is decided.", "/awards"],
    PRE_OFFSEASON: ["Offseason", "Re-sign your players, use your tag, then the Frenzy starts.", "/cap"],
    FA_FRENZY: ["Free agency", "The Frenzy is on: make your offers.", "/fa"],
    COMBINE: ["Combine", "Results are in. Finish your scouting and your board.", "/scouting"],
    DRAFT: ["Draft", "The draft is here.", "/draft"],
    TRAINING_CAMP: ["Training camp", "Fill your camp slots, then run camp.", "/camp"],
  };
  const stage = l.fa?.season === l.season ? l.fa.frenzy.stage : null;
  if (l.phase === "FA_FRENZY" && stage === "PRIVATE") lines.FA_FRENZY = ["Free agency", "Phase 1: make up to 3 private offers, then start the Frenzy.", "/fa"];
  if (l.phase === "FA_FRENZY" && stage === "DONE") lines.FA_FRENZY = ["Free agency", "The Frenzy is over. Sign anyone still on the market, then move on to the Combine.", "/fa"];
  // Bug hunt 3: after Week 18 the tile said "No game left this season" even for a playoff team.
  if (l.phase === "REGULAR_SEASON" && l.week >= SEASON_WEEKS && l.userTeamId) {
    const inField = seedConference(ctx.team(l.userTeamId).conference, ctx.standings, ctx.divisions, rngFor(l.seed, "standings-view", l.season)).includes(l.userTeamId);
    lines.REGULAR_SEASON = ["Regular season", inField ? "The regular season is over and you're in the playoffs. Start them from the top bar." : "The regular season is over. You missed the playoffs.", "/standings"];
  }
  const [t, line, route] = lines[l.phase]!;
  // The link names the screen it opens ("Go to regular season" opened Standings).
  const screen: Record<string, string> = { "/depth": "Depth chart", "/standings": "Standings", "/awards": "Awards", "/cap": "Contracts", "/fa": "Free agency", "/scouting": "Scouting", "/draft": "Draft room", "/camp": "Training camp" };
  return { title: `${l.season} ${t}`, line, link: screenLink(route, `Go to ${screen[route] ?? phaseLabel(l.phase).toLowerCase()}`) };
}

function tiles(ctx: ViewContext): HomeTile[] {
  const l = ctx.league;
  const uid = l.userTeamId;
  const roster = uid ? ctx.roster(uid).filter((p) => !p.practiceSquad) : [];
  const injured = roster.filter((p) => p.injury).length;
  const coach = uid ? ctx.coachOf(uid) : undefined;
  const offers = l.trades.proposals.filter((p) => l.tradingOpen && p.status === "PROPOSED" && uid && p.teamIds.includes(uid)).length;
  const expiring = roster.filter((p) => p.contract && lastSeason(p.contract) === l.season && !p.extension).length;
  const tagUsed = uid ? ctx.team(uid).tagSeason === l.season : false;
  const pool = l.fa ? Object.keys(l.fa.pool).length : l.players.filter((p) => !p.teamId && !p.retired).length;
  const scoutingOn = !!l.draftClass;
  const t = (key: string, ttl: string, sub: string, color: string, route: string, dim = false): HomeTile => ({ key, title: ttl, sub, about: SCREEN_ABOUT[route] ?? "", color, link: screenLink(route, ttl), dim });
  return [
    t("roster", "Roster", `${plural(roster.length, "player")} · ${injured} injured`, C.gold, "/roster"),
    t("depth", "Depth Chart", "Formation view", C.gold, "/depth"),
    t("scouting", "Scouting", scoutingOn && l.scouting ? `${l.scoutDept?.staff.length ?? 0} scouts · ${classScoutedPct(l.scouting, l.draftClass!)}% of the class scouted` : "Class arrives in Week 1", C.blue, "/scouting", !scoutingOn),
    t("draft", "Draft Board", scoutingOn ? `${l.draftClass!.prospects.length} prospects` : "Next class in Week 1", C.blue, "/draft", !scoutingOn),
    t("fa", "Free Agency", `Pool · ${pool} players`, C.green, "/fa"),
    t("trade", "Trades", l.tradingOpen ? (offers ? `${offers} offer${offers > 1 ? "s" : ""} waiting` : "Make an offer") : "Deadline passed", C.green, "/trade", !l.tradingOpen),
    t("cap", "Contracts", `${expiring} expiring · ${tagUsed ? "tag used" : "1 tag left"}`, C.green, "/cap"),
    t("staff", "Staff & Schemes", uid && l.coaching.staff ? staffTileLine(ctx, uid) : "Coordinators and schemes", C.purple, "/staff"),
    t("coach", "Coach", coach ? (coach.cspAvailable ? `${coach.cspAvailable} CSP to spend` : `Level ${coach.level}`) : "No team", C.purple, "/coach"),
    t("stats", "Stats", "League leaders", C.white, "/stats"),
    t("awards", "Awards", l.phase === "REGULAR_SEASON" && l.week > 0 ? `Race after Week ${l.week}` : "Winners and races", C.white, "/awards"),
    t("history", "History", "Past seasons & records", C.white, "/history"),
    t("settings", "Settings", "League & sim options", C.gray, "/settings"),
  ];
}

/** Team fit for both schemes, and an install in progress (spec 14 section 7). */
function staffTileLine(ctx: ViewContext, uid: string): string {
  const team = ctx.team(uid);
  const off = teamFitPct(team, ctx.playersById, "offense");
  const def = teamFitPct(team, ctx.playersById, "defense");
  const installing = (team.schemeInstall?.offense ?? 0) + (team.schemeInstall?.defense ?? 0) > 0;
  return `Fit: offense ${off}% · defense ${def}%${installing ? " · installing" : ""}`;
}

/** Section 5.2: at most 5, most urgent first. */
function alerts(ctx: ViewContext, uid: string): HomeAlert[] {
  const l = ctx.league;
  const out: (HomeAlert & { rank: number })[] = [];
  const roster = ctx.roster(uid).filter((p) => !p.practiceSquad);
  const coach = ctx.coachOf(uid);
  // New Ideas v1: the owner would back a move (only said once the door is open).
  if (coach && relocationBlockers(l, ctx.team(uid), coach).length === 0 && !ctx.team(uid).relocations?.length) {
    out.push({ key: "relocate", rank: 4, color: C.gold, parts: ["The owner would back a relocation or rebrand."], link: screenLink("/franchise", "Team Identity") });
  }
  if (coach && l.coaching.firing && coach.patience < 40) {
    out.push({ key: "owner", rank: 0, color: C.red, parts: [`The owner is losing patience (${coach.patience} / 100).`], link: screenLink("/coach", "Coach") });
  }
  // Spec 15: the postgame press conference waits until it's answered (or the next game).
  const press = pressOpen(l);
  if (press && !press.done) {
    const left = press.conference ? press.conference.answers.filter((a) => a === null).length : PRESS.questions;
    out.push({ key: "press", rank: 2, color: C.blue, parts: [`Postgame press conference: ${left} reporter${left === 1 ? "" : "s"} waiting.`], link: screenLink("/press", "Face the press") });
  }
  // Playtest 4: coach upgrades were easy to miss. Say so whenever unspent CSP can buy something.
  if (coach && canSpendCsp(coach)) {
    out.push({ key: "coach-csp", rank: 1, color: C.purple, parts: [`Coach upgrade ready: ${coach.cspAvailable} skill point${coach.cspAvailable === 1 ? "" : "s"}.`], link: screenLink("/coach", "Spend") });
  }
  // Spec 14 section 5f: a head coach job offer for one of the user's coordinators.
  for (const o of pendingPoach(l)) {
    const c = coordinatorById(l, o.coordinatorId);
    if (!c || c.teamId !== uid) continue;
    out.push({ key: `poach-${o.coordinatorId}`, rank: 0, color: C.purple, parts: [teamLink(o.teamId), o.raid ? ` is raiding your staff for ${c.role} ${c.name}.` : ` wants ${c.role} ${c.name} as head coach.`], link: screenLink("/staff", "Staff") });
  }
  const offers = l.trades.proposals.filter((p) => l.tradingOpen && p.status === "PROPOSED" && p.teamIds.includes(uid));
  for (const o of offers) {
    const other = o.teamIds.find((x) => x !== uid)!;
    out.push({ key: `offer-${o.id}`, rank: 1, color: C.gold, parts: [teamLink(other), " sent a trade offer."], link: screenLink("/trade?tab=offers", "Trades") });
  }
  const phaseAlerts: Record<string, [string, string] | undefined> = {
    PRE_OFFSEASON: ["Re-sign window and franchise tag are open.", "/cap"],
    FA_FRENZY: ["The Frenzy is live.", "/fa"],
    DRAFT: ["The draft is here: you're on the clock soon.", "/draft"],
    TRAINING_CAMP: ["Training camp: fill your camp slots.", "/camp"],
    PRESEASON: ["Cut-down to 53 comes at the end of the preseason.", "/roster"],
  };
  // Playtest 4: 90-man camp rosters. Say how many cuts are left; the staff makes any the user doesn't.
  if (l.phase === "PRESEASON" && uid) {
    const n = userActive(l).length; // players headed for IR don't count (the cut-down pop-up's count)
    if (n > ROSTER_MAX_SEASON) phaseAlerts.PRESEASON = [`${n} in camp: cut ${n - ROSTER_MAX_SEASON} to reach 53 before Week 1.`, "/roster"];
  }
  const faStage = l.fa?.season === l.season ? l.fa.frenzy.stage : null;
  if (l.phase === "FA_FRENZY" && faStage === "PRIVATE") phaseAlerts.FA_FRENZY = ["Free agency phase 1: up to 3 private offers.", "/fa"];
  if (l.phase === "FA_FRENZY" && faStage === "DONE") delete phaseAlerts.FA_FRENZY;
  const reminders = l.settings?.contractReminders !== false;
  if (!reminders) delete phaseAlerts.PRE_OFFSEASON;
  const pa = phaseAlerts[l.phase];
  if (pa) out.push({ key: "phase", rank: 0, color: C.gold, parts: [pa[0]], link: screenLink(pa[1], "Go") });
  // A holdout (playtest 3 stories): he sits out the preseason until he's extended.
  for (const p of roster.filter((x) => isHoldingOut(l, x.id))) {
    out.push({ key: `holdout-${p.id}`, rank: 0, color: C.red, parts: [playerLink(p), ` (${p.position}, ${shownOvr(p.ovr)}) is holding out for a new deal.`], link: playerLink(p, "Player card") });
  }
  const injured = roster.filter((p) => p.injury).sort((a, b) => b.ovr - a.ovr);
  for (const p of injured.slice(0, 2)) {
    const w = p.injury!.weeksOut;
    const left = weeksLeft(ctx);
    // Every injury heals when the new season starts (league.ts startSeason), so the offseason says so.
    const out_ = left === 0 ? "is recovering and will be healthy when the preseason starts" : w > left ? "is out for the season" : `is out ${w} week${w === 1 ? "" : "s"}`;
    out.push({ key: `inj-${p.id}`, rank: 2, color: C.red, parts: [playerLink(p), ` (${p.position}) ${out_}: ${injuryName(p.injury!.type)}.`], link: null });
  }
  // Spec 13 section 8: worn-down starters.
  const worn = lowReadinessStarters(ctx);
  if (worn.length) {
    const names = worn.slice(0, 3).flatMap((w, i) => [i ? ", " : "", w.player, ` (${w.readiness})`]);
    out.push({ key: "readiness", rank: 2, color: C.gold, parts: [worn.length === 1 ? "A starter is worn down: " : `${worn.length} starters are worn down: `, ...names, "."], link: screenLink("/practice", "Practice") });
  }
  // Spec 13 section 10: open focus player slots during the season.
  if (uid && ["PRESEASON", "REGULAR_SEASON", "PLAYOFFS"].includes(l.phase)) {
    const open = WEEKLY_XP.userFocusPlayers - ctx.team(uid).focusPlayerIds.length;
    if (open > 0) out.push({ key: "focus", rank: 2, color: C.gold, parts: [`${open} focus slot${open === 1 ? "" : "s"} open (×${WEEKLY_XP.userFocusMult} XP).`], link: screenLink("/practice", "Practice") });
  }
  const expiring = roster.filter((p) => p.contract && lastSeason(p.contract) === l.season && !p.extension).sort((a, b) => b.ovr - a.ovr);
  for (const p of reminders ? expiring.slice(0, 2) : []) {
    const w = p.willingness !== undefined ? ` · ${p.willingness}% willing` : "";
    out.push({ key: `exp-${p.id}`, rank: 3, color: C.gold, parts: [playerLink(p), ` (${p.position}, ${shownOvr(p.ovr)}) expiring${w}`], link: screenLink("/cap", "Contracts") });
  }
  const reveals = l.lastDevMoves.filter((m) => ctx.player(m.playerId)?.teamId === uid);
  for (const m of reveals.slice(0, 1)) {
    const p = ctx.player(m.playerId)!;
    out.push({ key: `dev-${p.id}`, rank: 4, color: C.green, parts: [playerLink(p), ` moved from ${title(m.from)} to ${title(m.to)} dev.`], link: null });
  }
  if (!l.tradingOpen && l.phase === "REGULAR_SEASON") out.push({ key: "deadline", rank: 5, color: C.gray, parts: ["Trade deadline passed."], link: null });
  return out.sort((a, b) => a.rank - b.rank).slice(0, HOME_ALERTS_MAX).map(({ rank: _r, ...a }) => a);
}

function owner(ctx: ViewContext, uid: string): HomeView["owner"] {
  const coach = ctx.coachOf(uid);
  if (!coach || !ctx.league.coaching.firing) return null;
  const goal = coach.ownerGoal?.season === ctx.league.season ? coach.ownerGoal.text : "Set at the start of the preseason";
  const color = coach.patience >= 60 ? C.green : coach.patience >= 40 ? C.gold : C.red;
  return { patience: coach.patience, goal, color };
}
