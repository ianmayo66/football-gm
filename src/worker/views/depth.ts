// Depth chart view and edit (specs/11-ui.md sections 5.5 and 5.6; mockup DepthChart.dc.html).
import { NOSE_TACKLE_SCHEMES } from "../../config/config";
import { playerFit, SCHEME_NAMES } from "../../core/staff/fit";
import type { FitLevel } from "../../core/staff/types";
import type { Player } from "../../core/model/types";
import { ovrAtPosition } from "../../core/ratings/ovr";
import { DEPTH_TAB_IDS, DEPTH_TABS, tabEligible, tabOrder, teamDepthChart, type DepthTab } from "../../core/sim/depthChart";
import { ROLE_POSITION, type Role } from "../../core/sim/types";
import type { ViewContext } from "./context";
import { playerLink, shortName, teamLink, type Link } from "./links";
import { archetypeName, injuryText, miniCard, type MiniCard } from "./players";
import { shownOvr } from "../../core/ratings/ovr";

export const ROLE_LABELS: Record<Role, string> = {
  QB: "QB", HB1: "HB1", HB_3RD: "HB 3rd", HB_GL: "Goal-line HB", FB: "FB", WR1: "WR1", WR2: "WR2", SLOT: "Slot", WR4: "WR4", TE1: "TE1", TE2: "TE2",
  LT: "LT", LG: "LG", C: "C", RG: "RG", RT: "RT", LE: "LE", RE: "RE", DT1: "DT1", DT2: "DT2", MIKE: "Mike", WILL: "Will", SAM: "Sam",
  CB1: "CB1", CB2: "CB2", NCB: "Slot CB", DIME: "CB3", FS: "FS", SS: "SS", K: "K", P: "P", KR: "KR", PR: "PR",
};

export type DepthUnit = "offense" | "defense" | "special";

export interface DepthCard {
  key: string;
  role: string;
  card: MiniCard | null;
  /** Green: a Great scheme fit. Red: the healthy starter standing in for an injured one. */
  border: "fit" | "injured" | null;
  /** His fit with this team's scheme (spec 14 section 1). */
  fit: FitLevel;
  note: string | null;
  /** Off the line: half a card lower (the outside WRs and the Slot in the offense layout). */
  offset: boolean;
  /** Effects item 2 (Ian 2026-12-14): the 2nd and 3rd string behind him, for the fan-out. */
  backups: { key: string; link: Link; name: string; ovr: number; injured: boolean }[];
}

export interface DepthView {
  team: Link;
  isUser: boolean;
  unit: DepthUnit;
  heading: string;
  rows: DepthCard[][];
  fitLabel: string;
  unitOvr: { label: string; value: number };
  teamOvr: number;
  teams: { value: string; label: string }[];
}

/** Section 5.5 layouts: offense in 11 personnel; defense in the base front; special teams. */
function layout(unit: DepthUnit, nose: boolean): Role[][] {
  // Ian's M11 step 3 review: the 5 OL and TE1 on the line; WR1 and WR2 outside and the Slot between
  // the left tackle and WR1, half a card lower.
  if (unit === "offense") return [["WR1", "SLOT", "LT", "LG", "C", "RG", "RT", "TE1", "WR2"], ["QB"], ["HB1", "HB_3RD"]];
  // Playtest 4: the secondary on top and the line at the bottom, with the slot corner and CB3 shown.
  if (unit === "defense") return [["CB1", "FS", "SS", "CB2"], ["NCB", "SAM", "MIKE", "WILL", "DIME"], nose ? ["LE", "DT2", "DT1", "RE"] : ["LE", "DT1", "DT2", "RE"]];
  return [["K", "P"], ["KR", "PR"]];
}

