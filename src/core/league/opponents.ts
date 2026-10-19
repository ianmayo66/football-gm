// Opponents and home/away: specs/02-league-and-calendar.md section 2a.
import { SEASON_GAMES } from "../../config/config";
import { TEAMS } from "../../config/teams";
import type { Rng } from "../rng";
import { divisionTeams } from "./teams";
import { CONFERENCES, DIVISIONS, type Conference, type DivisionFinish, type Matchup } from "./types";

/** Same-conference division pairs by y % 3. */
const CONF_BLOCK_PAIRS: readonly [number, number][][] = [
  [[0, 1], [2, 3]],
  [[0, 2], [1, 3]],
  [[0, 3], [1, 2]],
];

const mod = (n: number, m: number) => ((n % m) + m) % m;

export function confBlockPairs(year: number): [number, number][] {
  return CONF_BLOCK_PAIRS[mod(year, 3)]!;
}

/** The NFC division an AFC division plays in its 4-game block: (d + y) % 4. */
export function interconfBlockDivision(afcDivision: number, year: number): number {
  return mod(afcDivision + year, 4);
}

/** The NFC division an AFC division plays for its 17th game: (d + y + 2) % 4. */
export function interconfSamePlaceDivision(afcDivision: number, year: number): number {
  return mod(afcDivision + year + 2, 4);
}

/**
 * Two 4-team divisions playing every team in the other: 2 home, 2 away each.
 * Checkerboard split: team i of A hosts team j of B when (i + j + y) is even, so the
 * hosts flip every year (the spec's "alternate which pair is home by y % 2").
 */
function blockGames(a: string[], b: string[], year: number, rule: Matchup["rule"]): Matchup[] {
  const games: Matchup[] = [];
  a.forEach((teamA, i) =>
    b.forEach((teamB, j) => {
      const aHosts = mod(i + j + year, 2) === 0;
      games.push({ homeId: aHosts ? teamA : teamB, awayId: aHosts ? teamB : teamA, rule });
    }),
  );
  return games;
}

function byFinish(conference: Conference, division: number, finish: DivisionFinish): string[] {
  return divisionTeams(conference, division)
    .map((t) => t.id)
    .sort((x, y) => finish[x]! - finish[y]!);
}

/** Random finishing order for each division, used in a league's first season (section 2a). */
export function randomDivisionFinish(rng: Rng): DivisionFinish {
  const finish: DivisionFinish = {};
  for (const conference of CONFERENCES) {
    for (let d = 0; d < DIVISIONS.length; d++) {
      const ids = divisionTeams(conference, d).map((t) => t.id);
      for (let i = ids.length - 1; i > 0; i--) {
        const j = rng.int(0, i);
        [ids[i], ids[j]] = [ids[j]!, ids[i]!];
      }
      ids.forEach((id, rank) => (finish[id] = rank + 1));
    }
  }
  return finish;
}

/** All 272 matchups of league year `year`, given last season's division finishes. */
export function seasonMatchups(year: number, lastFinish: DivisionFinish): Matchup[] {
  const games: Matchup[] = [];
  const ids = (conference: Conference, d: number) => divisionTeams(conference, d).map((t) => t.id);

  for (const conference of CONFERENCES) {
    // 6 division games: each rival twice, once home and once away.
    for (let d = 0; d < 4; d++) {
      const teams = ids(conference, d);
      for (const home of teams) {
        for (const away of teams) if (home !== away) games.push({ homeId: home, awayId: away, rule: "DIVISION" });
      }
    }

    // 4 games vs one full same-conference division.
    const pairs = confBlockPairs(year);
    for (const [a, b] of pairs) games.push(...blockGames(ids(conference, a), ids(conference, b), year, "CONF_BLOCK"));

    // 2 same-place games vs the two same-conference divisions not in the block.
    // The 4 division pairings form a cycle; each division hosts one of its two pairings,
    // and the direction flips every year.
    const [[p, q], [r, s]] = pairs as [[number, number], [number, number]];
    let cycle: [number, number][] = [[p, r], [r, q], [q, s], [s, p]];
    if (mod(year, 2) === 1) cycle = cycle.map(([host, guest]) => [guest, host]);
    for (const [host, guest] of cycle) {
      const hosts = byFinish(conference, host, lastFinish);
      const guests = byFinish(conference, guest, lastFinish);
      hosts.forEach((h, rank) => games.push({ homeId: h, awayId: guests[rank]!, rule: "CONF_SAME_PLACE" }));
    }
  }

  for (let d = 0; d < 4; d++) {
    // 4 games vs one full other-conference division.
    games.push(...blockGames(ids("AFC", d), ids("NFC", interconfBlockDivision(d, year)), year, "INTERCONF_BLOCK"));

    // 17th game: same-place team in another NFC division. AFC hosts in even years.
    const afc = byFinish("AFC", d, lastFinish);
    const nfc = byFinish("NFC", interconfSamePlaceDivision(d, year), lastFinish);
    const afcHosts = mod(year, 2) === 0;
    afc.forEach((a, rank) => {
      const n = nfc[rank]!;
      games.push({ homeId: afcHosts ? a : n, awayId: afcHosts ? n : a, rule: "INTERCONF_SAME_PLACE" });
    });
  }

  if (games.length !== (TEAMS.length * SEASON_GAMES) / 2) throw new Error(`Expected 272 matchups, got ${games.length}`);
  return games;
}
