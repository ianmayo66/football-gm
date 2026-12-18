// The reporters' questions after your game (specs/15-ai-writer.md section 3). Pure: the league step
// gathers a PressInput from the game and the roster, this picks and words three questions with the
// seeded RNG, and makes the headline when the AI writer isn't on.
import { PRESS } from "../../config/config";
import type { Rng } from "../rng";
import type { PressKind, PressQuestion, PressTone } from "./types";

export interface PressPlayer {
  id: string;
  name: string;
  pos: string;
  /** "threw for 311 yards and 3 TDs", "Unhappy: benched behind a lower-rated player", "high ankle sprain". */
  note: string;
}

export interface PressInput {
  team: string;
  coach: string;
  opponent: string;
  us: number;
  them: number;
  /** Null for a tie. */
  won: boolean | null;
  label: string;
  playoff: boolean;
  record: string;
  star: PressPlayer | null;
  struggle: PressPlayer | null;
  unhappy: PressPlayer | null;
  injury: PressPlayer | null;
  contract: PressPlayer | null;
  /** The owner's goal when it's behind. */
  owner: { goal: string } | null;
  next: { opponent: string; rival: boolean } | null;
}

export const REPORTERS: { name: string; outlet: string }[] = [
  { name: "Dana Whitfield", outlet: "The Gridiron Ledger" },
  { name: "Marcus Bell", outlet: "Sideline Daily" },
  { name: "Priya Raman", outlet: "Fourth & Long Podcast" },
  { name: "Tom Okafor", outlet: "City Sports Radio" },
  { name: "Lena Kowalczyk", outlet: "The Blitz" },
  { name: "Ray Delgado", outlet: "Channel 7 Sports" },
  { name: "Hank Mercer", outlet: "The Morning Post" },
  { name: "Simone Achebe", outlet: "Red Zone Report" },
];

const pick = <T,>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng.next() * xs.length)]!;
const score = (i: PressInput) => `${i.us}-${i.them}`;

function word(kind: PressKind, i: PressInput, rng: Rng): { text: string; player: PressPlayer | null; facts: string } {
  const p = (x: PressPlayer | null) => x!;
  switch (kind) {
    case "WIN": return {
      player: null, facts: `Won ${score(i)} over the ${i.opponent}; record ${i.record}.`,
      text: pick(rng, [
        `Coach, ${score(i)} over the ${i.opponent}. What was working out there today?`,
        `A ${score(i)} win moves you to ${i.record}. Is this team where you want it to be?`,
        `Big win over the ${i.opponent}. What did you say to the locker room after that one?`,
      ]),
    };
    case "LOSS": return {
      player: null, facts: i.won === null ? `Tied ${score(i)} with the ${i.opponent}; record ${i.record}.` : `Lost ${score(i)} to the ${i.opponent}; record ${i.record}.`,
      text: i.won === null ? `A ${score(i)} tie with the ${i.opponent}. Does that feel like a win or a loss?` : pick(rng, [
        `Coach, ${score(i)} to the ${i.opponent}. What went wrong today?`,
        `That's a tough one. You're ${i.record} now. How do you explain that performance?`,
        `The fans were booing by the fourth quarter. What do you say to them after a ${score(i)} loss?`,
      ]),
    };
    case "STAR": return {
      player: i.star, facts: `${p(i.star).name} (${p(i.star).pos}) ${p(i.star).note}.`,
      text: pick(rng, [
        `${p(i.star).name} ${p(i.star).note}. What makes him so tough to stop?`,
        `Talk about ${p(i.star).name}'s day. Is he playing the best football of his career?`,
      ]),
    };
    case "STRUGGLE": return {
      player: i.struggle, facts: `${p(i.struggle).name} (${p(i.struggle).pos}) ${p(i.struggle).note}.`,
      text: pick(rng, [
        `${p(i.struggle).name} ${p(i.struggle).note}. Is he still your guy?`,
        `Rough day for ${p(i.struggle).name}. Have you thought about a change at ${p(i.struggle).pos}?`,
      ]),
    };
    case "UNHAPPY": return {
      player: i.unhappy, facts: `${p(i.unhappy).name} (${p(i.unhappy).pos}): ${p(i.unhappy).note}.`,
      text: pick(rng, [
        `We're hearing ${p(i.unhappy).name} isn't happy with his situation. Is there a problem in that locker room?`,
        `${p(i.unhappy).name}'s camp has been quiet, but people say he's frustrated. Have you talked to him?`,
      ]),
    };
    case "INJURY": return {
      player: i.injury, facts: `${p(i.injury).name} (${p(i.injury).pos}) got hurt: ${p(i.injury).note}.`,
      text: `Any update on ${p(i.injury).name}? How do you replace him if he misses time?`,
    };
    case "CONTRACT": return {
      player: i.contract, facts: `${p(i.contract).name} (${p(i.contract).pos}) is in the last year of his deal.`,
      text: pick(rng, [
        `${p(i.contract).name} is in the final year of his contract. Is he part of your long-term plans?`,
        `Will ${p(i.contract).name} get an extension, or are you letting him test free agency?`,
      ]),
    };
    case "OWNER": return {
      player: null, facts: `The owner's goal is "${i.owner!.goal}" and the team is behind it.`,
      text: pick(rng, [
        `The owner said this team should ${i.owner!.goal.toLowerCase()}. Right now you're behind that. Is your job safe?`,
        `There's talk upstairs about the season slipping away. Do you feel the heat?`,
      ]),
    };
    case "NEXT": return {
      player: null, facts: `Next up: the ${i.next!.opponent}${i.next!.rival ? " (a rival)" : ""}.`,
      text: i.next!.rival
        ? `The ${i.next!.opponent} are next, and there's no love lost there. Any message for them?`
        : `Next week it's the ${i.next!.opponent}. What worries you about them?`,
    };
  }
}

