// The press room (specs/15-ai-writer.md): postgame press conferences answered in your own words,
// judged for tone, with effects on player mood and owner approval. Pure types; no browser code.
import { PRESS_TONES, type PressKindId, type PressToneId } from "../../config/config";

export type PressTone = PressToneId;
export type PressKind = PressKindId;

export const TONE_LABEL: Record<PressTone, string> = {
  ACCOUNTABLE: "Accountable",
  CONFIDENT: "Confident",
  PRAISING: "Praising",
  MEASURED: "Measured",
  EVASIVE: "Evasive",
  FIERY: "Fiery",
  BLAMING: "Blaming",
  COCKY: "Cocky",
  HOSTILE: "Hostile",
};
export const TONES: PressTone[] = PRESS_TONES;

/** One reporter's question (section 3). */
export interface PressQuestion {
  kind: PressKind;
  reporter: string;
  outlet: string;
  text: string;
  /** The player the question is about, if any: praise or blame lands on him. */
  playerId: string | null;
  playerName: string | null;
  /** A few plain facts behind the question, for the AI judge and the headline. */
  facts: string;
}

/** How an answer was judged (section 4). */
export interface PressVerdict {
  tone: PressTone;
  /** Who judged it: the on-device AI writer, or the built-in rules. */
  by: "ai" | "rules";
  /** One plain sentence on why, shown under the tone. */
  why: string;
  /** The newspaper headline the answer makes. */
  headline: string;
}

export interface PressAnswer {
  text: string;
  verdict: PressVerdict;
  /** What it did, already applied: mood points to the subject, to the roster, owner approval. */
  effects: { player: number; team: number; owner: number };
}

/** One postgame press conference, kept until the next game (section 2). */
export interface PressConference {
  /** The game it follows. */
  gameId: string;
  season: number;
  week: number;
  /** "Week 5" or "Wild Card". */
  label: string;
  opponent: string;
  score: string;
  won: boolean | null;
  questions: PressQuestion[];
  answers: (PressAnswer | null)[];
}

/** A mood effect still running (section 4): on one player, or the whole roster when playerId is null. */
export interface PressMoodEffect {
  teamId: string;
  playerId: string | null;
  points: number;
  reason: string;
  season: number;
  /** Last game week (1-18 regular season, 19+ playoffs) it still counts. */
  untilWeek: number;
}

/** Everything the press room keeps in the league (section 2). */
export interface PressState {
  current: PressConference | null;
  effects: PressMoodEffect[];
  /** Owner approval moved by press this season (capped, section 4). */
  owner: { season: number; total: number };
  /** Past answers, newest last (the News feed shows them). */
  log: { season: number; week: number; label: string; question: string; answer: string; tone: PressTone; headline: string; playerId: string | null }[];
  /** Agent pitches made this league year, by player id (section 6). */
  pitches: Record<string, { season: number; grade: PitchGrade; text: string; reply: string }>;
}

export type PitchGrade = "GREAT" | "GOOD" | "FLAT" | "BAD";

export function newPressState(): PressState {
  return { current: null, effects: [], owner: { season: 0, total: 0 }, log: [], pitches: {} };
}
