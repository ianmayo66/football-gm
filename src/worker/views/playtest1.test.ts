// Playtest 1 (Ian, 2026-11-11) bug fixes that live between the screens and the game logic.
import { describe, expect, it } from "vitest";
import { createLeague } from "../../core/league/league";
import { pickId } from "../../core/trades/context";
import { ACTIONS } from "../actions";
import { VIEWS, ViewContext } from ".";

describe("playtest 1: trades", () => {
  it("any trade the Trade screen shows at 100% goes through on Propose (bug 1)", () => {
    const l = createLeague("playtest-trade", { userTeamId: "CHI" });
    const me = l.teams.find((t) => t.id === "CHI")!;
    let tried = 0;
    for (const partner of l.teams.filter((t) => t.id !== "CHI").slice(0, 12)) {
      // A 90-man camp roster (playtest 4) is full: open one spot so a 1-for-pick deal fits.
      const spare = l.players.filter((p) => p.teamId === "CHI").sort((a, b) => a.ovr - b.ovr)[0]!;
      Object.assign(spare, { teamId: null, contract: null });
      // A late pick of ours for one of their players, the way the Player Card's Trade button starts a
      // deal: the player has no "from" or "to" yet, and the pick comes from the + Add picker.
      const pick = me.draftPicks.filter((p) => p.round >= 5).at(-1)!;
      const theirs = l.players.filter((p) => p.teamId === partner.id).sort((a, b) => a.ovr - b.ovr).slice(0, 25);
      for (const p of theirs) {
        const assets = [
          { kind: "PICK" as const, id: pickId(pick), fromTeamId: "CHI", toTeamId: partner.id },
          { kind: "PLAYER" as const, id: p.id, fromTeamId: "", toTeamId: "" },
        ];
        const v = VIEWS.trade(new ViewContext(l), { team: partner.id, assets });
        if (!v.approval || v.approval.pct < 100 || v.approval.blockers.length) continue;
        expect(v.approval.hint).toBe("You've got a deal.");
        const r = ACTIONS.proposeTrade(l, { teamId: partner.id, assets });
        expect(r, `${partner.id} ${p.id}`).toEqual({ accepted: true, reason: null });
        expect(l.players.find((x) => x.id === p.id)!.teamId).toBe("CHI");
        tried++;
        break;
      }
      if (tried >= 3) break;
    }
    expect(tried).toBeGreaterThan(0);
  });
});
