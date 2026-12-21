// The Player Card (specs/11-ui.md section 5.4; mockup PlayerCard.dc.html).
import { BASE_WEIGHTS, EXTENSION_MAX_YEARS_LEFT, FIRST_SEASON, POST_JUNE1_DESIGNATIONS } from "../../config/config";
import { departureCharges } from "../../core/contracts/deadMoney";
import { marketApy } from "../../core/contracts/market";
import { apy, capHit, guaranteedSalaryFor, lastSeason, prorationFor, salaryFor } from "../../core/contracts/money";
import { capClock } from "../../core/league/contractSteps";
import { faceForDisplay } from "../../core/model/face";
import { weightGroupOf } from "../../core/model/positions";
import { RATING_GROUP_OF, RATING_KEYS, type RatingGroup, type RatingKey } from "../../core/model/ratings";
import type { AwardType, Contract, Player } from "../../core/model/types";
import { archetypeMaxed, upgradePercent, xpToNextLevel, xpToNextUpgrade } from "../../core/progression/leveling";
import { XP_WEEK } from "../../core/league/league";
import { ARCHETYPES, type ArchetypeId } from "../../core/ratings/archetypes";
import { ROLES } from "../../core/sim/types";
import type { ViewContext } from "./context";
import { userFit } from "./staff";
import { familyLines, ringLines } from "./legacy";
import { SCHEME_NAMES, sideOf } from "../../core/staff/fit";
import type { FitLevel } from "../../core/staff/types";
import { ROLE_LABELS } from "./depth";
import { scoutTrend } from "./roster";
import { height, money, title } from "./format";
import { draftLink, gameLink, screenLink, seasonLink, teamLink, type Link } from "./links";
import { archetypeName, devKey, GROUP_NAMES, injuryText, RATING_NAMES, type DevKey } from "./players";
import { fmtStat, statCols, sumLines } from "./statCols";
import { statGroupOf } from "../../core/progression/types";
import { shownOvr } from "../../core/ratings/ovr";
import { scanOf, type ScanView } from "./scan";

export const AWARD_NAMES: Record<AwardType, string> = {
  MVP: "MVP", OPOY: "Offensive Player of the Year", DPOY: "Defensive Player of the Year", OROY: "Offensive Rookie of the Year",
  DROY: "Defensive Rookie of the Year", COMEBACK: "Comeback Player", COACH_OF_THE_YEAR: "Coach of the Year", PRO_BOWL: "Pro Bowl",
  ALL_PRO_1: "1st-Team All-Pro", ALL_PRO_2: "2nd-Team All-Pro", SUPER_BOWL: "Super Bowl champion", HALL_OF_FAME: "Hall of Fame",
};

/** Section 5.4 "Ratings" tab order. */
const GROUP_ORDER: RatingGroup[] = ["PHYSICAL", "MENTAL", "BALL_CARRYING", "RECEIVING", "BLOCKING", "PASSING", "DEFENSE", "KICKING"];

/** His fit with the user's scheme on his side of the ball (spec 14 section 7). */
function schemeFitLine(ctx: ViewContext, p: Player): PlayerView["fit"] {
  const level = userFit(ctx, p);
  const side = sideOf(p.position);
  if (!level || !side) return null;
  const team = ctx.team(ctx.league.userTeamId!);
  return { level, scheme: SCHEME_NAMES[side === "offense" ? team.offenseScheme : team.defenseScheme] };
}

