// The Staff & Schemes screen (specs/14-coaching-staff-and-schemes.md section 7): head coach and
// coordinators, the staff budget, both schemes with what they do and how the roster fits, the
// coordinator market, and head coach offers for the user's coordinators.
import { raidRaise } from "../../core/league/staffSteps";
import { COORDINATOR_GRADE, DEFENSE_SCHEME_TABLE, OFFENSE_SCHEME_TABLE, SCHEME_CLASHES, STAFF_BUDGET, STAFF_TRAITS } from "../../config/config";
import { TIERS } from "../../core/coaching/styles";
import { budgetRoom, coordinatorPool, openSlots, staffPay, teamStaff } from "../../core/league/staffSteps";
import type { Coach, Player, Team } from "../../core/model/types";
import { headCoachCalls, sideTier } from "../../core/staff/effects";
import { FIT_NAMES, SCHEME_NAMES, fitsOf, playerFit, schemeOf, starterFits, teamFitPct, type SchemeId } from "../../core/staff/fit";
import { SIDE_OF_ROLE, type Coordinator, type FitLevel, type Side, type StaffRole, type StaffTrait } from "../../core/staff/types";
import { DEFENSE_SCHEMES, OFFENSE_SCHEMES, type DefenseScheme, type OffenseScheme } from "../../core/sim/types";
import { shownOvr } from "../../core/ratings/ovr";
import type { ViewContext } from "./context";
import { money } from "./format";
import { coachLink, playerLink, teamLink, type Link } from "./links";
import { archetypeName, archetypeWithPos } from "./players";

export const TRAIT_TEXT: Record<StaffTrait, { name: string; text: string }> = {
  QB_WHISPERER: { name: "QB Whisperer", text: `QBs +${STAFF_TRAITS.QB_WHISPERER.qbXp * 100}% weekly XP` },
  BALL_SECURITY: { name: "Ball Security", text: "Fewer fumbles (×0.85)" },
  PROTECTOR: { name: "Protector", text: "Fewer OL penalties (×0.85)" },
  RED_ZONE_WIZARD: { name: "Red Zone Wizard", text: "Starters +1 more in key spots" },
  BLITZ_HAPPY: { name: "Blitz Happy", text: "Blitzes 30% more often" },
  PASS_RUSH_COACH: { name: "Pass Rush Coach", text: "Pressure rate ×1.06" },
  SURE_TACKLING: { name: "Sure Tackling", text: "Fewer missed tackles (×0.9)" },
  BEND_DONT_BREAK: { name: "Bend Don't Break", text: "Fewer 20+ yard plays allowed (×0.9)" },
  TEACHER: { name: "Teacher", text: `His side's players ${STAFF_TRAITS.TEACHER.youngAge} and under +${STAFF_TRAITS.TEACHER.youngXp * 100}% XP` },
  PLAYERS_COACH: { name: "Player's Coach", text: "His side's players +1 mood" },
};

const TIER_LABEL = ["Bronze", "Silver", "Gold", "Diamond"];
const TIER_EFFECT = [
  "No boosts",
  "Starters +1 core ratings",
  "Starters +1 core and +1 other ratings, backups +1, +1 more in key spots",
  "Starters +2 core and +1 other ratings, backups +1, +1 more in key spots",
];
export const IDENTITY_TEXT = {
  CEO: { name: "CEO", text: "Hires both coordinators. +1.0 Team Chemistry." },
  OFFENSE: { name: "Offensive head coach", text: "Calls the offense himself at his own tier: no OC to pay." },
  DEFENSE: { name: "Defensive head coach", text: "Calls the defense himself at his own tier: no DC to pay." },
} as const;

export interface CoordCard {
  key: string;
  id: string;
  name: string;
  age: number;
  role: StaffRole;
  tier: string;
  tierIndex: number;
  tierEffect: string;
  scheme: string;
  /** His scheme is the team's: he plays at his full tier. */
  onScheme: boolean | null;
  traits: { name: string; text: string }[];
  salary: string;
  salaryDollars: number;
  years: number;
  seasons: number;
  progress: string;
  career: { key: string; season: number; team: Link; rank: number }[];
  hireBlock: string | null;
}

export interface SchemeCard {
  side: Side;
  value: string;
  name: string;
  lines: string[];
  fits: string[];
  clashes: string[];
  fitPct: number;
  installGames: number;
  years: number;
  starters: { key: string; player: Link; pos: string; ovr: number; archetype: string; fit: FitLevel; fitLabel: string }[];
  options: { value: string; label: string; lines: string[] }[];
  /** The play-caller's own scheme when it differs (Switch to his scheme). */
  callerScheme: { value: string; label: string } | null;
}

