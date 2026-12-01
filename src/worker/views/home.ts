// The Home Hub (specs/11-ui.md section 5.2; mockup Home.dc.html).
import { lowReadinessStarters } from "./scan";
import { isHoldingOut } from "../../core/stories";
import { SCREEN_ABOUT } from "./screenHelp";
import { classScoutedPct } from "../../core/scouting";
import { HOME_ALERTS_MAX, HOME_NEWS_MAX, ROSTER_MAX_SEASON } from "../../config/config";
import { lastSeason } from "../../core/contracts/money";
import { weatherFor } from "../../core/sim/weather";
import { rngFor } from "../../core/rng";
import type { ViewContext } from "./context";
import { phaseLabel, record, title } from "./format";
import { gameLink, playerLink, screenLink, teamLink, type Link } from "./links";
import { weeksLeft } from "./players";
import { byeWeek } from "./shell";
import { newsItems, type NewsItem, type RichText } from "./news";
import { shownOvr } from "../../core/ratings/ovr";
import { canSpendCsp } from "../../core/coaching/tree";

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

export interface NextGameTile {
  link: Link;
  eyebrow: string;
  title: string;
  line: string;
  ours: { colors: [string, string]; ovr: number };
  theirs: { colors: [string, string]; ovr: number };
}

export interface HomeView {
  next: NextGameTile | null;
  /** The user's last played game: its result, the box score and the schedule. */
  last: { text: string; win: boolean | null; box: Link; schedule: Link } | null;
  /** When there's no game to play: what the calendar is up to. */
  phaseTile: { title: string; line: string; link: Link } | null;
  tiles: HomeTile[];
  alerts: HomeAlert[];
  news: NewsItem[];
  owner: { patience: number; goal: string; color: string } | null;
}

const C = { gold: "#F5B83D", blue: "#4FB6D6", green: "#5FD38A", purple: "#C08CFF", white: "#E8ECF3", gray: "#7F8BA3", red: "#FF8A7A" };

const WEATHER_TEXT: Record<string, string> = {
  CLEAR: "clear", RAIN: "rain", SNOW: "snow", WIND: "windy", COLD: "bitter cold", HEAT: "heat", STORM: "storms",
};

export function homeView(ctx: ViewContext): HomeView {
  const l = ctx.league;
  const uid = l.userTeamId;
  const news = newsItems(ctx).slice(0, HOME_NEWS_MAX);
  if (!uid) return { next: null, last: null, phaseTile: phaseTile(ctx), tiles: tiles(ctx), alerts: [], news, owner: null };
  return { next: nextGame(ctx, uid), last: lastGame(ctx, uid), phaseTile: phaseTile(ctx), tiles: tiles(ctx), alerts: alerts(ctx, uid), news, owner: owner(ctx, uid) };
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
  const forecast = stadium.roof === "DOME" ? "Indoors" : stadium.roof === "RETRACTABLE" && weather === "CLEAR" ? "Roof open or closed: clear" : `Forecast: ${WEATHER_TEXT[weather]}`;
  const kind = g.kind === "REGULAR" ? `Week ${g.week}` : g.kind === "PRESEASON" ? `Preseason game ${g.week}` : title(g.kind.replace("_", " "));
  const ours = ctx.team(uid);
  const bye = byeWeek(ctx);
  return {
    link: gameLink(g.id, "Game plan", false),
    eyebrow: `${bye ? `Week ${bye}: Bye · ` : ""}Next game · ${kind}`,
    title: `${ours.nickname} ${home ? "vs" : "at"} ${opp.nickname}`,
    line: `${g.neutralSite ? "Neutral site" : home ? "Home" : "Away"} · ${forecast} · ${opp.nickname} ${record(ctx.standings.get(oppId)!.overall)}`,
    ours: { colors: [...ours.colors] as [string, string], ovr: shownOvr(ctx.teamOvr(uid).team) },
    theirs: { colors: [...opp.colors] as [string, string], ovr: shownOvr(ctx.teamOvr(oppId).team) },
  };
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
  const [t, line, route] = lines[l.phase]!;
  return { title: `${l.season} ${t}`, line, link: screenLink(route, `Go to ${phaseLabel(l.phase).toLowerCase()}`) };
}

