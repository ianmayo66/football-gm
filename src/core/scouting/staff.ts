// The scouting department: specs/06-scouting-and-draft.md section 4, Madden's process step by step
// (Ian: "scouting EXACTLY like Madden"). Five scouts in fixed star slots, each with two position
// specialties. Before Week 1 is played you hire, fire and send each scout to a region or National,
// and give him positions. From Week 3 regional scouts raise the scouting % of every prospect in their
// region at their positions; from Week 8 the national scout does the same across the class. From
// Week 13 you pick 3 prospects to Focus on (+30% each); at the combine, 3 private workouts (+40%).
// AI teams keep section 7's model.
import {
  SCOUT_DIMINISHING, SCOUT_FOCUS_GAIN, SCOUT_FOCUS_PICKS, SCOUT_FOCUS_WEEK, SCOUT_NATIONAL_MAX, SCOUT_NATIONAL_WEEK, SCOUT_POOL_BY_STARS, SCOUT_POSITIONS,
  SCOUT_REGIONAL_WEEK, SCOUT_SPECIALTIES, SCOUT_SPECIALTY_MULT, SCOUT_SPEED, SCOUT_STAFF_STARS,
} from "../../config/config";
import { COLLEGE_REGIONS, FIRST_NAMES, LAST_NAMES, SCOUT_REGION_NAMES, type ScoutRegion } from "../../config/names";
import { CLASS_GROUPS, type ClassGroup, type DraftClass, type Prospect } from "../draft/types";
import { rngFor, type Rng } from "../rng";
import type { EagleEyePerks } from "./eagleEye";
import { createScouting, progressOf, setProgress, type ScoutingState, type ScoutReport } from "./scouting";

export { SCOUT_REGION_NAMES, type ScoutRegion };
export const SCOUT_REGIONS = Object.keys(SCOUT_REGION_NAMES) as ScoutRegion[];
/** Where a scout works: one of the four regions, or National (the whole class). */
export type ScoutPost = ScoutRegion | "NATIONAL";
export const SCOUT_POSTS: ScoutPost[] = ["NATIONAL", ...SCOUT_REGIONS];
export const postName = (p: ScoutPost) => (p === "NATIONAL" ? "National" : SCOUT_REGION_NAMES[p]);

/** Groups a scout can specialise in (FB, K and P are too few to build a scout around). */
export const SPECIALTY_GROUPS: readonly ClassGroup[] = ["QB", "HB", "WR", "TE", "OL", "EDGE", "DT", "LB", "CB", "S"];

export interface Scout {
  id: string;
  name: string;
  /** 1-3; fixed by his staff slot. */
  stars: number;
  /** His two position specialties: he scouts them SCOUT_SPECIALTY_MULT faster. */
  specialties: ClassGroup[];
  /** Where he works. */
  region: ScoutPost;
  /** The positions you gave him to scout (default: his specialties). */
  positions: ClassGroup[];
}

/** The user's scouting department, kept across draft classes. */
export interface ScoutDept {
  /** Version 2: Madden's process. An older department is replaced on first use. */
  v: 2;
  staff: Scout[];
  /** Scouts available to hire; a new pool each league year. */
  pool: Scout[];
  poolSeason: number;
  /** When on, any Focus picks you haven't made are made for you after the last regular-season week. */
  autoFocus: boolean;
  seq: number;
}

const COLLEGE_TO_REGION = new Map<string, ScoutRegion>(SCOUT_REGIONS.flatMap((r) => COLLEGE_REGIONS[r].map((c) => [c, r] as const)));

/** The region a college is in; a school not on the list gets a fixed region from its name. */
export function regionOfCollege(college: string): ScoutRegion {
  const r = COLLEGE_TO_REGION.get(college);
  if (r) return r;
  let h = 0;
  for (const ch of college) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SCOUT_REGIONS[h % SCOUT_REGIONS.length]!;
}

export const regionOf = (p: Prospect): ScoutRegion => regionOfCollege(p.player.college);

