// League steps and worker commands for the coaching staff and schemes (specs/14-coaching-staff-and-schemes.md).
// The rules live in core/staff; this file reads the league, stores the results and writes the news.
import {
  COORDINATOR_DEAL, COORDINATOR_GRADE, COORDINATOR_POACH, COORDINATOR_POOL, GM_RAID, PATIENCE, SCHEME_FAMILIARITY, SCHEME_INSTALL_GAMES, STAFF_BUDGET,
} from "../../config/config";
import { newCoach } from "../coaching/coaches";
import { addCoachXp } from "../coaching/tree";
import { TIERS } from "../coaching/styles";
import type { Coach, Team } from "../model/types";
import { rngFor, type Rng } from "../rng";
import { DEFENSE_SCHEMES, OFFENSE_SCHEMES, type DefenseScheme, type OffenseScheme } from "../sim/types";
import { applyGrade, coordinatorRetires, drawIdentity, drawTier, gradePoints, newCoordinator, tierPrice } from "../staff/coordinators";
import { computeStaffPerks, headCoachCalls, playCaller, staffOf, type TeamStaff } from "../staff/effects";
import { SCHEME_NAMES, schemeOf } from "../staff/fit";
import { ROLE_OF_SIDE, SIDE_OF_ROLE, type CoachIdentity, type Coordinator, type Side, type StaffRole, type StaffState } from "../staff/types";
import { refreshChemistry } from "./chemistry";
import { coachById, coachOf, hire, spendContext, userCoach } from "./coachSteps";
import { refreshDepthCharts } from "./games";
import type { League } from "./league";

const SIDES: readonly Side[] = ["offense", "defense"];
const ROLES: readonly StaffRole[] = ["OC", "DC"];
const teamName = (t: Team) => `${t.city} ${t.nickname}`;

export interface UserStaffOpts {
  identity?: CoachIdentity;
  offenseScheme?: OffenseScheme;
  defenseScheme?: DefenseScheme;
}

// --- State and lookups ---------------------------------------------------------------------------

export function staffState(league: League): StaffState {
  return (league.coaching.staff ??= { coordinators: [], firedPay: {}, poach: [], seq: 0 });
}

const nextId = (league: League) => `S${++staffState(league).seq}`;
export const coordinatorById = (league: League, id: string) => staffState(league).coordinators.find((c) => c.id === id);
export const teamStaff = (league: League, teamId: string): TeamStaff => staffOf(staffState(league).coordinators, teamId);

/** The pool: coordinators with no team who haven't retired or become head coaches. */
export function coordinatorPool(league: League, role?: StaffRole): Coordinator[] {
  return staffState(league).coordinators.filter((c) => !c.teamId && !c.retired && !c.promoted && (!role || c.role === role));
}

/** Give a coach an identity and preferred schemes if he has none (the user's: CEO and his team's schemes). */
export function ensureIdentity(league: League, coach: Coach): void {
  const team = coach.teamId ? league.teams.find((t) => t.id === coach.teamId) : undefined;
  const rng = rngFor(league.seed, "identity", coach.id);
  if (!coach.identity) coach.identity = coach.isUser ? "CEO" : drawIdentity(rng);
  if (!coach.schemes) {
    coach.schemes = team
      ? { offense: team.offenseScheme, defense: team.defenseScheme }
      : { offense: rng.pick(OFFENSE_SCHEMES), defense: rng.pick(DEFENSE_SCHEMES) };
  }
}

/** Re-derive every team's staff perks (after any staff, head coach or scheme change). */
export function refreshStaff(league: League): void {
  if (!league.coaching.staff) return;
  for (const team of league.teams) team.staffPerks = computeStaffPerks(team, coachOf(league, team), teamStaff(league, team.id));
}

// --- Money (section 5c) ---------------------------------------------------------------------------

/** This league year's staff pay for a team: current coordinators plus anyone fired this league year. */
export function staffPay(league: League, teamId: string): number {
  const current = Object.values(teamStaff(league, teamId)).reduce((a, c) => a + (c?.salary ?? 0), 0);
  const fired = staffState(league).firedPay[teamId];
  return current + (fired && fired.season === league.season ? fired.amount : 0);
}

export const budgetRoom = (league: League, teamId: string) => STAFF_BUDGET - staffPay(league, teamId);

// --- Making coordinators ---------------------------------------------------------------------------