function tiles(ctx: ViewContext): HomeTile[] {
  const l = ctx.league;
  const uid = l.userTeamId;
  const roster = uid ? ctx.roster(uid).filter((p) => !p.practiceSquad) : [];
  const injured = roster.filter((p) => p.injury).length;
  const coach = uid ? ctx.coachOf(uid) : undefined;
  const offers = l.trades.proposals.filter((p) => p.status === "PROPOSED" && uid && p.teamIds.includes(uid)).length;
  const expiring = roster.filter((p) => p.contract && lastSeason(p.contract) === l.season && !p.extension).length;
  const tagUsed = uid ? ctx.team(uid).tagSeason === l.season : false;
  const pool = l.fa ? Object.keys(l.fa.pool).length : l.players.filter((p) => !p.teamId && !p.retired).length;
  const scoutingOn = !!l.draftClass;
  const t = (key: string, ttl: string, sub: string, color: string, route: string, dim = false): HomeTile => ({ key, title: ttl, sub, about: SCREEN_ABOUT[route] ?? "", color, link: screenLink(route, ttl), dim });
  return [
    t("roster", "Roster", `${roster.length} players · ${injured} injured`, C.gold, "/roster"),
    t("depth", "Depth Chart", "Formation view", C.gold, "/depth"),
    t("scouting", "Scouting", scoutingOn && l.scouting ? `${l.scoutDept?.staff.length ?? 0} scouts · ${classScoutedPct(l.scouting, l.draftClass!)}% of the class scouted` : "Class arrives in Week 1", C.blue, "/scouting", !scoutingOn),
    t("draft", "Draft Board", scoutingOn ? `${l.draftClass!.prospects.length} prospects` : "Next class in Week 1", C.blue, "/draft", !scoutingOn),
    t("fa", "Free Agency", `Pool · ${pool} players`, C.green, "/fa"),
    t("trade", "Trades", l.tradingOpen ? (offers ? `${offers} offer${offers > 1 ? "s" : ""} waiting` : "Make an offer") : "Deadline passed", C.green, "/trade", !l.tradingOpen),
    t("cap", "Contracts", `${expiring} expiring · ${tagUsed ? "tag used" : "1 tag left"}`, C.green, "/cap"),
    t("coach", "Coach", coach ? (coach.cspAvailable ? `${coach.cspAvailable} CSP to spend` : `Level ${coach.level}`) : "No team", C.purple, "/coach"),
    t("stats", "Stats", "League leaders", C.white, "/stats"),
    t("awards", "Awards", l.phase === "REGULAR_SEASON" && l.week > 0 ? `Race after Week ${l.week}` : "Winners and races", C.white, "/awards"),
    t("history", "History", "Past seasons & records", C.white, "/history"),
    t("settings", "Settings", "League & sim options", C.gray, "/settings"),
  ];
}