function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function newScout(dept: Pick<ScoutDept, "seq">, rng: Rng, stars: number, region: ScoutPost): Scout {
  const specialties = shuffled(SPECIALTY_GROUPS, rng).slice(0, SCOUT_SPECIALTIES);
  return {
    id: `scout-${++dept.seq}`,
    name: `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`,
    stars,
    specialties,
    region,
    positions: [...specialties],
  };
}

/** A new pool of scouts for hire: SCOUT_POOL_BY_STARS of each star level. */
export function refreshPool(dept: ScoutDept, rng: Rng, season: number): void {
  dept.pool = SCOUT_POOL_BY_STARS.flatMap((n, i) => Array.from({ length: n }, () => newScout(dept, rng, i + 1, "NATIONAL")))
    .sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name));
  dept.poolSeason = season;
}

/** A new league's department: the 3-star on National, the others one to each region. */
export function createScoutDept(seed: string, season: number): ScoutDept {
  const rng = rngFor(seed, "scout-dept", 2);
  const dept: ScoutDept = { v: 2, staff: [], pool: [], poolSeason: season, autoFocus: true, seq: 0 };
  const regions = shuffled(SCOUT_REGIONS, rng);
  SCOUT_STAFF_STARS.forEach((stars, i) => {
    dept.staff.push(newScout(dept, rng, stars, i === 0 ? "NATIONAL" : regions[(i - 1) % regions.length]!));
  });
  refreshPool(dept, rng, season);
  return dept;
}

/** A new league year (PRE_OFFSEASON): a new pool of scouts to hire from. */
export function newScoutingYear(dept: ScoutDept, seed: string, season: number): void {
  refreshPool(dept, rngFor(seed, "scout-year", season), season);
}

// --- When things can change -----------------------------------------------------------------------

/** What part of the scouting year it is, from the phase and the last week played. */
export interface ScoutClock {
  /** Hiring, firing and moving scouts (Madden: up to Week 1). */
  staffOpen: boolean;
  /** Weeks played this regular season (0 before Week 1; SEASON_WEEKS after it). */
  week: number;
  inSeason: boolean;
}

/** A regional scout's positions are set until Week 3 is played; the national scout's until Week 8. */
export function positionsOpen(scout: Scout, clock: ScoutClock): boolean {
  if (clock.staffOpen) return true;
  if (!clock.inSeason) return false;
  return clock.week < (scout.region === "NATIONAL" ? SCOUT_NATIONAL_WEEK : SCOUT_REGIONAL_WEEK);
}

/** Focus picks open once Week 12 is played (the Week 13 window) and stay open until the draft. */
export function focusOpen(clock: ScoutClock): boolean {
  return !clock.staffOpen && (!clock.inSeason || clock.week >= SCOUT_FOCUS_WEEK - 1);
}

// --- Hiring and assignments (the user's commands) ------------------------------------------------

/** The star slots with no scout in them. */
export function openSlots(dept: ScoutDept): number[] {
  const left = [...dept.staff.map((s) => s.stars)];
  return SCOUT_STAFF_STARS.filter((stars) => {
    const i = left.indexOf(stars);
    if (i < 0) return true;
    left.splice(i, 1);
    return false;
  });
}

/** Hire a scout from the pool into an open slot of his star level. Returns why not, or null. */
export function hireScout(dept: ScoutDept, id: string, clock: ScoutClock): string | null {
  if (!clock.staffOpen) return "Scouts can only be hired before Week 1 is played";
  const s = dept.pool.find((x) => x.id === id);
  if (!s) return "That scout isn't available";
  if (!openSlots(dept).includes(s.stars)) return `You have no open ${s.stars}-star spot. Let a ${s.stars}-star scout go first`;
  dept.pool = dept.pool.filter((x) => x !== s);
  const national = dept.staff.filter((x) => x.region === "NATIONAL").length;
  const free = SCOUT_REGIONS.find((r) => !dept.staff.some((x) => x.region === r)) ?? SCOUT_REGIONS[0]!;
  dept.staff.push({ ...s, region: national < SCOUT_NATIONAL_MAX && s.stars === 3 ? "NATIONAL" : free, positions: [...s.specialties] });
  return null;
}