function makeCoordinator(league: League, role: StaffRole, tier: Coordinator["tier"], rng: Rng, opts: { scheme?: OffenseScheme | DefenseScheme; years?: number; age?: number } = {}): Coordinator {
  const years = opts.years ?? rng.int(COORDINATOR_DEAL.aiYears[0], COORDINATOR_DEAL.aiYears[1]);
  const c = newCoordinator({ id: nextId(league), role, tier, season: league.season, years, ...(opts.scheme ? { scheme: opts.scheme } : {}), ...(opts.age ? { age: opts.age } : {}) }, rng);
  staffState(league).coordinators.push(c);
  return c;
}

/** Keep at least 8 free OCs and 8 free DCs (section 5d). */
export function topUpCoordinatorPool(league: League): void {
  for (const role of ROLES) {
    let i = 0;
    while (coordinatorPool(league, role).length < COORDINATOR_POOL.minPerRole) {
      const rng = rngFor(league.seed, "coord-pool", league.season, role, staffState(league).seq, i++);
      makeCoordinator(league, role, drawTier(COORDINATOR_POOL.newTierOdds, rng), rng);
    }
  }
}

export function placeCoordinator(league: League, c: Coordinator, team: Team, years?: number): void {
  c.teamId = team.id;
  c.seasonsWithTeam = 0;
  if (years) c.contractEnd = league.season + years - 1;
}

export function release(league: League, c: Coordinator, payOut: boolean): void {
  if (payOut && c.teamId) {
    const fp = staffState(league).firedPay;
    const cur = fp[c.teamId];
    fp[c.teamId] = { season: league.season, amount: (cur && cur.season === league.season ? cur.amount : 0) + c.salary };
  }
  c.teamId = null;
  c.seasonsWithTeam = 0;
}

/** Slots this team needs filled: every side its head coach doesn't call. */
export function openSlots(league: League, team: Team): StaffRole[] {
  const hc = coachOf(league, team);
  const staff = teamStaff(league, team.id);
  return ROLES.filter((r) => !headCoachCalls(hc, SIDE_OF_ROLE[r]) && !staff[r]);
}

/**
 * An AI team fills each open slot with the best coordinator it can afford (section 5d): highest tier,
 * then one who runs the team's current scheme, then the younger. It then runs its play-callers' schemes.
 */
export function aiFillSlots(league: League, team: Team): void {
  if (team.id === league.userTeamId) return;
  for (const role of openSlots(league, team)) {
    const room = budgetRoom(league, team.id);
    const side = SIDE_OF_ROLE[role];
    let pool = coordinatorPool(league, role).filter((c) => c.salary <= room);
    if (!pool.length) {
      topUpCoordinatorPool(league);
      pool = coordinatorPool(league, role).filter((c) => c.salary <= room);
    }
    if (!pool.length) continue; // can't afford anyone: the slot plays like Bronze
    pool.sort((a, b) => TIERS.indexOf(b.tier) - TIERS.indexOf(a.tier) || Number(b.scheme === schemeOf(team, side)) - Number(a.scheme === schemeOf(team, side)) || a.age - b.age || (a.id < b.id ? -1 : 1));
    const rng = rngFor(league.seed, "coord-deal", team.id, league.season, pool[0]!.id);
    placeCoordinator(league, pool[0]!, team, rng.int(COORDINATOR_DEAL.aiYears[0], COORDINATOR_DEAL.aiYears[1]));
  }
  syncAiSchemes(league, team);
}

/** Set a team's scheme for one side; a change resets familiarity, and in season starts the install period (section 1). */
function setTeamScheme(league: League, team: Team, side: Side, scheme: OffenseScheme | DefenseScheme): boolean {
  if (schemeOf(team, side) === scheme) return false;
  if (side === "offense") team.offenseScheme = scheme as OffenseScheme;
  else team.defenseScheme = scheme as DefenseScheme;
  team.schemeYears = { ...(team.schemeYears ?? { offense: 2, defense: 2 }), [side]: 0 };
  if (league.phase === "REGULAR_SEASON" || league.phase === "PLAYOFFS" || league.phase === "SUPER_BOWL") {
    team.schemeInstall = { ...(team.schemeInstall ?? {}), [side]: SCHEME_INSTALL_GAMES };
  }
  return true;
}

/** AI teams run their play-callers' schemes (section 5d); the user's team never switches on its own. */
export function syncAiSchemes(league: League, team: Team): void {
  if (team.id === league.userTeamId) return;
  const hc = coachOf(league, team);
  if (hc) ensureIdentity(league, hc);
  const staff = teamStaff(league, team.id);
  let changed = false;
  for (const side of SIDES) {
    const caller = playCaller(hc, staff, side);
    if (!caller) continue;
    const want = caller.kind === "HC" ? caller.coach.schemes![side] : caller.coord.scheme;
    changed = setTeamScheme(league, team, side, want) || changed;
  }
  if (changed) refreshDepthCharts([team], league.players);
}

