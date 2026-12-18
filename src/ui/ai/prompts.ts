// What the AI writer is asked, and how its answers are read back (specs/15-ai-writer.md section 7).
// Pure functions, so they're tested without a model. Every prompt hands the model the facts and tells
// it not to invent any; every reader falls back to the built-in result when the answer is unusable.
import { TONE_LABEL, TONES, type PitchGrade, type PressQuestion, type PressTone } from "../../core/press/types";
import { TRAIT_WANTS, type Agent } from "../../core/press/agents";
import type { PlayerTrait } from "../../core/model/types";
import type { Columnist } from "../../worker/views/columns";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

// --- League column (section 5) ---

export function columnPrompt(c: Columnist, facts: string[], team: string | null): ChatMessage[] {
  return [
    {
      role: "system",
      content:
        `You are ${c.name}, ${c.voice}. You write the weekly column "${c.column}" for a fictional pro football league.\n` +
        "Rules: use ONLY the facts you are given. Never invent scores, stats, injuries, trades, quotes or player names. " +
        `${team ? "Mention the reader's team at least once. " : ""}Write 170 to 240 words in 4 or 5 short paragraphs. ` +
        "The first line is the headline: under 12 words, no quotation marks, no label. Then a blank line, then the column. Plain text only, no markdown, no bullet points, no sign-off name.",
    },
    { role: "user", content: `This week's facts:\n${facts.map((f) => `- ${f}`).join("\n")}\n\nWrite this week's column.` },
  ];
}

