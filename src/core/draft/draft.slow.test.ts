// specs/06-scouting-and-draft.md: the statistical TEST rules, over many classes and drafts.
// Run with `npm run test:slow`.
import { describe, expect, it } from "vitest";
import { AI_FULL_SCOUTS, CLASS_DEV_ODDS, CLASS_POSITIONS, DEEP_SHIFT, DEEP_TOP, DRAFT_TRADES, ROOKIE_OVR_CAP, TOP_PROSPECT_DEV_ODDS } from "../../config/config";
import { createLeague } from "../league/league";
import type { DevTier } from "../model/types";
import { createRng } from "../rng";
import { createDraftRun, draftSlots, generateClass, refreshAiScouting, seedPicks, setBoardStage, simToEnd, stealBustCounts, type ClassGroup } from ".";

const CLASSES = 200;
const classes = Array.from({ length: CLASSES }, (_, i) => {
  const rng = createRng(`slow-class-${i}`);
  const cls = generateClass(2027, `slow-class-${i}`, rng);
  const stages = [stealBustCounts(cls)];
  for (const stage of [1, 2]) {
    setBoardStage(cls, stage, rng);
    stages.push(stealBustCounts(cls));
  }
  return { cls, stages };
});

describe(`${CLASSES} generated classes (sections 2 and 3)`, () => {
  // TEST: every class's counts (natural plus planted) are within the ranges after each board update.
  it("every class has its steals and busts in range after each board update", () => {
    for (const { cls, stages } of classes) {
      stages.forEach((counts, stage) => {
        for (const c of counts) {
          expect(c.total, `${cls.seed} stage ${stage} ${c.id}`).toBeGreaterThanOrEqual(c.min);
          expect(c.total, `${cls.seed} stage ${stage} ${c.id}`).toBeLessThanOrEqual(c.max);
        }
      });
    }
  });

  // TEST: no rookie is over 85.
  it("no prospect is over 85, Diamond bonus included", () => {
    for (const { cls } of classes) for (const p of cls.prospects) expect(p.player.ovr).toBeLessThanOrEqual(ROOKIE_OVR_CAP);
  });

  // TEST: dev odds (statistically, over many classes). Prospects at 83+ use their own odds (tested below).
  it("dev tiers follow the section 2e odds by true rank, within 2 points", () => {
    let first = 1;
    for (const band of CLASS_DEV_ODDS) {
      const counts: Record<DevTier, number> = { DIAMOND: 0, GOLD: 0, SILVER: 0, BRONZE: 0 };
      let n = 0;
      for (const { cls } of classes) {
        for (const p of cls.prospects) {
          if (p.trueRank < first || p.trueRank > band.lastRank || p.player.ovr >= TOP_PROSPECT_DEV_ODDS.minOvr) continue;
          counts[p.player.devTier]++;
          n++;
        }
      }
      for (const tier of Object.keys(counts) as DevTier[]) {
        expect(Math.abs((counts[tier] / n) * 100 - band.odds[tier]), `ranks ${first}-${band.lastRank} ${tier}`).toBeLessThanOrEqual(2);
      }
      first = band.lastRank + 1;
    }
  });

  // TEST (Ian, 2026-10-20): an 85 shows up in about 1 class in 3, so about 0.3 a class.
  it("85 OVR prospects average about 0.3 a class", () => {
    const n85 = classes.reduce((a, { cls }) => a + cls.prospects.filter((p) => p.player.ovr === 85).length, 0);
    expect(n85 / CLASSES).toBeGreaterThan(0.2);
    expect(n85 / CLASSES).toBeLessThan(0.4);
  });

  it("about 3 Diamonds (2-5) and 22 Golds a class", () => {
    const diamonds = classes.map(({ cls }) => cls.prospects.filter((p) => p.player.devTier === "DIAMOND").length);
    const golds = classes.map(({ cls }) => cls.prospects.filter((p) => p.player.devTier === "GOLD").length);
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(avg(diamonds)).toBeGreaterThan(2.5);
    expect(avg(diamonds)).toBeLessThan(3.5);
    expect(avg(golds)).toBeGreaterThan(19);
    expect(avg(golds)).toBeLessThan(25);
  });

  it("deep groups have about 40% more prospects in the top 100 talent ranks, the thin group 40% fewer", () => {
    let deep = 0;
    let deepN = 0;
    let thin = 0;
    for (const { cls } of classes) {
      const top = cls.prospects.filter((p) => p.talentRank <= DEEP_TOP);
      const share = (g: ClassGroup) => top.filter((p) => p.group === g).length / ((CLASS_POSITIONS[g] / cls.prospects.length) * DEEP_TOP);
      for (const g of cls.personality.deep) {
        deep += share(g);
        deepN++;
      }
      thin += share(cls.personality.thin);
    }
    expect(deep / deepN).toBeGreaterThan(1 + DEEP_SHIFT - 0.1);
    expect(deep / deepN).toBeLessThan(1 + DEEP_SHIFT + 0.1);
    expect(thin / classes.length).toBeGreaterThan(1 - DEEP_SHIFT - 0.1);
    expect(thin / classes.length).toBeLessThan(1 - DEEP_SHIFT + 0.1);
  });
});

