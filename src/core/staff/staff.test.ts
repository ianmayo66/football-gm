// specs/14-coaching-staff-and-schemes.md: every TEST rule.
import { describe, expect, it } from "vitest";
import { COORDINATOR_GRADE, FIT_BONUS, SCHEME_INSTALL_GAMES, SCHEME_MATCHUPS, STACK_CAP, STAFF_BUDGET } from "../../config/config";
import { createLeague } from "../league/league";
import { chemistryFrom } from "../league/chemistry";
import { playGame, rostersByTeam } from "../league/games";
import {
  aiFillSlots, budgetRoom, cmdAnswerPoach, cmdFireCoordinator, cmdHireCoordinator, cmdSetScheme, coordinatorPool, promotePoached, staffNewYear, staffState,
  syncAiSchemes, teamStaff,
} from "../league/staffSteps";
import { coachOf, userCoach } from "../league/coachSteps";
import type { Player, Team } from "../model/types";
import { RATING_GROUP_OF, type RatingKey } from "../model/ratings";
import { createRng } from "../rng";
import { kickoffRatings, type SimGameInput } from "../sim/engine";
import { simTeam, uniformRoster } from "../sim/testTeams";
import { capBoost, tacticianBoosts } from "../coaching/boosts";
import { computePerks } from "../coaching/perks";
import { blankCoach } from "../coaching/coaches";
import { applyGrade, gradePoints, newCoordinator } from "./coordinators";
import { computeStaffPerks, sideTier, staffGameInput, withStaff } from "./effects";
import { coreKeys, fitBonus, fitLevel, matchupEdge, playerFit, teamFitPct } from "./fit";
import type { ArchetypeId } from "../ratings/archetypes";

const fixture = (mainArchetype: ArchetypeId, archetypeOvrs: Partial<Record<ArchetypeId, number>>, position: Player["position"] = "HB") =>
  ({ mainArchetype, archetypeOvrs, position }) as Pick<Player, "mainArchetype" | "archetypeOvrs" | "position">;

