// Effects preview (Ian, 2026-12-14): approved items 2 (depth chart fan-out), 3 (cap hit split),
// 5 (scouted vs true), 6 (team before/after the offseason) and 7 (relocation slider, UI only).
import { beforeAll, describe, expect, it } from "vitest";
import { advanceToPhase, advanceWeek, createLeague, type League } from "../../core/league/league";
import { capHit } from "../../core/contracts/money";
import { computeTeamOvr, groupOvrs, OVR_GROUPS } from "../../core/ratings/teamOvr";
import { boardRatings } from "../../core/scouting";
import { shownOvr } from "../../core/ratings/ovr";
import { ViewContext } from ".";
import { capView } from "./cap";
import { depthView } from "./depth";
import { playerView } from "./player";
import { rosterView } from "./roster";

const ctx = (l: League) => new ViewContext(l);
const dollars = (s: string) => {
  const m = /^(−|-)?\$([\d.,]+)([MK]?)$/.exec(s.replace(/,/g, ""));
  if (!m) throw new Error(`not money: ${s}`);
  return Number(m[2]) * (m[3] === "M" ? 1e6 : m[3] === "K" ? 1e3 : 1);
};

describe("effects: depth fan-out, cap split, scouted vs true, offseason slider", () => {
  let l: League;
  beforeAll(() => {
    l = createLeague("fx-effects", { userTeamId: "CHI" });
    advanceToPhase(l, "REGULAR_SEASON");
  }, 120_000);

  it("item 2: each depth card lists up to 2 backups, never a player who starts elsewhere in the layout", () => {
    for (const unit of ["offense", "defense"] as const) {
      const v = depthView(ctx(l), { unit });
      const starters = new Set(v.rows.flat().flatMap((c) => (c.card?.link.kind === "player" ? [c.card.link.id] : [])));
      let withBackups = 0;
      for (const c of v.rows.flat()) {
        expect(c.backups.length).toBeLessThanOrEqual(2);
        for (const b of c.backups) expect(starters.has(b.key)).toBe(false);
        if (c.backups.length) withBackups++;
      }
      expect(withBackups).toBeGreaterThan(3);
    }
  });

  it("item 3: base salary plus bonus is the cap hit, and dead money matches the release dialog", () => {
    const v = capView(ctx(l));
    const rows = v.rows.filter((r) => r.split);
    expect(rows.length).toBeGreaterThan(20);
    for (const r of rows) {
      const p = l.players.find((x) => x.id === r.key)!;
      const hit = capHit(p.contract!, l.season);
      expect(Math.abs(dollars(r.split!.base) + dollars(r.split!.bonus) - hit)).toBeLessThanOrEqual(0.11e6); // shown rounded to $0.1M
      expect(r.split!.basePct).toBeGreaterThan(0);
      expect(r.split!.basePct).toBeLessThanOrEqual(100);
      const rel = playerView(ctx(l), { id: p.id }).release;
      if (rel) expect(Math.abs(dollars(r.split!.dead) - dollars(rel.deadNow) - dollars(rel.deadNext))).toBeLessThanOrEqual(0.21e6);
    }
    expect(rows.some((r) => r.split!.basePct < 100)).toBe(true);
  });

  it("item 6: position group OVRs average each group's starters", () => {
    const team = l.teams.find((t) => t.id === "CHI")!;
    const g = groupOvrs(team.depthChart, ctx(l).playersById);
    expect(Object.keys(g).sort()).toEqual(Object.keys(OVR_GROUPS).sort());
    for (const v of Object.values(g)) expect(v).toBeGreaterThan(30);
    expect(rosterView(ctx(l), {}).offseason).toBeNull(); // no snapshot before the first offseason
  });

  describe("through the offseason", () => {
    beforeAll(() => {
      advanceToPhase(l, "PRE_OFFSEASON");
    }, 600_000);

    it("item 6: entering the Pre-Offseason saves the user's lineup from the season that just ended", () => {
      const snap = l.offseasonBefore!;
      expect(snap.teamId).toBe("CHI");
      expect(snap.season).toBe(l.season - 1);
      expect(snap.teamOvr).toBeGreaterThan(40);
      const v = rosterView(ctx(l), {}).offseason!;
      expect(v.before).toBe(`End of ${snap.season}`);
      expect(v.groups.map((x) => x.g)).toEqual(Object.keys(OVR_GROUPS));
      // Only the user's own roster shows it.
      expect(rosterView(ctx(l), { team: "GB" }).offseason).toBeNull();
    });

    it("item 5: the user's draftees keep what the scouts showed on draft day; other teams' don't", () => {
      advanceToPhase(l, "TRAINING_CAMP");
      const rookies = l.players.filter((p) => p.draft?.year === l.season);
      const mine = rookies.filter((p) => p.draft!.teamId === "CHI" && p.teamId === "CHI");
      expect(mine.length).toBeGreaterThan(0);
      for (const p of mine) {
        expect(p.scoutedAtDraft).toBeDefined();
        expect(p.scoutedAtDraft!.ratings.map((r) => r.k)).toEqual(boardRatings(p.position));
        for (const r of p.scoutedAtDraft!.ratings) expect(r.lo).toBeLessThanOrEqual(r.hi);
        const v = playerView(ctx(l), { id: p.id }).scouted!;
        expect(v.rows.length).toBe(p.scoutedAtDraft!.ratings.length);
        expect(v.pick).toContain(`Round ${p.draft!.round}`);
      }
      for (const p of rookies.filter((x) => x.draft!.teamId !== "CHI")) expect(p.scoutedAtDraft).toBeUndefined();
      expect(rosterView(ctx(l), {}).offseason).not.toBeNull();
    }, 600_000);

    it("items 5 and 6: the slider stays through Week 1, then goes; the rookie panel goes after his rookie season", () => {
      advanceToPhase(l, "REGULAR_SEASON");
      advanceWeek(l);
      expect(rosterView(ctx(l), {}).offseason!.after).toBe(`Week 1 ${l.season}`);
      const t = l.teams.find((x) => x.id === "CHI")!;
      expect(rosterView(ctx(l), {}).offseason!.team.after).toBe(shownOvr(computeTeamOvr(t.depthChart, ctx(l).playersById).team));
      advanceWeek(l);
      expect(rosterView(ctx(l), {}).offseason).toBeNull();
      const rookie = l.players.find((p) => p.scoutedAtDraft && p.teamId === "CHI")!;
      expect(playerView(ctx(l), { id: rookie.id }).scouted).not.toBeNull();
      advanceToPhase(l, "PRE_OFFSEASON");
      expect(playerView(ctx(l), { id: rookie.id }).scouted).toBeNull();
    }, 600_000);
  });
});