// --- A new league and older saves -------------------------------------------------------------------

/**
 * Staff for a new league (sections 2, 4, 5d): every head coach gets an identity and preferred schemes
 * (AI: its team's current schemes), every team a random 0-4 seasons of familiarity, AI teams
 * coordinators by the opening tier odds on their own schemes, the user's team Bronze coordinators on the
 * user's schemes; then the pool.
 */
export function setupStaff(league: League, user: UserStaffOpts = {}): void {
  staffState(league);
  const me = userCoach(league);
  const userTeam = league.teams.find((t) => t.id === league.userTeamId);
  if (userTeam) {
    // A scheme the user picks over the team's own is new to the players: no familiarity yet (section 3).
    const fresh = { offense: !!user.offenseScheme && user.offenseScheme !== userTeam.offenseScheme, defense: !!user.defenseScheme && user.defenseScheme !== userTeam.defenseScheme };
    if (user.offenseScheme) userTeam.offenseScheme = user.offenseScheme;
    if (user.defenseScheme) userTeam.defenseScheme = user.defenseScheme;
    if (fresh.offense || fresh.defense) {
      const rng = rngFor(league.seed, "staff", userTeam.id);
      userTeam.schemeYears ??= { offense: rng.int(0, SCHEME_FAMILIARITY.openingMax), defense: rng.int(0, SCHEME_FAMILIARITY.openingMax) };
      if (fresh.offense) userTeam.schemeYears.offense = 0;
      if (fresh.defense) userTeam.schemeYears.defense = 0;
    }
    refreshDepthCharts([userTeam], league.players);
  }
  if (me && user.identity) me.identity = user.identity;
  for (const team of league.teams) {
    const rng = rngFor(league.seed, "staff", team.id);
    team.schemeYears ??= { offense: rng.int(0, SCHEME_FAMILIARITY.openingMax), defense: rng.int(0, SCHEME_FAMILIARITY.openingMax) };
    const hc = coachOf(league, team);
    if (hc) {
      hc.schemes ??= { offense: team.offenseScheme, defense: team.defenseScheme };
      ensureIdentity(league, hc);
    }
    const isUser = team.id === league.userTeamId;
    for (const role of ROLES) {
      const side = SIDE_OF_ROLE[role];
      if (headCoachCalls(hc, side) || teamStaff(league, team.id)[role]) continue;
      const tier = isUser ? "BRONZE" : drawTier(COORDINATOR_POOL.openingTierOdds, rng);
      const c = makeCoordinator(league, role, tier, rng, { scheme: schemeOf(team, side), age: rng.int(35, 60), ...(isUser ? { years: COORDINATOR_DEAL.userYears } : {}) });
      placeCoordinator(league, c, team);
      c.seasonsWithTeam = isUser ? 0 : rng.int(0, 3);
    }
  }
  topUpCoordinatorPool(league);
  refreshStaff(league);
}

/** Older saves: build the staff on first use with the league's current schemes (QUESTIONS spec 14). */
export function ensureStaff(league: League): boolean {
  if (league.coaching.staff) return false;
  setupStaff(league);
  refreshChemistry(league);
  return true;
}

// --- In season (section 1) --------------------------------------------------------------------------

// --- Pre-Offseason (sections 5c, 5e, 5f) -------------------------------------------------------------

/** Unit ranks for the regular season just played: offense by points scored, defense by points allowed. */
export function unitRanks(league: League): { offense: Map<string, number>; defense: Map<string, number> } {
  const pf = new Map<string, number>();
  const pa = new Map<string, number>();
  for (const t of league.teams) { pf.set(t.id, 0); pa.set(t.id, 0); }
  for (const g of league.games) {
    if (g.kind !== "REGULAR" || !g.result) continue;
    pf.set(g.homeId, pf.get(g.homeId)! + g.result.homeScore);
    pf.set(g.awayId, pf.get(g.awayId)! + g.result.awayScore);
    pa.set(g.homeId, pa.get(g.homeId)! + g.result.awayScore);
    pa.set(g.awayId, pa.get(g.awayId)! + g.result.homeScore);
  }
  const rank = (m: Map<string, number>, desc: boolean) =>
    new Map([...m].sort((a, b) => (desc ? b[1] - a[1] : a[1] - b[1]) || (a[0] < b[0] ? -1 : 1)).map(([id], i) => [id, i + 1]));
  return { offense: rank(pf, true), defense: rank(pa, false) };
}

