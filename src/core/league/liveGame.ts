// Slow play-by-play sim (2026-11-29; QUESTIONS spec 11 "Slow sim"): find the exact sim input of the
// user's next game without playing anything. A copy of the league advances the way "Play game" would
// until that game is about to kick off, so the live game is the very game the league then records.
import type { SimGameInput } from "../sim/engine";
import { advancePhase, advanceWeek, hasWeekToPlay, playUserGame, setInputCapture, userGameThisWeek, type League } from "./league";
import type { Game } from "./types";

export interface LiveSetup {
  game: Game;
  input: SimGameInput;
}

class Captured {
  constructor(readonly setup: LiveSetup) {}
}

/** The user's next game and its sim input, or null if his team has no game left to play. */
export function setupLiveGame(league: League): LiveSetup | null {
  const uid = league.userTeamId;
  if (!uid) return null;
  const copy = structuredClone(league);
  setInputCapture(copy, (game, input) => {
    if (game.homeId === uid || game.awayId === uid) throw new Captured({ game: structuredClone(game), input });
  });
  try {
    // As the "game" target does: the Week 1 game after the preseason first finishes the preseason.
    if (copy.phase === "PRESEASON" && !hasWeekToPlay(copy)) advancePhase(copy);
    // A bye week first (the "game" target sims it after asking), then only his game (Ian, 2026-12-09).
    for (let i = 0; i < 3 && hasWeekToPlay(copy) && !userGameThisWeek(copy); i++) advanceWeek(copy);
    playUserGame(copy);
  } catch (e) {
    if (e instanceof Captured) return e.setup;
    throw e;
  }
  return null;
}