describe("fit levels (section 1)", () => {
  // TEST: each fit level for fixtures.
  it("Great, Good, Neutral and Poor", () => {
    expect(fitLevel(fixture("HB_POWER", { HB_POWER: 80, HB_ELUSIVE: 70 }), "POWER_RUN")).toBe("GREAT");
    // Second archetype on the list and within 4 OVR: Good; 5 back: not.
    expect(fitLevel(fixture("HB_POWER", { HB_POWER: 80, HB_ELUSIVE: 76 }), "ZONE_RUN")).toBe("GOOD");
    expect(fitLevel(fixture("HB_POWER", { HB_POWER: 80, HB_ELUSIVE: 75 }), "ZONE_RUN")).toBe("POOR"); // HB Power clashes with Zone Run
    expect(fitLevel(fixture("HB_RECEIVING", { HB_RECEIVING: 80, HB_POWER: 70 }), "POWER_RUN")).toBe("NEUTRAL");
    expect(fitLevel(fixture("HB_POWER", { HB_POWER: 80 }), "AIR_RAID")).toBe("POOR");
    // K and P are always Neutral; a defender reads the defense scheme.
    const team = { offenseScheme: "AIR_RAID", defenseScheme: "MAN_BLITZ" } as const;
    expect(playerFit(team, fixture("KP_ACCURATE", { KP_ACCURATE: 80 }, "K"))).toBe("NEUTRAL");
    expect(playerFit(team, fixture("CB_MAN", { CB_MAN: 80 }, "CB"))).toBe("GREAT");
    expect(playerFit(team, fixture("CB_ZONE", { CB_ZONE: 80 }, "CB"))).toBe("POOR");
  });

  // TEST: Physical keys never move.
  it("fit touches only non-Physical key ratings", () => {
    const keys = coreKeys({ mainArchetype: "CB_MAN" }); // MCV, PRS, JMP
    expect(keys).toEqual(["MCV", "PRS"]);
    for (const k of keys) expect(RATING_GROUP_OF[k]).not.toBe("PHYSICAL");
  });

  it("game day: a Great-fit QB gets +2 on every non-Physical rating and nothing on Physical", () => {
    const build = (offense: "WEST_COAST" | "POWER_RUN") => {
      const home = uniformRoster("H", 60);
      const qb = home.find((p) => p.position === "QB")!;
      qb.mainArchetype = "QB_FIELD_GENERAL";
      qb.archetypeOvrs = { QB_FIELD_GENERAL: 70, QB_STRONG_ARM: 55, QB_SCRAMBLER: 50, QB_IMPROVISER: 50 };
      const input: SimGameInput = {
        home: simTeam("H", home, { offense }), away: simTeam("A", uniformRoster("A", 60)), playoff: false, week: 1, neutralSite: false, weather: "CLEAR",
      };
      return { eff: kickoffRatings(input, createRng("fit")).get(qb.id)! };
    };
    const great = build("WEST_COAST").eff;
    const neutral = build("POWER_RUN").eff;
    for (const k of ["SAC", "MAC", "DAC", "THP", "AWR"] as RatingKey[]) expect(great[k] - neutral[k]).toBe(FIT_BONUS.GREAT);
    for (const k of ["SPD", "ACC", "STR"] as RatingKey[]) expect(great[k]).toBe(neutral[k]);
  });

  // TEST: the +4 cap holds with Great fit + Tactician Diamond + Diamond coordinator.
  it("Great fit + Tactician Diamond + Diamond Connoisseur + Diamond coordinator stays at +4", () => {
    const coach = blankCoach("C1", "Test", "TACTICIAN", 50, "NORMAL", false, 2026);
    coach.styleTier = "DIAMOND";
    coach.ranks = { QB_CONNOISSEUR: "DIAMOND" };
    const team = { offenseScheme: "WEST_COAST", defenseScheme: "COVER_3_43", depthChart: {} } as unknown as Team;
    const qb = uniformRoster("T", 60).find((p) => p.position === "QB")!;
    qb.mainArchetype = "QB_FIELD_GENERAL";
    team.depthChart = { QB: [qb.id] };
    const tac = tacticianBoosts(computePerks(coach), team, [qb]);
    const staff = staffGameInput(team, { tiers: { offense: 3, defense: 3 }, traits: { offense: [], defense: [] } }, [qb]);
    const merged = withStaff(tac, staff).boosts.get(qb.id)!;
    for (const k of coreKeys(qb)) {
      expect(merged[k]!).toBeGreaterThan(STACK_CAP);
      expect(capBoost(merged[k]!, FIT_BONUS.GREAT) + FIT_BONUS.GREAT).toBe(STACK_CAP);
    }
  });

  // TEST: team fit % for a fixture lineup.
  it("team fit %: Great 1, Good 0.6, Neutral 0.3, Poor 0", () => {
    const mk = (id: string, mainArchetype: ArchetypeId, ovrs: Partial<Record<ArchetypeId, number>>, position: Player["position"]) =>
      ({ id, mainArchetype, archetypeOvrs: ovrs, position }) as Player;
    const players = [
      mk("qb", "QB_FIELD_GENERAL", { QB_FIELD_GENERAL: 80 }, "QB"), // Great
      mk("hb", "HB_POWER", { HB_POWER: 80, HB_RECEIVING: 78 }, "HB"), // Good (Receiving within 4)
      mk("wr", "WR_PHYSICAL", { WR_PHYSICAL: 80 }, "WR"), // Neutral
      mk("wr2", "WR_DEEP_THREAT", { WR_DEEP_THREAT: 80 }, "WR"), // Poor (West Coast clash)
    ];
    const team = { offenseScheme: "WEST_COAST", defenseScheme: "COVER_3_43", depthChart: { QB: ["qb"], HB1: ["hb"], WR1: ["wr"], WR2: ["wr2"] } } as unknown as Team;
    expect(teamFitPct(team, new Map(players.map((p) => [p.id, p])), "offense")).toBe(Math.round((100 * (1 + 0.6 + 0.3 + 0)) / 4));
  });
});

