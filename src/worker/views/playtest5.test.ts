// Playtest 5 (Ian and Blake's notes, 2026-12-09): the rules behind each fix.
import "fake-indexeddb/auto";
import { beforeAll, describe, expect, it } from "vitest";
import { LONG_INJURY_WEEKS, PASS, ROSTER_MAX_SEASON } from "../../config/config";
import { advanceToPhase, advanceWeek, createLeague, hasWeekToPlay, type League } from "../../core/league/league";
import { inSeasonFreeAgency } from "../../core/league/faSteps";
import { starterIds } from "../../core/progression/weekly";
import {
  releasePlayers, signingOptions, signStaffPick, signToRoster, suggestedCuts, userActive, userInjuredReserve, userRosterGate,
} from "../../core/league/userRoster";
import { memoryLocks } from "../../storage/lock";
import { GameApi } from "../api";
import { ViewContext } from ".";
import { rosterView } from "./roster";
import { shellView } from "./shell";
import { tradeView } from "./trade";

const uidOf = (l: League) => l.userTeamId!;
/** A user's healthy non-starter, hurt long enough to go on IR. */
function hurtOne(l: League, weeks = 6) {
  const starters = starterIds(l.teams.find((t) => t.id === uidOf(l))!);
  const p = userActive(l).find((x) => !x.injury && starters.has(x.id) && x.position === "WR")!;
  p.injury = { type: "Hamstring", weeksOut: weeks };
  return p;
}

describe("playtest 5: injured reserve and the user's 53 (Blake)", () => {
  let league: League;
  beforeAll(() => {
    league = createLeague("pt5-roster", { userTeamId: "CHI" });
    advanceToPhase(league, "REGULAR_SEASON");
    // Week 1 is played with nobody hurt yet; then a long injury.
    advanceWeek(league);
    // Every user player, IR included (userActive leaves out the long-injured it means to clear).
    for (const p of league.players) if (p.teamId === uidOf(league) && p.injury && p.injury.weeksOut >= LONG_INJURY_WEEKS) p.injury = null;
    while (userActive(league).length > ROSTER_MAX_SEASON) releasePlayers(league, [suggestedCuts(league)[0]!]);
  });

  it("TEST: a player out 2+ weeks goes on IR, off the 53, and shows in the Roster screen's IR list", () => {
    const before = userActive(league).length;
    const p = hurtOne(league);
    expect(userInjuredReserve(league).map((x) => x.id)).toContain(p.id);
    expect(userActive(league).length).toBe(before - 1);
    const v = rosterView(new ViewContext(league), {});
    expect(v.ir.map((r) => r.id)).toContain(p.id);
    expect(v.rows.some((r) => r.key === p.id)).toBe(false);
    expect(v.summary).toContain("on injured reserve");
  });

  it("TEST: the AI doesn't sign a replacement for the user's team in season (no auto-signing)", () => {
    const before = userActive(league).length;
    expect(before).toBeLessThan(ROSTER_MAX_SEASON);
    inSeasonFreeAgency(league);
    expect(userActive(league).length).toBe(before);
  });

  it("TEST: under 53 in season, a pop-up names the IR player and holds the sim until he signs someone", async () => {
    const gate = userRosterGate(league);
    expect(gate?.kind).toBe("SHORT");
    const shell = shellView(new ViewContext(league));
    expect(shell.blocking?.kind).toBe("ROSTER");
    if (shell.blocking?.kind !== "ROSTER") throw new Error("no roster pop-up");
    expect(shell.blocking.title).toContain("injured reserve");
    expect(shell.blocking.options.length).toBeGreaterThan(0);
    // The IR player's position comes first among the options.
    expect(shell.blocking.options[0]!.fillsIr).toBe(true);
  });

  it("TEST: signing a free agent from the pop-up puts him on the 53 at once and clears it", () => {
    const fa = signingOptions(league).find((o) => o.from === "FA")!;
    expect(signToRoster(league, fa.player.id)).toBeNull();
    expect(fa.player.teamId).toBe(uidOf(league));
    expect(fa.player.contract?.years).toBe(1);
    expect(userActive(league).length).toBe(ROSTER_MAX_SEASON);
    expect(userRosterGate(league)).toBeNull();
    expect(signToRoster(league, signingOptions(league).find((o) => o.from === "FA")!.player.id)).toContain("already at 53");
  });

  it("TEST: \"Sign my staff's pick\" fills the spot the same way", () => {
    hurtOne(league);
    expect(userRosterGate(league)?.kind).toBe("SHORT");
    expect(signStaffPick(league)).toBeNull();
    expect(userRosterGate(league)).toBeNull();
  });

  it("TEST: a player back from IR puts the user over 53: pop-up with the staff's cut checked, never a starter", () => {
    const back = userInjuredReserve(league)[0]!;
    back.injury = null;
    const gate = userRosterGate(league);
    expect(gate).toEqual({ kind: "OVER", active: ROSTER_MAX_SEASON + 1, limit: ROSTER_MAX_SEASON, cutDown: false });
    const cuts = suggestedCuts(league);
    expect(cuts).toHaveLength(1);
    const starters = starterIds(league.teams.find((t) => t.id === uidOf(league))!);
    expect(starters.has(cuts[0]!)).toBe(false);
    const shell = shellView(new ViewContext(league));
    if (shell.blocking?.kind !== "ROSTER") throw new Error("no roster pop-up");
    expect(shell.blocking.release?.suggested).toEqual(cuts);
    // The dry run cut nobody.
    expect(userActive(league).length).toBe(ROSTER_MAX_SEASON + 1);
    expect(releasePlayers(league, cuts).released).toEqual(cuts);
    expect(userRosterGate(league)).toBeNull();
  });

  it("TEST: a short IR stay (under 4 weeks) leaves the spot open without forcing a signing; 2 open spots do force one", () => {
    for (const x of userInjuredReserve(league)) x.injury = null;
    while (userActive(league).length > ROSTER_MAX_SEASON) releasePlayers(league, [suggestedCuts(league)[0]!]);
    expect(userActive(league).length).toBe(ROSTER_MAX_SEASON);
    const p = hurtOne(league, 2);
    expect(userActive(league).length).toBe(ROSTER_MAX_SEASON - 1);
    expect(userRosterGate(league)).toBeNull();
    const q = hurtOne(league, 3);
    expect(userRosterGate(league)?.kind).toBe("SHORT");
    p.injury = null;
    q.injury = null;
    expect(userRosterGate(league)).toBeNull();
  });

  it("TEST: with Settings → In-season roster on, the staff signs and cuts as before (no pop-up)", () => {
    league.settings = { ...(league.settings ?? {}), autoRoster: true };
    hurtOne(league);
    expect(userRosterGate(league)).toBeNull();
    const before = userActive(league).length;
    inSeasonFreeAgency(league);
    expect(userActive(league).length).toBeGreaterThanOrEqual(before);
    league.settings.autoRoster = false;
  });
});

