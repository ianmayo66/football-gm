// Playtest 1 item 12: Madden-style defense tabs on the depth chart.
import { describe, expect, it } from "vitest";
import { createLeague } from "../league/league";
import { DEPTH_TAB_IDS, tabOrder, teamDepthChart } from "./depthChart";

describe("Madden-style defense depth chart (playtest 1 item 12)", () => {
  const l = createLeague("depth-tabs", { userTeamId: "CHI" });
  const team = l.teams.find((t) => t.id === "CHI")!;
  const roster = l.players.filter((p) => p.teamId === "CHI" && !p.practiceSquad);

  it("defense tabs are LE, RE, DT, MIKE, WILL, SAM, CB, FS, SS, with no Nickel or Dime tabs", () => {
    expect(DEPTH_TAB_IDS).toEqual(expect.arrayContaining(["LE", "RE", "DT", "MIKE", "WILL", "SAM", "CB", "FS", "SS"]));
    expect(DEPTH_TAB_IDS).not.toContain("DL");
    expect(DEPTH_TAB_IDS).not.toContain("S");
  });

  it("the sim's CB3 and CB4 (nickel and dime) are the 3rd and 4th men on the CB list", () => {
    const auto = teamDepthChart({ ...team, depthOrders: undefined }, roster);
    const cbs = tabOrder(auto, "CB");
    const order = [cbs[3]!, cbs[2]!, cbs[1]!, cbs[0]!, ...cbs.slice(4)];
    const chart = teamDepthChart({ ...team, depthAi: false, depthOrders: { CB: order } }, roster.map((p) => ({ ...p, injury: null })));
    expect([chart.CB1![0], chart.CB2![0], chart.NCB![0], chart.DIME![0]]).toEqual(order.slice(0, 4));
  });

  it("one player tops both the LE and RE lists: he starts at LE only", () => {
    const healthy = roster.map((p) => ({ ...p, injury: null }));
    const auto = teamDepthChart({ ...team, depthOrders: undefined }, healthy);
    const re = auto.RE![0]!;
    const chart = teamDepthChart({ ...team, depthAi: false, depthOrders: { LE: [re], RE: [re] } }, healthy);
    expect(chart.LE![0]).toBe(re);
    expect(chart.RE![0]).not.toBe(re);
    const starters = ["LE", "RE", "DT1", "DT2"].map((r) => chart[r as "LE"]![0]);
    expect(new Set(starters).size).toBe(4);
  });

  it("a player starts at one position only, across groups: a corner on top of the SS list stays at CB (playtest 4)", () => {
    const healthy = roster.map((p) => ({ ...p, injury: null }));
    const auto = teamDepthChart({ ...team, depthOrders: undefined }, healthy);
    const cb = auto.CB1![0]!;
    const chart = teamDepthChart({ ...team, depthAi: false, depthOrders: { SS: [cb, ...tabOrder(auto, "SS")] } }, healthy);
    expect(chart.CB1![0]).toBe(cb);
    expect(chart.SS![0]).not.toBe(cb);
  });

  it("no league team starts anyone at two roles (the goal-line back aside) (playtest 4)", () => {
    for (const t of l.teams) {
      const seen = new Map<string, string>();
      for (const [role, ids] of Object.entries(t.depthChart)) {
        if (["HB_GL", "KR", "PR"].includes(role) || !ids?.[0]) continue;
        expect(seen.get(ids[0]), `${t.id} ${role}`).toBeUndefined();
        seen.set(ids[0], role);
      }
    }
  });

  it("an old save's DL order still sets LE, RE, DT1 and DT2 in that order", () => {
    const healthy = roster.map((p) => ({ ...p, injury: null }));
    const auto = teamDepthChart({ ...team, depthOrders: undefined }, healthy);
    const dl = [auto.DT2![0]!, auto.DT1![0]!, auto.RE![0]!, auto.LE![0]!];
    const chart = teamDepthChart({ ...team, depthAi: false, depthOrders: { DL: dl } as never }, healthy);
    expect([chart.LE![0], chart.RE![0], chart.DT1![0], chart.DT2![0]]).toEqual(dl);
  });

  it("a punter never kicks field goals while the team has a healthy kicker, however weak (playtest 4)", () => {
    const healthy = roster.map((p) => ({ ...p, injury: null }));
    const k = healthy.find((p) => p.position === "K")!;
    const p = healthy.find((x) => x.position === "P")!;
    // A rookie camp kicker far below the punter's kicking ratings.
    const weak = healthy.filter((x) => x.position !== "K" || x === k).map((x) => (x === k ? { ...x, ovr: 40, ratings: { ...x.ratings, KPW: 50, KAC: 45 } } : x === p ? { ...x, ratings: { ...x.ratings, KPW: 95, KAC: 95 } } : x));
    const auto = teamDepthChart({ ...team, depthOrders: undefined }, weak);
    expect(auto.K![0]).toBe(k.id);
    expect(auto.P![0]).not.toBe(k.id);
    // With the kicker hurt, the punter kicks.
    const hurt = weak.map((x) => (x.id === k.id ? { ...x, injury: { type: "Hamstring", weeksOut: 3 } as never } : x));
    expect(teamDepthChart({ ...team, depthOrders: undefined }, hurt).K![0]).not.toBe(k.id);
    expect(weak.find((x) => x.id === teamDepthChart({ ...team, depthOrders: undefined }, hurt).K![0])!.position).toBe("P");
  });
});