export interface StaffView {
  team: Link;
  isUser: boolean;
  phase: string;
  budget: { total: string; used: string; room: string; pct: number };
  headCoach: { link: Link; identity: keyof typeof IDENTITY_TEXT; identityName: string; identityText: string; tier: string; canChange: string | null };
  identities: { value: keyof typeof IDENTITY_TEXT; name: string; text: string }[];
  slots: { role: StaffRole; side: Side; title: string; calledByHc: boolean; tier: string; coord: CoordCard | null }[];
  schemes: SchemeCard[];
  market: { role: StaffRole; title: string; rows: CoordCard[] }[];
  poach: { coordinatorId: string; name: string; role: StaffRole; team: Link; raise: string; keepBlock: string | null; raid: boolean; gmName: string | null }[];
  teams: { value: string; label: string }[];
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Plain lines on how a scheme plays (section 7). */
export function schemeLines(scheme: SchemeId): string[] {
  if (scheme in OFFENSE_SCHEME_TABLE) {
    const t = OFFENSE_SCHEME_TABLE[scheme as OffenseScheme];
    const lines = [`Runs ${t.runPct}% of plays in a neutral spot`, `Passes ${t.depth[0]}% short, ${t.depth[1]}% medium, ${t.depth[2]}% deep`];
    if (t.qbRunShare >= 0.1) lines.push(`${pct(t.qbRunShare)} of runs are designed QB runs`);
    lines.push(t.outsideShare >= 0.55 ? "Runs outside a lot" : t.outsideShare <= 0.4 ? "Runs between the tackles" : "Runs inside and outside");
    return lines;
  }
  const t = DEFENSE_SCHEME_TABLE[scheme as DefenseScheme];
  const lines = [`Blitzes on ${pct(t.blitzRate)} of passes`, `${pct(t.manShare)} man coverage, ${pct(1 - t.manShare)} zone`];
  if (scheme === "TWO_GAP_34") lines.push("Plays a nose tackle in a 3-4 front");
  if (scheme === "NICKEL_BASE") lines.push("Plays nickel even against two tight ends");
  return lines;
}

function card(ctx: ViewContext, c: Coordinator, team: Team | undefined, hireBlock: string | null): CoordCard {
  const tierIndex = TIERS.indexOf(c.tier);
  return {
    key: c.id,
    id: c.id,
    name: c.name,
    age: c.age,
    role: c.role,
    tier: TIER_LABEL[tierIndex]!,
    tierIndex,
    tierEffect: TIER_EFFECT[tierIndex]!,
    scheme: SCHEME_NAMES[c.scheme],
    onScheme: team ? schemeOf(team, SIDE_OF_ROLE[c.role]) === c.scheme : null,
    traits: c.traits.map((t) => TRAIT_TEXT[t]),
    salary: money(c.salary),
    salaryDollars: c.salary,
    years: Math.max(0, c.contractEnd - ctx.league.season + 1),
    seasons: c.seasonsWithTeam,
    progress: tierIndex === 3 ? "Top tier" : `${c.progress} / ${COORDINATOR_GRADE.tierUp} toward ${TIER_LABEL[tierIndex + 1]}`,
    career: c.career.slice(-5).reverse().map((r) => ({ key: `${r.season}-${r.teamId}`, season: r.season, team: teamLink(r.teamId, "abbrev"), rank: r.unitRank })),
    hireBlock,
  };
}

function schemeCard(ctx: ViewContext, team: Team, side: Side, callerScheme: SchemeId | null): SchemeCard {
  const scheme = schemeOf(team, side);
  const list = side === "offense" ? OFFENSE_SCHEMES : DEFENSE_SCHEMES;
  const starters = starterFits(team, ctx.playersById, side)
    .sort((a, b) => FIT_ORDER[a.fit] - FIT_ORDER[b.fit] || b.player.ovr - a.player.ovr)
    .map(({ player, fit }) => ({ key: player.id, player: playerLink(player), pos: player.position, ovr: shownOvr(player.ovr), archetype: archetypeName(player.mainArchetype), fit, fitLabel: FIT_NAMES[fit] }));
  return {
    side,
    value: scheme,
    name: SCHEME_NAMES[scheme],
    lines: schemeLines(scheme),
    fits: fitsOf(scheme).map(archetypeWithPos),
    clashes: SCHEME_CLASHES[scheme].map(archetypeWithPos),
    fitPct: teamFitPct(team, ctx.playersById, side),
    installGames: team.schemeInstall?.[side] ?? 0,
    years: team.schemeYears?.[side] ?? 0,
    starters,
    options: list.map((s) => ({ value: s, label: SCHEME_NAMES[s], lines: [...schemeLines(s), `Wants: ${fitsOf(s).map(archetypeWithPos).join(", ")}`] })),
    callerScheme: callerScheme && callerScheme !== scheme ? { value: callerScheme, label: SCHEME_NAMES[callerScheme] } : null,
  };
}

const FIT_ORDER: Record<FitLevel, number> = { POOR: 0, NEUTRAL: 1, GOOD: 2, GREAT: 3 };

export function staffView(ctx: ViewContext, params: { team?: string } = {}): StaffView {
  const l = ctx.league;
  const tid = params.team ?? l.userTeamId ?? l.teams[0]!.id;
  const team = ctx.team(tid);
  const isUser = tid === l.userTeamId;
  const hc = ctx.coachOf(tid) as Coach | undefined;
  const staff = teamStaff(l, tid);
  const used = staffPay(l, tid);
  const identity = (hc?.identity ?? "CEO") as keyof typeof IDENTITY_TEXT;
  const slots = (["OC", "DC"] as StaffRole[]).map((role) => {
    const side = SIDE_OF_ROLE[role];
    const c = staff[role];
    return {
      role,
      side,
      title: role === "OC" ? "Offensive Coordinator" : "Defensive Coordinator",
      calledByHc: headCoachCalls(hc, side),
      tier: TIER_LABEL[sideTier(team, hc, staff, side)]!,
      coord: c ? card(ctx, c, team, null) : null,
    };
  });
  const open = isUser ? openSlots(l, team) : [];
  const room = budgetRoom(l, tid);
  const market = isUser
    ? (["OC", "DC"] as StaffRole[]).map((role) => ({
        role,
        title: role === "OC" ? "Offensive Coordinators" : "Defensive Coordinators",
        rows: coordinatorPool(l, role)
          .sort((a, b) => TIERS.indexOf(b.tier) - TIERS.indexOf(a.tier) || a.salary - b.salary)
          .map((c) => card(ctx, c, team,
            headCoachCalls(hc, SIDE_OF_ROLE[role]) ? `Your head coach calls the ${SIDE_OF_ROLE[role]}` : !open.includes(role) ? `Fire your ${role} first` : c.salary > room ? "Over your staff budget" : null)),
      }))
    : [];
  const callerScheme = (side: Side): SchemeId | null => {
    if (headCoachCalls(hc, side)) return null;
    return staff[side === "offense" ? "OC" : "DC"]?.scheme ?? null;
  };
  const poach = isUser
    ? (l.coaching.staff?.poach ?? []).filter((o) => o.answer === null).map((o) => {
        const c = staff.OC?.id === o.coordinatorId ? staff.OC : staff.DC;
        // Spec 16 section 6: a rival GM's raid pays his raise, with no once-only rule.
        const raise = c ? (o.raid ? raidRaise(c) : Math.round((c.salary * 0.3) / 50_000) * 50_000) : 0;
        const gm = o.raid ? l.gms?.gms.find((g) => g.teamId === o.teamId && !g.retired) : undefined;
        return {
          raid: !!o.raid,
          gmName: gm?.name ?? null,
          coordinatorId: o.coordinatorId,
          name: c?.name ?? "",
          role: c?.role ?? "OC",
          team: teamLink(o.teamId),
          raise: money(raise),
          keepBlock: c?.keptOnce && !o.raid ? "You already kept him once" : raise > room ? "His raise would go over your budget" : null,
        };
      })
    : [];
  return {
    team: teamLink(tid),
    isUser,
    phase: l.phase,
    budget: { total: money(STAFF_BUDGET), used: money(used), room: money(room), pct: Math.min(100, Math.round((100 * used) / STAFF_BUDGET)) },
    headCoach: {
      link: hc ? coachLink(hc) : { kind: "team", id: tid, label: "No head coach" },
      identity,
      identityName: IDENTITY_TEXT[identity].name,
      identityText: IDENTITY_TEXT[identity].text,
      tier: hc ? TIER_LABEL[TIERS.indexOf(hc.styleTier)]! : "",
      canChange: !isUser ? "Not your team" : l.phase !== "PRE_OFFSEASON" ? "You can change this in the Pre-Offseason" : hc?.identitySeason === l.season ? "Already changed this offseason" : null,
    },
    identities: (["CEO", "OFFENSE", "DEFENSE"] as const).map((v) => ({ value: v, name: IDENTITY_TEXT[v].name, text: IDENTITY_TEXT[v].text })),
    slots,
    schemes: (["offense", "defense"] as Side[]).map((side) => schemeCard(ctx, team, side, callerScheme(side))),
    market,
    poach,
    teams: l.teams.map((t) => ({ value: t.id, label: `${t.city} ${t.nickname}` })).sort((a, b) => a.label.localeCompare(b.label)),
  };
}

export type { Player };

/** His fit with the user's schemes (spec 14 section 7: the fit badges), or null with no user team. */
export function userFit(ctx: ViewContext, p: Pick<Player, "position" | "archetypeOvrs" | "mainArchetype">): FitLevel | null {
  const uid = ctx.league.userTeamId;
  if (!uid || !ctx.league.coaching.staff) return null;
  return playerFit(ctx.team(uid), p);
}