function news(league: League, text: string, links: { kind: "player" | "team" | "coach"; id: string; label: string }[]): void {
  league.coaching.news.push({ season: league.season, kind: "STAFF", text, links });
}

/**
 * The staff review, right after the owner review: grade every coordinator (career row, tier-ups),
 * age and retire them, end deals (AI teams keep a unit ranked 20th or better; the user's re-sign),
 * pick coordinators for head coach openings (the user's get Keep / Let go), fill AI slots, top up the pool.
 */
export function staffReview(league: League): void {
  const st = staffState(league);
  const s = league.season;
  const ranks = unitRanks(league);
  const teams = new Map(league.teams.map((t) => [t.id, t]));
  st.poach = [];
  for (const c of st.coordinators) {
    if (c.retired || c.promoted) continue;
    if (c.teamId) {
      const side = SIDE_OF_ROLE[c.role];
      const rank = ranks[side].get(c.teamId) ?? 16;
      const playoffs = !!league.coaching.teamSeasons[c.teamId]?.playoffs;
      c.career.push({ teamId: c.teamId, season: s, role: c.role, unitRank: rank, tier: c.tier });
      if (applyGrade(c, gradePoints(rank, playoffs))) {
        const team = teams.get(c.teamId)!;
        news(league, `${c.role} ${c.name} of the ${teamName(team)} moved up to ${c.tier[0]}${c.tier.slice(1).toLowerCase()}`, [{ kind: "team", id: team.id, label: teamName(team) }]);
      }
      c.seasonsWithTeam++;
    }
    c.age++;
    if (coordinatorRetires(c, rngFor(league.seed, "coord-retire", c.id, s))) {
      c.retired = true;
      c.teamId = null;
      continue;
    }
    // Deals ending this league year.
    if (c.teamId && c.contractEnd <= s) {
      const team = teams.get(c.teamId)!;
      if (team.id === league.userTeamId) {
        c.salary = Math.max(c.salary, tierPrice(c.tier));
        c.contractEnd = s + COORDINATOR_DEAL.userYears;
      } else if ((ranks[SIDE_OF_ROLE[c.role]].get(team.id) ?? 32) <= COORDINATOR_DEAL.aiKeepRank) {
        const rng = rngFor(league.seed, "coord-resign", c.id, s);
        c.salary = Math.max(c.salary, tierPrice(c.tier));
        c.contractEnd = s + rng.int(COORDINATOR_DEAL.aiYears[0], COORDINATOR_DEAL.aiYears[1]);
      } else c.teamId = null;
    }
  }
  pickPoachTargets(league, ranks);
  topUpCoordinatorPool(league);
  for (const team of league.teams) aiFillSlots(league, team);
  refreshStaff(league);
}

/** Section 5f: for each head coach opening, half the time the team goes after a top coordinator. */
function pickPoachTargets(league: League, ranks: ReturnType<typeof unitRanks>): void {
  const st = staffState(league);
  const taken = new Set<string>();
  for (const teamId of league.coaching.openings) {
    const rng = rngFor(league.seed, "poach", teamId, league.season);
    if (rng.next() >= COORDINATOR_POACH.chance) continue;
    const list = st.coordinators
      .filter((c) => c.teamId && c.teamId !== teamId && !c.retired && !taken.has(c.id) && TIERS.indexOf(c.tier) >= COORDINATOR_POACH.minTier)
      .map((c) => ({ c, rank: ranks[SIDE_OF_ROLE[c.role]].get(c.teamId!) ?? 32 }))
      .filter((x) => x.rank <= COORDINATOR_POACH.maxUnitRank)
      .sort((a, b) => a.rank - b.rank || TIERS.indexOf(b.c.tier) - TIERS.indexOf(a.c.tier) || (a.c.id < b.c.id ? -1 : 1));
    const target = list[0]?.c;
    if (!target) continue;
    taken.add(target.id);
    st.poach.push({ coordinatorId: target.id, teamId, season: league.season, answer: target.teamId === league.userTeamId && !target.keptOnce ? null : "LET_GO" });
  }
}

