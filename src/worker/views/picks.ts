// Draft results and pick detail (specs/11-ui.md section 3a link table): "2027 Rd 1 #19" opens that
// year's draft results scrolled to the pick; "2028 2nd" in a trade opens the pick's page: original
// owner, current owner, projected slot, and who was taken once it's used.
import { TEAMS, teamInfo } from "../../config/teams";
import { tradeContext } from "../../core/league/tradeSteps";
import { projectedOrder } from "../../core/trades/picks";
import { upcomingDraft } from "../../core/trades/context";
import type { ViewContext } from "./context";
import { ordinal } from "./format";
import { draftLink, playerLink, screenLink, seasonLink, teamLabel, teamLink, type Link } from "./links";
import { DRAFT_RECAP } from "../../config/config";
import { classGroupOf, CLASS_GROUPS } from "../../core/draft";
import { liveDraftRun } from "../../core/league/draftSteps";
import { devKey, type DevKey } from "./players";
import { shownOvr } from "../../core/ratings/ovr";

type TeamLink = Extract<Link, { kind: "team" }>;

export interface DraftResultRow {
  key: string;
  overall: number;
  round: number;
  /** His pick within the round (1 = first pick of the round). */
  inRound: number;
  /** The team that made the pick (its id filters the page by team). */
  team: TeamLink;
  player: Link;
  pos: string;
  /** Position group for the filter (OL, EDGE, LB, S...). */
  group: string;
  college: string;
  age: number;
  /** OVR on draft day (null for drafts made before it was kept). */
  draftOvr: number | null;
  /** OVR now, and the team he plays for now. Null while the draft is still going. */
  ovr: number | null;
  dev: DevKey;
  /** His big-board rank going in (null when not kept). */
  board: number | null;
  /** "Steal" (fell well past his board rank), "Reach" (taken well before it), or null. */
  value: "Steal" | "Reach" | null;
  now: Link | null;
  status: string;
  /** The pick came to this team in a trade. */
  traded: boolean;
  picked: boolean;
  mine: boolean;
}

export interface DraftTeamGrade {
  /** The team id, the value of the Team filter. */
  id: string;
  team: Link;
  picks: number;
  /** Average draft-day OVR of the class. */
  avgOvr: number;
  /** Total draft-day OVR above (or below) what those slots usually bring. */
  over: number;
  grade: string;
  best: Link | null;
  mine: boolean;
}

export interface DraftRecapView {
  season: Link | null;
  years: { value: number; label: string }[];
  /** True while this draft is still being made (the Draft Room is open). */
  live: boolean;
  rows: DraftResultRow[];
  /** Every team's class graded on draft-day OVR against its slots, best first (once the draft is done). */
  grades: DraftTeamGrade[];
  /** Filter choices. */
  rounds: number[];
  teams: { value: string; label: string }[];
  groups: string[];
  empty: string | null;
}

/** "Steal" or "Reach": how far from his board rank he went (config DRAFT_RECAP). */
export function valueTag(overall: number, board: number | null): DraftResultRow["value"] {
  if (board === null) return null;
  const gap = overall - board;
  const tol = Math.max(DRAFT_RECAP.valueMin, board * DRAFT_RECAP.valueShare);
  return gap >= tol ? "Steal" : -gap >= Math.max(DRAFT_RECAP.valueMin, overall * DRAFT_RECAP.valueShare) ? "Reach" : null;
}

/** A class's letter from its OVR over its slots per pick (config DRAFT_RECAP.grades). */
export function classGrade(overPerPick: number): string {
  return DRAFT_RECAP.grades.find((g) => overPerPick >= g.min)?.grade ?? "F";
}

/**
 * The draft recap (Ian, 2026-12-03: "a draft recap where you can see the overall of each pick in order
 * and sort by round and team and position"): every pick of a draft with his draft-day OVR and OVR now,
 * filterable by round, team and position. While the draft is on, the picks made so far (their OVR shows
 * the moment they're picked: spec 06 section 9).
 */
