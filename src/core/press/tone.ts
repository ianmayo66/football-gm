// The built-in tone judge (specs/15-ai-writer.md section 4b). It reads a typed answer with word lists
// and a few patterns, so press conferences work without the AI writer. With the AI writer on, the
// model judges first and these rules still catch anything hostile it misses (section 4c).
import type { PlayerTrait } from "../model/types";
import type { PitchGrade, PressKind, PressQuestion, PressTone } from "./types";

type Hits = Record<PressTone, number>;

const PROFANITY = /\b(f+u+c+k\w*|sh[i1]t\w*|damn\w*|crap|bullsh\w*|ass(hole)?|bastard|bitch\w*|piss\w*|wtf|stfu)\b/;
const AT_REPORTER = /\b(stupid|dumb|idiotic|ridiculous|moronic|garbage|worst) question\b|\bshut up\b|\bidiot\b|\bget out\b|\bwho cares\b|\bdo your (homework|job)\b|\byou (people|guys) (don't|dont|never) know\b|\bnone of your business\b|\bwaste of (my )?time\b/;

const LISTS: Record<Exclude<PressTone, "HOSTILE" | "MEASURED">, RegExp[]> = {
  ACCOUNTABLE: [
    /\bon me\b/, /\bmy fault\b/, /\bi take (full |the )?(blame|responsibility)\b/, /\bresponsib/, /\bi (have|need|got) to (be|do|get) better\b/, /\bi (didn't|did not|failed|messed)\b/,
    /\bwe (have|need|got) to (be|play|do|get) better\b/, /\bown (it|that)\b/, /\bthat'?s on (us|the coaches|coaching)\b/, /\bwe (didn't|did not) (play|execute|do)\b/, /\bour fault\b/, /\bpoor coaching\b/, /\bi put (him|them|us)\b/,
  ],
  CONFIDENT: [
    /\bwe(?:'ll| will| are going to|'re going to) (win|bounce back|be fine|be ready|get it done|turn it around|figure it out)\b/, /\bbelieve in (this|our|these|my)\b/, /\bconfiden/, /\bno doubt\b/, /\bwe(?:'re| are) ready\b/,
    /\bwe(?:'re| are) (a )?(good|great|special|tough) team\b/, /\bwe know who we are\b/, /\btrust (the|this|our)\b/, /\bthis team (will|can)\b/, /\bwe can beat anybody\b/,
  ],
  PRAISING: [
    /\bproud\b/, /\bgreat (game|job|player|day|effort)\b/, /\boutstanding\b/, /\bspecial (player|talent|guy|kid)\b/, /\bcredit to\b/, /\bamazing\b/, /\bincredible\b/, /\btremendous\b/, /\bfantastic\b/, /\bbrilliant\b/,
    /\blove (him|that kid|that guy|the way|our)\b/, /\bdeserves?\b/, /\bhuge (game|day)\b/, /\bbelieve in (him|them)\b/, /\bone of the best\b/, /\bfranchise (player|guy|quarterback)\b/, /\bgreat leader\b/, /\bworks? (so )?hard\b/, /\bvaluable\b/, /\bwe want him here\b/,
  ],
  EVASIVE: [
    /\bno comment\b/, /\bnext question\b/, /\bnot (going|gonna) to? (get into|talk about|discuss|comment)\b/, /\bcan'?t (talk|comment|get into)\b/, /\bone (game|week|day) at a time\b/, /\bwe'?ll see\b/, /\bi don'?t know\b/,
    /\bnot (worried|concerned) about (that|it)\b/, /\bthat'?s (between|internal)\b/, /\bkeep (that|it) in house\b/, /\bfocus(ed|ing)? on (the next|next|ourselves|what we can)\b/, /\bpass\b/,
  ],
  FIERY: [/\bsick of\b/, /\bfed up\b/, /\benough is enough\b/, /\bangry\b/, /\bfurious\b/, /\bpissed\b/, /\bunacceptable\b/, /\bheads? (will|are going to) roll\b/, /\bnot (good|ok|okay) enough\b/, /\bembarrass/, /\bfire(d)? up\b/, /\bwe got punched\b/],
  BLAMING: [
    /\b(his|their|the refs'?|the officials'?) fault\b/, /\b(he|they) (cost|lost|blew|killed) (us|it|the game)\b/, /\bblame (him|them|the|our)\b/, /\b(he|they) (has|have|need|needs) to (be|play|step|get) better\b/, /\b(he|they) (didn't|did not|can'?t) (do|make|catch|block|tackle|throw)\b/,
    /\b(terrible|awful|pathetic|horrible|useless|lazy|soft)\b/, /\bbench(ed|ing)? him\b/, /\breplace (him|them)\b/, /\bthe refs\b/, /\bthe officiating\b/,
  ],
  COCKY: [/\bguarantee/, /\beasily\b/, /\bnobody can stop\b/, /\bwe(?:'re| are) the best\b/, /\bi'?m (a )?genius\b/, /\bthey (can'?t|have no chance|don'?t belong)\b/, /\bnot even close\b/, /\bwe(?:'ll| will) (crush|destroy|blow out|embarrass)\b/, /\bthey'?re (nothing|a joke|scared)\b/, /\bsuper bowl or bust\b/, /\bundefeated\b/],
};

const I_WE = /\b(i|we|us|our|me|my)\b/;

/** Lower-case words of his name (first and last), for "is he talking about the player?". */
const nameWords = (name: string | null) => (name ?? "").toLowerCase().split(/\s+/).filter((w) => w.length > 2);

export interface ToneReading {
  tone: PressTone;
  hits: Hits;
  why: string;
}

/** The built-in judge: the answer's strongest tone, and one plain sentence why. */
export function judgeTone(answer: string, q: Pick<PressQuestion, "kind" | "playerName">): ToneReading {
  const raw = answer.trim();
  const t = ` ${raw.toLowerCase().replace(/[’‘]/g, "'")} `;
  const hits: Hits = { ACCOUNTABLE: 0, CONFIDENT: 0, PRAISING: 0, MEASURED: 0, EVASIVE: 0, FIERY: 0, BLAMING: 0, COCKY: 0, HOSTILE: 0 };
  if (PROFANITY.test(t) || AT_REPORTER.test(t)) hits.HOSTILE += 3;
  for (const [tone, list] of Object.entries(LISTS) as [keyof typeof LISTS, RegExp[]][]) for (const re of list) if (re.test(t)) hits[tone]++;
  // Shouting: several exclamation marks or words in capitals.
  const caps = raw.split(/\s+/).filter((w) => w.length > 2 && /^[A-Z!?.,']+$/.test(w)).length;
  if ((raw.match(/!/g)?.length ?? 0) >= 2 || caps >= 2) hits.FIERY++;
  // Blame words aimed at the player by name (and not at "I" or "we") count double; aimed at ourselves they're accountability.
  const named = nameWords(q.playerName).some((w) => t.includes(` ${w}`));
  if (hits.BLAMING && !named && I_WE.test(t) && hits.ACCOUNTABLE) hits.BLAMING = Math.max(0, hits.BLAMING - 1);
  if (hits.BLAMING && named) hits.BLAMING++;
  if (hits.PRAISING && named) hits.PRAISING++;
  // A very short or empty answer dodges the question.
  const words = raw.split(/\s+/).filter(Boolean).length;
  if (words <= 3) hits.EVASIVE += 2;
  // Calm, process words: film, work, improve, learn.
  if (/\b(film|tape|process|improve|learn|keep working|get back to work|correct|fix|details|execution|preparation)\b/.test(t)) hits.MEASURED++;

  const order: PressTone[] = ["HOSTILE", "BLAMING", "COCKY", "PRAISING", "ACCOUNTABLE", "FIERY", "CONFIDENT", "EVASIVE", "MEASURED"];
  let tone: PressTone = "MEASURED";
  let best = 0;
  for (const k of order) if (hits[k] > best) (best = hits[k]), (tone = k);
  return { tone, hits, why: whyOf(tone, q.kind, named, words) };
}

function whyOf(tone: PressTone, kind: PressKind, named: boolean, words: number): string {
  switch (tone) {
    case "HOSTILE": return "You went after the reporter. The room noticed.";
    case "BLAMING": return named ? "You put it on the player by name, in public." : "You pointed fingers at someone else.";
    case "COCKY": return "Big talk. It plays well in the locker room until it doesn't.";
    case "PRAISING": return named ? "You backed the player by name." : "You gave your players the credit.";
    case "ACCOUNTABLE": return "You took it on yourself and the staff.";
    case "FIERY": return "You let your frustration show.";
    case "CONFIDENT": return "You sounded sure of this team.";
    case "EVASIVE": return words <= 3 ? "Barely an answer. The reporter moves on, unimpressed." : "You dodged the question.";
    default: return kind === "LOSS" ? "Calm and focused on fixing it." : "Calm and even.";
  }
}

// --- Agent pitches (section 6b) ---

const THEMES: Record<PlayerTrait, RegExp> = {
  WINNER: /\b(win|winning|ring|title|championship|super bowl|contend|playoff|compete)\w*/,
  SPOTLIGHT: /\b(star|face of|spotlight|featured|centerpiece|focal|primetime|prime time|ball in (his|your) hands|touches|targets|build around|brand|biggest)\b/,
  LOYAL: /\b(home|family|stay|loyal|career here|finish (his|your) career|culture|community|belong|legacy here|been here)\b/,
  MONEY: /\b(pay|paid|money|dollar|contract|guarantee[ds]?|top of the market|market|bonus|security|cash)\w*/,
  NONE: /\b(role|fit|opportunity|believe|respect|value|plan|future)\b/,
};

/** How a pitch to his agent lands: matching what he cares about is Great, a respectful pitch Good, a rude one Bad. */
export function gradePitch(text: string, trait: PlayerTrait | null): { grade: PitchGrade; why: string } {
  const t = ` ${text.toLowerCase().replace(/[’‘]/g, "'")} `;
  if (PROFANITY.test(t) || /\b(overrated|washed|lucky to|take it or leave it|nobody else wants|desperate|greedy|worthless)\b/.test(t)) return { grade: "BAD", why: "That came across as an insult." };
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words < 4) return { grade: "FLAT", why: "Not much of a pitch." };
  const mine = THEMES[trait ?? "NONE"].test(t);
  const respect = /\b(respect|value|believe|important|key|leader|need (him|you)|want (him|you))\b/.test(t);
  if (mine && words >= 8) return { grade: "GREAT", why: "You spoke to exactly what he cares about." };
  if (mine || respect) return { grade: "GOOD", why: mine ? "You touched on what matters to him." : "Respectful, but not what drives him." };
  return { grade: "FLAT", why: "Polite, but nothing he cares about." };
}
