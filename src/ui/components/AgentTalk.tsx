// Agent talks (specs/15-ai-writer.md section 6): the player's agent sits in on contract talks. With the
// AI writer on he speaks in his own style about where the offer stands, and answers the pitch you type.
// One pitch per player a year; on your team a good one lifts his mood, a rude one sours it.
import { useEffect, useRef, useState } from "react";
import { agentFor } from "../../core/press/agents";
import type { PitchGrade } from "../../core/press/types";
import { AGENT_PITCH } from "../../config/config";
import type { AgentInfo } from "../../worker/views/agentInfo";
import type { TalkQuote } from "../../worker/views/quotes";
import { agentLine, agentPitchReply } from "../ai/tasks";
import { useWriter } from "../ai/writer";
import type { AgentContext } from "../ai/prompts";
import { run } from "../actions";
import { act } from "../client";

const SITUATION: Record<TalkQuote["situation"], string> = {
  open: "No offer on the table yet",
  insult: "The offer is far below what my client asks",
  low: "The offer is below his ask",
  close: "The offer is close to his ask",
  fair: "The offer clears his bar, but other teams can still top it",
  accept: "The offer meets his ask",
  walk: "Talks have broken down",
  youWalk: "The coach walked away",
};
const BUILT_IN: Record<TalkQuote["situation"], string> = {
  open: "We're here to listen. Make it worth his while.",
  insult: "Let's not waste each other's time.",
  low: "You're moving the right way. Keep going.",
  close: "We're close. One more push.",
  fair: "That's a real offer. We'll see if anyone tops it.",
  accept: "That works. Let's get it signed.",
  walk: "We'll take our business elsewhere.",
  youWalk: "Our phone stays on.",
};
const GRADE: Record<PitchGrade, { label: string; color: string }> = {
  GREAT: { label: "Great pitch", color: "var(--good)" }, GOOD: { label: "Good pitch", color: "var(--info)" },
  FLAT: { label: "Fell flat", color: "var(--text-mute)" }, BAD: { label: "Backfired", color: "var(--bad)" },
};

export interface AgentTalkProps {
  playerId: string;
  name: string;
  pos: string;
  ovr: number;
  age: number;
  info: AgentInfo;
  kind: "re-signing" | "free agency";
  quote: TalkQuote;
  /** On your team: the pitch moves his mood. */
  mine: boolean;
}

export function AgentTalk(p: AgentTalkProps) {
  const agent = agentFor(p.playerId);
  const w = useWriter();
  const on = w.installed !== null && w.supported !== false;
  const [line, setLine] = useState<string>(BUILT_IN[p.quote.situation]);
  const [writing, setWriting] = useState(false);
  const [pitch, setPitch] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ grade: PitchGrade; reply: string; why: string; mood: number } | null>(null);
  const ctx = useRef<AgentContext | null>(null);
  ctx.current = { agent, player: p.name, pos: p.pos, ovr: p.ovr, age: p.age, trait: p.info.trait, team: p.info.team, kind: p.kind, situation: SITUATION[p.quote.situation], playerLine: p.quote.text };

  useEffect(() => {
    setLine(BUILT_IN[p.quote.situation]);
    if (!on) return;
    let stop = false;
    const id = setTimeout(() => {
      setWriting(true);
      void agentLine(ctx.current!, (t) => !stop && setLine(t)).then((t) => {
        if (stop) return;
        setWriting(false);
        setLine(t ?? BUILT_IN[p.quote.situation]);
      });
    }, 500);
    return () => {
      stop = true;
      clearTimeout(id);
    };
  }, [p.quote.situation, p.playerId, on]);

  const made = result ?? (p.info.pitch ? { grade: p.info.pitch.grade, reply: p.info.pitch.reply || agent.replies[p.info.pitch.grade], why: "", mood: 0 } : null);

  const send = async () => {
    const text = pitch.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const ai = await agentPitchReply(ctx.current!, text);
      const r = await run(() => act("agentPitch", p.playerId, text, ai?.grade ?? null, ai?.reply ?? null));
      if (r) setResult({ grade: r.grade, reply: (r.grade === ai?.grade ? ai?.reply : null) ?? agent.replies[r.grade], why: r.why, mood: r.mood });
    } finally {
      setSending(false);
    }
  };

  const initials = agent.name.split(" ").map((x) => x[0]).join("");
  return (
    <div className="agent-talk">
      <div className="agent-head">
        <span className="agent-avatar">{initials}</span>
        <div style={{ minWidth: 0 }}>
          <div className="who">{agent.name} <span className="dim">· {agent.agency}</span></div>
          <div className={`agent-line${writing ? " writing" : ""}`}>“{line}”</div>
        </div>
      </div>
      {made ? (
        <div className="agent-pitch-done">
          <span className="grade" style={{ color: GRADE[made.grade].color, borderColor: GRADE[made.grade].color }}>{GRADE[made.grade].label}</span>
          <span>“{made.reply}”</span>
          {result && (
            <div className="dim" style={{ fontSize: 13, marginTop: 4, flexBasis: "100%" }}>
              {result.why}{p.mine && result.mood ? ` His mood ${result.mood > 0 ? "+" : ""}${result.mood} for a few weeks.` : ""}
            </div>
          )}
        </div>
      ) : (
        <div className="agent-pitch">
          <input
            value={pitch}
            maxLength={AGENT_PITCH.maxLength}
            onChange={(e) => setPitch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void send()}
            placeholder={`Pitch ${agent.name.split(" ")[0]} on why ${p.name.split(" ")[0]} should sign…`}
            aria-label="Your pitch to his agent"
            disabled={sending}
          />
          <button className="btn" disabled={sending || !pitch.trim()} onClick={() => void send()}>{sending ? "Pitching…" : "Pitch"}</button>
          <div className="dim" style={{ fontSize: 12, flexBasis: "100%" }}>One pitch a year. Speak to what he cares about{p.mine ? "; it moves his mood" : ""}.</div>
        </div>
      )}
    </div>
  );
}