// TEST (Ian, 2026-10-20): at least 55% of prospects at 83+ are Diamond, and none is Bronze. Counted over
// 1,000 classes: 200 classes hold only about 120 such prospects, too few to hold a 55% floor on 60% odds.
describe("top prospects (83+ OVR) over 1,000 classes", () => {
  it("are mostly Diamond and never Bronze", () => {
    let n = 0;
    let diamonds = 0;
    for (let i = 0; i < 1000; i++) {
      const cls = generateClass(2027, `top-class-${i}`, createRng(`top-class-${i}`));
      for (const p of cls.prospects) {
        if (p.player.ovr < TOP_PROSPECT_DEV_ODDS.minOvr) continue;
        n++;
        if (p.player.devTier === "DIAMOND") diamonds++;
        expect(p.player.devTier).not.toBe("BRONZE");
        expect(p.player.ovr).toBeLessThanOrEqual(ROOKIE_OVR_CAP);
      }
    }
    expect(diamonds / n).toBeGreaterThanOrEqual(0.55);
  });
});

describe("draft-day trades (section 8)", () => {
  // TEST: 6-10 AI trades per draft on average over 50 drafts.
  it("averages 6-10 AI trades a draft over 50 drafts, a few with future picks", () => {
    const league = createLeague("trade-drafts");
    const order = league.teams.map((t) => t.id);
    let trades = 0;
    let future = 0;
    for (let i = 0; i < 50; i++) {
      for (const t of league.teams) t.draftPicks = [];
      seedPicks(league.teams, 2027, 2027 + DRAFT_TRADES.pickYearsAhead);
      const cls = classes[i]!.cls;
      cls.aiViews = {};
      const slots = draftSlots(order, []);
      const owners = new Map<string, number[]>();
      for (const s of slots) owners.set(s.originalTeamId, [...(owners.get(s.originalTeamId) ?? []), s.overall]);
      refreshAiScouting(cls, owners, AI_FULL_SCOUTS);
      const run = createDraftRun(cls, league.teams, league.players, slots, { season: 2027, rng: createRng(`trade-draft-${i}`) });
      simToEnd(run);
      trades += run.trades.length;
      future += run.trades.filter((t) => t.paid.some((p) => p.season > 2027)).length;
    }
    expect(trades / 50).toBeGreaterThanOrEqual(DRAFT_TRADES.target[0]);
    expect(trades / 50).toBeLessThanOrEqual(DRAFT_TRADES.target[1]);
    expect(future).toBeGreaterThan(0);
    expect(future).toBeLessThan(trades);
  });
});

describe("first-round positions (playtest 1 item 10)", () => {
  // TEST: the average first round of the in-season mock drafts lands in Ian's ranges; no K, P or FB.
  it("average first round: QB 3-6, OT 3-6, EDGE 3-6, WR 3-6, CB 3-5, DT 2-4, FB/K/P 0", async () => {
    const { FIRST_ROUND_MIX } = await import("../../config/config");
    const { advancePhase, advanceWeek } = await import("../league/league");
    const group = (pos: string) => (["LT", "RT"].includes(pos) ? "OT" : ["LE", "RE"].includes(pos) ? "EDGE" : pos);
    const count: Record<string, number> = {};
    let rounds = 0;
    for (let i = 0; i < 6; i++) {
      const l = createLeague(`first-round-${i}`, { userTeamId: null });
      advancePhase(l);
      for (let w = 0; w < 8; w++) advanceWeek(l);
      const cls = l.draftClass!;
      const byId = new Map(cls.prospects.map((p) => [p.player.id, p]));
      for (const m of cls.mocks) {
        rounds++;
        for (const pick of m.picks.filter((x) => x.overall <= 32)) {
          const g = group(byId.get(pick.prospectId)!.player.position);
          count[g] = (count[g] ?? 0) + 1;
        }
      }
    }
    for (const [g, [lo, hi]] of Object.entries(FIRST_ROUND_MIX)) {
      const avg = (count[g] ?? 0) / rounds;
      expect(avg, g).toBeGreaterThanOrEqual(lo);
      expect(avg, g).toBeLessThanOrEqual(hi);
    }
  });
});