export function draftResultsView(ctx: ViewContext, params: { season?: number; pick?: number } = {}): DraftRecapView {
  const l = ctx.league;
  const uid = l.userTeamId;
  const run = liveDraftRun(l);
  const liveYear = run && l.liveDraft ? l.liveDraft.draftYear : null;
  const years = [...new Set([...(liveYear ? [liveYear] : []), ...l.players.flatMap((p) => (p.draft ? [p.draft.year] : []))])].sort((a, b) => b - a);
  const year = params.season !== undefined && years.includes(params.season) ? params.season : years[0] ?? null;
  const live = year !== null && year === liveYear;
  const last = l.lastDraft?.draftYear === year ? new Map(l.lastDraft.selections.map((s) => [s.playerId, s])) : null;
  const firstOfRound = new Map<number, number>();
  const note = (round: number, overall: number) => {
    const f = Math.min(firstOfRound.get(round) ?? overall, overall);
    firstOfRound.set(round, f);
  };
  let rows: DraftResultRow[];
  if (year === null) rows = [];
  else if (live) {
    const slots = run!.slots;
    for (const s of slots) note(s.round, s.overall);
    rows = run!.selections.map((sel) => {
      const p = sel.prospect.player;
      const slot = slots.find((x) => x.overall === sel.overall);
      const board = sel.prospect.boardRank;
      return {
        key: p.id, overall: sel.overall, round: sel.round, inRound: sel.overall - firstOfRound.get(sel.round)! + 1, team: teamLink(sel.teamId, "abbrev") as TeamLink,
        player: screenLink(`/draft?id=${encodeURIComponent(p.id)}`, `${p.firstName} ${p.lastName}`), pos: p.position, group: classGroupOf(p.position), college: p.college, age: p.age,
        draftOvr: shownOvr(p.ovr), ovr: null, dev: "UNKNOWN", board, value: valueTag(sel.overall, board), now: null, status: "",
        traded: !!slot && slot.originalTeamId !== sel.teamId, picked: sel.overall === params.pick, mine: sel.teamId === uid,
      };
    });
  } else {
    const drafted = l.players.filter((p) => p.draft?.year === year).sort((a, b) => a.draft!.pick - b.draft!.pick);
    for (const p of drafted) note(p.draft!.round, p.draft!.pick);
    const order = l.history.find((h) => h.season === year - 1)?.draftOrder;
    rows = drafted.map((p) => {
      const d = p.draft!;
      const sel = last?.get(p.id);
      const draftOvr = d.ovr ?? sel?.ovr;
      const board = d.board ?? sel?.boardRank ?? null;
      const inRound = d.pick - firstOfRound.get(d.round)! + 1;
      return {
        key: p.id, overall: d.pick, round: d.round, inRound, team: teamLink(d.teamId, "abbrev") as TeamLink, player: playerLink(p), pos: p.position,
        group: classGroupOf(p.position), college: p.college, age: p.age - (l.season - year),
        draftOvr: draftOvr === undefined ? null : shownOvr(draftOvr), ovr: shownOvr(p.ovr), dev: devKey(p), board, value: valueTag(d.pick, board),
        now: p.teamId ? teamLink(p.teamId, "abbrev") : null, status: p.retired ? "Retired" : p.teamId ? "" : "Free agent",
        // Comp picks sit after the round's 32; a regular pick was traded when its slot's original team isn't the drafter.
        traded: !!order && inRound <= order.length && order[inRound - 1] !== d.teamId,
        picked: d.pick === params.pick, mine: d.teamId === uid,
      };
    });
  }
  return {
    season: year === null ? null : seasonLink(year, `${year} draft`),
    years: years.map((y) => ({ value: y, label: String(y) })),
    live,
    rows,
    grades: live ? [] : teamGrades(rows, uid),
    rounds: [...new Set(rows.map((r) => r.round))].sort((a, b) => a - b),
    teams: [...new Set(rows.map((r) => r.team.id))].map((id) => ({ value: id, label: teamLabel(id) })).sort((a, b) => a.label.localeCompare(b.label)),
    groups: CLASS_GROUPS.filter((g) => rows.some((r) => r.group === g)),
    empty: year === null ? "No drafts yet. The first one is in the spring after the first season." : live && rows.length === 0 ? "The draft is about to start: picks show here as they're made." : null,
  };
}

/**
 * What a slot usually brings: the average draft-day OVR of the picks around it in this draft
 * (DRAFT_RECAP.window either side), so a class is graded against its own draft, not a fixed table.
 */
export function slotExpectation(rows: readonly { overall: number; draftOvr: number | null }[]): Map<number, number> {
  const known = rows.filter((r) => r.draftOvr !== null).sort((a, b) => a.overall - b.overall);
  const out = new Map<number, number>();
  known.forEach((r, i) => {
    const near = known.slice(Math.max(0, i - DRAFT_RECAP.window), i + DRAFT_RECAP.window + 1);
    out.set(r.overall, near.reduce((a, x) => a + x.draftOvr!, 0) / near.length);
  });
  return out;
}

function teamGrades(rows: readonly DraftResultRow[], uid: string | null): DraftTeamGrade[] {
  const expect = slotExpectation(rows);
  if (!expect.size) return [];
  const byTeam = new Map<string, DraftResultRow[]>();
  for (const r of rows) if (r.draftOvr !== null) byTeam.set(r.team.id, [...(byTeam.get(r.team.id) ?? []), r]);
  return [...byTeam.entries()].map(([teamId, picks]) => {
    const over = picks.reduce((a, r) => a + r.draftOvr! - expect.get(r.overall)!, 0);
    const best = [...picks].sort((a, b) => b.draftOvr! - expect.get(b.overall)! - (a.draftOvr! - expect.get(a.overall)!))[0]!;
    return {
      id: teamId, team: teamLink(teamId), picks: picks.length, avgOvr: Math.round((picks.reduce((a, r) => a + r.draftOvr!, 0) / picks.length) * 10) / 10,
      over: Math.round(over * 10) / 10, grade: classGrade(over / picks.length), best: best.player, mine: teamId === uid,
    };
  }).sort((a, b) => b.over / b.picks - a.over / a.picks);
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
    return { ...base, owner: teamLink(owned.ownerTeamId), slot, note: owned.ownerTeamId === original ? "Still with its original team." : `Traded: ${teamInfo(original)?.nickname ?? original} gave it up.` };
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
    note: p.draft!.teamId === original ? "Used by its original team." : `Traded before the draft, used by the ${teamInfo(p.draft!.teamId)?.nickname}.`,
  };
}