describe("playtest 5: Release tab (Blake: release several players at once)", () => {
  it("TEST: the Release tab lists the user's players with cap saved and dead money, and releases several at once", () => {
    const league = createLeague("pt5-release", { userTeamId: "CHI" });
    const v = rosterView(new ViewContext(league), {});
    expect(v.release).not.toBeNull();
    expect(v.release!.rows.length).toBe(userActive(league).length);
    // In camp the limit is 90: nothing over, so no staff picks yet.
    expect(v.release!.limit).toBe(90);
    expect(v.release!.suggested).toEqual([]);
    const three = v.release!.rows.filter((r) => !r.starter).slice(-3).map((r) => r.id);
    const out = releasePlayers(league, three);
    expect(out.released).toEqual(three);
    expect(out.failed).toEqual([]);
    expect(rosterView(new ViewContext(league), {}).release!.rows.length).toBe(v.release!.rows.length - 3);
    // Another team's roster has no Release tab.
    expect(rosterView(new ViewContext(league), { team: league.teams.find((t) => t.id !== "CHI")!.id }).release).toBeNull();
  });
});

describe("playtest 5: cut-down day pop-up (Blake: tell me when I'm over 53)", () => {
  it("TEST: after the preseason games the sim stops for the cut to 53; releasing the staff's picks lets Week 1 start", async () => {
    const a = new GameApi({ locks: memoryLocks() });
    await a.createLeague({ name: "pt5", userTeamId: "CHI", seed: "pt5-cut" });
    const l = (a as unknown as { session: { league: League } }).session.league;
    await a.advance(); // plays the preseason games, then stops on cut-down day
    expect(l.phase).toBe("PRESEASON");
    expect(hasWeekToPlay(l)).toBe(false);
    const gate = userRosterGate(l);
    expect(gate?.kind).toBe("OVER");
    if (gate?.kind !== "OVER") return;
    expect(gate.cutDown).toBe(true);
    const shell = shellView(new ViewContext(l));
    if (shell.blocking?.kind !== "ROSTER") throw new Error("no roster pop-up");
    expect(shell.blocking.title).toContain("Cut-down day");
    const cuts = suggestedCuts(l);
    expect(cuts).toHaveLength(gate.active - ROSTER_MAX_SEASON);
    await a.act("releasePlayers", cuts);
    expect(userRosterGate(l)).toBeNull();
    await a.advance();
    expect(l.phase).toBe("REGULAR_SEASON");
    // No staff signings for the user at the cut-down: he's at 53 because he cut to 53.
    expect(userActive(l).length).toBe(ROSTER_MAX_SEASON);
    await a.closeLeague();
  });
});

describe("playtest 5: trade screen + Add (Ian: picks didn't show)", () => {
  it("TEST: both sides offer their draft picks as well as their players", () => {
    const league = createLeague("pt5-trade", { userTeamId: "CHI" });
    const v = tradeView(new ViewContext(league), {});
    for (const side of v.sides) {
      expect(side.options.filter((o) => o.isPick).length).toBeGreaterThanOrEqual(7);
      // 90 players in camp: the + Add list used to stop at 60 rows, all players.
      expect(side.options.filter((o) => !o.isPick).length).toBeGreaterThan(60);
    }
  });
});