export interface PlayerView {
  id: string;
  name: string;
  position: string;
  ovr: number;
  dev: DevKey;
  face: Player["face"];
  colors: [string, string];
  team: Link | null;
  roleLine: string;
  /** Pro Scout arrow on another team's player (QUESTIONS spec 09 item 12). */
  trend: "UP" | "DOWN" | null;
  injury: string | null;
  facts: { label: string; value: string }[];
  archetypes: { value: ArchetypeId; name: string; score: number; main: boolean; maxed: boolean; keys: string[] }[];
  /** Spec 14 section 7: his fit with your schemes, and the scheme it's for. */
  fit: { level: FitLevel; scheme: string } | null;
  draftLine: (string | Link)[];
  /** Spec 09 sections 9b-9c: family ties ("Son of ...", "Father of ...") and Ring of Honor lines. */
  legacy: (string | Link)[][];
  isUser: boolean;
  retired: boolean;
  skillPoints: number;
  /** Settings → Auto-manage: the game spends his points, so there's no Upgrade button. */
  autoUpgrade: boolean;
  trade: Link | null;
  release: { deadNow: string; deadNext: string; deadJune1Now: string; deadJune1Next: string; june1Left: number; june1Allowed: boolean } | null;
  /**
   * XP week by week this season (Ian's week-to-week notes v1), newest last, with the upgrade points each week
   * earned. Starts over every season.
   */
  xpLog: { seasonLabel: string; weeks: { key: number; label: string; xp: number; points: number }[]; total: number; points: number; perWeek: number } | null;
  overview: {
    ratings: { name: string; value: number; key: boolean; avg: number | null }[];
    xp: { have: number; need: number };
    /** Progress toward his next upgrade point, 0-99% (spec 04 section 4: XP levels add up to +1 OVR). */
    nextUpgrade: number;
    /** XP still needed for that point (Ian's UI notes v1); null when he can't gain more. */
    nextUpgradeXp: number | null;
    mood: { label: string; trait: string | null; willing: number | null; factors: { text: string; points: number }[] } | null;
    contract: { apy: string; line: string[]; finalYear: boolean; extend: Link | null } | null;
    season: { label: Link; stats: { label: string; value: string }[] };
    awards: { key: string; label: Link }[];
  };
  /** avg: the average of the 32 best players at his position (the profile's "starter average" mark); ovr: counts toward his OVR. */
  ratings: { group: string; rows: { name: string; value: number; key: boolean; change: number | null; avg: number | null; ovr: boolean; rank: number }[] }[];
  /** His OVR rank among players at his position league-wide (null when retired). */
  rank: { pos: number; of: number } | null;
  /** low: a column where fewer is better (Int, sacks allowed); chart: the column the profile charts first. */
  stats: { cols: string[]; low: boolean[]; chart: number; tiles: number[]; rows: { key: string; season: Link | null; team: Link | null; label: string; values: string[] }[] };
  contract: {
    years: { key: string; season: Link; salary: string; bonus: string; capHit: string; guaranteed: string; n: { salary: number; bonus: number; capHit: number; guaranteed: number }; now: boolean; extension: boolean }[];
    market: string;
    apy: string;
    /** Whole dollars, for the profile's value meter. */
    apyN: number;
    marketN: number;
    dead: { now: string; next: string; june1Now: string; june1Next: string } | null;
    extend: Link | null;
  } | null;
  gameLog: { cols: string[]; low: boolean[]; chart: number; rows: { key: string; week: string; opp: Link; result: Link; wl: "W" | "L" | "T"; values: string[] }[] };
  /** The Player Scan (spec 13 section 7); null for retired players. */
  scan: ScanView | null;
  /**
   * Effects item 5 (Ian 2026-12-14): your scouts' grades on draft day against his true ratings, for a
   * rookie you drafted, through his rookie season.
   */
  scouted: { pick: string; progress: number; ovr: number; rows: { name: string; lo: number; hi: number; letter: string; value: number }[] } | null;
}

function sumCharges(charges: { season: number; amount: number }[], season: number): number {
  return charges.filter((c) => c.season === season).reduce((s, c) => s + c.amount, 0);
}

