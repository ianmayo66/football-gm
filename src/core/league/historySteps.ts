// League steps for the history kept forever and its trimming: specs/10-storage.md sections 2 and 4.
import { isCampBody } from "./campRosters";
import { DELETE_UNSIGNED_PROSPECTS_AFTER_SEASONS, KEEP_MINOR_NEWS_SEASONS } from "../../config/config";
import { updateGameRecords, updateSeasonAndCareerRecords } from "../history/records";
import { rollTransactionLog } from "../history/transactions";
import type { PlayoffResult, TeamSeasonRow } from "../history/types";
import { computeTeamOvr } from "../ratings/teamOvr";
import type { CoachNews } from "./coachSteps";
import type { League } from "./league";
import { computeStandings } from "./standings";
import type { Game } from "./types";

/** At the end of every game (QUESTIONS spec 10 item 6). */
export function gameHistory(league: League, game: Game): void {
  updateGameRecords(league.records, game);
}

const ROUND_RESULT: Record<string, PlayoffResult> = { WILD_CARD: "WILD_CARD", DIVISIONAL: "DIVISIONAL", CONFERENCE: "CONFERENCE", SUPER_BOWL: "SUPER_BOWL" };
const ROUND_ORDER = ["WILD_CARD", "DIVISIONAL", "CONFERENCE", "SUPER_BOWL"];

/** How far each playoff team went: the last round it played, or CHAMPION. */
function playoffResults(games: readonly Game[], championId: string | null): Record<string, PlayoffResult> {
  const out: Record<string, PlayoffResult> = {};
  for (const g of [...games].filter((x) => ROUND_RESULT[x.kind]).sort((a, b) => ROUND_ORDER.indexOf(a.kind) - ROUND_ORDER.indexOf(b.kind))) {
    out[g.homeId] = ROUND_RESULT[g.kind]!;
    out[g.awayId] = ROUND_RESULT[g.kind]!;
  }
  if (championId) out[championId] = "CHAMPION";
  return out;
}

/** The season's team rows (section 2 `teamSeasons`). Runs after the owner review so goal results are in. */
export function teamSeasonRows(league: League): TeamSeasonRow[] {
  const season = league.season;
  const standings = computeStandings(league.games);
  const results = playoffResults(league.games, league.championId);
  const byId = new Map(league.players.map((p) => [p.id, p]));
  return league.teams.map((team) => {
    const s = standings.get(team.id);
    const stats: Record<string, number> = {};
    const oppStats: Record<string, number> = {};
    for (const g of league.games) {
      if (g.kind !== "REGULAR" || !g.result?.details) continue;
      const d = g.result.details;
      const [side, opp] = g.homeId === team.id ? [d.home, d.away] : g.awayId === team.id ? [d.away, d.home] : [null, null];
      if (side) for (const [k, v] of Object.entries(side)) stats[k] = (stats[k] ?? 0) + v;
      if (opp) for (const [k, v] of Object.entries(opp)) oppStats[k] = (oppStats[k] ?? 0) + v;
    }
    const coach = league.coaching.coaches.find((c) => c.ownerGoal?.season === season && c.career.some((x) => x.teamId === team.id && x.season === season));
    const seed = league.seeds ? league.seeds[team.conference].indexOf(team.id) : -1;
    return {
      teamId: team.id,
      season,
      w: s?.overall.w ?? 0,
      l: s?.overall.l ?? 0,
      t: s?.overall.t ?? 0,
      divisionFinish: league.lastFinish[team.id] ?? 0,
      pointsFor: s?.pointsFor ?? 0,
      pointsAgainst: s?.pointsAgainst ?? 0,
      stats,
      oppStats,
      playoffs: results[team.id] ?? "MISSED",
      playoffSeed: seed >= 0 ? seed + 1 : null,
      ovr: computeTeamOvr(team.depthChart, byId).team,
      ownerGoal: coach?.ownerGoal?.text ?? null,
      ownerResult: coach?.ownerGoal?.result ?? null,
      coachId: coach?.id ?? null,
    };
  });
}

