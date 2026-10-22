// Export and import: specs/10-storage.md section 6.
// A file is `{ format: "fgm", schemaVersion, exportedAt, meta, stores }` as gzip-compressed JSON
// (CompressionStream). Import accepts that or plain JSON, upgrades older versions, refuses newer
// ones, checks every reference, and only then writes anything.
import { EXPORT_CURRENT_TRANSACTION_SEASONS, EXPORT_EXTENSION, SCHEMA_VERSION } from "../config/config";
import type { CoachNews } from "../core/league/coachSteps";
import { isMinorNews } from "../core/league/historySteps";
import { emptyRows, keyOf, keyString, STORE_NAMES, STORES, type LeagueMeta, type StoreRows } from "./schema";
import { joinLeague, type LeagueRow } from "./split";
import { runUpgrades, UPGRADES, type Upgrade } from "./upgrade";

type Row = Record<string, unknown>;

export type ExportKind = "FULL" | "CURRENT";

export interface ExportDoc {
  format: "fgm";
  schemaVersion: number;
  exportedAt: string;
  meta: LeagueMeta;
  stores: StoreRows;
}

/** A refusal with a plain-language message for the user. */
export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportError";
  }
}

/**
 * Storage's rows with the open league's on top: MIRROR stores come from memory entirely; ARCHIVE
 * stores are storage's history plus memory's rows (memory wins). Works even if saving has failed.
 */
export function mergeRows(stored: StoreRows, memory: StoreRows | null): StoreRows {
  if (!memory) return stored;
  const out = emptyRows();
  for (const name of STORE_NAMES) {
    if (STORES[name].mode === "MIRROR") {
      out[name] = memory[name];
      continue;
    }
    const byKey = new Map(stored[name].map((r) => [keyString(keyOf(name, r)), r]));
    for (const r of memory[name]) byKey.set(keyString(keyOf(name, r)), r);
    out[name] = [...byKey.values()];
  }
  return out;
}

/**
 * "Current state" (section 6): no past seasons' box scores, no play-by-play, no minor news, and only
 * the last EXPORT_CURRENT_TRANSACTION_SEASONS league years of transactions. This season's box scores
 * stay (without plays), because the season's team stats are added up from them (QUESTIONS spec 10 item 18).
 */
export function currentStateRows(rows: StoreRows): StoreRows {
  const lr = rows.league[0] as unknown as LeagueRow;
  const season = (lr.rest as { season: number }).season;
  const user = (lr.rest as { userTeamId: string | null }).userTeamId;
  const keep = new Set([...lr.memGames, ...lr.memPreseasonGames]);
  const out: StoreRows = { ...rows };
  out.games = rows.games.map((g) => {
    const result = g.result as { details?: { plays?: unknown[] } } | null;
    if (!result?.details) return g;
    if (!keep.has(g.id as string)) {
      const { details: _d, ...rest } = result;
      return { ...g, result: rest };
    }
    return { ...g, result: { ...result, details: { ...result.details, plays: [] } } };
  });
  out.news = rows.news.filter((n) => n.source !== "COACH" || !isMinorNews(n.item as CoachNews, user));
  const minorIds = new Set(rows.news.filter((n) => !out.news.includes(n)).map((n) => n.id as string));
  if (minorIds.size) out.league = [{ ...lr, order: { ...lr.order, coachNews: lr.order.coachNews.filter((id) => !minorIds.has(id)) } } as unknown as Row];
  out.transactions = rows.transactions.filter((t) => (t.season as number) > season - EXPORT_CURRENT_TRANSACTION_SEASONS);
  return out;
}

