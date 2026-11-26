// The scouting department: specs/06-scouting-and-draft.md section 4 (playtest 2 item 4, Madden
// style). The user hires up to SCOUT_SLOTS scouts within a star budget and sends each to one of five
// regions. Every week each scout works on SCOUT_FOCUS_SLOTS prospects from his region (the user's
// focus list first, then the best on the board when auto focus is on), raising their scouting %.
// The combine counts as SCOUT_COMBINE_WEEKS weeks on any invitee. AI teams keep section 7's model.
import {
  SCOUT_AGE, SCOUT_COMBINE_WEEKS, SCOUT_FOCUS_MAX, SCOUT_FOCUS_SLOTS, SCOUT_GROWTH, SCOUT_HOME_MULT, SCOUT_POOL_SIZE, SCOUT_POOL_STARS,
  SCOUT_SLOTS, SCOUT_SPECIALTY_MULT, SCOUT_SPEED, SCOUT_STAR_BUDGET,
} from "../../config/config";
import { COLLEGE_REGIONS, FIRST_NAMES, LAST_NAMES, SCOUT_REGION_NAMES, type ScoutRegion } from "../../config/names";
import type { ClassGroup, DraftClass, Prospect } from "../draft/types";
import { rngFor, type Rng } from "../rng";
import type { EagleEyePerks } from "./eagleEye";
import { createScouting, progressOf, runCombine, setProgress, type ScoutingState, type ScoutReport } from "./scouting";

export { SCOUT_REGION_NAMES, type ScoutRegion };
export const SCOUT_REGIONS = Object.keys(SCOUT_REGION_NAMES) as ScoutRegion[];

/** A scout's specialty: a family of position groups (K and P have none). */
export const SPECIALTIES = {
  QB: { name: "Quarterbacks", groups: ["QB"] },
  BACKFIELD: { name: "Running backs", groups: ["HB", "FB"] },
  RECEIVERS: { name: "Receivers", groups: ["WR", "TE"] },
  OL: { name: "Offensive line", groups: ["OL"] },
  DL: { name: "Defensive line", groups: ["EDGE", "DT"] },
  LB: { name: "Linebackers", groups: ["LB"] },
  SECONDARY: { name: "Secondary", groups: ["CB", "S"] },
} as const satisfies Record<string, { name: string; groups: readonly ClassGroup[] }>;
export type Specialty = keyof typeof SPECIALTIES;
const SPECIALTY_IDS = Object.keys(SPECIALTIES) as Specialty[];

export interface Scout {
  id: string;
  name: string;
  age: number;
  /** 1-5. Speed per focus prospect per week is SCOUT_SPEED[stars - 1]. */
  stars: number;
  specialty: Specialty;
  home: ScoutRegion;
  /** Where he's working now. */
  region: ScoutRegion;
  /** League years with the user's staff. */
  seasons: number;
}

/** The user's scouting department, kept across draft classes. */
export interface ScoutDept {
  staff: Scout[];
  /** Scouts available to hire; a new pool each league year. */
  pool: Scout[];
  poolSeason: number;
  /** When on, a scout with a free slot works the best prospects on the board in his region. */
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

export const starsUsed = (staff: readonly Scout[]) => staff.reduce((a, s) => a + s.stars, 0);

function drawStars(rng: Rng): number {
  let x = rng.next();
  for (let i = 0; i < SCOUT_POOL_STARS.length; i++) {
    x -= SCOUT_POOL_STARS[i]!;
    if (x < 0) return i + 1;
  }
  return SCOUT_POOL_STARS.length;
}

function newScout(dept: Pick<ScoutDept, "seq">, rng: Rng, stars: number, home?: ScoutRegion): Scout {
  const region = home ?? rng.pick(SCOUT_REGIONS);
  return {
    id: `scout-${++dept.seq}`,
    name: `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`,
    age: rng.int(SCOUT_AGE.MIN, SCOUT_AGE.MAX),
    stars,
    specialty: rng.pick(SPECIALTY_IDS),
    home: region,
    region,
    seasons: 0,
  };
}

/** A new pool of scouts for hire. */
export function refreshPool(dept: ScoutDept, rng: Rng, season: number): void {
  dept.pool = Array.from({ length: SCOUT_POOL_SIZE }, () => newScout(dept, rng, drawStars(rng))).sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name));
  dept.poolSeason = season;
}