export function playerView(ctx: ViewContext, params: { id: string }): PlayerView {
  const l = ctx.league;
  const p = ctx.player(params.id);
  if (!p) throw new Error("No such player");
  const team = p.teamId ? ctx.team(p.teamId) : null;
  const isUser = !!team && team.id === l.userTeamId;
  const role = team ? ROLES.find((r) => team.depthChart[r]?.[0] === p.id) : undefined;
  const contracts = [p.contract, p.extension].filter((c): c is Contract => !!c && lastSeason(c) >= l.season);
  const clock = capClock(l);
  const dead = (kind: "CUT" | "POST_JUNE1") => departureCharges(p.id, contracts, clock, kind).filter((c) => c.kind !== "EARNED" && c.kind !== "JUNE1_HOLD");
  const cut = dead("CUT");
  const june1 = dead("POST_JUNE1");
  const june1Used = team?.june1Used[l.season] ?? 0;
  const deadView = contracts.length
    ? { now: money(sumCharges(cut, l.season)), next: money(sumCharges(cut, l.season + 1)), june1Now: money(sumCharges(june1, l.season)), june1Next: money(sumCharges(june1, l.season + 1)) }
    : null;
  // Extensions open in a deal's last EXTENSION_MAX_YEARS_LEFT years (playtest 3).
  const tooEarly = !!p.contract && lastSeason(p.contract) - l.season + 1 > EXTENSION_MAX_YEARS_LEFT;
  const extend = isUser && p.contract && !tooEarly && !p.extension ? screenLink(`/cap?player=${encodeURIComponent(p.id)}`, "Offer extension") : null;
  const archs = (Object.entries(p.archetypeOvrs) as [ArchetypeId, number][]).sort((a, b) => b[1] - a[1]);

  return {
    id: p.id,
    name: `${p.firstName} ${p.lastName}`,
    position: p.position,
    ovr: shownOvr(p.ovr),
    dev: devKey(p),
    face: faceForDisplay(p.face, team ? team.colors : null),
    colors: team ? ([...team.colors] as [string, string]) : ["#3A4C6E", "#C9D2E1"],
    team: team ? teamLink(team.id) : null,
    trend: scoutTrend(ctx, p),
    roleLine: p.retired ? "Retired" : !team ? "Free agent" : p.practiceSquad ? "Practice squad" : role ? ROLE_LABELS[role] : "Backup",
    injury: injuryText(ctx, p),
    facts: [
      { label: "AGE", value: String(p.age) },
      { label: "HT", value: height(p.heightIn) },
      { label: "WT", value: String(p.weightLb) },
      { label: "EXP", value: String(Math.max(0, l.season - p.entrySeason, p.accruedSeasons ?? 0)) },
    ],
    archetypes: archs.map(([id, score]) => ({ value: id, name: archetypeName(id), score: shownOvr(score), main: id === p.mainArchetype, maxed: archetypeMaxed(p, id), keys: [...new Set(ARCHETYPES[id].keyRatings)].map((k) => RATING_NAMES[k]) })),
    fit: schemeFitLine(ctx, p),
    draftLine: p.draft
      ? ["Drafted ", draftLink(p.draft), ` by `, teamLink(p.draft.teamId, "nickname"), ` · ${p.college}`]
      : p.entrySeason < FIRST_SEASON
        ? [`In the league since ${p.entrySeason} · ${p.college}`] // opening rosters carry no draft record
        : [`Undrafted (${p.entrySeason}) · ${p.college}`],
    legacy: [...familyLines(ctx, p), ...ringLines(ctx, p)],
    isUser,
    retired: p.retired,
    skillPoints: isUser ? p.skillPoints : 0,
    autoUpgrade: l.settings?.autoUpgrade === true,
    trade: team && !p.retired ? screenLink(isUser ? `/trade?offers=${encodeURIComponent(p.id)}&give=${encodeURIComponent(p.id)}` : `/trade?team=${encodeURIComponent(team.id)}&get=${encodeURIComponent(p.id)}`, isUser ? "Get trade offers" : "Trade") : null,
    release: isUser && deadView
      ? { deadNow: deadView.now, deadNext: deadView.next, deadJune1Now: deadView.june1Now, deadJune1Next: deadView.june1Next, june1Left: POST_JUNE1_DESIGNATIONS - june1Used, june1Allowed: !l.postJune1 && june1Used < POST_JUNE1_DESIGNATIONS }
      : isUser ? { deadNow: "$0", deadNext: "$0", deadJune1Now: "$0", deadJune1Next: "$0", june1Left: 0, june1Allowed: false } : null,
    xpLog: xpLogView(p, l.season),
    overview: overview(ctx, p, extend),
    ratings: ratingsTab(ctx, p),
    rank: p.retired ? null : (() => { const list = peers(ctx, p); return { pos: rankOf(list, (x) => x.ovr, p), of: list.length }; })(),
    stats: statsTab(p),
    contract: p.contract
      ? { years: contractYears(p, l.season), market: `${money(marketApy(p, l.money, l.season))} / yr`, apy: money(apy(p.contract)), apyN: apy(p.contract), marketN: marketApy(p, l.money, l.season), dead: deadView, extend }
      : null,
    gameLog: gameLog(ctx, p),
    scan: p.retired ? null : scanOf(ctx, p),
    scouted: scoutedView(ctx, p),
  };
}

/** Everyone on a team at his position (him included while he's on one): the league ranks compare against them. */
function peers(ctx: ViewContext, p: Player): Player[] {
  const out = ctx.league.players.filter((x) => !x.retired && x.teamId && x.position === p.position);
  return out.includes(p) ? out : [...out, p];
}

