// League and franchise records (spec 11 section 5.20; specs/10-storage.md section 2; QUESTIONS spec 10 item 6).
// Single-game records update at the end of every game; single-season and career records in the
// PRE_OFFSEASON recap, before trimming. Regular season only. On a tie the first to reach it keeps it.
import { RECORD_GAME_ONLY_STATS, RECORD_STATS } from "../../config/config";
import type { Game } from "../league/types";
import type { Player, SeasonStats } from "../model/types";
import type { PlayerStatLine } from "../sim/types";
import type { RecordBook, RecordHolder, RecordKind, RecordStat } from "./types";

export const LEAGUE_SCOPE = "LEAGUE";

export function recordId(scope: string, kind: RecordKind, stat: RecordStat): string {
  return `${scope}|${kind}|${stat}`;
}

/** A stat's value on a line: FG_MADE and RET_TD add up their parts. */
export function statValue(line: PlayerStatLine, stat: (typeof RECORD_STATS)[number]): number {
  if (stat === "FG_MADE") return (line.fgMadeU30 ?? 0) + (line.fgMade30 ?? 0) + (line.fgMade40 ?? 0) + (line.fgMade50 ?? 0);
  if (stat === "RET_TD") return (line.krTD ?? 0) + (line.prTD ?? 0);
  return line[stat] ?? 0;
}

/** Set the record if this beats it (strictly). Zero never sets a record. */
export function offerRecord(book: RecordBook, holder: Omit<RecordHolder, "recordId">): boolean {
  if (holder.value <= 0) return false;
  const id = recordId(holder.scope, holder.kind, holder.stat);
  const old = book[id];
  if (old && old.value >= holder.value) return false;
  book[id] = { recordId: id, ...holder };
  return true;
}

/** Single-game records from one finished game (league-wide and for both franchises). */
export function updateGameRecords(book: RecordBook, game: Game): void {
  if (game.kind !== "REGULAR" || !game.result) return;
  const base = { kind: "GAME" as const, season: game.season, gameId: game.id, week: game.week };
  for (const [playerId, line] of Object.entries(game.result.details?.players ?? {})) {
    const teamId = line.teamId;
    if (!teamId) continue;
    for (const stat of RECORD_STATS) {
      const value = statValue(line, stat);
      for (const scope of [LEAGUE_SCOPE, teamId]) offerRecord(book, { ...base, scope, stat, value, playerId, teamId });
    }
  }
  for (const [teamId, value] of [[game.homeId, game.result.homeScore], [game.awayId, game.result.awayScore]] as const) {
    for (const scope of [LEAGUE_SCOPE, teamId]) offerRecord(book, { ...base, scope, stat: "team:points", value, playerId: null, teamId });
  }
}

const SEASON_STATS = RECORD_STATS.filter((s) => !RECORD_GAME_ONLY_STATS.includes(s));

function addLine(into: Record<string, number>, row: SeasonStats): void {
  for (const stat of SEASON_STATS) into[stat] = (into[stat] ?? 0) + statValue(row, stat);
}

/**
 * Single-season records for `season` and career records for every player, retired included
 * (franchise career records count only his seasons with that team). Team records: points and wins.
 */
export function updateSeasonAndCareerRecords(
  book: RecordBook,
  players: readonly Player[],
  season: number,
  teamTotals: readonly { teamId: string; points: number; wins: number }[],
): void {
  for (const p of players) {
    const rows = p.stats.filter((r) => !r.playoffs);
    if (!rows.length) continue;
    const thisSeason = rows.filter((r) => r.season === season);
    if (thisSeason.length) {
      const total: Record<string, number> = {};
      for (const r of thisSeason) {
        addLine(total, r);
        const own: Record<string, number> = {};
        addLine(own, r);
        for (const stat of SEASON_STATS) offerRecord(book, { scope: r.teamId, kind: "SEASON", stat, value: own[stat]!, playerId: p.id, teamId: r.teamId, season });
      }
      const lastTeam = thisSeason[thisSeason.length - 1]!.teamId;
      for (const stat of SEASON_STATS) offerRecord(book, { scope: LEAGUE_SCOPE, kind: "SEASON", stat, value: total[stat]!, playerId: p.id, teamId: lastTeam, season });
    }
    const career: Record<string, number> = {};
    const byTeam = new Map<string, Record<string, number>>();
    for (const r of rows) {
      addLine(career, r);
      const t = byTeam.get(r.teamId) ?? {};
      addLine(t, r);
      byTeam.set(r.teamId, t);
    }
    const last = rows.reduce((a, b) => (b.season >= a.season ? b : a));
    for (const stat of SEASON_STATS) {
      offerRecord(book, { scope: LEAGUE_SCOPE, kind: "CAREER", stat, value: career[stat]!, playerId: p.id, teamId: last.teamId, season: last.season });
      for (const [teamId, t] of byTeam) {
        const lastWithTeam = Math.max(...rows.filter((r) => r.teamId === teamId).map((r) => r.season));
        offerRecord(book, { scope: teamId, kind: "CAREER", stat, value: t[stat]!, playerId: p.id, teamId, season: lastWithTeam });
      }
    }
  }
  for (const t of teamTotals) {
    for (const scope of [LEAGUE_SCOPE, t.teamId]) {
      offerRecord(book, { scope, kind: "SEASON", stat: "team:points", value: t.points, playerId: null, teamId: t.teamId, season });
      offerRecord(book, { scope, kind: "SEASON", stat: "team:wins", value: t.wins, playerId: null, teamId: t.teamId, season });
    }
  }
}