/** A new league's department: SCOUT_SLOTS 3-star scouts from different home regions, each working at home. */
export function createScoutDept(seed: string, season: number): ScoutDept {
  const rng = rngFor(seed, "scout-dept");
  const dept: ScoutDept = { staff: [], pool: [], poolSeason: season, autoFocus: true, seq: 0 };
  const homes = [...SCOUT_REGIONS];
  const stars = Math.floor(SCOUT_STAR_BUDGET / SCOUT_SLOTS);
  for (let i = 0; i < SCOUT_SLOTS; i++) {
    const home = homes.splice(rng.int(0, homes.length - 1), 1)[0]!;
    dept.staff.push(newScout(dept, rng, stars, home));
  }
  refreshPool(dept, rng, season);
  return dept;
}

/** A new league year (PRE_OFFSEASON): scouts age, may gain a star, the oldest retire, and a new pool. */
export function newScoutingYear(dept: ScoutDept, seed: string, season: number): string[] {
  const rng = rngFor(seed, "scout-year", season);
  const news: string[] = [];
  for (const s of dept.staff) {
    s.age++;
    s.seasons++;
    if (s.stars < 5 && s.age <= SCOUT_GROWTH.maxAge && rng.next() < SCOUT_GROWTH.chance) {
      s.stars++;
      news.push(`Scout ${s.name} is now a ${s.stars}-star scout.`);
    }
  }
  const retiring = dept.staff.filter((s) => s.age >= SCOUT_AGE.RETIRE);
  for (const s of retiring) news.push(`Scout ${s.name} retired.`);
  dept.staff = dept.staff.filter((s) => s.age < SCOUT_AGE.RETIRE);
  refreshPool(dept, rng, season);
  return news;
}

// --- Hiring and assignments (the user's commands) ------------------------------------------------

/** Hire a scout from the pool. Returns why not, or null. */
export function hireScout(dept: ScoutDept, id: string): string | null {
  const s = dept.pool.find((x) => x.id === id);
  if (!s) return "That scout isn't available";
  if (dept.staff.length >= SCOUT_SLOTS) return `Your staff is full (${SCOUT_SLOTS} scouts). Let one go first`;
  if (starsUsed(dept.staff) + s.stars > SCOUT_STAR_BUDGET) return `Over your ${SCOUT_STAR_BUDGET}-star budget: you have ${SCOUT_STAR_BUDGET - starsUsed(dept.staff)} stars left`;
  dept.pool = dept.pool.filter((x) => x !== s);
  dept.staff.push({ ...s, region: s.home, seasons: 0 });
  return null;
}

/** Let a scout go. He goes back to the pool, so a mistake can be undone this year. */
export function fireScout(dept: ScoutDept, id: string): string | null {
  const s = dept.staff.find((x) => x.id === id);
  if (!s) return "Not on your staff";
  dept.staff = dept.staff.filter((x) => x !== s);
  dept.pool = [...dept.pool, s].sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name));
  return null;
}

export function assignScout(dept: ScoutDept, id: string, region: ScoutRegion): string | null {
  const s = dept.staff.find((x) => x.id === id);
  if (!s) return "Not on your staff";
  if (!SCOUT_REGIONS.includes(region)) return "No such region";
  s.region = region;
  return null;
}

/** Add a prospect to the focus list, or take him off. */
export function setFocus(state: ScoutingState, prospectId: string, on: boolean): string | null {
  const focus = (state.focus ??= []);
  if (!on) {
    state.focus = focus.filter((x) => x !== prospectId);
    return null;
  }
  if (focus.includes(prospectId)) return null;
  if (focus.length >= SCOUT_FOCUS_MAX) return `Your focus list is full (${SCOUT_FOCUS_MAX})`;
  focus.push(prospectId);
  return null;
}

// --- The week's work ------------------------------------------------------------------------------

/** How much one week moves a prospect for this scout: stars, specialty, home region and Eagle Eye. */
export function weeklyGain(scout: Scout, p: Prospect, perks: EagleEyePerks, weeks = 1): number {
  const specialty = (SPECIALTIES[scout.specialty].groups as readonly ClassGroup[]).includes(p.group) ? SCOUT_SPECIALTY_MULT : 1;
  const home = scout.region === scout.home ? SCOUT_HOME_MULT : 1;
  const eagle = (1 + perks.pointsBonus) * (1 + (perks.costDiscount[p.group] ?? 0));
  return Math.round(SCOUT_SPEED[scout.stars - 1]! * specialty * home * eagle * weeks);
}

