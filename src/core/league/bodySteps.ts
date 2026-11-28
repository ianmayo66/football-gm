// League steps for the Player Scan (specs/13-player-scan-and-readiness.md): the practice week before
// each round of games, and each game's load (and injuries) after it.
import { applyGameLoad, markInjury, practiceWeek } from "../body";
import type { GameInjury } from "../sim/types";
import type { League } from "./league";
import type { Game } from "./types";

/** Section 3: every rostered player practices; teams without a game this week get the bye bonus. */
export function practiceForGames(league: League, games: readonly Game[], teamIds?: ReadonlySet<string>): void {
  const playing = new Set(games.flatMap((g) => [g.homeId, g.awayId]));
  for (const p of league.players) {
    if (p.retired || !p.teamId || (teamIds && !teamIds.has(p.teamId))) continue;
    practiceWeek(p, league.season, !playing.has(p.teamId));
  }
}

/** The log label for a game: W7, P2 (preseason), WC/DIV/CONF/SB (playoffs). */
export function gameLabel(game: Game): string {
  switch (game.kind) {
    case "REGULAR": return `W${game.week}`;
    case "PRESEASON": return `P${game.week}`;
    case "WILD_CARD": return "WC";
    case "DIVISIONAL": return "DIV";
    case "CONFERENCE": return "CONF";
    default: return "SB";
  }
}

/** Sections 2 and 4: add each game's load to everyone who played, then mark new injuries. */
export function bodyAfterGames(league: League, games: readonly Game[], injuries: readonly GameInjury[]): void {
  const byId = new Map(league.players.map((p) => [p.id, p]));
  for (const game of games) {
    const lines = game.result?.details?.players;
    if (!lines) continue;
    const label = gameLabel(game);
    for (const [id, line] of Object.entries(lines)) {
      const p = byId.get(id);
      if (p) applyGameLoad(p, league.season, line, label);
    }
  }
  for (const injury of injuries) {
    const p = byId.get(injury.playerId);
    if (p) markInjury(p, league.season, injury.type);
  }
}
