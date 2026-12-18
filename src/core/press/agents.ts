// Player agents (specs/15-ai-writer.md section 6a): every player has one of six fictional agents, each
// with a style. The built-in replies are used when the AI writer is off.
import type { PlayerTrait } from "../model/types";
import type { PitchGrade } from "./types";

export interface Agent {
  id: string;
  name: string;
  agency: string;
  /** For the AI writer: how this agent talks. */
  style: string;
  replies: Record<PitchGrade, string>;
}

export const AGENTS: Agent[] = [
  { id: "salazar", name: "Rick Salazar", agency: "Salazar Sports Group", style: "a hard-nosed shark. Blunt, short sentences, always reminds you other teams are calling",
    replies: { GREAT: "Now you're talking my client's language. I'll take that to him tonight.", GOOD: "Fine. That helps. The number still has to be right.", FLAT: "Nice speech. My client reads offers, not speeches.", BAD: "Talk to my client like that again and we're done here." } },
  { id: "grant", name: "Mo Grant", agency: "Grant & Sons", style: "a warm old pro who has seen it all. Friendly, folksy, calls everyone 'coach'",
    replies: { GREAT: "Coach, that's exactly what he needed to hear. He'll be smiling tonight.", GOOD: "Appreciate that, coach. He'll like hearing it.", FLAT: "I hear you, coach. I'm not sure it moves the needle.", BAD: "Coach, that's not how we do business. Let's cool off." } },
  { id: "hart", name: "Vanessa Hart", agency: "Hart Athlete Management", style: "a polished corporate negotiator. Precise, calm, talks about value, brand and long-term vision",
    replies: { GREAT: "That vision aligns with his goals. I'll share it with him in full.", GOOD: "Noted. It's a constructive start.", FLAT: "I'll pass it along. It doesn't change his position.", BAD: "That was unprofessional. I'll be advising him accordingly." } },
  { id: "pope", name: "Deshawn Pope", agency: "Pope Elite", style: "a high-energy hype man. Big personality, slang, treats every client like a superstar",
    replies: { GREAT: "Yo, THAT'S what I'm talking about! He's gonna love this.", GOOD: "Okay, okay, I see you. That plays.", FLAT: "That's it? Come on, coach, sell me a little.", BAD: "Nah. You just lost points with my guy." } },
  { id: "lindqvist", name: "Erik Lindqvist", agency: "North Star Athletes", style: "a dry, unflappable numbers guy. Deadpan humor, never gets excited",
    replies: { GREAT: "That was... genuinely persuasive. I'll tell him so.", GOOD: "Reasonable. I'll mention it.", FLAT: "Mm. Anything else?", BAD: "I'll pretend I didn't hear that." } },
  { id: "okoye", name: "Grace Okoye", agency: "Okoye Representation", style: "a protective, family-first agent. Cares about her client as a person, warm but firm",
    replies: { GREAT: "He's going to feel wanted. That matters to him more than you know.", GOOD: "Thank you. He'll appreciate it.", FLAT: "That's kind, but it isn't what he's asking about.", BAD: "I won't let anyone talk about my client that way." } },
];

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** His agent, fixed for his career. */
export function agentFor(playerId: string): Agent {
  return AGENTS[hash(`agent:${playerId}`) % AGENTS.length]!;
}

/** What each personality trait cares about, in plain words (for the AI writer and the pitch hint). */
export const TRAIT_WANTS: Record<PlayerTrait, string> = {
  WINNER: "winning a championship and playing for a contender",
  SPOTLIGHT: "being the star and the face of the team, with the ball in his hands",
  LOYAL: "staying home, loyalty, and finishing his career with one team",
  MONEY: "getting paid: top dollar and guaranteed money",
  NONE: "a fair deal, a clear role and respect",
};