/** Madden-style league rank at his position (Ian, 2026-11-29): 1 + players strictly better. */
function rankOf(list: Player[], score: (x: Player) => number, p: Player): number {
  const mine = score(p);
  return 1 + list.filter((x) => score(x) > mine).length;
}

/** Each rating's average over the 32 best players at his position: roughly a starter's level. */
function positionAverages(ctx: ViewContext, p: Player): Map<RatingKey, number> {
  const top = peers(ctx, p).sort((a, b) => b.ovr - a.ovr).slice(0, 32);
  const out = new Map<RatingKey, number>();
  if (top.length) for (const k of RATING_KEYS) out.set(k, Math.round(top.reduce((s, x) => s + x.ratings[k], 0) / top.length));
  return out;
}

function keyRatings(ctx: ViewContext, p: Player): { name: string; value: number; key: boolean; avg: number | null }[] {
  const avg = positionAverages(ctx, p);
  const keys = [...new Set(ARCHETYPES[p.mainArchetype].keyRatings)];
  const others = (Object.entries(BASE_WEIGHTS[weightGroupOf(p.position)]) as [RatingKey, number][])
    .filter(([k]) => !keys.includes(k))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6 - keys.length)
    .map(([k]) => k);
  return [...keys.map((k) => ({ k, key: true })), ...others.map((k) => ({ k, key: false }))].map(({ k, key }) => ({ name: RATING_NAMES[k], value: p.ratings[k], key, avg: avg.get(k) ?? null }));
}

function overview(ctx: ViewContext, p: Player, extend: Link | null): PlayerView["overview"] {
  const l = ctx.league;
  const c = p.contract;
  // Last season until he plays this one; a new league has no last season, so it shows this one (zeros).
  const statSeason = p.stats.some((s) => s.season === l.season) || !p.stats.some((s) => s.season === l.season - 1) ? l.season : l.season - 1;
  const line = sumLines(p.stats.filter((s) => s.season === statSeason && !s.playoffs));
  const cols = statCols(p.position).filter((col) => col.key !== "gp");
  // The three numbers that tell his season best (profile restyle, 2026-11-29), not just the first three columns.
  const want = HEADLINE_KEYS[statGroupOf(p.position)] ?? [];
  const picked = want.map((k) => cols.find((c) => c.key === k)).filter((c): c is (typeof cols)[number] => !!c);
  const headline = picked.length === 3 ? picked : cols.slice(0, 3);
  let contract: PlayerView["overview"]["contract"] = null;
  if (c) {
    const end = lastSeason(c);
    const guaranteedLeft = Array.from({ length: end - l.season + 1 }, (_, i) => guaranteedSalaryFor(c, l.season + i)).reduce((a, b) => a + b, 0);
    contract = {
      apy: money(apy(c)),
      finalYear: end === l.season && !p.extension,
      line: [
        `${c.years} yr${c.years > 1 ? "s" : ""} (${end === c.startSeason ? c.startSeason : `${c.startSeason}–${String(end).slice(2)}`})${c.type !== "STANDARD" ? ` · ${title(c.type.replace("_", " "))}` : ""}`,
        ...(p.extension ? [`Extended through ${lastSeason(p.extension)}: ${money(apy(p.extension))} / yr`] : []),
        `Cap hit ${money(capHit(c, l.season))} · ${money(guaranteedLeft)} guaranteed left`,
        `Market value: ${money(marketApy(p, l.money, l.season))} / yr`,
        ...(p.teamId === l.userTeamId && end - l.season + 1 > EXTENSION_MAX_YEARS_LEFT ? [`Extensions open in ${end - EXTENSION_MAX_YEARS_LEFT + 1}, his deal's last ${EXTENSION_MAX_YEARS_LEFT} years`] : []),
      ],
      extend,
    };
  }
  return {
    ratings: keyRatings(ctx, p),
    xp: { have: p.xp, need: xpToNextLevel(p.ovr, p.devTier) },
    nextUpgrade: upgradePercent(p),
    nextUpgradeXp: xpToNextUpgrade(p),
    mood: p.mood
      ? {
          label: p.mood.label,
          trait: p.trait && p.trait !== "NONE" ? title(p.trait) : null,
          willing: p.willingness ?? null,
          factors: p.mood.factors.map((f) => ({ text: f.reason, points: Math.abs(f.points) < 1 ? Math.round(f.points * 10) / 10 : Math.round(f.points) })).filter((f) => f.points !== 0),
        }
      : null,
    contract,
    season: {
      label: seasonLink(statSeason, `${statSeason} season`),
      stats: headline.map((col) => ({ label: col.label.toUpperCase(), value: fmtStat(col, line) })),
    },
    awards: [...p.awards]
      .sort((a, b) => b.season - a.season)
      .map((a, i) => ({ key: `${a.season}-${a.type}-${i}`, label: { kind: "award", season: a.season, label: `${AWARD_NAMES[a.type]} ${a.season}` } as Link })),
  };
}

