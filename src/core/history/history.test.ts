// History kept forever: the transaction log, team seasons, records and the yearly trim
// (specs/10-storage.md sections 2 and 4; QUESTIONS spec 10 items 5-7, 11).
import { beforeAll, describe, expect, it } from "vitest";
import { RECORD_STATS } from "../../config/config";
import { trimHistory } from "../league/historySteps";
import { advanceToPhase, createLeague, type League } from "../league/league";
import type { Player } from "../model/types";
import { offerRecord, recordId, statValue } from "./records";
import type { RecordBook } from "./types";

describe("records", () => {
  it("TEST: a record changes hands only when beaten; on a tie the first holder keeps it", () => {
    const book: RecordBook = {};
    const base = { scope: "LEAGUE", kind: "GAME" as const, stat: "passYds" as const, teamId: "CHI", season: 2026 };
    expect(offerRecord(book, { ...base, value: 400, playerId: "A" })).toBe(true);
    expect(offerRecord(book, { ...base, value: 400, playerId: "B" })).toBe(false);
    expect(offerRecord(book, { ...base, value: 401, playerId: "C" })).toBe(true);
    expect(offerRecord(book, { ...base, value: 0, playerId: "D", scope: "DET" })).toBe(false);
    expect(book[recordId("LEAGUE", "GAME", "passYds")]!.playerId).toBe("C");
  });

  it("adds up field goals and return touchdowns", () => {
    expect(statValue({ fgMadeU30: 1, fgMade30: 2, fgMade40: 1, fgMade50: 1 }, "FG_MADE")).toBe(5);
    expect(statValue({ krTD: 1, prTD: 1 }, "RET_TD")).toBe(2);
  });
});

describe("a season of history", () => {
  let league: League;
  beforeAll(() => {
    league = createLeague("history", { userTeamId: "CHI" });
    advanceToPhase(league, "TRAINING_CAMP"); // the 2026 season, its recap, and the 2027 draft
  }, 120_000);

  it("TEST: single-game records are the best regular-season game lines, league-wide and by franchise", () => {
    let best = 0;
    let bestChi = 0;
    for (const g of league.games.filter((x) => x.kind === "REGULAR")) {
      for (const line of Object.values(g.result!.details!.players)) {
        best = Math.max(best, line.passYds ?? 0);
        if (line.teamId === "CHI") bestChi = Math.max(bestChi, line.rushYds ?? 0);
      }
    }
    expect(league.records["LEAGUE|GAME|passYds"]!.value).toBe(best);
    expect(league.records["CHI|GAME|rushYds"]!.value).toBe(bestChi);
    expect(league.records["LEAGUE|GAME|team:points"]!.value).toBe(Math.max(...league.games.filter((g) => g.kind === "REGULAR").flatMap((g) => [g.result!.homeScore, g.result!.awayScore])));
  });

  it("TEST: single-season and career records are set in the recap, from regular-season stats only", () => {
    const season = (p: Player) => p.stats.filter((s) => s.season === 2026 && !s.playoffs).reduce((n, s) => n + (s.recYds ?? 0), 0);
    const best = Math.max(...league.players.map(season));
    expect(league.records["LEAGUE|SEASON|recYds"]!.value).toBe(best);
    // After one season, career records equal season records for counting stats.
    expect(league.records["LEAGUE|CAREER|recYds"]!.value).toBe(best);
    expect(league.records["LEAGUE|SEASON|team:wins"]!.value).toBe(Math.max(...league.teamHistory.map((r) => r.w)));
    // Every record stat has a league-wide single-game record.
    for (const stat of RECORD_STATS) expect(league.records[`LEAGUE|GAME|${stat}`], stat).toBeDefined();
  });

  it("TEST: each team's season is kept: record, finish, playoff result, team OVR and owner goal", () => {
    const rows = league.teamHistory.filter((r) => r.season === 2026);
    expect(rows.length).toBe(32);
    expect(rows.reduce((n, r) => n + r.w, 0)).toBe(rows.reduce((n, r) => n + r.l, 0));
    expect(rows.filter((r) => r.playoffs === "CHAMPION").map((r) => r.teamId)).toEqual([league.history[0]!.championId]);
    expect(rows.filter((r) => r.playoffs !== "MISSED").length).toBe(14);
    expect(rows.every((r) => r.ovr > 0 && r.divisionFinish >= 1 && r.ownerResult !== null)).toBe(true);
    expect(rows.find((r) => r.teamId === "CHI")!.stats.passYds).toBeGreaterThan(0);
  });

  it("TEST: the transaction log records signings, cuts, draft picks and retirements, and keeps only this league year in memory", () => {
    const kinds = new Set(league.transactions.entries.map((t) => t.kind));
    for (const k of ["DRAFT", "RETIRE", "CUT", "SIGN", "RESIGN"]) expect(kinds.has(k as never), k).toBe(true);
    expect(league.transactions.entries.every((t) => t.season === 2027)).toBe(true);
    const drafted = league.transactions.entries.filter((t) => t.kind === "DRAFT");
    expect(drafted.length).toBe(league.lastDraft!.selections.length);
    expect(drafted[0]!.draft).toEqual({ round: 1, pick: 1 });
    const ns = league.transactions.entries.map((t) => t.n);
    expect(ns).toEqual([...ns].sort((a, b) => a - b));
  });

  it("TEST: play-by-play is kept only for the user's team's games", () => {
    const withPlays = league.games.filter((g) => (g.result?.details?.plays.length ?? 0) > 0);
    expect(withPlays.length).toBeGreaterThan(0);
    expect(withPlays.every((g) => g.homeId === "CHI" || g.awayId === "CHI")).toBe(true);
    expect(league.trimmedSeason).toBe(2026);
  });
});

