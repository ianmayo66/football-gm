// The open league <-> store rows (specs/10-storage.md section 2). Pure: no IndexedDB here.
// Season stat lines, draft picks, coaches, news and the rest become their own rows; whatever is
// left (settings, phase, counters, the seed, which games are in memory) is the single `league` row.
// The league's random draws all come from its seed plus each step's purpose (QUESTIONS spec 10
// item 1), so the seed and the counters in this row are the whole "RNG state".
import { SCHEMA_VERSION } from "../config/config";
import type { League } from "../core/league/league";
import type { Game } from "../core/league/types";
import type { CoachNews, HallOfFamer } from "../core/league/coachSteps";
import type { SeasonAwards } from "../core/coaching/awards";
import type { Prospect } from "../core/draft/types";
import type { FreeAgencyState } from "../core/freeAgency/types";
import type { Transaction } from "../core/history/types";
import type { Coach, DraftPick, Player, SeasonStats, Team } from "../core/model/types";
import type { TradeNews, TradeRecord } from "../core/trades/types";
import type { DiffScope } from "./diff";
import { emptyRows, type StoreName, type StoreRows } from "./schema";

type Row = Record<string, unknown>;

/** The single `league` row. */
export interface LeagueRow {
  id: "league";
  schemaVersion: number;
  /** The league minus everything stored in other stores. */
  rest: Partial<League>;
  /** Order of the arrays split into rows, so the reopened league iterates them identically. */
  order: { players: string[]; teams: string[]; coaches: string[]; prospects: string[]; trades: string[]; coachNews: string[]; tradeNews: string[]; hallOfFame: string[] };
  /** Which `games` rows the open league holds (this season's); the rest are history. */
  memGames: string[];
  memPreseasonGames: string[];
  /** The league year whose `freeAgency` row is open (null before the first). */
  faSeason: number | null;
  /** The draft class's own fields (its prospects are rows). */
  draftClass: Omit<NonNullable<League["draftClass"]>, "prospects"> | null;
}

export function pickId(p: DraftPick): string {
  return `${p.season}-${p.round}-${p.originalTeamId}${p.comp !== undefined ? `-c${p.comp}` : ""}`;
}

function hofId(h: HallOfFamer): string {
  return `${h.kind}:${h.id}`;
}

function newsIds(items: readonly { season: number }[], prefix: string): string[] {
  const n: Record<number, number> = {};
  return items.map((it) => `${prefix}${it.season}-${(n[it.season] = (n[it.season] ?? 0) + 1)}`);
}

/**
 * A finished game never changes again, so its row (and, in diffRows, its JSON) is made once and
 * reused: a game day doesn't re-check the season's earlier box scores (section 9 commit times).
 */
const finishedRows = new WeakMap<Game, Row>();
export const frozenRows = new WeakSet<Row>();

export function gameRow(g: Game): Row {
  const cached = finishedRows.get(g);
  if (cached) return cached;
  const row = { ...g, teamIds: [g.homeId, g.awayId] };
  if (g.result) {
    finishedRows.set(g, row);
    frozenRows.add(row);
  }
  return row;
}

/**
 * Split the open league into store rows. Rows share objects with the league: write or clone them, don't change them.
 * With a scope (a Frenzy tick), only the scope's stores and players are built; the rest stay empty.
 */
