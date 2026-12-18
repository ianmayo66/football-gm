// What the agent-talk box needs about a player (specs/15-ai-writer.md section 6).
import type { League } from "../../core/league/league";
import { pitchMade } from "../../core/league/pressSteps";
import type { Player, PlayerTrait } from "../../core/model/types";
import type { PitchGrade } from "../../core/press/types";

export interface AgentInfo {
  trait: PlayerTrait | null;
  /** The user's team nickname. */
  team: string;
  pitch: { grade: PitchGrade; text: string; reply: string } | null;
}

export function agentInfo(l: League, p: Player): AgentInfo {
  const t = l.teams.find((x) => x.id === l.userTeamId);
  const made = pitchMade(l, p.id);
  return { trait: p.trait, team: t?.nickname ?? "", pitch: made ? { grade: made.grade, text: made.text, reply: made.reply } : null };
}