describe("the yearly trim", () => {
  it("TEST: drops minor news after 3 seasons and never-signed undrafted prospects a season after their draft; keeps the rest", () => {
    const league = createLeague("trim", { userTeamId: "CHI" });
    const s = league.season;
    const news = (season: number, kind: "WARNING" | "FIRED", team?: string) => ({ season, kind, text: `${kind} ${season} ${team ?? ""}`, links: team ? [{ kind: "team" as const, id: team, label: team }] : [] });
    league.coaching.news = [news(s - 4, "WARNING"), news(s - 4, "FIRED"), news(s - 4, "WARNING", "CHI"), news(s - 1, "WARNING")];
    const template = league.players[0]!;
    const prospect = (id: string, entrySeason: number): Player => ({ ...structuredClone(template), id, teamId: null, draft: null, contract: null, stats: [], entrySeason });
    league.players.push(prospect("NEVER", s), prospect("SIGNED_ONCE", s), prospect("OLDER", s - 1));
    league.transactions.entries.push({ id: "X1", n: 1, season: s, phase: "DRAFT", week: 0, kind: "SIGN", playerId: "SIGNED_ONCE", teamId: "CHI" });
    const before = league.players.length;
    trimHistory(league);
    expect(league.coaching.news.map((n) => n.text)).toEqual([`FIRED ${s - 4} `, `WARNING ${s - 4} CHI`, `WARNING ${s - 1} `]);
    expect(league.players.length).toBe(before - 1);
    expect(league.players.some((p) => p.id === "NEVER")).toBe(false);
    expect(league.trimmedSeason).toBe(s);
  });

  it("TEST: keeps a player who would be trimmed while a team still carries his dead money (saves must re-import)", () => {
    const league = createLeague("trim-dead", { userTeamId: "CHI" });
    const s = league.season;
    const template = league.players[0]!;
    league.players.push({ ...structuredClone(template), id: "CUT_WITH_BONUS", teamId: null, draft: null, contract: null, stats: [], entrySeason: s });
    league.teams[0]!.ledger.push({ playerId: "CUT_WITH_BONUS", season: s + 1, amount: 100_000, kind: "PRORATION" });
    trimHistory(league);
    expect(league.players.some((p) => p.id === "CUT_WITH_BONUS")).toBe(true);
  });
});
