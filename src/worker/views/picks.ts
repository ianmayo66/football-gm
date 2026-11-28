// Draft results and pick detail (specs/11-ui.md section 3a link table): "2027 Rd 1 #19" opens that
// year's draft results scrolled to the pick; "2028 2nd" in a trade opens the pick's page: original
// owner, current owner, projected slot, and who was taken once it's used.
import { TEAMS } from "../../config/teams";
import { tradeContext } from "../../core/league/tradeSteps";
import { projectedOrder } from "../../core/trades/picks";
import { upcomingDraft } from "../../core/trades/context";
import type { ViewContext } from "./context";
import { ordinal } from "./format";
import { draftLink, playerLink, seasonLink, teamLink, type Link } from "./links";
import { devKey, type DevKey } from "./players";
import { shownOvr } from "../../core/ratings/ovr";

export interface DraftResultRow {
  key: string;
  overall: number;
  round: number;
  team: Link;
  player: Link;
  pos: string;
  /** OVR now, and the team he plays for now. */
  ovr: number;
  dev: DevKey;
  now: Link | null;
  status: string;
  picked: boolean;
  mine: boolean;
}

export function draftResultsView(ctx: ViewContext, params: { season?: number; pick?: number } = {}) {
  const l = ctx.league;
  const years = [...new Set(l.players.flatMap((p) => (p.draft ? [p.draft.year] : [])))].sort((a, b) => b - a);
  const year = params.season !== undefined && years.includes(params.season) ? params.season : years[0] ?? null;
  const uid = l.userTeamId;
  const rows: DraftResultRow[] = year === null ? [] : l.players
    .filter((p) => p.draft?.year === year)
    .sort((a, b) => a.draft!.pick - b.draft!.pick)
    .map((p) => ({
      key: p.id, overall: p.draft!.pick, round: p.draft!.round, team: teamLink(p.draft!.teamId, "abbrev"), player: playerLink(p), pos: p.position,
      ovr: shownOvr(p.ovr), dev: devKey(p), now: p.teamId ? teamLink(p.teamId, "abbrev") : null, status: p.retired ? "Retired" : p.teamId ? "" : "Free agent",
      picked: p.draft!.pick === params.pick, mine: p.draft!.teamId === uid,
    }));
  return {
    season: year === null ? null : seasonLink(year, `${year} draft`),
    years: years.map((y) => ({ value: y, label: String(y) })),
    rows,
    empty: year === null ? "No drafts yet. The first one is in the spring after the first season." : null,
  };
}

export function pickView(ctx: ViewContext, params: { season: number; round: number; original: string }) {
  const l = ctx.league;
  const { season, round, original } = params;
  const label = `${season} ${ordinal(round)}-round pick`;
  const owned = l.teams.flatMap((t) => t.draftPicks).find((d) => d.season === season && d.round === round && d.originalTeamId === original && !d.comp);
  const base = {
    title: label, original: TEAMS.some((t) => t.id === original) ? teamLink(original) : null, owner: null as Link | null,
    slot: null as string | null, taken: null as { player: Link; pick: Link; pos: string; ovr: number; now: Link | null } | null, note: null as string | null,
    draft: seasonLink(season, `${season} draft`),
  };
  if (owned) {
    const tc = tradeContext(l);
    const upcoming = upcomingDraft(tc);
    let slot: string;
    if (season === upcoming) {
      const order = projectedOrder(tc);
      const at = order.indexOf(original) + 1;
      slot = l.draftOrder ? `#${at} in the round (#${(round - 1) * 32 + at} overall, set)` : `Projected #${at} in the round (about #${(round - 1) * 32 + at} overall)`;
    } else slot = `${season - upcoming} draft${season - upcoming === 1 ? "" : "s"} away: too early to project`;
    return { ...base, owner: teamLink(owned.ownerTeamId), slot, note: owned.ownerTeamId === original ? "Still with its original team." : `Traded: ${TEAMS.find((t) => t.id === original)?.nickname ?? original} gave it up.` };
  }
  // Used: the draft order puts the original team's pick at its place in the round's first 32 picks.
  const order = l.history.find((h) => h.season === season - 1)?.draftOrder;
  const at = order ? order.indexOf(original) : -1;
  const inRound = l.players.filter((p) => p.draft?.year === season && p.draft.round === round).sort((a, b) => a.draft!.pick - b.draft!.pick);
  const p = at >= 0 ? inRound[at] : undefined;
  if (!p) return { ...base, note: "This pick isn't in the league's records." };
  return {
    ...base, owner: teamLink(p.draft!.teamId), slot: `#${at + 1} in the round (#${p.draft!.pick} overall)`,
    taken: { player: playerLink(p), pick: draftLink(p.draft!), pos: p.position, ovr: shownOvr(p.ovr), now: p.teamId ? teamLink(p.teamId) : null },
    note: p.draft!.teamId === original ? "Used by its original team." : `Traded before the draft, used by the ${TEAMS.find((t) => t.id === p.draft!.teamId)?.nickname}.`,
  };
}
