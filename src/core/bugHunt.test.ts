// Regression tests for the bugs found in the 2026-12-02 bug hunt (scripts/invariants.ts finds them in
// multi-season leagues; these pin each one down quickly).
import { describe, expect, it } from "vitest";
import { CALIBRATION, ROSTER_MAX_SEASON } from "../config/config";
import { advanceToPhase, createLeague } from "./league/league";
import { refreshOvr } from "./model/player";
import { RATING_KEYS, RATING_MAX } from "./model/ratings";
import { maddenBalance, repairRatingRange } from "./ratings/maddenBalance";
import { rngFor } from "./rng";
import { simGame } from "./sim/engine";
import { simTeam, uniformRoster } from "./sim/testTeams";
import { isLongInjured } from "./freeAgency/offers";
import { capRoom } from "./contracts/cap";
import { capClock } from "./league/contractSteps";
import { faContext, fillCampRosters } from "./league/faSteps";
import { offerContract, openSpots } from "./freeAgency/offers";
import { signOffer } from "./freeAgency/signing";
import { minimumSalary } from "./contracts/money";

describe("bug hunt 2026-12-02", () => {
  const league = createLeague("bug-hunt");

  it("the yearly Madden balance never lifts a rating past 99 (a great TE showed catching 102)", () => {
    const te = league.players.find((p) => p.position === "TE" && p.teamId)!;
    // An elite player: his position's norm plus his OVR shift sits above 99 for catching.
    const ratings = { ...te.ratings };
    for (const k of RATING_KEYS) ratings[k] = Math.max(ratings[k], 90);
    ratings.CTH = 99;
    ratings.SPC = 99;
    const star = refreshOvr({ ...te, ratings }, CALIBRATION);
    let p = star;
    for (let year = 0; year < 6; year++) p = maddenBalance(p);
    for (const k of RATING_KEYS) expect(p.ratings[k], k).toBeLessThanOrEqual(RATING_MAX);
  });

  it("an old save's 100-102 ratings are clamped back to 99 when it opens", () => {
    const p = structuredClone(league.players.find((x) => x.teamId)!);
    p.ratings.CTH = 102;
    p.ratings.THP = 100;
    const other = structuredClone(league.players.find((x) => x.teamId && x.id !== p.id)!);
    const before = JSON.stringify(other);
    expect(repairRatingRange([p, other])).toBe(1);
    expect(p.ratings.CTH).toBe(99);
    expect(p.ratings.THP).toBe(99);
    expect(JSON.stringify(other)).toBe(before);
  });

  it("every box score adds up: team TDs, catches and yards match the players', and every TD is on its own logged play", () => {
    const home = simTeam("HOME", uniformRoster("HOME", 70));
    const away = simTeam("AWAY", uniformRoster("AWAY", 70), { offense: "AIR_RAID", defense: "MAN_BLITZ" });
    for (let i = 0; i < 150; i++) {
      const r = simGame({ home, away, playoff: false, week: 5, neutralSite: false }, rngFor("bug-hunt-box", i));
      const d = r.details;
      let ph = 0, pa = 0;
      const tdPlays = { HOME: 0, AWAY: 0 };
      for (const pl of d.plays) {
        if (pl.homeScore - ph >= 6) tdPlays.HOME++;
        if (pl.awayScore - pa >= 6) tdPlays.AWAY++;
        ph = pl.homeScore;
        pa = pl.awayScore;
      }
      for (const [side, id] of [["home", "HOME"], ["away", "AWAY"]] as const) {
        const t = d[side];
        const lines = Object.values(d.players).filter((s) => s.teamId === id);
        const sum = (k: keyof (typeof lines)[number]) => lines.reduce((a, s) => a + ((s[k] as number | undefined) ?? 0), 0);
        const where = `game ${i} ${side}`;
        expect(sum("passTD") + sum("rushTD") + sum("krTD") + sum("prTD") + sum("defTD"), where).toBe(t.touchdowns);
        expect(tdPlays[id], `${where}: a TD missing from the scoring summary`).toBe(t.touchdowns);
        expect(sum("rec"), where).toBe(t.passComp);
        expect(sum("recYds"), where).toBe(t.passYds);
        expect(sum("rushYds"), where).toBe(t.rushYds);
      }
    }
  });

  it("no AI team opens the season short-handed, and none is over the cap", () => {
    const l = createLeague("bug-hunt-rosters", { userTeamId: "DAL" });
    for (let s = 0; s < 2; s++) {
      if (s > 0) advanceToPhase(l, "PRESEASON");
      advanceToPhase(l, "REGULAR_SEASON");
      for (const t of l.teams) {
        const active = l.players.filter((p) => p.teamId === t.id && !p.practiceSquad && !isLongInjured(p)).length;
        expect(active, `${l.season} ${t.id}`).toBeLessThanOrEqual(ROSTER_MAX_SEASON);
        if (t.id !== l.userTeamId) expect(active, `${l.season} ${t.id}`).toBeGreaterThanOrEqual(48);
        expect(capRoom(t, l.players, l.money, capClock(l)), `${l.season} ${t.id}`).toBeGreaterThanOrEqual(0);
      }
    }
  }, 240_000);

  it("in the season a team with a full 53 can't sign a 54th man from an old offer", () => {
    const l = createLeague("bug-hunt-54", { userTeamId: "DAL" });
    advanceToPhase(l, "REGULAR_SEASON");
    const fc = faContext(l, { inSeason: true });
    const team = l.teams.find((t) => t.id !== "DAL" && openSpots(fc, t.id) === 0)!;
    expect(team).toBeDefined();
    const st = Object.values(fc.fa.pool)[0]!;
    const p = l.players.find((x) => x.id === st.playerId)!;
    const contract = offerContract(st.askAPY * 1.5, 1, 0, 0.5, l.season, minimumSalary(l.money, p.creditedSeasons, l.season));
    const offer = { id: "old", playerId: p.id, teamId: team.id, contract, isOfferSheet: false, madeAtTick: -2, seq: 0, status: "ACTIVE" as const, score: 1, tieKey: 0 };
    fc.fa.offers.push(offer);
    expect(signOffer(fc, offer, -2, false)).toBe(false);
    expect(p.teamId).toBeNull();
    expect(openSpots(fc, team.id)).toBe(0);
  }, 120_000);

  it("an AI camp roster that is full but has no kicker or punter releases camp bodies to sign them", () => {
    const l = createLeague("bug-hunt-kicker", { userTeamId: "DAL" });
    fillCampRosters(l);
    const team = l.teams.find((t) => t.id !== "DAL")!;
    const mine = () => l.players.filter((p) => p.teamId === team.id && !p.practiceSquad);
    const before = mine().length;
    expect(before).toBe(90);
    // Both specialists turn into receivers: a full 90 with nobody to kick.
    for (const p of mine()) if (p.position === "K" || p.position === "P") p.position = "WR";
    fillCampRosters(l);
    expect(mine().filter((p) => p.position === "K").length).toBeGreaterThanOrEqual(1);
    expect(mine().filter((p) => p.position === "P").length).toBeGreaterThanOrEqual(1);
    expect(mine().length).toBeLessThanOrEqual(90);
  }, 120_000);

  it("a team with nobody at kicker or punter still credits its extra points and field goals to someone", () => {
    const strip = (id: string) => uniformRoster(id, 70).filter((p) => p.position !== "K" && p.position !== "P");
    for (let i = 0; i < 20; i++) {
      const r = simGame({ home: simTeam("HOME", strip("HOME")), away: simTeam("AWAY", uniformRoster("AWAY", 70)), playoff: false, week: 1, neutralSite: false }, rngFor("bug-hunt-nok", i));
      const lines = Object.values(r.details.players).filter((s) => s.teamId === "HOME");
      const sum = (k: string) => lines.reduce((a, s) => a + ((s as unknown as Record<string, number>)[k] ?? 0), 0);
      expect(sum("xpMade"), `game ${i}`).toBe(r.details.home.xpMade);
    }
  });
});