/** Section 5.2: at most 5, most urgent first. */
function alerts(ctx: ViewContext, uid: string): HomeAlert[] {
  const l = ctx.league;
  const out: (HomeAlert & { rank: number })[] = [];
  const roster = ctx.roster(uid).filter((p) => !p.practiceSquad);
  const coach = ctx.coachOf(uid);
  if (coach && l.coaching.firing && coach.patience < 40) {
    out.push({ key: "owner", rank: 0, color: C.red, parts: [`The owner is losing patience (${coach.patience} / 100).`], link: screenLink("/coach", "Coach") });
  }
  // Playtest 4: coach upgrades were easy to miss. Say so whenever unspent CSP can buy something.
  if (coach && canSpendCsp(coach)) {
    out.push({ key: "coach-csp", rank: 1, color: C.purple, parts: [`Coach upgrade available: you have ${coach.cspAvailable} skill point${coach.cspAvailable === 1 ? "" : "s"} to spend.`], link: screenLink("/coach", "Spend") });
  }
  const offers = l.trades.proposals.filter((p) => p.status === "PROPOSED" && p.teamIds.includes(uid));
  for (const o of offers) {
    const other = o.teamIds.find((x) => x !== uid)!;
    out.push({ key: `offer-${o.id}`, rank: 1, color: C.gold, parts: [teamLink(other), " sent you a trade offer."], link: screenLink("/trade?tab=offers", "Trades") });
  }
  const phaseAlerts: Record<string, [string, string] | undefined> = {
    PRE_OFFSEASON: ["Re-sign your expiring players and decide on your franchise tag.", "/cap"],
    FA_FRENZY: ["The Frenzy is on: make your offers before the clock runs out.", "/fa"],
    DRAFT: ["The draft is here: you're on the clock soon.", "/draft"],
    TRAINING_CAMP: ["Training camp is open: fill your camp slots.", "/camp"],
    PRESEASON: ["Cut-down to 53 comes at the end of the preseason.", "/roster"],
  };
  // Playtest 4: 90-man camp rosters. Say how many cuts are left; the staff makes any the user doesn't.
  if (l.phase === "PRESEASON" && uid) {
    const n = l.players.filter((p) => p.teamId === uid && !p.retired && !p.practiceSquad).length;
    if (n > ROSTER_MAX_SEASON) phaseAlerts.PRESEASON = [`You have ${n} players in camp: cut ${n - ROSTER_MAX_SEASON} to reach 53 before Week 1. Any you don't cut, your staff will (lowest value first).`, "/roster"];
  }
  const reminders = l.settings?.contractReminders !== false;
  if (!reminders) delete phaseAlerts.PRE_OFFSEASON;
  const pa = phaseAlerts[l.phase];
  if (pa) out.push({ key: "phase", rank: 0, color: C.gold, parts: [pa[0]], link: screenLink(pa[1], "Go") });
  // A holdout (playtest 3 stories): he sits out the preseason until he's extended.
  for (const p of roster.filter((x) => isHoldingOut(l, x.id))) {
    out.push({ key: `holdout-${p.id}`, rank: 0, color: C.red, parts: [playerLink(p), ` (${p.position}, ${shownOvr(p.ovr)}) is holding out for a new deal. Extend him to end it.`], link: playerLink(p, "Player card") });
  }
  const injured = roster.filter((p) => p.injury).sort((a, b) => b.ovr - a.ovr);
  for (const p of injured.slice(0, 2)) {
    const w = p.injury!.weeksOut;
    const out_ = w > weeksLeft(ctx) ? "is out for the season" : `is out ${w} week${w === 1 ? "" : "s"}`;
    out.push({ key: `inj-${p.id}`, rank: 2, color: C.red, parts: [playerLink(p), ` (${p.position}) ${out_}: ${p.injury!.type.toLowerCase()}.`], link: null });
  }
  // Spec 13 section 8: worn-down starters.
  const worn = lowReadinessStarters(ctx);
  if (worn.length) {
    const names = worn.slice(0, 3).flatMap((w, i) => [i ? ", " : "", w.player, ` (${w.readiness})`]);
    out.push({ key: "readiness", rank: 2, color: C.gold, parts: [worn.length === 1 ? "A starter is worn down: " : `${worn.length} starters are worn down: `, ...names, ". A Limited or Rest week brings them back."], link: screenLink("/readiness", "Readiness") });
  }
  const expiring = roster.filter((p) => p.contract && lastSeason(p.contract) === l.season && !p.extension).sort((a, b) => b.ovr - a.ovr);
  for (const p of reminders ? expiring.slice(0, 2) : []) {
    const w = p.willingness !== undefined ? ` Willing to re-sign: ${p.willingness}%.` : "";
    out.push({ key: `exp-${p.id}`, rank: 3, color: C.gold, parts: [playerLink(p), ` (${p.position}, ${shownOvr(p.ovr)}) is in the last year of his deal.${w}`], link: screenLink("/cap", "Contracts") });
  }
  const reveals = l.lastDevMoves.filter((m) => ctx.player(m.playerId)?.teamId === uid);
  for (const m of reveals.slice(0, 1)) {
    const p = ctx.player(m.playerId)!;
    out.push({ key: `dev-${p.id}`, rank: 4, color: C.green, parts: [playerLink(p), ` moved from ${title(m.from)} to ${title(m.to)} dev.`], link: null });
  }
  if (!l.tradingOpen && l.phase === "REGULAR_SEASON") out.push({ key: "deadline", rank: 5, color: C.gray, parts: ["The trade deadline has passed: trades are closed."], link: null });
  return out.sort((a, b) => a.rank - b.rank).slice(0, HOME_ALERTS_MAX).map(({ rank: _r, ...a }) => a);
}

function owner(ctx: ViewContext, uid: string): HomeView["owner"] {
  const coach = ctx.coachOf(uid);
  if (!coach || !ctx.league.coaching.firing) return null;
  const goal = coach.ownerGoal?.season === ctx.league.season ? coach.ownerGoal.text : "Set at the start of the preseason";
  const color = coach.patience >= 60 ? C.green : coach.patience >= 40 ? C.gold : C.red;
  return { patience: coach.patience, goal, color };
}