/** Let a scout go. He goes back to the pool, so a mistake can be undone this year. */
export function fireScout(dept: ScoutDept, id: string, clock: ScoutClock): string | null {
  if (!clock.staffOpen) return "Scouts can only be let go before Week 1 is played";
  const s = dept.staff.find((x) => x.id === id);
  if (!s) return "Not on your staff";
  dept.staff = dept.staff.filter((x) => x !== s);
  dept.pool = [...dept.pool, s].sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name));
  return null;
}

/** Send a scout to a region or National. */
export function assignScout(dept: ScoutDept, id: string, region: ScoutPost, clock: ScoutClock): string | null {
  if (!clock.staffOpen) return "Scouts can only be moved before Week 1 is played";
  const s = dept.staff.find((x) => x.id === id);
  if (!s) return "Not on your staff";
  if (!SCOUT_POSTS.includes(region)) return "No such region";
  if (region === "NATIONAL" && s.region !== "NATIONAL" && dept.staff.filter((x) => x.region === "NATIONAL").length >= SCOUT_NATIONAL_MAX) {
    return "You already have a national scout. Move him to a region first";
  }
  s.region = region;
  return null;
}

/** Give a scout the positions he works (exactly SCOUT_POSITIONS of them). */
export function setScoutPositions(dept: ScoutDept, id: string, positions: ClassGroup[], clock: ScoutClock): string | null {
  const s = dept.staff.find((x) => x.id === id);
  if (!s) return "Not on your staff";
  if (!positionsOpen(s, clock)) return s.region === "NATIONAL" ? "The national scout's positions are set once Week 8 is played" : "A regional scout's positions are set once Week 3 is played";
  const list = [...new Set(positions)];
  if (list.length !== SCOUT_POSITIONS || !list.every((g) => CLASS_GROUPS.includes(g))) return `Pick ${SCOUT_POSITIONS} positions`;
  s.positions = list;
  return null;
}

/** Focus on a prospect (Week 13 on, SCOUT_FOCUS_PICKS a season): +SCOUT_FOCUS_GAIN% at once. */
export function focusProspect(state: ScoutingState, cls: DraftClass, p: Prospect, clock: ScoutClock): string | null {
  if (!focusOpen(clock)) return `Focus picks open in Week ${SCOUT_FOCUS_WEEK}`;
  const focus = (state.focus ??= []);
  if (focus.includes(p.player.id)) return "Already a focus pick";
  if (focus.length >= SCOUT_FOCUS_PICKS) return `All ${SCOUT_FOCUS_PICKS} focus picks used`;
  if (progressOf(state.prospects[p.player.id]!, p) >= 100) return "Already 100% scouted";
  focus.push(p.player.id);
  setProgress(state, cls, p, progressOf(state.prospects[p.player.id]!, p) + SCOUT_FOCUS_GAIN);
  return null;
}

/** Auto focus: the best on your board, then the big board, who aren't at 100% yet. */
export function autoFocusPicks(state: ScoutingState, cls: DraftClass): Prospect[] {
  const byId = new Map(cls.prospects.map((p) => [p.player.id, p]));
  const order = [...state.board.map((id) => byId.get(id)).filter((p): p is Prospect => !!p), ...[...cls.prospects].sort((a, b) => a.boardRank - b.boardRank)];
  const out: Prospect[] = [];
  for (const p of order) {
    if (out.length >= SCOUT_FOCUS_PICKS - (state.focus?.length ?? 0)) break;
    if (out.includes(p) || state.focus?.includes(p.player.id) || progressOf(state.prospects[p.player.id]!, p) >= 100) continue;
    out.push(p);
  }
  return out;
}

// --- The week's work ------------------------------------------------------------------------------

/** Is this scout working yet in week `week` (the week just played)? */
export function scoutActive(scout: Scout, week: number): boolean {
  return week >= (scout.region === "NATIONAL" ? SCOUT_NATIONAL_WEEK : SCOUT_REGIONAL_WEEK);
}