export function depthView(ctx: ViewContext, params: { team?: string; unit?: DepthUnit } = {}): DepthView {
  const l = ctx.league;
  const tid = params.team ?? l.userTeamId ?? l.teams[0]!.id;
  const unit = params.unit ?? "offense";
  const team = ctx.team(tid);
  const roster = ctx.roster(tid).filter((p) => !p.practiceSquad);
  const chart = team.depthChart;
  // The chart as it would be with everyone healthy: who the injured starters are.
  const healthy = teamDepthChart(team, roster.map((p) => ({ ...p, injury: null })));
  const nose = NOSE_TACKLE_SCHEMES.includes(team.defenseScheme);
  const fitOf = (p: Player): FitLevel => (unit === "special" ? "NEUTRAL" : playerFit(team, p));
  const rows = layout(unit, nose);
  // Starters elsewhere in this layout aren't anyone's backup here (WR2's starter isn't WR1's 2nd string).
  const starting = new Set(rows.flat().map((r) => chart[r]?.[0]).filter((id): id is string => !!id));
  const ovrFor = (p: Player, role: Role) => (role === "KR" || role === "PR" ? p.ratings.RET : p.position === ROLE_POSITION[role] ? p.ovr : ovrAtPosition(p, ROLE_POSITION[role]));
  const backups = (role: Role): DepthCard["backups"] =>
    (chart[role] ?? []).slice(1).filter((id) => !starting.has(id)).map((id) => ctx.player(id)).filter((b): b is Player => !!b).slice(0, 2).map((b) => {
      const o = ovrFor(b, role);
      return { key: b.id, link: playerLink(b), name: shortName(b), ovr: role === "KR" || role === "PR" ? o : shownOvr(o), injured: !!b.injury };
    });
  const card = (role: Role): DepthCard => {
    const p = chart[role]?.[0] ? ctx.player(chart[role]![0]!) : undefined;
    const usual = healthy[role]?.[0] ? ctx.player(healthy[role]![0]!) : undefined;
    const replaced = !!usual && usual.injury && usual.id !== p?.id ? usual : null;
    const label = role === "DT1" && nose ? "NT" : ROLE_LABELS[role];
    const offset = role === "WR1" || role === "WR2" || role === "SLOT";
    if (!p) return { key: role, role: label, card: null, border: null, fit: "NEUTRAL", note: "Empty", offset, backups: [] };
    const ovr = role === "KR" || role === "PR" ? p.ratings.RET : p.position === ROLE_POSITION[role] ? p.ovr : ovrAtPosition(p, ROLE_POSITION[role]);
    return {
      key: role, role: label, card: { ...miniCard(ctx, p, role === "KR" || role === "PR" ? ovr : shownOvr(ovr)), sub: role === "KR" || role === "PR" ? `RET ${p.ratings.RET} · SPD ${p.ratings.SPD}` : archetypeName(p.mainArchetype) },
      border: replaced ? "injured" : fitOf(p) === "GREAT" ? "fit" : null,
      fit: fitOf(p),
      note: replaced ? `For ${shortName(replaced)} (inj)` : null,
      offset,
      backups: backups(role),
    };
  };
  const ovr = ctx.teamOvr(tid);
  const scheme = unit === "offense" ? SCHEME_NAMES[team.offenseScheme] : SCHEME_NAMES[team.defenseScheme];
  const fitBonus = unit === "special" ? "" : `Great fit for the ${scheme} (+2 on game day)`;
  return {
    team: teamLink(tid),
    isUser: tid === l.userTeamId,
    unit,
    heading: unit === "offense" ? "Offense · 11 personnel" : unit === "defense" ? `Defense · base ${nose ? "3-4" : "4-3"}` : "Special teams",
    rows: rows.map((r) => r.map(card)),
    fitLabel: fitBonus,
    unitOvr: unit === "offense" ? { label: "Offense OVR", value: shownOvr(ovr.offense) } : unit === "defense" ? { label: "Defense OVR", value: shownOvr(ovr.defense) } : { label: "Special teams OVR", value: shownOvr(ovr.specialTeams) },
    teamOvr: shownOvr(ovr.team),
    teams: l.teams.map((t) => ({ value: t.id, label: `${t.city} ${t.nickname}` })).sort((a, b) => a.label.localeCompare(b.label)),
  };
}

