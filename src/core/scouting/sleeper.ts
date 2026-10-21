// Sleeper Radar and Film Room: specs/09-coaching-mood-owner.md section 5c, on spec 06's scouting.
import { STYLE_VALUES } from "../../config/config";
import type { DraftClass, Prospect } from "../draft/types";
import type { ArchetypeId } from "../ratings/archetypes";
import type { Rng } from "../rng";
import { diamondGrade } from "./scouting";

/** The top of the board isn't a sleeper: flags come from prospects outside the first round. */
const SLEEPER_FROM_RANK = 33;

/**
 * Flag `count` prospects as likely Green (section 5c): each flag lands on a real Green prospect with
 * the rank's accuracy (60-90%), otherwise on a prospect who isn't. Seeded, so a class's flags never change.
 */
export function sleeperFlags(cls: DraftClass, count: number, accuracy: number, rng: Rng): string[] {
  const pool = cls.prospects.filter((p) => p.boardRank >= SLEEPER_FROM_RANK).sort((a, b) => a.boardRank - b.boardRank);
  const green = pool.filter((p) => diamondGrade(p.trueRank, p.boardRank) === "GREEN");
  const other = pool.filter((p) => diamondGrade(p.trueRank, p.boardRank) !== "GREEN");
  const flags: string[] = [];
  for (let i = 0; i < count; i++) {
    const from = rng.next() < accuracy && green.length ? green : other.length ? other : green;
    if (!from.length) break;
    const pick = from.splice(rng.int(0, from.length - 1), 1)[0]!;
    flags.push(pick.player.id);
  }
  return flags;
}

export interface FilmRoomView {
  bestFit: ArchetypeId | null;
  second: ArchetypeId | null;
  /** His archetype ratings as ranges (Gold), ±3 at Diamond; never the exact number. */
  archetypeRanges: Partial<Record<ArchetypeId, [number, number]>>;
}

/**
 * What Film Room shows for a prospect after `films` film studies (section 5c): Bronze his best-fit
 * archetype, Silver his second too, Gold his archetype ratings as ranges, Diamond those ranges at ±3.
 * The range is never a single number, so spec 06's "never see OVR" holds.
 */
export function filmRoomView(p: Prospect, films: number, rank: number, rng: Rng): FilmRoomView {
  const view: FilmRoomView = { bestFit: null, second: null, archetypeRanges: {} };
  if (rank < 0 || films < 1) return view;
  const ranked = (Object.entries(p.player.archetypeOvrs) as [ArchetypeId, number][]).sort((a, b) => b[1] - a[1]);
  view.bestFit = ranked[0]?.[0] ?? null;
  if (rank >= 1) view.second = ranked[1]?.[0] ?? null;
  if (rank >= 2) {
    const half = rank >= 3 ? STYLE_VALUES.EAGLE_EYE.filmRoomRange : 6;
    for (const [id, ovr] of ranked) {
      const lo = ovr - rng.int(1, 2 * half - 1);
      view.archetypeRanges[id] = [Math.max(0, lo), Math.min(99, lo + 2 * half)];
    }
  }
  return view;
}

