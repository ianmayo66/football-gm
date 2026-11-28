// Every team starts with a few real players (Ian, playtest 3: "even the worst teams in the NFL have a
// few redeemable players; a 77 as the best player on the worst team is unrealistic"). The opening
// roster generator gives weak teams weak players at every spot, so after it runs, a team short of
// stars swaps a starter for a star at the same position from the team with the most to spare. Swaps
// keep the league's talent the same; only who holds it moves. Config OPENING_STARS.
import { OPENING_STARS } from "../../config/config";
import type { Player } from "../model/types";

interface Need { teamId: string; stars: number; best: number }

function needs(players: readonly Player[], teamIds: readonly string[]): Need[] {
  return teamIds.map((teamId) => {
    const ovrs = players.filter((p) => p.teamId === teamId).map((p) => p.ovr);
    return { teamId, stars: ovrs.filter((o) => o >= OPENING_STARS.ovr).length, best: Math.max(0, ...ovrs) };
  });
}

const short = (n: Need) => n.stars < OPENING_STARS.count || n.best < OPENING_STARS.best;

/**
 * Swap stars to teams that lack them until every team has OPENING_STARS.count players of
 * OPENING_STARS.ovr+ and a best player of OPENING_STARS.best+. Returns the swaps made.
 */
export function spreadOpeningStars(players: Player[], teamIds: readonly string[]): { star: string; from: string; to: string; back: string }[] {
  const swaps: { star: string; from: string; to: string; back: string }[] = [];
  for (let guard = 0; guard < teamIds.length * 4; guard++) {
    const all = needs(players, teamIds);
    const needy = all.filter(short).sort((a, b) => a.stars - b.stars || a.best - b.best || (a.teamId < b.teamId ? -1 : 1))[0];
    if (!needy) break;
    // The donor: the team with the most stars that stays above the floor after giving one.
    const donors = all.filter((d) => d.teamId !== needy.teamId && d.stars - 1 >= OPENING_STARS.count + OPENING_STARS.donorKeeps)
      .sort((a, b) => b.stars - a.stars || (a.teamId < b.teamId ? -1 : 1));
    let done = false;
    for (const donor of donors) {
      const mine = players.filter((p) => p.teamId === needy.teamId);
      const wantBest = needy.best < OPENING_STARS.best;
      // His star: the needy team's worst starter-quality player at that position comes back.
      const stars = players.filter((p) => p.teamId === donor.teamId && p.ovr >= (wantBest ? OPENING_STARS.best : OPENING_STARS.ovr))
        .sort((a, b) => a.ovr - b.ovr || (a.id < b.id ? -1 : 1));
      for (const star of stars) {
        const back = mine.filter((p) => p.position === star.position && p.ovr < star.ovr).sort((a, b) => b.ovr - a.ovr || (a.id < b.id ? -1 : 1))[0];
        if (!back) continue;
        star.teamId = needy.teamId;
        back.teamId = donor.teamId;
        swaps.push({ star: star.id, from: donor.teamId, to: needy.teamId, back: back.id });
        done = true;
        break;
      }
      if (done) break;
    }
    if (!done) break;
  }
  return swaps;
}
