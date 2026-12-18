// The press room screen's data (specs/15-ai-writer.md section 2): the postgame press conference,
// what earlier answers are still doing to the locker room, and owner approval.
import { PRESS } from "../../config/config";
import { userCoach } from "../../core/league/coachSteps";
import { pressOpen } from "../../core/league/pressSteps";
import { liveEffects, pressWeekOf } from "../../core/press/effects";
import { TONE_LABEL, type PressConference, type PressTone } from "../../core/press/types";
import type { ViewContext } from "./context";
import { playerLink, type Link } from "./links";

export interface PressView {
  /** No game to talk about yet (preseason, offseason, or no user team). */
  closed: string | null;
  /** The game is played but the conference hasn't opened: the screen opens it. */
  needsStart: boolean;
  conference: PressConference | null;
  team: { name: string; city: string; colors: [string, string]; abbrev: string } | null;
  coach: string;
  owner: { approval: number; movedThisSeason: number; cap: number } | null;
  /** Press mood effects still running, newest first. */
  running: { who: Link | null; points: number; reason: string; weeksLeft: number }[];
  /** Earlier answers this season, newest first. */
  recent: { label: string; question: string; answer: string; tone: string; toneId: PressTone; headline: string }[];
}

export function pressView(ctx: ViewContext): PressView {
  const l = ctx.league;
  const uid = l.userTeamId;
  const t = uid ? ctx.team(uid) : null;
  const coach = userCoach(l);
  const base = {
    team: t ? { name: t.nickname, city: t.city, colors: t.colors, abbrev: t.abbrev } : null,
    coach: coach?.name ?? "Coach",
    owner: coach ? { approval: coach.patience, movedThisSeason: l.press?.owner.season === l.season ? l.press.owner.total : 0, cap: PRESS.ownerSeasonMax } : null,
  };
  const week = pressWeekOf(l.games, l.season);
  const running = liveEffects(l.press?.effects ?? [], l.season, week).slice().reverse().map((e) => {
    const p = e.playerId ? ctx.player(e.playerId) : null;
    return { who: p ? playerLink(p) : null, points: e.points, reason: e.reason, weeksLeft: e.untilWeek - week };
  });
  const recent = (l.press?.log ?? []).filter((x) => x.season === l.season).slice().reverse().slice(0, 12)
    .map((x) => ({ label: x.label, question: x.question, answer: x.answer, tone: TONE_LABEL[x.tone], toneId: x.tone, headline: x.headline }));
  const open = uid ? pressOpen(l) : null;
  if (!open) return { ...base, closed: uid ? "The press room opens after your first game of the season." : "Pick a team to face the press.", needsStart: false, conference: null, running, recent };
  return { ...base, closed: null, needsStart: !open.conference, conference: open.conference, running, recent };
}
