// QA pass 2026-12-09: find any player or team by name.
import { describe, expect, it } from "vitest";
import { createLeague } from "../../core/league/league";
import { ViewContext } from "../views";
import { searchView } from "../views/search";

describe("search", () => {
  const l = createLeague("search-1", { userTeamId: "CHI" });
  it("finds a player by last name and by first name, exact match first, with a working link", () => {
    const p = l.players.find((x) => x.teamId === "CHI" && !x.practiceSquad)!;
    const v = searchView(new ViewContext(l), { q: `${p.firstName} ${p.lastName}` });
    expect(v.hits[0]!.link).toEqual({ kind: "player", id: p.id, label: `${p.firstName} ${p.lastName}` });
    const byLast = searchView(new ViewContext(l), { q: p.lastName.toLowerCase(), limit: 40 });
    expect(byLast.hits.some((h) => h.key === p.id)).toBe(true);
  });
  it("finds teams by city, nickname or abbreviation", () => {
    expect(searchView(new ViewContext(l), { q: "chi" }).hits[0]!.link).toMatchObject({ kind: "team", id: "CHI" });
    expect(searchView(new ViewContext(l), { q: "Boston" }).hits[0]!.link).toMatchObject({ kind: "team", id: "BOS" });
  });
  it("asks for 2+ letters and caps the list", () => {
    expect(searchView(new ViewContext(l), { q: "a" }).hits).toEqual([]);
    expect(searchView(new ViewContext(l), { q: "an" }).hits.length).toBeLessThanOrEqual(12);
    expect(searchView(new ViewContext(l), { q: "an", limit: 500 }).hits.length).toBeLessThanOrEqual(40);
  });
});
