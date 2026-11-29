// Week Complete's facts (spec 11 section 3c): the closest finish, the most points and the biggest win
// among the week's final scores.
import type { SimScore } from "../../worker/views/simProgress";

export interface WeekFacts {
  closest: SimScore;
  most: SimScore;
  biggest: SimScore;
}

const margin = (g: SimScore) => Math.abs(g.home.score - g.away.score);
const total = (g: SimScore) => g.home.score + g.away.score;

/** "DAL 30, PHI 27 (OT)": winner first. */
export function scoreLine(g: SimScore): string {
  const [w, l] = g.away.score > g.home.score ? [g.away, g.home] : [g.home, g.away];
  return `${w.abbrev} ${w.score}, ${l.abbrev} ${l.score}${g.ot ? " (OT)" : ""}`;
}

/** Null when fewer than two games were played (a single playoff game has nothing to compare). */
export function weekFacts(scores: SimScore[]): WeekFacts | null {
  if (scores.length < 2) return null;
  const closest = [...scores].sort((a, b) => Number(b.ot) - Number(a.ot) || margin(a) - margin(b))[0]!;
  const most = [...scores].sort((a, b) => total(b) - total(a))[0]!;
  // The biggest win is told apart from the highest-scoring game when there's another to pick.
  const biggest = [...scores].filter((g) => g !== most || scores.length < 3).sort((a, b) => margin(b) - margin(a))[0]!;
  return { closest, most, biggest };
}
