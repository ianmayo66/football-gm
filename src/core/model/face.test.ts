import { describe, expect, it } from "vitest";
import { generateTestPlayer } from "../ratings/testGenerator";
import { createRng } from "../rng";
import { FACE_FOOTBALL_JERSEYS } from "../../config/config";
import { faceForDisplay, footballLook, generateFace } from "./face";

describe("player portraits (spec 01 section 10)", () => {
  // TEST: the same seed produces the same face.
  it("the same seed produces the same face", () => {
    expect(generateFace(createRng("face"))).toEqual(generateFace(createRng("face")));
    expect(generateFace(createRng("face"))).not.toEqual(generateFace(createRng("other")));
    const a = generateTestPlayer("QB", 75, createRng("p"));
    const b = generateTestPlayer("QB", 75, createRng("p"));
    expect(a.face).toEqual(b.face);
  });

  // TEST: a face survives export and import unchanged. (Export/import itself is the storage
  // milestone, specs/10-storage.md; it saves leagues as JSON, so this checks a JSON round trip.)
  it("a face survives export and import unchanged", () => {
    const face = generateFace(createRng("export"));
    expect(JSON.parse(JSON.stringify(face))).toEqual(face);
  });

  it("puts Math.random back afterwards, even if generation fails", () => {
    const original = Math.random;
    generateFace(createRng("restore"));
    expect(Math.random).toBe(original);
    const broken = { next: () => { throw new Error("boom"); } } as unknown as Parameters<typeof generateFace>[0];
    expect(() => generateFace(broken)).toThrow("boom");
    expect(Math.random).toBe(original);
  });

  it("draws team colors on the jersey, neutral colors for free agents, without changing the stored face", () => {
    const face = generateFace(createRng("colors"));
    const stored = structuredClone(face);
    expect(faceForDisplay(face, ["#123456", "#abcdef"]).teamColors).toEqual(["#123456", "#abcdef", "#123456"]);
    expect(faceForDisplay(face, null).teamColors).not.toEqual(faceForDisplay(face, ["#123456", "#abcdef"]).teamColors);
    expect(face).toEqual(stored);
  });

  it("every portrait wears a football jersey and no hat; old faces get the jersey when drawn", () => {
    const jerseys: readonly string[] = FACE_FOOTBALL_JERSEYS;
    for (let i = 0; i < 300; i++) {
      const f = generateFace(createRng(`fb-${i}`));
      expect(jerseys).toContain(f.jersey.id);
      expect(f.accessories.id).not.toMatch(/hat/);
    }
    const old = generateFace(createRng("old"));
    const saved = { ...old, jersey: { id: "jersey3" }, accessories: { id: "hat2" } };
    const drawn = faceForDisplay(saved, null);
    expect(drawn.jersey.id).toBe("football3");
    expect(drawn.accessories.id).toBe("none");
    expect({ ...drawn, jersey: saved.jersey, accessories: saved.accessories, teamColors: saved.teamColors }).toEqual(saved);
    expect(footballLook({ ...old, accessories: { id: "headband" } }).accessories.id).toBe("headband");
  });
});