/** New league year (step 4): one more season running each scheme. */
export function staffNewYear(league: League): void {
  if (!league.coaching.staff) return;
  for (const team of league.teams) {
    const y = team.schemeYears ?? { offense: 2, defense: 2 };
    team.schemeYears = { offense: y.offense + 1, defense: y.defense + 1 };
    delete team.schemeInstall;
  }
}

// --- Coaching hires (FA_FRENZY entry; section 5f) ----------------------------------------------------

/**
 * Before the head coach hires: each opening whose coordinator target wasn't kept hires him as head
 * coach. Let go is the default for an unanswered offer. Letting the user's go pays owner patience and coach XP.
 */
export function promotePoached(league: League): void {
  const st = league.coaching.staff;
  if (!st) return;
  const cs = league.coaching;
  for (const offer of st.poach) {
    if (offer.raid) continue; // rival GM raids are settled first (gmSteps settleRaids)
    const c = coordinatorById(league, offer.coordinatorId);
    const team = league.teams.find((t) => t.id === offer.teamId);
    if (!c || !team || c.retired || team.coachId || !cs.openings.includes(team.id)) continue;
    if (offer.answer === "KEEP") continue;
    const oldTeam = c.teamId ? league.teams.find((t) => t.id === c.teamId) : undefined;
    if (oldTeam && oldTeam.id === league.userTeamId) {
      const me = userCoach(league);
      if (me) {
        me.patience = Math.min(100, me.patience + COORDINATOR_POACH.letGoPatience);
        addCoachXp(me, COORDINATOR_POACH.letGoCoachXp, league.season);
      }
    }
    const rng = rngFor(league.seed, "promote", c.id, league.season);
    const situation = team.mode === "REBUILDING" ? "REBUILDING" : "CONTENDING";
    const coach = newCoach({ id: `C${++cs.seq}`, season: league.season, situation, age: c.age }, rng, spendContext(league, team));
    coach.name = c.name;
    coach.identity = c.role === "OC" ? "OFFENSE" : "DEFENSE";
    coach.schemes = c.role === "OC"
      ? { offense: c.scheme as OffenseScheme, defense: rng.pick(DEFENSE_SCHEMES) }
      : { offense: rng.pick(OFFENSE_SCHEMES), defense: c.scheme as DefenseScheme };
    cs.coaches.push(coach);
    c.promoted = true;
    c.teamId = null;
    hire(league, coach, team);
    cs.openings = cs.openings.filter((id) => id !== team.id);
    news(league, `The ${teamName(team)} hired ${oldTeam ? `${teamName(oldTeam)} ${c.role} ` : ""}${c.name} as head coach`, [{ kind: "team", id: team.id, label: teamName(team) }]);
  }
  st.poach = [];
}

/**
 * After the head coach hires: every head coach has an identity; a head coach who calls a side lets that
 * side's coordinator go; AI teams fill slots and run their play-callers' schemes.
 */
export function afterHiring(league: League): void {
  if (!league.coaching.staff) return;
  for (const team of league.teams) {
    const hc = coachOf(league, team);
    if (hc) ensureIdentity(league, hc);
    const staff = teamStaff(league, team.id);
    for (const role of ROLES) {
      const c = staff[role];
      if (c && headCoachCalls(hc, SIDE_OF_ROLE[role])) release(league, c, false);
    }
    aiFillSlots(league, team);
  }
  topUpCoordinatorPool(league);
  refreshStaff(league);
  refreshChemistry(league);
}

// --- The user's commands (section 7) ----------------------------------------------------------------

function myTeam(league: League): Team | undefined {
  return league.teams.find((t) => t.id === league.userTeamId);
}


/** Hire a coordinator from the pool into an open slot, within the staff budget. */
export function cmdHireCoordinator(league: League, coordinatorId: string): string | null {
  const team = myTeam(league);
  if (!team) return "you have no team";
  const c = coordinatorById(league, coordinatorId);
  if (!c || c.teamId || c.retired || c.promoted) return "he isn't available";
  if (!openSlots(league, team).includes(c.role)) {
    const hc = coachOf(league, team);
    return headCoachCalls(hc, SIDE_OF_ROLE[c.role]) ? `your head coach calls the ${SIDE_OF_ROLE[c.role]} himself` : `fire your ${c.role} first`;
  }
  if (c.salary > budgetRoom(league, team.id)) return "that would go over your staff budget";
  placeCoordinator(league, c, team, COORDINATOR_DEAL.userYears);
  news(league, `The ${teamName(team)} hired ${c.name} as ${c.role === "OC" ? "offensive" : "defensive"} coordinator`, [{ kind: "team", id: team.id, label: teamName(team) }]);
  refreshStaff(league);
  refreshChemistry(league);
  return null;
}