export function exportFileName(meta: LeagueMeta): string {
  const phase = meta.phase.toLowerCase().replace(/_/g, " ");
  const name = meta.name.replace(/[\\/:*?"<>|]/g, "").trim() || "League";
  return `${name} - ${meta.season} ${phase}${EXPORT_EXTENSION}`;
}

export function exportDoc(meta: LeagueMeta, rows: StoreRows, kind: ExportKind, exportedAt: string): ExportDoc {
  return { format: "fgm", schemaVersion: SCHEMA_VERSION, exportedAt, meta, stores: kind === "CURRENT" ? currentStateRows(rows) : rows };
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encodeDoc(doc: ExportDoc): Promise<Uint8Array> {
  return pipe(new TextEncoder().encode(JSON.stringify(doc)), new CompressionStream("gzip"));
}

/** Read a `.fgm` (gzip) or plain `.json` file. */
export async function decodeFile(bytes: Uint8Array): Promise<unknown> {
  let text: string;
  try {
    const gz = bytes[0] === 0x1f && bytes[1] === 0x8b;
    text = new TextDecoder().decode(gz ? await pipe(bytes, new DecompressionStream("gzip")) : bytes);
  } catch {
    throw new ImportError("This file is damaged and can't be read.");
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ImportError("This file isn't a saved league (it isn't readable league data).");
  }
}

/**
 * Check a decoded file and bring it to the current version. Throws an ImportError in plain words
 * if it can't be used. Nothing is written here.
 */
export function prepareImport(data: unknown, upgrades: Record<number, Upgrade> = UPGRADES, current = SCHEMA_VERSION): ExportDoc {
  const doc = data as Partial<ExportDoc> | null;
  if (!doc || typeof doc !== "object" || doc.format !== "fgm") throw new ImportError("This file isn't a saved league from this game.");
  if (typeof doc.schemaVersion !== "number" || !Number.isInteger(doc.schemaVersion) || doc.schemaVersion < 1) throw new ImportError("This file's version is missing, so it can't be opened.");
  if (doc.schemaVersion > current) throw new ImportError("This file is from a newer version of the game.");
  if (!doc.stores || typeof doc.stores !== "object" || !doc.meta) throw new ImportError("This file is missing part of the league.");
  const stores = emptyRows();
  for (const name of STORE_NAMES) {
    const rows = (doc.stores as Partial<StoreRows>)[name];
    if (rows !== undefined && !Array.isArray(rows)) throw new ImportError("This file is damaged: part of the league isn't readable.");
    stores[name] = (rows ?? []) as Row[];
  }
  let upgraded: StoreRows;
  try {
    upgraded = runUpgrades(stores, doc.schemaVersion, current, upgrades);
  } catch {
    throw new ImportError("This file is from an older version that can't be upgraded.");
  }
  const problem = referenceProblem(upgraded);
  if (problem) throw new ImportError(`This file is damaged: ${problem}`);
  try {
    joinLeague(upgraded);
  } catch (e) {
    throw new ImportError(`This file is damaged: ${(e as Error).message.replace(/^Saved league/, "the league")}.`);
  }
  return { ...(doc as ExportDoc), schemaVersion: current, stores: upgraded };
}

/** The first broken reference, in words (section 6): players' teams, contracts' players, picks' owners. */
export function referenceProblem(rows: StoreRows): string | null {
  if (rows.league.length !== 1) return "it has no league settings.";
  const teams = new Set(rows.teams.map((t) => t.id as string));
  if (teams.size === 0) return "it has no teams.";
  const players = new Set(rows.players.map((p) => p.id as string));
  for (const p of rows.players) {
    if (p.teamId != null && !teams.has(p.teamId as string)) return `a player (${p.id as string}) belongs to a team that doesn't exist.`;
  }
  for (const s of rows.playerSeasons) if (!players.has(s.playerId as string)) return "season stats belong to a player who doesn't exist.";
  for (const t of rows.teams) {
    for (const c of (t.ledger as { playerId?: string }[] | undefined) ?? []) {
      if (c.playerId && !players.has(c.playerId)) return `a contract charge on ${t.id as string}'s cap belongs to a player who doesn't exist.`;
    }
  }
  const rest = (rows.league[0] as unknown as LeagueRow).rest as { money?: { tenders?: { playerId: string }[]; waivers?: { playerId: string }[] } };
  for (const t of [...(rest.money?.tenders ?? []), ...(rest.money?.waivers ?? [])]) {
    if (!players.has(t.playerId)) return "a contract (a tender or waiver claim) belongs to a player who doesn't exist.";
  }
  for (const pk of rows.draftPicks) {
    if (!teams.has(pk.ownerTeamId as string) || !teams.has(pk.originalTeamId as string)) return "a draft pick belongs to a team that doesn't exist.";
  }
  for (const c of rows.coaches) if (c.teamId != null && !teams.has(c.teamId as string)) return "a coach belongs to a team that doesn't exist.";
  return null;
}

