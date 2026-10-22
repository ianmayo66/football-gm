// The top bar on every screen (specs/11-ui.md section 3; mockup Home.dc.html; QUESTIONS spec 11 item 24).
import { ADVANCE_LABELS, GAME_NAME, TRADE_DEADLINE_AFTER_WEEK } from "../../config/config";
import { TEAMS } from "../../config/teams";
import { hasWeekToPlay, PHASES } from "../../core/league/league";
import type { ViewContext } from "./context";
import { money, ordinal, phaseLabel, record, STYLE_NAMES, title } from "./format";
import { seasonLink, teamLink, type Link } from "./links";

export type AdvanceTarget = "game" | "week" | "deadline" | "regularSeasonEnd" | "phase";

export interface ShellView {
  gameName: string;
  team: { link: Link; colors: [string, string]; line: string } | null;
  season: Link;
  when: string;
  capSpace: string | null;
  coach: string | null;
  advance: { label: string; options: { target: AdvanceTarget; label: string }[] };
}

export function shellView(ctx: ViewContext): ShellView {
  const l = ctx.league;
  const uid = l.userTeamId;
  let team: ShellView["team"] = null;
  if (uid) {
    const info = TEAMS.find((t) => t.id === uid)!;
    const st = ctx.standings.get(uid)!;
    team = {
      link: teamLink(uid),
      colors: [...ctx.team(uid).colors] as [string, string],
      line: `${record(st.overall)} · ${ordinal(ctx.divisionPlace(uid))} ${info.conference} ${title(info.division)}`,
    };
  }
  const coach = uid ? ctx.coachOf(uid) : undefined;
  return {
    gameName: GAME_NAME,
    team,
    season: seasonLink(l.season),
    when: l.phase === "REGULAR_SEASON" ? (l.week === 0 ? "Week 1 next" : `Week ${l.week}`) : phaseLabel(l.phase),
    capSpace: uid ? money(ctx.capRoom(uid)) : null,
    coach: coach ? `Coach Lv ${coach.level} · ${STYLE_NAMES[coach.style]} ${title(coach.styleTier)}` : null,
    advance: advanceMenu(ctx),
  };
}

/** Section 3: the label follows the calendar; the menu lists only the targets that make sense now. */
export function advanceMenu(ctx: ViewContext): ShellView["advance"] {
  const l = ctx.league;
  const labels = ADVANCE_LABELS[l.phase];
  const weeks = hasWeekToPlay(l);
  const options: ShellView["advance"]["options"] = [];
  if (l.phase === "REGULAR_SEASON" && weeks) {
    options.push({ target: "game", label: "Next game" }, { target: "week", label: "Next week" });
    if (l.week < TRADE_DEADLINE_AFTER_WEEK) options.push({ target: "deadline", label: "To the trade deadline" });
    options.push({ target: "regularSeasonEnd", label: "To end of regular season" });
  } else if (l.phase === "PLAYOFFS" && weeks) {
    options.push({ target: "week", label: "Next round" });
  }
  options.push({ target: "phase", label: `To next phase (${phaseLabel(nextPhase(l.phase))})` });
  return { label: weeks && labels.inWeeks ? labels.inWeeks : labels.done, options };
}

function nextPhase(phase: (typeof PHASES)[number]): string {
  return PHASES[(PHASES.indexOf(phase) + 1) % PHASES.length]!;
}
