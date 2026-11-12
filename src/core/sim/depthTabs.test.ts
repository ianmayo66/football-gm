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

  it("an old save's DL order still sets LE, RE, DT1 and DT2 in that order", () => {
    const healthy = roster.map((p) => ({ ...p, injury: null }));
    const auto = teamDepthChart({ ...team, depthOrders: undefined }, healthy);
    const dl = [auto.DT2![0]!, auto.DT1![0]!, auto.RE![0]!, auto.LE![0]!];
    const chart = teamDepthChart({ ...team, depthAi: false, depthOrders: { DL: dl } as never }, healthy);
    expect([chart.LE![0], chart.RE![0], chart.DT1![0], chart.DT2![0]]).toEqual(dl);
  });
});