/** Fire the user's OC or DC: he joins the pool and this league year's salary still counts against the budget. */
export function cmdFireCoordinator(league: League, role: StaffRole): string | null {
  const team = myTeam(league);
  if (!team) return "you have no team";
  const c = teamStaff(league, team.id)[role];
  if (!c) return `you have no ${role}`;
  release(league, c, true);
  refreshStaff(league);
  refreshChemistry(league);
  return null;
}

/** Change the user's scheme on one side (section 1: install period in season, familiarity reset). */
export function cmdSetScheme(league: League, side: Side, scheme: OffenseScheme | DefenseScheme): string | null {
  const team = myTeam(league);
  if (!team) return "you have no team";
  const ok = side === "offense" ? (OFFENSE_SCHEMES as readonly string[]).includes(scheme) : (DEFENSE_SCHEMES as readonly string[]).includes(scheme);
  if (!ok) return "that isn't a scheme for that side";
  if (!setTeamScheme(league, team, side, scheme)) return null;
  const me = userCoach(league);
  if (me && headCoachCalls(me, side)) me.schemes = { ...(me.schemes ?? { offense: team.offenseScheme, defense: team.defenseScheme }), [side]: scheme };
  refreshDepthCharts([team], league.players);
  refreshStaff(league);
  refreshChemistry(league);
  news(league, `The ${teamName(team)} switched to the ${SCHEME_NAMES[scheme]} ${side === "offense" ? "offense" : "defense"}`, [{ kind: "team", id: team.id, label: teamName(team) }]);
  return null;
}

/** Change the head coach's identity: once each Pre-Offseason (section 4). Calling a side lets its coordinator go. */
export function cmdSetIdentity(league: League, identity: CoachIdentity): string | null {
  const team = myTeam(league);
  const me = userCoach(league);
  if (!team || !me) return "you have no team";
  if (league.phase !== "PRE_OFFSEASON") return "you can change this in the Pre-Offseason";
  if (me.identitySeason === league.season) return "you already changed it this offseason";
  if ((me.identity ?? "CEO") === identity) return null;
  me.identity = identity;
  me.identitySeason = league.season;
  me.schemes = { offense: team.offenseScheme, defense: team.defenseScheme };
  const staff = teamStaff(league, team.id);
  for (const role of ROLES) {
    const c = staff[role];
    if (c && headCoachCalls(me, SIDE_OF_ROLE[role])) release(league, c, false);
  }
  refreshStaff(league);
  refreshChemistry(league);
  return null;
}

/** The raise a rival GM offers in a staff raid (specs/16-rival-gms.md section 6), and what keeping him costs. */
export const raidRaise = (c: Coordinator) => Math.round((Math.max(c.salary, tierPrice(c.tier)) * GM_RAID.raise) / 50_000) * 50_000;

/** Answer a head coach offer for one of the user's coordinators (section 5f). */
export function cmdAnswerPoach(league: League, coordinatorId: string, answer: "KEEP" | "LET_GO"): string | null {
  const st = staffState(league);
  const offer = st.poach.find((o) => o.coordinatorId === coordinatorId);
  const c = coordinatorById(league, coordinatorId);
  if (!offer || !c || c.teamId !== league.userTeamId) return "there's no offer for him";
  if (offer.answer !== null) return "that's already settled";
  if (answer === "KEEP" && offer.raid) {
    const raise = raidRaise(c);
    if (raise > budgetRoom(league, league.userTeamId!)) return "his raise would go over your staff budget";
    c.salary += raise;
  } else if (answer === "KEEP") {
    if (c.keptOnce) return "you already kept him once";
    const raise = Math.round((c.salary * COORDINATOR_POACH.keepRaise) / 50_000) * 50_000;
    if (raise > budgetRoom(league, league.userTeamId!)) return "his raise would go over your staff budget";
    c.salary += raise;
    c.keptOnce = true;
  }
  offer.answer = answer;
  return null;
}

/** Unanswered offers for the user's coordinators (the Home alert). */
export function pendingPoach(league: League) {
  return (league.coaching.staff?.poach ?? []).filter((o) => o.answer === null);
}

export const STAFF_LIMITS = { budget: STAFF_BUDGET, installGames: SCHEME_INSTALL_GAMES, patience: PATIENCE.START, tierUp: COORDINATOR_GRADE.tierUp };
export { ROLE_OF_SIDE, coachById };