/** PRE_OFFSEASON recap: this season's team rows, then single-season and career records (before trimming). */
export function recapHistory(league: League): void {
  if (league.teamHistory.some((r) => r.season === league.season)) return;
  const rows = teamSeasonRows(league);
  league.teamHistory.push(...rows);
  updateSeasonAndCareerRecords(league.records, league.players, league.season, rows.map((r) => ({ teamId: r.teamId, points: r.pointsFor, wins: r.w })));
}

/** News kinds kept forever (QUESTIONS spec 10 item 7); the rest is minor unless it's about the user's team. */
const HEADLINE_COACH_NEWS = new Set(["HALL_OF_FAME", "RING_OF_HONOR", "FIRED", "HIRED", "HOF_FORMER_PLAYER", "RELOCATED"]);

/** Minor news (section 4): not a league-wide headline and not about the user's team. Trade news is always a headline. */
export function isMinorNews(n: CoachNews, userTeamId: string | null): boolean {
  return !HEADLINE_COACH_NEWS.has(n.kind) && !(userTeamId && n.links.some((l) => l.kind === "team" && l.id === userTeamId));
}

/**
 * The yearly trim (section 4), in the PRE_OFFSEASON recap after the records step: minor news older
 * than KEEP_MINOR_NEWS_SEASONS, and undrafted prospects who never signed or played, a season after
 * their draft. Box scores and play-by-play are trimmed by storage, which holds past seasons' games.
 */
export function trimHistory(league: League): void {
  const season = league.season;
  const user = league.userTeamId;
  league.coaching.news = league.coaching.news.filter((n) => n.season > season - KEEP_MINOR_NEWS_SEASONS || !isMinorNews(n, user));
  // Drafted (or passed over) in this league year's draft and still never on a team: this season's
  // transaction log covers his whole time in the league (QUESTIONS spec 10 item 11).
  const draftYear = season + 1 - DELETE_UNSIGNED_PROSPECTS_AFTER_SEASONS;
  const moved = new Set(league.transactions.entries.map((t) => t.playerId));
  // Generated camp bodies (90-man rosters, Ian 2026-12-01) who never played a game and are off every
  // team at season's end leave the league too, so camp filler doesn't pile up year after year.
  const unusedCampBody = (p: (typeof league.players)[number]) =>
    isCampBody(p.id) && p.teamId === null && !p.draft && !p.stats.some((st) => (st.gp ?? 0) > 0);
  // A player still charged to someone's cap (dead money from a cut) stays, or the save points at nobody.
  const charged = new Set(league.teams.flatMap((t) => t.ledger.map((c) => c.playerId)).filter((id): id is string => !!id));
  const gone = new Set(
    league.players
      .filter((p) => !charged.has(p.id))
      .filter((p) => (p.draft === null && p.teamId === null && !p.retired && p.entrySeason === draftYear && p.stats.length === 0 && !p.contract && !moved.has(p.id)) || unusedCampBody(p))
      .map((p) => p.id),
  );
  if (gone.size) {
    league.players = league.players.filter((p) => !gone.has(p.id));
    if (league.fa) {
      for (const id of gone) delete league.fa.pool[id];
      league.fa.offers = league.fa.offers.filter((o) => !gone.has(o.playerId));
    }
  }
  league.trimmedSeason = season;
}

/**
 * A new league year: last year's transactions leave memory (storage keeps them). Working data that
 * only ever looks back a season is pruned, since it is saved with every commit: starter scores
 * older than last season (spec 04 reads this season and last), and the "joined his team" marks of
 * retired players (spec 09 reads them for rostered players only).
 */
export function rollHistory(league: League): void {
  rollTransactionLog(league.transactions, league.season);
  for (const key of Object.keys(league.starterScores)) if (Number(key) < league.season - 1) delete league.starterScores[Number(key)];
  const joined = league.coaching.joined;
  if (joined) for (const p of league.players) if (p.retired) delete joined[p.id];
}