describe("matchups (section 3)", () => {
  // TEST: the table is read both ways; the edge applies only to the winning unit and never to Physical.
  it("each pairing has one edge, and the edge goes to the winning unit only", () => {
    const seen = new Set<string>();
    for (const m of SCHEME_MATCHUPS) {
      const key = `${m.offense}/${m.defense}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      expect(matchupEdge(m.offense, m.defense)).toBe(m.edge);
    }
    expect(matchupEdge("WEST_COAST", "COVER_3_43")).toBeNull();
    const run = (awayDefense: "MAN_BLITZ" | "TWO_GAP_34") => {
      const home = uniformRoster("H", 60);
      const input: SimGameInput = {
        home: simTeam("H", home, { offense: "WEST_COAST", defense: "COVER_3_43" }),
        away: simTeam("A", uniformRoster("A", 60), { offense: "WEST_COAST", defense: awayDefense }),
        playoff: false, week: 1, neutralSite: false, weather: "CLEAR",
      };
      return { eff: kickoffRatings(input, createRng("edge")), home };
    };
    const edge = run("MAN_BLITZ"); // West Coast beats Man Blitz: the home offense gets +1
    const none = run("TWO_GAP_34"); // no pairing
    const qb = edge.home.find((p) => p.position === "QB")!.id;
    const lb = edge.home.find((p) => p.position === "MIKE")!.id;
    expect(edge.eff.get(qb)!.AWR - none.eff.get(qb)!.AWR).toBe(1);
    expect(edge.eff.get(qb)!.SPD).toBe(none.eff.get(qb)!.SPD);
    expect(edge.eff.get(lb)!.AWR).toBe(none.eff.get(lb)!.AWR); // the home defense has no edge
  });
});

describe("coordinators (section 5)", () => {
  // TEST: tier effects and "not his scheme".
  it("tier effects, and one tier lower off his scheme", () => {
    const c = newCoordinator({ id: "x", role: "OC", tier: "GOLD", season: 2026, years: 3, scheme: "AIR_RAID" }, createRng("c"));
    c.teamId = "T";
    const team = { offenseScheme: "AIR_RAID", defenseScheme: "COVER_3_43" } as const;
    expect(sideTier(team, undefined, { OC: c }, "offense")).toBe(2);
    expect(sideTier({ ...team, offenseScheme: "POWER_RUN" }, undefined, { OC: c }, "offense")).toBe(1);
    expect(sideTier(team, undefined, {}, "defense")).toBe(0); // an empty slot plays like Bronze
    const hc = blankCoach("h", "HC", "TACTICIAN", 50, "NORMAL", false, 2026);
    hc.identity = "OFFENSE";
    hc.styleTier = "SILVER";
    expect(sideTier({ ...team, offenseScheme: "POWER_RUN" }, hc, { OC: c }, "offense")).toBe(1); // he calls it at his own tier
    const perks = computeStaffPerks(team, undefined, { OC: c });
    expect(perks.traits.offense).toEqual(c.traits);
  });

  // TEST: grade points and tier-ups.
  it("grade points by unit rank, the playoff point, and tier-ups at 4", () => {
    expect(gradePoints(3, false)).toBe(2);
    expect(gradePoints(10, true)).toBe(2);
    expect(gradePoints(18, false)).toBe(0);
    expect(gradePoints(30, false)).toBe(-1);
    const c = newCoordinator({ id: "g", role: "DC", tier: "BRONZE", season: 2026, years: 3 }, createRng("g"));
    expect(applyGrade(c, -1)).toBe(false);
    expect(c.progress).toBe(0); // never below 0
    expect(applyGrade(c, 2)).toBe(false);
    expect(applyGrade(c, 2)).toBe(true);
    expect(c.tier).toBe("SILVER");
    expect(c.progress).toBe(0);
    c.tier = "DIAMOND";
    applyGrade(c, 9);
    expect(c.tier).toBe("DIAMOND");
    expect(c.progress).toBeLessThanOrEqual(COORDINATOR_GRADE.tierUp);
  });
});

describe("the league's staff (sections 4, 5)", () => {
  const fresh = () => createLeague("staff-test", { userTeamId: "BUF", coach: { identity: "CEO", offenseScheme: "POWER_RUN", defenseScheme: "TAMPA_2" } });

  it("a new league: the user's schemes and Bronze coordinators, AI staffs, a full pool", () => {
    const l = fresh();
    const buf = l.teams.find((t) => t.id === "BUF")!;
    expect(buf.offenseScheme).toBe("POWER_RUN");
    expect(buf.defenseScheme).toBe("TAMPA_2");
    const s = teamStaff(l, "BUF");
    expect(s.OC?.tier).toBe("BRONZE");
    expect(s.OC?.scheme).toBe("POWER_RUN");
    expect(s.DC?.scheme).toBe("TAMPA_2");
    for (const team of l.teams) {
      expect(team.staffPerks).toBeDefined();
      const hc = coachOf(l, team)!;
      const st = teamStaff(l, team.id);
      if (hc.identity === "OFFENSE") expect(st.OC).toBeUndefined();
      if (hc.identity === "DEFENSE") expect(st.DC).toBeUndefined();
      if (hc.identity === "CEO") expect(st.OC && st.DC).toBeTruthy();
    }
    expect(coordinatorPool(l, "OC").length).toBeGreaterThanOrEqual(8);
    expect(coordinatorPool(l, "DC").length).toBeGreaterThanOrEqual(8);
  });

  // TEST: budget refusals.
  it("hiring stays within the staff budget; a fired man's pay still counts this league year", () => {
    const l = fresh();
    const oc = teamStaff(l, "BUF").OC!;
    expect(cmdHireCoordinator(l, coordinatorPool(l, "OC")[0]!.id)).toMatch(/fire your OC first/);
    expect(cmdFireCoordinator(l, "OC")).toBeNull();
    expect(budgetRoom(l, "BUF")).toBe(STAFF_BUDGET - teamStaff(l, "BUF").DC!.salary - oc.salary);
    const pricey = newCoordinator({ id: "pricey", role: "OC", tier: "DIAMOND", season: l.season, years: 3 }, createRng("p"));
    pricey.salary = budgetRoom(l, "BUF") + 50_000;
    staffState(l).coordinators.push(pricey);
    expect(cmdHireCoordinator(l, "pricey")).toMatch(/budget/);
    pricey.salary = budgetRoom(l, "BUF");
    expect(cmdHireCoordinator(l, "pricey")).toBeNull();
    expect(teamStaff(l, "BUF").OC?.id).toBe("pricey");
  });

  // TEST: AI switches to the play-caller's scheme; the user's team never auto-switches.
  it("AI teams run their play-caller's scheme; the user's team keeps its own", () => {
    const l = fresh();
    const ai = l.teams.find((t) => t.id !== "BUF" && coachOf(l, t)!.identity !== "OFFENSE" && teamStaff(l, t.id).OC)!;
    const other = ai.offenseScheme === "VERTICAL" ? "AIR_RAID" : "VERTICAL";
    teamStaff(l, ai.id).OC!.teamId = null;
    const star = newCoordinator({ id: "star", role: "OC", tier: "DIAMOND", season: l.season, years: 3, scheme: other }, createRng("s"));
    star.salary = 50_000;
    staffState(l).coordinators.push(star);
    aiFillSlots(l, ai);
    expect(teamStaff(l, ai.id).OC?.id).toBe("star");
    expect(ai.offenseScheme).toBe(other);
    expect(ai.schemeYears?.offense).toBe(0);

    const buf = l.teams.find((t) => t.id === "BUF")!;
    expect(cmdFireCoordinator(l, "OC")).toBeNull();
    const mine = newCoordinator({ id: "mine", role: "OC", tier: "SILVER", season: l.season, years: 3, scheme: "AIR_RAID" }, createRng("m"));
    mine.salary = 50_000;
    staffState(l).coordinators.push(mine);
    expect(cmdHireCoordinator(l, "mine")).toBeNull();
    syncAiSchemes(l, buf);
    expect(buf.offenseScheme).toBe("POWER_RUN");
    expect(buf.staffPerks!.tiers.offense).toBe(0); // Silver, one lower off his scheme
  });

  // TEST: poach default and the one-time keep.
  it("a head coach offer: Let go is the default; Keep works once", () => {
    const l = fresh();
    const me = userCoach(l)!;
    const oc = teamStaff(l, "BUF").OC!;
    const target = l.teams.find((t) => t.id !== "BUF")!;
    const oldCoach = coachOf(l, target)!;
    oldCoach.teamId = null;
    target.coachId = "";
    l.coaching.openings = [target.id];
    const st = staffState(l);
    st.poach = [{ coordinatorId: oc.id, teamId: target.id, season: l.season, answer: null }];
    const salary = oc.salary;
    expect(cmdAnswerPoach(l, oc.id, "KEEP")).toBeNull();
    expect(oc.salary).toBeGreaterThan(salary);
    expect(oc.keptOnce).toBe(true);
    promotePoached(l);
    expect(oc.teamId).toBe("BUF");
    // A second offer: he can't be kept again; unanswered means Let go.
    st.poach = [{ coordinatorId: oc.id, teamId: target.id, season: l.season, answer: null }];
    expect(cmdAnswerPoach(l, oc.id, "KEEP")).toMatch(/already kept/);
    const patience = me.patience;
    promotePoached(l);
    expect(oc.promoted).toBe(true);
    expect(oc.teamId).toBeNull();
    const newCoach = coachOf(l, target)!;
    expect(newCoach.name).toBe(oc.name);
    expect(newCoach.identity).toBe("OFFENSE");
    expect(me.patience).toBe(Math.min(100, patience + 5));
    expect(l.coaching.openings).not.toContain(target.id);
  });

  // TEST: install turns fit off for exactly 2 games; familiarity grows each year and resets on change.
  it("an in-season scheme change installs over 2 games and resets familiarity", () => {
    const l = fresh();
    l.phase = "REGULAR_SEASON";
    const buf = l.teams.find((t) => t.id === "BUF")!;
    buf.schemeYears = { offense: 3, defense: 3 };
    staffNewYear(l);
    expect(buf.schemeYears).toEqual({ offense: 4, defense: 4 });
    expect(cmdSetScheme(l, "offense", "AIR_RAID")).toBeNull();
    expect(buf.schemeYears).toEqual({ offense: 0, defense: 4 });
    expect(buf.schemeInstall?.offense).toBe(SCHEME_INSTALL_GAMES);
    const qb = l.players.find((p) => p.teamId === "BUF" && p.position === "QB")!;
    qb.mainArchetype = "QB_STRONG_ARM"; // an Air Raid fit
    expect(fitBonus(buf, qb)).toBe(0);
    const teams = new Map(l.teams.map((t) => [t.id, t]));
    const games = l.games.filter((g) => g.kind === "REGULAR" && (g.homeId === "BUF" || g.awayId === "BUF")).slice(0, 2);
    playGame(l.seed, games[0]!, teams, rostersByTeam(l.players), false);
    expect(buf.schemeInstall?.offense).toBe(1);
    playGame(l.seed, games[1]!, teams, rostersByTeam(l.players), false);
    expect(buf.schemeInstall).toBeUndefined();
    expect(fitBonus(buf, qb)).toBe(FIT_BONUS.GREAT);
  });

  // TEST: the SYSTEM factor's range.
  it("Team Chemistry's SYSTEM factor runs from -0.6 to +1.0", () => {
    const base = { starterSeasons: [], recent: [], coachSeasons: null };
    const sys = (o: number, d: number) => chemistryFrom({ ...base, schemeYears: { offense: o, defense: d } }).factors.find((f) => f.id === "SYSTEM")!.points;
    expect(sys(0, 0)).toBeCloseTo(-0.6);
    expect(sys(9, 9)).toBeCloseTo(1.0);
    const ceo = chemistryFrom({ ...base, staff: { callerSeasons: [4, 4], ceo: true } }).factors.find((f) => f.id === "STAFF")!.points;
    expect(ceo).toBe(Math.round(((4 - 1.5) * 0.3 + 1) * 10) / 10);
  });
});