// --- Edit (section 5.6) -----------------------------------------------------------------------------

export interface DepthEditRow {
  key: string;
  link: Link;
  pos: string;
  /** OVR at the slot he holds (backups: at the tab's first slot); RET for returners. */
  ovr: number;
  arch: string;
  injury: string | null;
  slot: string | null;
}

export interface DepthEditView {
  tab: DepthTab;
  tabs: { value: DepthTab; label: string }[];
  starters: number;
  rows: DepthEditRow[];
  ai: boolean;
  ovrLabel: string;
}

/** The user's order for a tab: his saved order (minus players who left, plus new ones) or the chart's. */
export function editOrder(ctx: ViewContext, tab: DepthTab): string[] {
  const team = ctx.team(ctx.league.userTeamId!);
  const roster = ctx.roster(team.id).filter((p) => !p.practiceSquad);
  const eligible = new Set(tabEligible(roster, tab).map((p) => p.id));
  const fromChart = tabOrder(team.depthChart, tab).filter((id) => eligible.has(id));
  const saved = team.depthAi ? null : team.depthOrders?.[tab];
  const base = saved ? saved.filter((id) => eligible.has(id)) : fromChart;
  const rest = [...fromChart, ...[...eligible].filter((id) => !fromChart.includes(id))].filter((id) => !base.includes(id));
  return [...base, ...rest];
}

/** The slot a tab's top player fills, or where he starts instead when another tab has him first. */
function slotLabel(ctx: ViewContext, role: Role, id: string): string {
  const chart = ctx.team(ctx.league.userTeamId!).depthChart;
  if (chart[role]?.[0] === id || !chart[role]?.[0]) return ROLE_LABELS[role];
  const at = (Object.keys(chart) as Role[]).find((r) => r !== "KR" && r !== "PR" && chart[r]?.[0] === id);
  return at ? `${ROLE_LABELS[role]} (starts at ${ROLE_LABELS[at]})` : ROLE_LABELS[role];
}

export function depthEditView(ctx: ViewContext, params: { tab?: DepthTab } = {}): DepthEditView {
  const l = ctx.league;
  if (!l.userTeamId) throw new Error("No user team");
  // An old bookmark to a group tab (OL, DL, LB, S) opens that group's first position.
  const legacy: Record<string, DepthTab> = { OL: "LT", DL: "LE", LB: "MIKE", S: "FS" };
  const tab: DepthTab = params.tab && params.tab in DEPTH_TABS ? params.tab : (legacy[params.tab ?? ""] ?? "QB");
  const roles = DEPTH_TABS[tab];
  const returner = tab === "KR" || tab === "PR";
  const order = editOrder(ctx, tab).map((id) => ctx.player(id)!);
  const ovrAt = (p: Player, i: number) => {
    if (returner) return p.ratings.RET;
    const own = roles.some((r) => ROLE_POSITION[r] === p.position);
    const pos = i < roles.length ? ROLE_POSITION[roles[i]!] : own ? p.position : ROLE_POSITION[roles[0]!];
    return shownOvr(p.position === pos ? p.ovr : ovrAtPosition(p, pos));
  };
  return {
    tab,
    tabs: DEPTH_TAB_IDS.map((t) => ({ value: t, label: t })),
    starters: roles.length,
    rows: order.map((p, i) => ({
      key: p.id,
      link: playerLink(p),
      pos: p.position,
      ovr: ovrAt(p, i),
      arch: archetypeName(p.mainArchetype),
      injury: injuryText(ctx, p, ", "),
      slot: i < roles.length ? slotLabel(ctx, roles[i]!, p.id) : null,
    })),
    ai: !!ctx.team(l.userTeamId).depthAi,
    ovrLabel: returner ? "RET" : "OVR at slot",
  };
}
