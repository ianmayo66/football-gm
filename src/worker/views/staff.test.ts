// Spec 14 section 7: the Staff & Schemes screen, fit badges and the Game Preview scheme lines.
import { beforeAll, describe, expect, it } from "vitest";
import { advancePhase, createLeague, type League } from "../../core/league/league";
import { playerFit } from "../../core/staff/fit";
import { ViewContext } from "./context";
import { faView } from "./fa";
import { previewView } from "./game";
import { homeView } from "./home";
import { newLeagueView } from "./newLeague";
import { staffView } from "./staff";

let league: League;

beforeAll(() => {
  league = createLeague("staff-view", { userTeamId: "CHI", coach: { identity: "CEO", offenseScheme: "AIR_RAID", defenseScheme: "TAMPA_2" } });
  advancePhase(league); // REGULAR_SEASON
});

describe("Staff & Schemes views (spec 14 section 7)", () => {
  it("the New League picks set the user's schemes and identity, with no familiarity for a new scheme", () => {
    const team = league.teams.find((t) => t.id === "CHI")!;
    expect(team.offenseScheme).toBe("AIR_RAID");
    expect(team.defenseScheme).toBe("TAMPA_2");
    const v = staffView(new ViewContext(league), {});
    expect(v.headCoach.identity).toBe("CEO");
    // A CEO hires both coordinators: the user starts with two Bronze ones.
    expect(v.slots.filter((s) => s.coord).map((s) => s.coord!.tier)).toEqual(["Bronze", "Bronze"]);
    expect(v.schemes.map((s) => s.name)).toEqual(["Air Raid", "Tampa 2"]);
  });

  it("each scheme panel shows its starters' fits and a team fit %", () => {
    const v = staffView(new ViewContext(league), {});
    for (const s of v.schemes) {
      expect(s.starters.length).toBeGreaterThan(5);
      expect(s.fitPct).toBeGreaterThanOrEqual(0);
      expect(s.fitPct).toBeLessThanOrEqual(100);
      expect(s.lines.length).toBeGreaterThan(1);
    }
  });

  it("New League offers every scheme with plain lines", () => {
    const v = newLeagueView(league);
    expect(v.offenseSchemes).toHaveLength(6);
    expect(v.defenseSchemes).toHaveLength(5);
    expect(v.identities.map((i) => i.value)).toEqual(["CEO", "OFFENSE", "DEFENSE"]);
    expect(v.divisions[0]!.teams[0]!.offenseScheme).toBeTruthy();
  });

  it("the Home staff tile shows team fit", () => {
    const tile = homeView(new ViewContext(league)).tiles.find((t) => t.key === "staff")!;
    expect(tile.sub).toMatch(/^Fit: offense \d+% · defense \d+%/);
  });

  it("Game Preview names the scheme matchup on both sides of the ball", () => {
    const g = league.games.find((x) => !x.result && (x.homeId === "CHI" || x.awayId === "CHI"))!;
    const v = previewView(new ViewContext(league), { id: g.id });
    expect(v.schemes).toHaveLength(2);
    expect(v.schemes[0]!.text).toMatch(/^Your Air Raid vs the /);
    expect(v.schemes[1]!.text).toMatch(/vs your Tampa 2/);
  });

  it("the Fits my scheme filter keeps only Great and Good fits", () => {
    const ctx = new ViewContext(league);
    const all = faView(ctx, { all: true });
    const fits = faView(ctx, { all: true, fit: true });
    expect(fits.rows.length).toBeLessThanOrEqual(all.rows.length);
    for (const r of fits.rows) expect(["GREAT", "GOOD"]).toContain(r.fit);
    const team = league.teams.find((t) => t.id === "CHI")!;
    for (const r of all.rows.slice(0, 20)) expect(r.fit).toBe(playerFit(team, ctx.player(r.key)!));
  });
});