/** Does this scout cover this prospect (his region or National, and one of his positions)? */
export function covers(scout: Scout, p: Prospect): boolean {
  return scout.positions.includes(p.group) && (scout.region === "NATIONAL" || regionOf(p) === scout.region);
}

/** How much one week of this scout moves a prospect he covers: stars, specialty and Eagle Eye. */
export function weeklyGain(scout: Scout, p: Prospect, perks: EagleEyePerks): number {
  const specialty = scout.specialties.includes(p.group) ? SCOUT_SPECIALTY_MULT : 1;
  const eagle = (1 + perks.pointsBonus) * (1 + (perks.costDiscount[p.group] ?? 0));
  return Math.round(SCOUT_SPEED[scout.stars - 1]! * specialty * eagle);
}

/** The share of a week's scouting that counts at this scouting % (config SCOUT_DIMINISHING). */
export function diminishing(pct: number): number {
  return SCOUT_DIMINISHING.find((d) => pct < d.below)?.mult ?? 0;
}

/** One regular-season week of scouting (`week` = the week just played). Returns what moved. */
export function runScoutWeek(dept: ScoutDept, state: ScoutingState, cls: DraftClass, perks: EagleEyePerks, week: number): ScoutReport {
  const report: ScoutReport = { label: `Week ${week}`, gains: [] };
  const gain = new Map<Prospect, { total: number; scoutId: string }>();
  for (const scout of dept.staff) {
    if (!scoutActive(scout, week)) continue;
    for (const p of cls.prospects) {
      if (!covers(scout, p)) continue;
      const g = gain.get(p);
      gain.set(p, { total: (g?.total ?? 0) + weeklyGain(scout, p, perks), scoutId: g?.scoutId ?? scout.id });
    }
  }
  for (const [p, g] of gain) {
    const s = state.prospects[p.player.id]!;
    const from = progressOf(s, p);
    if (from >= 100) continue;
    setProgress(state, cls, p, from + Math.max(1, Math.round(g.total * diminishing(from))));
    report.gains.push({ prospectId: p.player.id, scoutId: g.scoutId, from, to: progressOf(s, p) });
  }
  state.lastReport = report;
  return report;
}

/** Prospects at 100%. */
export function fullyScoutedCount(state: ScoutingState, cls: DraftClass): number {
  return cls.prospects.filter((p) => progressOf(state.prospects[p.player.id]!, p) >= 100).length;
}

/** Prospects at or above a scouting %. */
export function scoutedAtLeast(state: ScoutingState, cls: DraftClass, pct: number): number {
  return cls.prospects.filter((p) => progressOf(state.prospects[p.player.id]!, p) >= pct).length;
}

/** The share of the class the user has seen, 0-100: the average scouting % over every prospect. */
export function classScoutedPct(state: ScoutingState, cls: DraftClass): number {
  if (!cls.prospects.length) return 0;
  return Math.round(cls.prospects.reduce((a, p) => a + progressOf(state.prospects[p.player.id]!, p), 0) / cls.prospects.length);
}

/**
 * A season of scouting by a new league's default staff (section 12): the regular season's weeks,
 * then the 3 auto Focus picks. Returns the scouting state for counting.
 */
export function defaultStaffSeason(cls: DraftClass, seed: string, weeks: number, perks: EagleEyePerks): ScoutingState {
  const dept = createScoutDept(seed, cls.draftYear - 1);
  const state = createScouting(cls, "BALANCE");
  for (let w = 1; w <= weeks; w++) runScoutWeek(dept, state, cls, perks, w);
  const clock: ScoutClock = { staffOpen: false, week: weeks, inSeason: true };
  for (const p of autoFocusPicks(state, cls)) focusProspect(state, cls, p, clock);
  return state;
}

/** Full scouts a season by the default staff (section 12). */
export function defaultStaffFullScouts(cls: DraftClass, seed: string, weeks: number, perks: EagleEyePerks): number {
  return fullyScoutedCount(defaultStaffSeason(cls, seed, weeks, perks), cls);
}