/** Change arrows: since the start of the last regular season (QUESTIONS spec 11 item 31). */
function ratingsTab(ctx: ViewContext, p: Player): PlayerView["ratings"] {
  const keys = new Set<RatingKey>(ARCHETYPES[p.mainArchetype].keyRatings);
  const avg = positionAverages(ctx, p);
  const weights = BASE_WEIGHTS[weightGroupOf(p.position)] as Partial<Record<RatingKey, number>>;
  const list = peers(ctx, p);
  const mark = p.ratingsMark?.values;
  const change = (k: RatingKey) => {
    const was = mark?.[RATING_KEYS.indexOf(k)];
    return was === undefined ? null : p.ratings[k] - was;
  };
  return GROUP_ORDER.map((g) => ({
    group: GROUP_NAMES[g],
    rows: RATING_KEYS.filter((k) => RATING_GROUP_OF[k] === g).map((k) => ({ name: RATING_NAMES[k], value: p.ratings[k], key: keys.has(k), change: change(k), avg: avg.get(k) ?? null, ovr: (weights[k] ?? 0) > 0, rank: rankOf(list, (x) => x.ratings[k], p) })),
  }));
}

function statsTab(p: Player): PlayerView["stats"] {
  const cols = statCols(p.position);
  const reg = p.stats.filter((s) => !s.playoffs).sort((a, b) => a.season - b.season);
  const rows: PlayerView["stats"]["rows"] = reg.map((s, i) => ({ key: `${s.season}-${s.teamId}-${i}`, season: seasonLink(s.season), team: teamLink(s.teamId, "abbrev"), label: "", values: cols.map((c) => fmtStat(c, s)) }));
  const po = p.stats.filter((s) => s.playoffs);
  if (reg.length) rows.push({ key: "career", season: null, team: null, label: "Career", values: cols.map((c) => fmtStat(c, sumLines(reg))) });
  if (po.length) rows.push({ key: "playoffs", season: null, team: null, label: "Playoffs (career)", values: cols.map((c) => fmtStat(c, sumLines(po))) });
  const tiles = (HEADLINE_KEYS[statGroupOf(p.position)] ?? []).map((k) => cols.findIndex((c) => c.key === k)).filter((i) => i > 0);
  return { cols: cols.map((c) => c.label), low: cols.map((c) => LOW_BETTER.has(c.key)), chart: chartCol(p, cols), tiles: tiles.length ? tiles : [1, 2, 3].filter((i) => i < cols.length), rows };
}

/** Columns where fewer is better: the profile's "best season" and "best game" marks look for the smallest. */
const LOW_BETTER = new Set(["passInt", "sacksAllowed", "pressuresAllowed", "penalties", "covComp", "covTD", "drops"]);
const HEADLINE_KEYS: Record<string, string[]> = {
  QB: ["passYds", "passTD", "rating"], HB: ["rushYds", "rushTD", "recYds"], FB: ["rushYds", "rushTD", "recYds"], WR: ["rec", "recYds", "recTD"], TE: ["rec", "recYds", "recTD"],
  OL: ["offSnaps", "sacksAllowed", "pancakes"], EDGE: ["sacks", "pressures", "tackles"], DT: ["sacks", "pressures", "tackles"], LB: ["tackles", "sacks", "ints"],
  CB: ["ints", "passDefended", "tackles"], S: ["tackles", "ints", "passDefended"], K: ["fgMade", "fgPct", "fgMade50"], P: ["puntAvg", "puntNet", "puntIn20"],
};
const CHART_KEY: Record<string, string> = { QB: "passYds", HB: "rushYds", FB: "rushYds", WR: "recYds", TE: "recYds", OL: "pancakes", EDGE: "sacks", DT: "sacks", LB: "tackles", CB: "passDefended", S: "tackles", K: "fgMade", P: "puntAvg" };
function chartCol(p: Player, cols: { key: string }[]): number {
  return Math.max(0, cols.findIndex((c) => c.key === CHART_KEY[statGroupOf(p.position)]));
}

