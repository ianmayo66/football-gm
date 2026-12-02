// The owner goal progress bar (New Ideas v1, Ian 2026-12-02): how far along this season's goal is,
// with checkpoints and an on-track call. Shown on Home and the Coach screen. Rules: core/owner goalProgress.
import { OWNER_GOALS } from "../../config/config";
import { goalProgress, type GoalStatus } from "../../core/owner";
import { starterIds } from "../../core/progression/weekly";
import type { ViewContext } from "./context";
import { clinchMarks } from "./season";

export interface GoalProgressView {
  goal: string;
  pct: number;
  status: GoalStatus;
  label: string;
  color: string;
  steps: { label: string; done: boolean }[];
}

const LABEL: Record<GoalStatus, string> = { ON_TRACK: "On track", BEHIND: "Behind pace", MET: "Goal met", MISSED: "Goal missed" };
const COLOR: Record<GoalStatus, string> = { ON_TRACK: "#3FB37F", BEHIND: "#E3A21A", MET: "#3FB37F", MISSED: "#E05A4F" };

export function goalProgressView(ctx: ViewContext, teamId: string): GoalProgressView | null {
  const l = ctx.league;
  const coach = ctx.coachOf(teamId);
  const goal = coach?.ownerGoal;
  if (!goal || goal.season !== l.season) return null;
  const st = ctx.standings.get(teamId);
  const rec = st?.overall ?? { w: 0, l: 0, t: 0 };
  const mine = (g: (typeof l.games)[number]) => g.homeId === teamId || g.awayId === teamId;
  const gamesLeft = l.games.filter((g) => g.kind === "REGULAR" && !g.result && mine(g)).length;
  const playoffGames = l.games.filter((g) => g.kind !== "REGULAR" && g.kind !== "PRESEASON" && g.result && mine(g));
  const won = (g: (typeof playoffGames)[number]) => (g.homeId === teamId ? g.result!.homeScore > g.result!.awayScore : g.result!.awayScore > g.result!.homeScore);
  const playoffWins = playoffGames.filter(won).length;
  const lostPlayoff = playoffGames.some((g) => !won(g));
  const mark = clinchMarks(ctx).get(teamId) ?? null;
  const inPlayoffs = playoffGames.length > 0 || mark === "x" || mark === "y" || mark === "z";
  const team = ctx.team(teamId);
  const starters = starterIds(team);
  const grown = Object.entries(goal.youngOvr).filter(([id, ovr]) => starters.has(id) && (ctx.player(id)?.ovr ?? 0) - ovr >= OWNER_GOALS.rebuildYoungGain).length;
  const p = goalProgress(goal, {
    wins: rec.w, losses: rec.l, ties: rec.t, gamesLeft, inPlayoffs,
    eliminated: mark === "e" || lostPlayoff,
    playoffWins,
    wonConference: playoffGames.some((g) => g.kind === "SUPER_BOWL"),
    final: !!goal.result || lostPlayoff || (gamesLeft === 0 && mark === "e"),
    grown,
  });
  return { goal: goal.text, pct: p.pct, status: p.status, label: LABEL[p.status], color: COLOR[p.status], steps: p.steps };
}
