// The AI writer's three jobs (specs/15-ai-writer.md sections 4c, 5, 6), each with the built-in
// fallback: if the writer is off, still loading, or gives an unusable answer, the game carries on
// with the rules and templates and says so.
import type { PitchGrade, PressQuestion, PressVerdict } from "../../core/press/types";
import { agentLinePrompt, columnPrompt, JUDGE_SCHEMA, judgePrompt, PITCH_SCHEMA, pitchPrompt, readColumn, readJudge, readPitch, scrubNumbers, type AgentContext } from "./prompts";
import { write, writerOn } from "./writer";
import type { ColumnView } from "../../worker/views/columns";
import { saveColumn, savedColumn } from "./cache";

/** The AI's judgment of a press answer, or null to let the rules judge. `reaction` is the room's response (AI only). */
export async function judgeAnswer(q: PressQuestion, answer: string, ctx: { coach: string; team: string; opponent: string; score: string }): Promise<{ verdict: Partial<PressVerdict>; reaction: string | null } | null> {
  if (!writerOn() || !answer.trim()) return null;
  try {
    const text = await write(judgePrompt(q, answer, ctx), { schema: JUDGE_SCHEMA, temperature: 0.2, maxTokens: 180 });
    const j = readJudge(text);
    if (!j) return null;
    return { verdict: { tone: j.tone, by: "ai", why: j.why ?? undefined, headline: j.headline ?? undefined }, reaction: j.reaction };
  } catch {
    return null;
  }
}

/** The week's column by the AI writer: saved on this device once written. Streams as it writes. */
export async function aiColumn(v: ColumnView, onText?: (soFar: string) => void, fresh = false): Promise<{ headline: string; paragraphs: string[] } | null> {
  if (!fresh) {
    const saved = await savedColumn(v.key);
    if (saved) return saved;
  }
  if (!writerOn()) return null;
  try {
    const text = await write(columnPrompt(v.columnist, v.facts, v.userTeam), { temperature: 0.85, maxTokens: 480, onText });
    const c = readColumn(text);
    if (c) await saveColumn(v.key, { ...c, by: "ai" });
    return c;
  } catch {
    return null;
  }
}

/** What the agent says about where talks stand (one or two sentences), or null without the writer. */
export async function agentLine(c: AgentContext, onText?: (soFar: string) => void): Promise<string | null> {
  if (!writerOn()) return null;
  try {
    const t = await write(agentLinePrompt(c), { temperature: 0.9, maxTokens: 80, onText });
    const line = scrubNumbers(t.replace(/^["“]|["”]$/g, "").trim());
    return line.length > 3 ? line : null;
  } catch {
    return null;
  }
}

/** The agent's grade and reply to the coach's pitch, or null to let the rules grade it. */
export async function agentPitchReply(c: AgentContext, pitch: string): Promise<{ grade: PitchGrade; reply: string | null } | null> {
  if (!writerOn()) return null;
  try {
    const r = readPitch(await write(pitchPrompt(c, pitch), { schema: PITCH_SCHEMA, temperature: 0.4, maxTokens: 140 }));
    return r ? { grade: r.grade, reply: r.reply ? scrubNumbers(r.reply) : null } : null;
  } catch {
    return null;
  }
}
