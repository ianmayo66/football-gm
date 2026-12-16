// Combine interviews (spec 06 section 4c; Ian 2026-12-16 picked idea 5: "you get a few 15-minute
// meetings, just like NFL teams. You choose the questions, and his answers reveal things ratings
// don't show"). In the COMBINE phase the user meets up to INTERVIEW_MEETINGS invitees and asks each
// INTERVIEW_QUESTIONS of four questions. Each answer reveals one real thing early:
//   WORK        his dev feel (the same roll the 90% interview gives)
//   PERSONALITY his personality trait (spec 09 section 7a)
//   HEALTH      his medical grade (normally at 100%)
//   FOOTBALL    his key ratings narrowed to two letters (normally at 70%)
import { INTERVIEW_MEETINGS, INTERVIEW_QUESTIONS, SCOUT_REVEALS } from "../../config/config";
import type { DraftClass, Prospect } from "../draft/types";
import { rngFor } from "../rng";
import { classScale, devFeelFor, keyRatingsOf, letterIndex, narrowKeysToTwoLetters, progressOf, type InterviewTopic, type ScoutingState } from "./scouting";
import {
  FOOTBALL_ANSWERS, HEALTH_ANSWERS, INTERVIEW_QUESTIONS_TEXT, TRAIT_ANSWERS, TRAIT_REVEALS, WORK_ANSWERS, WORK_REVEALS,
} from "./reportText";

export const INTERVIEW_TOPICS: InterviewTopic[] = ["WORK", "PERSONALITY", "HEALTH", "FOOTBALL"];

export const meetingsUsed = (state: ScoutingState) => Object.keys(state.interviews ?? {}).length;
export const meetingsLeft = (state: ScoutingState) => INTERVIEW_MEETINGS - meetingsUsed(state);
export const asked = (state: ScoutingState, id: string): InterviewTopic[] => state.interviews?.[id] ?? [];

/** Why this question can't be asked now, or null. */
export function cantAsk(state: ScoutingState, p: Prospect, topic: InterviewTopic): string | null {
  if (!state.combineOpen) return "Interviews are only during the combine";
  if (!p.invited) return "Not invited to the combine";
  if (!INTERVIEW_TOPICS.includes(topic)) return "No such question";
  const done = asked(state, p.player.id);
  if (done.includes(topic)) return "Already asked";
  if (done.length >= INTERVIEW_QUESTIONS) return "Meeting over";
  if (!done.length && meetingsLeft(state) <= 0) return `All ${INTERVIEW_MEETINGS} meetings used`;
  return null;
}

/**
 * Ask one question (the first one starts the meeting and uses one of the season's meetings). The
 * caller draws his trait for PERSONALITY (ensureTrait). Returns why not, or null.
 */
export function askQuestion(state: ScoutingState, cls: DraftClass, p: Prospect, topic: InterviewTopic): string | null {
  const why = cantAsk(state, p, topic);
  if (why) return why;
  const id = p.player.id;
  const s = state.prospects[id]!;
  (state.interviews ??= {})[id] = [...asked(state, id), topic];
  if (topic === "WORK") s.devFeel ??= devFeelFor(cls, state.teamId, p);
  if (topic === "PERSONALITY") s.traitKnown = true;
  if (topic === "HEALTH") s.medical ??= p.medical;
  if (topic === "FOOTBALL" && progressOf(s, p) < SCOUT_REVEALS.FULL) narrowKeysToTwoLetters(state, cls, p);
  return null;
}

export interface InterviewLine {
  topic: InterviewTopic;
  question: string;
  answer: string;
  reveals: string;
  tone: "good" | "bad" | "neutral";
}

/** What he said to each question asked, and what it told you (the screen's interview room). */
export function interviewLines(state: ScoutingState, cls: DraftClass, p: Prospect): InterviewLine[] {
  const s = state.prospects[p.player.id]!;
  const pick = <T,>(a: readonly T[]) => a[rngFor(cls.seed, "interview", p.player.id).int(0, a.length - 1)]!;
  return asked(state, p.player.id).map((topic) => {
    const question = INTERVIEW_QUESTIONS_TEXT[topic];
    if (topic === "WORK") {
      const feel = s.devFeel ?? devFeelFor(cls, state.teamId, p);
      return { topic, question, answer: pick(WORK_ANSWERS[feel]), reveals: WORK_REVEALS[feel], tone: feel === "POSITIVE" ? "good" : feel === "CONCERN" ? "bad" : "neutral" };
    }
    if (topic === "PERSONALITY") {
      const t = p.player.trait ?? "NONE";
      return { topic, question, answer: TRAIT_ANSWERS[t], reveals: TRAIT_REVEALS[t], tone: t === "WINNER" || t === "LOYAL" ? "good" : t === "MONEY" ? "bad" : "neutral" };
    }
    if (topic === "HEALTH") {
      const m = p.medical;
      return { topic, question, answer: HEALTH_ANSWERS[m], reveals: `Medical grade: ${m}`, tone: m === "A" || m === "B" ? "good" : m === "D" || m === "F" ? "bad" : "neutral" };
    }
    const scale = classScale(cls);
    const best = Math.min(...keyRatingsOf(p).map((k) => letterIndex(scale(p.group, k), p.player.ratings[k])));
    const strong = best <= 4;
    return { topic, question, answer: strong ? FOOTBALL_ANSWERS.STRONG : FOOTBALL_ANSWERS.AVERAGE, reveals: "Key ratings narrowed to two letters", tone: strong ? "good" : "neutral" };
  });
}