/**
 * Who each scout works on this week: his region's prospects on the focus list (in its order), then,
 * with auto focus, your board's next ones and the best left on the big board. No prospect gets two
 * scouts; anyone at 100% is skipped. At the combine (`anywhere`) every invitee is in reach.
 */
export function plannedWork(dept: ScoutDept, state: ScoutingState, cls: DraftClass, anywhere = false): Map<string, Prospect[]> {
  const byId = new Map(cls.prospects.map((p) => [p.player.id, p]));
  const open = (p: Prospect) => progressOf(state.prospects[p.player.id]!, p) < 100;
  const taken = new Set<string>();
  const plan = new Map<string, Prospect[]>();
  const invited = (p: Prospect) => !!p.invited;
  const pool = cls.prospects.filter((p) => open(p) && (!anywhere || invited(p)));
  const boardOrder = state.board.map((id) => byId.get(id)).filter((p): p is Prospect => !!p);
  const bigBoard = [...pool].sort((a, b) => a.boardRank - b.boardRank);
  for (const scout of dept.staff) {
    const reach = (p: Prospect) => open(p) && !taken.has(p.player.id) && (anywhere ? invited(p) : regionOf(p) === scout.region);
    const picks: Prospect[] = [];
    const add = (list: Iterable<Prospect>) => {
      for (const p of list) {
        if (picks.length >= SCOUT_FOCUS_SLOTS) return;
        if (!reach(p)) continue;
        picks.push(p);
        taken.add(p.player.id);
      }
    };
    add((state.focus ?? []).map((id) => byId.get(id)).filter((p): p is Prospect => !!p));
    if (dept.autoFocus) {
      add(boardOrder);
      add(bigBoard);
    }
    plan.set(scout.id, picks);
  }
  return plan;
}

/** One week (or the combine) of scouting. Returns what moved. */
export function runScoutWeek(dept: ScoutDept, state: ScoutingState, cls: DraftClass, perks: EagleEyePerks, label: string, combine = false): ScoutReport {
  const plan = plannedWork(dept, state, cls, combine);
  const report: ScoutReport = { label, gains: [] };
  for (const scout of dept.staff) {
    for (const p of plan.get(scout.id) ?? []) {
      const s = state.prospects[p.player.id]!;
      const from = progressOf(s, p);
      setProgress(state, cls, p, from + weeklyGain(scout, p, perks, combine ? SCOUT_COMBINE_WEEKS : 1));
      report.gains.push({ prospectId: p.player.id, scoutId: scout.id, from, to: progressOf(s, p) });
    }
  }
  // A prospect who reached 100% leaves the focus list.
  state.focus = (state.focus ?? []).filter((id) => {
    const p = cls.prospects.find((x) => x.player.id === id);
    return p ? progressOf(state.prospects[id]!, p) < 100 : false;
  });
  state.lastReport = report;
  return report;
}

/** Prospects at 100%. */
export function fullyScoutedCount(state: ScoutingState, cls: DraftClass): number {
  return cls.prospects.filter((p) => progressOf(state.prospects[p.player.id]!, p) >= 100).length;
}

/** The share of the class the user has seen, 0-100: the average scouting % over every prospect. */
export function classScoutedPct(state: ScoutingState, cls: DraftClass): number {
  if (!cls.prospects.length) return 0;
  return Math.round(cls.prospects.reduce((a, p) => a + progressOf(state.prospects[p.player.id]!, p), 0) / cls.prospects.length);
}

/**
 * Full scouts a season (section 12): a new league's default staff (3-star scouts at home, auto
 * focus, no Eagle Eye) works this class for `weeks` weeks and the combine (which marks the invitees).
 */
export function defaultStaffFullScouts(cls: DraftClass, seed: string, weeks: number, perks: EagleEyePerks): number {
  const dept = createScoutDept(seed, cls.draftYear - 1);
  const state = createScouting(cls, "BALANCE");
  for (let w = 1; w <= weeks; w++) runScoutWeek(dept, state, cls, perks, `Week ${w}`);
  runCombine(cls, null);
  runScoutWeek(dept, state, cls, perks, "Combine", true);
  return fullyScoutedCount(state, cls);
}