/** Three questions: the result first, then two of the rest by how newsworthy they are this week. */
export function pressQuestions(i: PressInput, rng: Rng): PressQuestion[] {
  const kinds: PressKind[] = [i.won ? "WIN" : "LOSS"];
  const pool: { kind: PressKind; w: number }[] = [];
  if (i.struggle) pool.push({ kind: "STRUGGLE", w: i.won ? 1 : 3 });
  if (i.star) pool.push({ kind: "STAR", w: i.won ? 3 : 1.5 });
  if (i.unhappy) pool.push({ kind: "UNHAPPY", w: 2.5 });
  if (i.injury) pool.push({ kind: "INJURY", w: 2 });
  if (i.owner) pool.push({ kind: "OWNER", w: i.won ? 1 : 2.5 });
  if (i.contract && !i.playoff) pool.push({ kind: "CONTRACT", w: 1.2 });
  if (i.next) pool.push({ kind: "NEXT", w: i.next.rival ? 2 : 0.8 });
  const used = new Set<string>();
  while (kinds.length < PRESS.questions && pool.length) {
    const total = pool.reduce((a, x) => a + x.w, 0);
    let roll = rng.next() * total;
    const idx = pool.findIndex((x) => (roll -= x.w) < 0);
    const [chosen] = pool.splice(idx < 0 ? pool.length - 1 : idx, 1);
    const who = playerOf(chosen!.kind, i);
    if (who && used.has(who.id)) continue;
    if (who) used.add(who.id);
    kinds.push(chosen!.kind);
  }
  if (kinds.length < PRESS.questions && i.next && !kinds.includes("NEXT")) kinds.push("NEXT");
  const reporters = [...REPORTERS];
  return kinds.map((kind) => {
    const r = reporters.splice(Math.floor(rng.next() * reporters.length), 1)[0]!;
    const w = word(kind, i, rng);
    return { kind, reporter: r.name, outlet: r.outlet, text: w.text, playerId: w.player?.id ?? null, playerName: w.player?.name ?? null, facts: w.facts };
  });
}

function playerOf(kind: PressKind, i: PressInput): PressPlayer | null {
  return kind === "STAR" ? i.star : kind === "STRUGGLE" ? i.struggle : kind === "UNHAPPY" ? i.unhappy : kind === "INJURY" ? i.injury : kind === "CONTRACT" ? i.contract : null;
}

/** The headline an answer makes when the AI writer isn't on (section 5). */
export function ruleHeadline(team: string, coach: string, q: Pick<PressQuestion, "kind" | "playerName">, tone: PressTone): string {
  const last = coach.split(/\s+/).pop() ?? coach;
  const who = q.playerName ?? `the ${team}`;
  switch (tone) {
    case "ACCOUNTABLE": return `${last} takes the blame: "That's on me"`;
    case "CONFIDENT": return `${last} on the ${team}: "We know who we are"`;
    case "PRAISING": return q.playerName ? `${last} heaps praise on ${who}` : `${last} credits his players`;
    case "MEASURED": return `${last} keeps it calm, eyes on the film room`;
    case "EVASIVE": return `${last} sidesteps questions${q.playerName ? ` on ${who}` : ""}`;
    case "FIERY": return `A fired-up ${last} sounds off`;
    case "BLAMING": return q.playerName ? `${last} calls out ${who} in public` : `${last} points fingers after the game`;
    case "COCKY": return `${last} talks big: the ${team} "can't be stopped"`;
    case "HOSTILE": return `${last} snaps at reporters`;
  }
}
