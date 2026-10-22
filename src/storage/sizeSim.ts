// How big a league's save grows, season by season (specs/10-storage.md section 4 size targets),
// without IndexedDB: the open league's rows plus the history storage would hold (past seasons'
// games, trimmed the same way, and every league year's transactions).
import { setCommitHook, type League } from "../core/league/league";
import { trimGameRow } from "./db";
import { splitLeague, gameRow } from "./split";
import { STORE_NAMES, STORES, type StoreName, type StoreRows } from "./schema";

export interface SizeRow {
  season: number;
  players: number;
  totalMB: number;
  byStore: Partial<Record<StoreName, number>>;
}

/** Follows a league's commits and keeps what storage's ARCHIVE stores would hold. */
export class SizeTracker {
  private games = new Map<string, string>();
  private transactions = new Map<string, string>();
  private trimmed: number | null = null;

  constructor(private readonly league: League) {
    setCommitHook(league, () => this.capture());
  }

  capture(): void {
    for (const g of [...this.league.games, ...this.league.preseasonGames]) this.games.set(g.id, JSON.stringify(gameRow(g)));
    for (const t of this.league.transactions.entries) this.transactions.set(t.id, JSON.stringify(t));
    const season = this.league.trimmedSeason;
    if (season !== null && season !== this.trimmed) {
      this.trimmed = season;
      for (const [id, json] of this.games) {
        const row = trimGameRow(JSON.parse(json) as Record<string, unknown>, season);
        if (row) this.games.set(id, JSON.stringify(row));
      }
    }
  }

  /** Stored bytes now, by store. */
  measure(): SizeRow {
    this.capture();
    const rows = splitLeague(this.league);
    const byStore: Partial<Record<StoreName, number>> = {};
    let total = 0;
    for (const name of STORE_NAMES) {
      let n = 0;
      if (name === "games") for (const j of this.games.values()) n += j.length;
      else if (name === "transactions") for (const j of this.transactions.values()) n += j.length;
      else if (STORES[name].mode === "MIRROR") for (const r of rows[name]) n += JSON.stringify(r).length;
      byStore[name] = n / 1e6;
      total += n;
    }
    return { season: this.league.season, players: this.league.players.length, totalMB: total / 1e6, byStore };
  }

  /** Everything storage would hold: the open league's rows plus the archived history. */
  allRows(): StoreRows {
    this.capture();
    const rows = splitLeague(this.league);
    rows.games = [...this.games.values()].map((j) => JSON.parse(j) as Record<string, unknown>);
    rows.transactions = [...this.transactions.values()].map((j) => JSON.parse(j) as Record<string, unknown>);
    return rows;
  }

  stop(): void {
    setCommitHook(this.league, null);
  }
}