export function splitLeague(league: League, scope?: DiffScope): StoreRows {
  const rows = emptyRows();
  const want = (store: StoreName) => !scope || scope.stores.has(store);
  const { players, teams, games, preseasonGames, fa, draftClass, trades, coaching, transactions, teamHistory, records, ...rest } = league;

  // Season stat rows become `playerSeasons` rows once their league year is over. The season being
  // played stays on the player row ("liveStats"): its lines change every game day, and writing them
  // with the player he already belongs to halves a game day's rows (section 9).
  for (const p of players) {
    if (scope && !scope.players.has(p.id)) continue;
    const { stats, ...player } = p;
    const live = stats.filter((s) => s.season >= league.season);
    rows.players.push({ ...player, liveStats: live, retiredKey: p.retired ? 1 : 0, draftYear: p.draft?.year });
    if (want("playerSeasons")) stats.forEach((s, i) => s.season < league.season && rows.playerSeasons.push({ ...s, playerId: p.id, po: s.playoffs ? 1 : 0, i }));
  }
  for (const t of teams) {
    const { draftPicks, ...team } = t;
    rows.teams.push(team);
    draftPicks.forEach((pk, i) => rows.draftPicks.push({ ...pk, pickId: pickId(pk), i }));
  }
  if (want("teamSeasons")) for (const r of teamHistory) rows.teamSeasons.push({ ...r });
  if (want("coaches")) for (const c of coaching.coaches) rows.coaches.push({ ...c });
  if (want("prospects")) for (const pr of draftClass?.prospects ?? []) rows.prospects.push({ ...pr, prospectId: pr.player.id, classYear: draftClass!.draftYear });
  if (want("games")) for (const g of [...games, ...preseasonGames]) rows.games.push(gameRow(g));
  if (fa) rows.freeAgency.push({ ...fa });
  for (const t of trades.records) rows.trades.push({ ...t, season: t.date.season });
  for (const t of transactions.entries) rows.transactions.push({ ...t });
  const coachNewsIds = newsIds(coaching.news, "C");
  const tradeNewsIds = newsIds(trades.news.map((n) => ({ season: n.date.season })), "T");
  coaching.news.forEach((n, i) => rows.news.push({ id: coachNewsIds[i], season: n.season, source: "COACH", item: n }));
  trades.news.forEach((n, i) => rows.news.push({ id: tradeNewsIds[i], season: n.date.season, source: "TRADE", item: n }));
  if (want("awards")) for (const a of coaching.awards) rows.awards.push({ ...a });
  if (want("hallOfFame")) for (const h of coaching.hallOfFame) rows.hallOfFame.push({ ...h, id: hofId(h), personId: h.id, inductionYear: h.season });
  if (want("records")) for (const r of Object.values(records)) rows.records.push({ ...r });

  const { coaches: _c, news: _cn, awards: _a, hallOfFame: _h, ...coachingRest } = coaching;
  const { records: _tr, news: _tn, ...tradesRest } = trades;
  const { seq } = transactions;
  const leagueRow: LeagueRow = {
    id: "league",
    schemaVersion: SCHEMA_VERSION,
    rest: { ...rest, coaching: coachingRest as League["coaching"], trades: tradesRest as League["trades"], transactions: { seq, entries: [] } },
    order: {
      players: players.map((p) => p.id),
      teams: teams.map((t) => t.id),
      coaches: coaching.coaches.map((c) => c.id),
      prospects: (draftClass?.prospects ?? []).map((p) => p.player.id),
      trades: trades.records.map((t) => t.id),
      coachNews: coachNewsIds,
      tradeNews: tradeNewsIds,
      hallOfFame: coaching.hallOfFame.map(hofId),
    },
    memGames: games.map((g) => g.id),
    memPreseasonGames: preseasonGames.map((g) => g.id),
    faSeason: fa?.season ?? null,
    draftClass: draftClass ? (({ prospects: _p, ...d }) => d)(draftClass) : null,
  };
  rows.league.push(leagueRow as unknown as Row);
  return rows;
}

function strip<T>(row: Row, ...keys: string[]): T {
  const out = { ...row };
  for (const k of keys) delete out[k];
  return out as T;
}

function byId<T>(rows: readonly Row[], key: string): Map<string, T> {
  return new Map(rows.map((r) => [r[key] as string, r as T]));
}

function inOrder<T>(ids: readonly string[], map: Map<string, T>, what: string): T[] {
  return ids.map((id) => {
    const v = map.get(id);
    if (v === undefined) throw new Error(`Saved league is missing ${what} ${id}`);
    return v;
  });
}

/**
 * Rebuild the open league from store rows. `games` and `transactions` may hold history beyond what the
 * open league keeps; only the rows the league row names (this season's games, this league year's
 * transactions) come back into memory.
 */
