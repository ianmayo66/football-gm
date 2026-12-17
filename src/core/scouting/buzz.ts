// Draft buzz and smoke screens (spec 06 section 4e; Ian 2026-12-16 picked idea 8: "rumors and mock
// drafts come in. Some are real, some are other teams lying"). Made once, when the combine opens:
//   - the combine mock draft's top picks,
//   - risers and fallers (board places moved at the combine),
//   - real rumors: an AI team linked to the player it takes in the combine mock (the same draft logic
//     that runs on Draft Night, so a real rumor usually comes true),
//   - smoke screens: an AI team linked to a player near its pick that it does not plan to take.
// Your best scout calls each rumor real or smoke; he's right BUZZ_READ_ACCURACY of the time by stars.
import { BUZZ_COUNTS, BUZZ_READ_ACCURACY } from "../../config/config";
import type { DraftClass, MockDraft } from "../draft/types";
import type { Rng } from "../rng";
import { BUZZ_REAL_REASONS, BUZZ_SMOKE_REASONS } from "./reportText";
import type { BuzzItem } from "./scouting";

function shuffle<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

/** The scout's call on a rumor: right `accuracy` of the time. */
export function readRumor(real: boolean, stars: number, rng: Rng): "REAL" | "SMOKE" {
  const right = rng.next() < BUZZ_READ_ACCURACY[Math.max(0, Math.min(2, stars - 1))]!;
  return real === right ? "REAL" : "SMOKE";
}

export function makeBuzz(
  cls: DraftClass,
  mock: MockDraft | undefined,
  before: ReadonlyMap<string, number>,
  userTeamId: string | null,
  reader: { name: string; stars: number } | null,
  rng: Rng,
): BuzzItem[] {
  const out: BuzzItem[] = [];
  const picks = mock?.picks ?? [];
  for (const m of picks.slice(0, BUZZ_COUNTS.MOCK)) out.push({ kind: "MOCK", prospectId: m.prospectId, teamId: m.teamId, pick: m.overall });

  const moved = cls.prospects.flatMap((p) => {
    const was = before.get(p.player.id);
    return was === undefined ? [] : [{ p, was, by: was - p.boardRank }];
  });
  const risers = moved.filter((x) => x.by > 0 && x.p.boardRank <= 150).sort((a, b) => b.by - a.by).slice(0, BUZZ_COUNTS.RISERS);
  const fallers = moved.filter((x) => x.by < 0 && x.was <= 100).sort((a, b) => a.by - b.by).slice(0, BUZZ_COUNTS.FALLERS);

  const rumors: BuzzItem[] = [];
  const ai = picks.filter((m) => m.teamId !== userTeamId && m.overall > BUZZ_COUNTS.MOCK && m.overall <= 64);
  const real = shuffle([...ai], rng).slice(0, BUZZ_COUNTS.REAL);
  for (const m of real) rumors.push({ kind: "RUMOR", prospectId: m.prospectId, teamId: m.teamId, pick: m.overall, real: true });
  const usedTeams = new Set(real.map((m) => m.teamId));
  const takenBy = new Map(picks.map((m) => [m.prospectId, m.teamId]));
  let smoke = 0;
  for (const m of shuffle([...ai], rng)) {
    if (smoke >= BUZZ_COUNTS.SMOKE) break;
    if (usedTeams.has(m.teamId)) continue;
    const near = cls.prospects.filter((p) => Math.abs(p.boardRank - m.overall) <= 8 && takenBy.get(p.player.id) !== m.teamId && p.player.id !== m.prospectId);
    if (!near.length) continue;
    const p = rng.pick(near);
    rumors.push({ kind: "RUMOR", prospectId: p.player.id, teamId: m.teamId, pick: m.overall, real: false });
    usedTeams.add(m.teamId);
    smoke++;
  }
  for (const r of rumors) {
    if (reader) {
      r.read = readRumor(!!r.real, reader.stars, rng);
      r.readerName = reader.name;
      r.reason = rng.int(0, (r.read === "REAL" ? BUZZ_REAL_REASONS : BUZZ_SMOKE_REASONS).length - 1);
    }
  }
  const ups = risers.map((x): BuzzItem => ({ kind: "RISER", prospectId: x.p.player.id, moved: x.by }));
  const downs = fallers.map((x): BuzzItem => ({ kind: "FALLER", prospectId: x.p.player.id, moved: x.by }));
  // Rumors mixed in with the movers, the way a news wire reads.
  const mixed = shuffle([...ups, ...downs, ...shuffle(rumors, rng)], rng);
  return [...out, ...mixed];
}
