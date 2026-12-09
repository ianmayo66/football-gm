// QA pass 2026-12-09: "Before you move on" names what the next phase decides for you.
import { describe, expect, it } from "vitest";
import { advanceToPhase, createLeague } from "../../core/league/league";
import { ViewContext } from "../views";
import { advanceCheckView } from "../views/advanceCheck";

describe("advance check", () => {
  it("warns about expiring 70+ players in the Pre-Offseason when you run your own contracts, and nothing in the preseason", () => {
    const l = createLeague("adv-check", { userTeamId: "CHI" });
    l.settings = { ...(l.settings ?? {}), autoContracts: false, autoRoster: true };
    expect(advanceCheckView(new ViewContext(l))).toBeNull();
    advanceToPhase(l, "PRE_OFFSEASON");
    const v = advanceCheckView(new ViewContext(l));
    expect(v?.title).toMatch(/Free Agency|Frenzy/i);
    const item = v!.items.find((i) => i.key === "expiring")!;
    expect(item.text).toMatch(/run out when free agency opens/);
    expect(item.link).toMatchObject({ kind: "screen", route: "/cap" });
    // With the staff running contracts there's nothing to warn about.
    l.settings = { ...l.settings, autoContracts: true };
    expect(advanceCheckView(new ViewContext(l))?.items.find((i) => i.key === "expiring")).toBeUndefined();
  }, 120_000);
});