export function joinLeague(rows: StoreRows): League {
  const lr = rows.league[0] as unknown as LeagueRow | undefined;
  if (!lr) throw new Error("Saved league has no league row");

  const seasonsBy = new Map<string, (SeasonStats & { i: number })[]>();
  for (const r of rows.playerSeasons) {
    const list = seasonsBy.get(r.playerId as string) ?? [];
    list.push(strip<SeasonStats & { i: number }>(r, "playerId", "po"));
    seasonsBy.set(r.playerId as string, list);
  }
  const playerRows = byId<Row>(rows.players, "id");
  const players = inOrder(lr.order.players, playerRows, "player").map((r) => {
    const p = strip<Player>(r, "retiredKey", "draftYear", "liveStats");
    const live = (r.liveStats as SeasonStats[] | undefined) ?? [];
    p.stats = [...(seasonsBy.get(p.id) ?? []).sort((a, b) => a.i - b.i).map((s) => strip<SeasonStats>(s, "i")), ...live];
    return p;
  });

  const picksBy = new Map<string, (DraftPick & { i: number })[]>();
  for (const r of rows.draftPicks) {
    const list = picksBy.get(r.ownerTeamId as string) ?? [];
    list.push(strip<DraftPick & { i: number }>(r, "pickId"));
    picksBy.set(r.ownerTeamId as string, list);
  }
  const teams = inOrder(lr.order.teams, byId<Team>(rows.teams, "id"), "team").map((t) => ({
    ...t,
    draftPicks: (picksBy.get(t.id) ?? []).sort((a, b) => a.i - b.i).map((pk) => strip<DraftPick>(pk as unknown as Row, "i")),
  }));
  const teamIndex = new Map(lr.order.teams.map((id, i) => [id, i]));

  const gamesById = byId<Row>(rows.games, "id");
  const game = (id: string): Game => strip<Game>(inOrder([id], gamesById, "game")[0]!, "teamIds");
  const coaches = inOrder(lr.order.coaches, byId<Coach>(rows.coaches, "id"), "coach");
  const prospects = inOrder(lr.order.prospects, byId<Row>(rows.prospects, "prospectId"), "prospect").map((r) => strip<Prospect>(r, "prospectId", "classYear"));
  const tradeRecords = inOrder(lr.order.trades, byId<Row>(rows.trades, "id"), "trade").map((r) => strip<TradeRecord>(r, "season"));
  const newsById = byId<Row>(rows.news, "id");
  const coachNews = inOrder(lr.order.coachNews, newsById, "news item").map((r) => r.item as CoachNews);
  const tradeNews = inOrder(lr.order.tradeNews, newsById, "news item").map((r) => r.item as TradeNews);
  const hof = inOrder(lr.order.hallOfFame, byId<Row>(rows.hallOfFame, "id"), "Hall of Famer").map((r) => {
    const h = strip<HallOfFamer & { personId: string }>(r, "inductionYear");
    return { ...strip<HallOfFamer>(h as unknown as Row, "personId"), id: h.personId };
  });
  const rest = lr.rest as League;
  const season = rest.season;
  const fa = lr.faSeason === null ? null : ((rows.freeAgency.find((r) => r.season === lr.faSeason) as unknown as FreeAgencyState | undefined) ?? null);
  if (lr.faSeason !== null && !fa) throw new Error(`Saved league is missing free agency ${lr.faSeason}`);
  const transactions = (rows.transactions as unknown as Transaction[]).filter((t) => t.season === season).sort((a, b) => a.n - b.n);

  return {
    ...rest,
    players,
    teams,
    games: lr.memGames.map(game),
    preseasonGames: lr.memPreseasonGames.map(game),
    fa,
    draftClass: lr.draftClass ? { ...lr.draftClass, prospects } : null,
    trades: { ...rest.trades, records: tradeRecords, news: tradeNews },
    coaching: {
      ...rest.coaching,
      coaches,
      news: coachNews,
      awards: (rows.awards as unknown as SeasonAwards[]).slice().sort((a, b) => a.season - b.season),
      hallOfFame: hof,
    },
    transactions: { seq: rest.transactions.seq, entries: transactions },
    teamHistory: (rows.teamSeasons as unknown as League["teamHistory"]).slice().sort((a, b) => a.season - b.season || teamIndex.get(a.teamId)! - teamIndex.get(b.teamId)!),
    records: Object.fromEntries(rows.records.map((r) => [r.recordId as string, r])) as unknown as League["records"],
  };
}
