// The game breakdown's view (playtest 3; spec 11 section 5.7b): shown on the box score and in the sim
// screen's week summary. Seen from the user's team when it played, otherwise from the winner.
import type { Game } from "../../core/league/types";
import { breakdownGame } from "../../core/sim/breakdown";
import type { ViewContext } from "./context";
import { playerLink, shortName, teamLink, type Link } from "./links";

export interface BreakdownView {
  /** The team the summary speaks for. */
  focus: Link;
  focusAbbrev: string;
  otherAbbrev: string;
  /** "Why you won", "Why you lost", "Why the Bears won", "How it ended level". */
  title: string;
  reasons: { key: string; team: string; good: boolean; text: string }[];
  units: { label: string; focus: { grade: string; line: string }; other: { grade: string; line: string } }[];
  stars: { key: string; link: Link; team: string; line: string }[];
  struggles: { key: string; link: Link; team: string; line: string }[];
}

export function breakdownView(ctx: ViewContext, g: Game): BreakdownView | null {
  const r = g.result;
  const d = r?.details;
  if (!r || !d) return null;
  const uid = ctx.league.userTeamId;
  const userPlayed = uid === g.homeId || uid === g.awayId;
  const winnerId = r.homeScore >= r.awayScore ? g.homeId : g.awayId;
  const focusId = userPlayed ? uid! : winnerId;
  const otherId = focusId === g.homeId ? g.awayId : g.homeId;
  const b = breakdownGame(d, g.homeId, g.awayId, (id) => ctx.player(id)?.teamId ?? undefined);
  const ft = ctx.team(focusId);
  const ot = ctx.team(otherId);
  const fs = focusId === g.homeId ? r.homeScore : r.awayScore;
  const os = focusId === g.homeId ? r.awayScore : r.homeScore;
  const title = fs === os ? "How it ended level" : userPlayed ? (fs > os ? "Why you won" : "Why you lost") : `Why the ${ft.nickname} won`;
  const name = (tid: string) => (userPlayed && tid === uid ? "You" : `The ${ctx.team(tid).nickname}`);
  const reasons = b.factors.slice(0, 4).map((f) => ({ key: f.key, team: ctx.team(f.teamId).abbrev, good: f.teamId === focusId, text: `${name(f.teamId)} ${f.text}.` }));
  if (!reasons.length) reasons.push({ key: "EVEN", team: ft.abbrev, good: fs >= os, text: "Neither side won a clear edge; it came down to a few plays." });
  const units = b.units[focusId]!.map((u, i) => ({ label: u.label, focus: { grade: u.grade, line: u.line }, other: { grade: b.units[otherId]![i]!.grade, line: b.units[otherId]![i]!.line } }));
  const who = (list: typeof b.stars) =>
    list.flatMap((s) => {
      const p = ctx.player(s.playerId);
      return p ? [{ key: s.playerId, link: playerLink(p, `${p.position} ${shortName(p)}`), team: ctx.team(s.teamId).abbrev, line: s.line }] : [];
    });
  return {
    focus: teamLink(focusId), focusAbbrev: ft.abbrev, otherAbbrev: ot.abbrev, title, reasons, units,
    stars: who(b.stars.slice(0, 4)),
    struggles: who(b.struggles.filter((s) => s.teamId === focusId).slice(0, 3)),
  };
}