describe("playtest 5: corners and tight ends in a full season", () => {
  let league: League;
  beforeAll(() => {
    league = createLeague("pt5-sim");
    advanceToPhase(league, "PLAYOFFS");
  }, 120_000);
  const lines = () => league.players.map((p) => ({ p, st: p.stats.find((x) => x.season === league.season && !x.playoffs) })).filter((r) => r.st);
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

  it("TEST: good starting corners make fewer tackles than weak ones (Ian: they allow fewer catches), and NFL-like totals", () => {
    const cbs = lines().filter((r) => r.p.position === "CB" && (r.st!.defSnaps ?? 0) >= 650);
    const good = cbs.filter((r) => r.p.ovr >= 82).map((r) => r.st!.tackles ?? 0);
    const weak = cbs.filter((r) => r.p.ovr < 76).map((r) => r.st!.tackles ?? 0);
    expect(good.length).toBeGreaterThan(5);
    expect(weak.length).toBeGreaterThan(5);
    expect(avg(good)).toBeLessThan(avg(weak) - 5);
    // NFL starting corners: about 45-80 tackles a season.
    expect(avg(cbs.map((r) => r.st!.tackles ?? 0))).toBeGreaterThan(45);
    expect(avg(cbs.map((r) => r.st!.tackles ?? 0))).toBeLessThan(75);
  });

  it("TEST: each team's leading tight end gets a modest share, a bit under the NFL (~600 yds), never too high", () => {
    const best = league.teams.map((t) => Math.max(0, ...lines().filter((r) => r.st!.teamId === t.id && r.p.position === "TE").map((r) => r.st!.recYds ?? 0))).sort((a, b) => a - b);
    const median = best[Math.floor(best.length / 2)]!;
    expect(median).toBeGreaterThan(380);
    expect(median).toBeLessThan(620);
    expect(best.filter((y) => y >= 800).length).toBeLessThanOrEqual(7);
    // TEs' share of all targets: NFL about 19-22%; slightly low beats too high (Ian).
    const tgt = (pos: string) => lines().filter((r) => r.p.position === pos).reduce((a, r) => a + (r.st!.targets ?? 0), 0);
    const share = tgt("TE") / (tgt("TE") + tgt("WR") + tgt("HB") + tgt("FB"));
    expect(share).toBeGreaterThan(0.18);
    expect(share).toBeLessThan(0.23);
  });

  it("TEST: a receiving TE1 is thrown to more than before the change (same league, same weeks)", () => {
    // Two leagues, 6 weeks each (QA pass 2026-12-09: one league's 6 weeks swung ±4% with roster changes at the cut-down).
    const teTargets = () => ["pt5-te", "pt5-te2"].reduce((sum, seed) => {
      const l = createLeague(seed);
      advanceToPhase(l, "REGULAR_SEASON");
      for (let w = 0; w < 6; w++) advanceWeek(l);
      return sum + l.players.filter((p) => p.position === "TE").reduce((a, p) => a + (p.stats.find((x) => x.season === l.season && !x.playoffs)?.targets ?? 0), 0);
    }, 0);
    const now = teTargets();
    const saved = { w: PASS.teReceivingInline, k: PASS.teReceivingKeepIn };
    try {
      PASS.teReceivingInline = PASS.roleWeight.TE_INLINE;
      PASS.teReceivingKeepIn = PASS.teKeepInRate;
      const before = teTargets();
      expect(now).toBeGreaterThan(before * 1.05);
      // Modest: not more than a third more.
      expect(now).toBeLessThan(before * 1.33);
    } finally {
      PASS.teReceivingInline = saved.w;
      PASS.teReceivingKeepIn = saved.k;
    }
  }, 120_000);
});

describe("playtest 5: nobody signs or cuts for the user behind his back (Blake: \"leaves me in the dark\")", () => {
  it("TEST: over 8 weeks, every signing and cut on the user's 53 is one he made (pop-ups answered), including after AI trades", () => {
    const l = createLeague("pt5-b", { userTeamId: "CHI" });
    while (hasWeekToPlay(l)) advanceWeek(l);
    releasePlayers(l, suggestedCuts(l));
    advanceToPhase(l, "REGULAR_SEASON");
    const start = l.transactions.seq;
    const mine = new Set<number>();
    const mark = (fn: () => void) => {
      const n = l.transactions.seq;
      fn();
      for (const t of l.transactions.entries) if (t.n > n) mine.add(t.n);
    };
    for (let w = 0; w < 8; w++) {
      for (let guard = 0; guard < 5; guard++) {
        const g = userRosterGate(l);
        if (!g) break;
        mark(() => (g.kind === "OVER" ? releasePlayers(l, suggestedCuts(l)) : signStaffPick(l)));
      }
      advanceWeek(l);
    }
    const behind = l.transactions.entries.filter((t) => t.n > start && t.teamId === "CHI" && (t.kind === "SIGN" || t.kind === "CUT") && !mine.has(t.n) && !l.players.find((p) => p.id === t.playerId)?.practiceSquad);
    expect(behind).toEqual([]);
  }, 120_000);
});