function contractYears(p: Player, season: number): NonNullable<PlayerView["contract"]>["years"] {
  const out: NonNullable<PlayerView["contract"]>["years"] = [];
  for (const c of [p.contract, p.extension]) {
    if (!c) continue;
    for (let y = c.startSeason; y <= lastSeason(c); y++) {
      const n = { salary: salaryFor(c, y), bonus: prorationFor(c, y), capHit: capHit(c, y), guaranteed: guaranteedSalaryFor(c, y) };
      out.push({ key: `${c.startSeason}-${y}`, season: seasonLink(y), salary: money(n.salary), bonus: money(n.bonus), capHit: money(n.capHit), guaranteed: money(n.guaranteed), n, now: y === season, extension: c === p.extension });
    }
  }
  return out;
}

function gameLog(ctx: ViewContext, p: Player): PlayerView["gameLog"] {
  const l = ctx.league;
  const cols = statCols(p.position).filter((c) => c.key !== "gp");
  const rows: PlayerView["gameLog"]["rows"] = [];
  for (const g of l.games) {
    const line = g.result?.details?.players[p.id];
    if (!g.result || !line) continue;
    const tid = line.teamId ?? p.teamId ?? g.homeId;
    const home = g.homeId === tid;
    const opp = home ? g.awayId : g.homeId;
    const us = home ? g.result.homeScore : g.result.awayScore;
    const them = home ? g.result.awayScore : g.result.homeScore;
    const wl: "W" | "L" | "T" = us > them ? "W" : us < them ? "L" : "T";
    rows.push({
      key: g.id,
      week: g.kind === "REGULAR" ? `Wk ${g.week}` : title(g.kind.replace("_", " ")),
      opp: { ...teamLink(opp, "abbrev"), label: `${home ? "vs" : "@"} ${teamLink(opp, "abbrev").label}` },
      result: gameLink(g.id, `${wl} ${us}-${them}`, true),
      wl,
      values: cols.map((c) => fmtStat(c, line)),
    });
  }
  return { cols: cols.map((c) => c.label), low: cols.map((c) => LOW_BETTER.has(c.key)), chart: chartCol(p, cols), rows };
}

/** "Wk 5", "Pre 2", "Wild Card", "Season goals" for an XP log week code (core/league XP_WEEK). */
export function xpWeekLabel(code: number): string {
  if (code > XP_WEEK.preseason) return `Preseason ${code - XP_WEEK.preseason}`;
  if (code === XP_WEEK.seasonGoals) return "Season goals";
  if (code > XP_WEEK.playoffs) return ["Wild Card", "Divisional", "Conference", "Super Bowl"][code - XP_WEEK.playoffs - 1] ?? "Playoffs";
  return `Week ${code}`;
}

/** His XP log for this season, in calendar order (Ian's week-to-week notes v1). */
function xpLogView(p: Player, season: number): PlayerView["xpLog"] {
  const log = p.xpLog;
  if (!log || log.season !== season || !log.w.length) return null;
  const order = (c: number) => (c > XP_WEEK.preseason ? c - 200 : c);
  const weeks = log.w.map((w, i) => ({ key: w, label: xpWeekLabel(w), xp: log.x[i] ?? 0, points: log.p[i] ?? 0 })).sort((a, b) => order(a.key) - order(b.key));
  const total = weeks.reduce((a, w) => a + w.xp, 0);
  const games = weeks.filter((w) => w.key !== XP_WEEK.seasonGoals);
  return { seasonLabel: `${season} season`, weeks, total, points: weeks.reduce((a, w) => a + w.points, 0), perWeek: games.length ? Math.round(games.reduce((a, w) => a + w.xp, 0) / games.length) : 0 };
}

function scoutedView(ctx: ViewContext, p: Player): PlayerView["scouted"] {
  const l = ctx.league;
  const seen = p.scoutedAtDraft;
  if (!seen || !p.draft || p.retired || !l.userTeamId || p.teamId !== l.userTeamId || l.season > p.draft.year) return null;
  return {
    pick: `Round ${p.draft.round}, pick ${p.draft.pick}${p.draft.board ? ` · Board #${p.draft.board}` : ""}`,
    progress: seen.progress,
    ovr: shownOvr(p.ovr),
    rows: seen.ratings.map((r) => ({ name: RATING_NAMES[r.k], lo: r.lo, hi: r.hi, letter: r.letter, value: p.ratings[r.k] })),
  };
}