/** Headline and paragraphs from the model's text; null if it's too short to be a column. */
export function readColumn(text: string): { headline: string; paragraphs: string[] } | null {
  const clean = text.replace(/\r/g, "").replace(/\*\*/g, "").replace(/^#+\s*/gm, "").trim();
  const lines = clean.split("\n");
  const first = lines.findIndex((x) => x.trim());
  if (first < 0) return null;
  const headline = lines[first]!.trim().replace(/^(headline|title)\s*:\s*/i, "").replace(/^["“']|["”']$/g, "").trim();
  const body = lines.slice(first + 1).join("\n").split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
  if (!headline || body.join(" ").split(/\s+/).length < 40) return null;
  return { headline, paragraphs: body.slice(0, 7) };
}

// --- Press conference judge (section 4c) ---

const TONE_GUIDE: Record<PressTone, string> = {
  ACCOUNTABLE: "takes responsibility himself or for the staff",
  CONFIDENT: "sure of the team, positive about what's next, without trash talk",
  PRAISING: "gives credit to a player or the players",
  MEASURED: "calm, even, focused on process and film",
  EVASIVE: "dodges the question, says nothing, 'no comment', one-word answers",
  FIERY: "visibly angry or frustrated, but not at the reporter",
  BLAMING: "puts the blame on a player, players, or the referees",
  COCKY: "arrogant, guarantees, trash talks the opponent",
  HOSTILE: "insults or attacks the reporter, swears",
};

export const JUDGE_SCHEMA = {
  type: "object",
  properties: {
    tone: { type: "string", enum: TONES },
    why: { type: "string" },
    headline: { type: "string" },
    reaction: { type: "string" },
  },
  required: ["tone", "why", "headline", "reaction"],
} as const;

export function judgePrompt(q: PressQuestion, answer: string, ctx: { coach: string; team: string; opponent: string; score: string }): ChatMessage[] {
  return [
    {
      role: "system",
      content:
        "You judge a pro football head coach's answer at a postgame press conference in a fictional league. Reply with JSON only.\n" +
        `tone: exactly one of ${TONES.join(", ")}.\n` +
        TONES.map((t) => `- ${t}: ${TONE_GUIDE[t]}`).join("\n") +
        "\nwhy: one short sentence to the coach, starting with 'You', on how it came across." +
        `\nheadline: the newspaper headline his answer makes, under 12 words, using his last name.` +
        "\nreaction: one short sentence describing how the reporter or the room reacts.",
    },
    {
      role: "user",
      content: `Coach: ${ctx.coach} (${ctx.team}). Game: ${ctx.team} vs ${ctx.opponent}, ${ctx.score}.\nFacts: ${q.facts}\nReporter (${q.reporter}, ${q.outlet}): "${q.text}"\nCoach's answer: "${answer}"`,
    },
  ];
}

/** Pull the first JSON object out of the model's text. */
export function firstJson(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (ch === "\\") i++;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) {
      try {
        const v = JSON.parse(text.slice(start, i + 1));
        return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** A tone from the model's word for it ("Accountable", "accountable", "ACCOUNTABLE"); null if it isn't one. */
export function toneFrom(x: unknown): PressTone | null {
  if (typeof x !== "string") return null;
  const up = x.trim().toUpperCase();
  if ((TONES as string[]).includes(up)) return up as PressTone;
  const byLabel = TONES.find((t) => TONE_LABEL[t].toUpperCase() === up);
  return byLabel ?? null;
}

const short = (x: unknown, max: number) => (typeof x === "string" && x.trim() ? x.trim().replace(/^["“]|["”]$/g, "").slice(0, max) : null);

export function readJudge(text: string): { tone: PressTone; why: string | null; headline: string | null; reaction: string | null } | null {
  const j = firstJson(text);
  const tone = j ? toneFrom(j.tone) : null;
  if (!j || !tone) return null;
  return { tone, why: short(j.why, 200), headline: short(j.headline, 120), reaction: short(j.reaction, 200) };
}

// --- Agent talks (section 6) ---

export interface AgentContext {
  agent: Agent;
  player: string;
  pos: string;
  ovr: number;
  age: number;
  trait: PlayerTrait | null;
  team: string;
  /** "re-signing" or "free agency". */
  kind: string;
  /** Where the offer stands, in words ("No offer yet", "Close to his ask"). */
  situation: string;
  /** What the player himself just said. */
  playerLine: string;
}

const agentSystem = (c: AgentContext) =>
  `You are ${c.agent.name} of ${c.agent.agency}, the agent for ${c.player} (${c.pos}, ${c.ovr} overall, age ${c.age}) in a fictional pro football league. ` +
  `Your style: ${c.agent.style}. Your client cares most about ${TRAIT_WANTS[c.trait ?? "NONE"]}. ` +
  "Speak in first person as the agent, to the team's head coach. Never mention a dollar amount, a number of years, or a percentage. No quotation marks, no stage directions.";

export function agentLinePrompt(c: AgentContext): ChatMessage[] {
  return [
    { role: "system", content: agentSystem(c) + " Answer in one or two sentences, under 35 words." },
    { role: "user", content: `Talks: ${c.kind} with the ${c.team}. Where the offer stands: ${c.situation}. Your client just said: "${c.playerLine}". What do you tell the coach?` },
  ];
}

export const PITCH_SCHEMA = {
  type: "object",
  properties: { grade: { type: "string", enum: ["GREAT", "GOOD", "FLAT", "BAD"] }, reply: { type: "string" } },
  required: ["grade", "reply"],
} as const;

export function pitchPrompt(c: AgentContext, pitch: string): ChatMessage[] {
  return [
    {
      role: "system",
      content: agentSystem(c) +
        " The coach makes a pitch. Reply with JSON only. grade: GREAT if it speaks directly to what your client cares about, GOOD if respectful and somewhat relevant, FLAT if generic, BAD if rude or insulting. reply: your answer to the coach, one or two sentences, under 40 words.",
    },
    { role: "user", content: `Talks: ${c.kind} with the ${c.team}. The coach's pitch: "${pitch}"` },
  ];
}

export function readPitch(text: string): { grade: PitchGrade; reply: string | null } | null {
  const j = firstJson(text);
  const g = j && typeof j.grade === "string" ? j.grade.trim().toUpperCase() : null;
  if (!j || !g || !["GREAT", "GOOD", "FLAT", "BAD"].includes(g)) return null;
  return { grade: g as PitchGrade, reply: short(j.reply, 300) };
}

/** A spoken line with any dollar figure or percentage taken out (the numbers are on screen). */
export function scrubNumbers(s: string): string {
  return s.replace(/\$\s?\d[\d,.]*\s?(million|m|k|mil)?/gi, "that").replace(/\b\d+(\.\d+)?\s?%/g, "that").replace(/\s{2,}/g, " ").trim();
}
