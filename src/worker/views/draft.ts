// Scouting, the Draft Board, the Draft Room and past drafts (specs/11-ui.md sections 5.12-5.13;
// spec 06). Prospects aren't league players until drafted, so they open in the Scouting screen's
// prospect panel; the view never carries OVR, true value or dev tier (spec 06 section 5).
import { familyLines, fameTag } from "./legacy";
import { relationLabel } from "../../core/draft/bloodlines";
import type { FitLevel } from "../../core/staff/types";
import { userFit } from "./staff";
import { CLASS_GROUPS, classGroupOf, isDone, needsOf, onClock, pickForSlot, slotOwner, type ClassGroup, type Prospect } from "../../core/draft";
import { liveDraftRun, scoutClock, tradeUpPackage, userOnClock, userScoutDept, userTradeDownOffers } from "../../core/league/draftSteps";
import {
  DRAFT_PICKS, INTERVIEW_MEETINGS, INTERVIEW_QUESTIONS, SCOUT_REPORT_STEPS, WAR_ROOM_TOP, SCOUT_FOCUS_GAIN, SCOUT_FOCUS_PICKS, SCOUT_FOCUS_WEEK, SCOUT_NATIONAL_WEEK, SCOUT_POSITIONS, SCOUT_REGIONAL_WEEK, SCOUT_REVEALS,
  SCOUT_SPECIALTY_MULT, SCOUT_SPEED, SCOUT_STAFF_STARS, SCOUT_WORKOUT_GAIN, WORKOUTS_PER_SEASON,
} from "../../config/config";
import type { RatingKey } from "../../core/model/ratings";
import { POSITIONS, type Position } from "../../core/model/positions";
import {
  boardRatings, lettersFor,
  classScale, classScoutedPct, covers, diamondGrade, focusOpen, fullyScoutedCount, gradesShown, keyRatingsOf, openSlots, positionsOpen,
  postName, progressOf, regionOf, revealedArchetype, revealedTrait, SCOUT_POSTS, SCOUT_REGION_NAMES, SCOUT_REGIONS, scoutActive, scoutedAtLeast, talentShown,
  weeklyGain, type DevFeel, type DiamondGrade, type ProspectScouting, type Scout, type ScoutClock, type ScoutPost, type ScoutRegion,
  asked, BUZZ_REAL_REASONS, BUZZ_SMOKE_REASONS, cantAsk, INTERVIEW_QUESTIONS_TEXT, INTERVIEW_TOPICS, interviewLines, meetingsLeft, reportAuthors, roundLabel,
  warRoomEntry, writeReport, type CompCandidate, type InterviewLine, type InterviewTopic, type WrittenReport,
} from "../../core/scouting";
import { userPerks } from "../../core/league/userScouting";
import { projectedRound } from "../../core/draft/board";
import type { ViewContext } from "./context";
import { height, title } from "./format";
import { pickLink, playerLink, screenLink, seasonLink, teamLink, type Link } from "./links";
import { archetypeName, RATING_NAMES } from "./players";

/** The ratings a scout reports for a position: its 6 most important skill ratings (playtest 1 item 6). */
export const shownRatings = boardRatings;
const letters = lettersFor;

export interface ProspectRow {
  key: string;
  name: Link;
  pos: string;
  group: ClassGroup;
  college: string;
  age: number;
  rank: number;
  round: string;
  /** The scouted grade: the average range of his position's shown ratings. */
  grade: [number, number];
  /** That grade as letters against his position group in this class (playtest 1 item 7). */
  letter: string;
  diamond: DiamondGrade | null;
  feel: DevFeel | null;
  medical: string | null;
  /** His region (playtest 2 item 4). */
  region: string;
  /** Scouting %, 0-100. */
  progress: number;
  /** One of this season's Focus picks. */
  focus: boolean;
  scouted: boolean;
  onBoard: boolean;
  /** In the Draft Room: the team that took him, and the pick. */
  taken: { team: Link; pick: number } | null;
  sleeper: boolean;
  /** Spec 09 section 9b: "Son of Hall of Famer QB Marcus Hill" for a prospect with a famous relative. */
  legacy: string | null;
  /** Fit with the user's schemes, once his archetype is scouted (spec 14 section 6). */
  fit: FitLevel | null;
}

/** A prospect's name opens his panel on the screen you're on (playtest 4: the draft doesn't jump to Scouting). */
const prospectLink = (p: Prospect, on: "scouting" | "draft" = "scouting") => screenLink(`/${on}?id=${encodeURIComponent(p.player.id)}`, `${p.player.firstName} ${p.player.lastName}`);

function gradeOf(s: ProspectScouting, pos: Position): [number, number] {
  const keys = shownRatings(pos);
  const lo = keys.reduce((a, k) => a + s.ranges[k][0], 0) / keys.length;
  const hi = keys.reduce((a, k) => a + s.ranges[k][1], 0) / keys.length;
  return [Math.round(lo), Math.round(hi)];
}

/** Each group's true "grade" (the average of its shown ratings), best first: the scale for the list's letters. */
const gradeScales = new WeakMap<object, Map<string, number[]>>();
function gradeScale(ctx: ViewContext, group: ClassGroup): number[] {
  const cls = ctx.league.draftClass!;
  let m = gradeScales.get(cls);
  if (!m) gradeScales.set(cls, (m = new Map()));
  let list = m.get(group);
  if (!list) {
    list = cls.prospects.filter((p) => p.group === group).map((p) => {
      const keys = shownRatings(p.player.position);
      return Math.round(keys.reduce((a, k) => a + p.player.ratings[k], 0) / keys.length);
    }).sort((a, b) => b - a);
    m.set(group, list);
  }
  return list;
}

export function prospectRow(ctx: ViewContext, p: Prospect, taken: Map<string, { teamId: string; overall: number }>, on: "scouting" | "draft" = "scouting"): ProspectRow {
  const state = ctx.league.scouting!;
  const s = state.prospects[p.player.id]!;
  const pct = progressOf(s, p);
  const t = taken.get(p.player.id);
  const round = projectedRound(p.boardRank, p.group);
  return {
    key: p.player.id,
    name: prospectLink(p, on),
    pos: p.player.position,
    group: p.group,
    college: p.player.college,
    age: p.player.age,
    rank: p.boardRank,
    round: round ? `Rd ${round}` : "UDFA",
    grade: gradeOf(s, p.player.position),
    letter: gradesShown(s, p) ? letters(gradeScale(ctx, p.group), gradeOf(s, p.player.position)) : "?",
    diamond: talentShown(s, p) ? diamondGrade(p.trueRank, p.boardRank) : null,
    feel: s.devFeel,
    medical: s.medical,
    region: SCOUT_REGION_NAMES[regionOf(p)],
    progress: pct,
    focus: !!state.focus?.includes(p.player.id),
    scouted: pct >= 100,
    onBoard: state.board.includes(p.player.id),
    taken: t ? { team: teamLink(t.teamId, "nickname"), pick: t.overall } : null,
    sleeper: !!state.sleeperFlags?.includes(p.player.id),
    legacy: legacyText(ctx, p.player),
    fit: revealedArchetype(s, p) ? userFit(ctx, p.player) : null,
  };
}

export function takenMap(ctx: ViewContext): Map<string, { teamId: string; overall: number }> {
  return new Map((ctx.league.liveDraft?.selections ?? []).map((s) => [s.prospectId, { teamId: s.teamId, overall: s.overall }]));
}

export interface ProspectDetail {
  key: string;
  name: string;
  pos: string;
  facts: string[];
  /** Spec 09 section 9b: his famous relative, linked. */
  family: (string | Link)[][];
  measurables: { label: string; value: string }[] | null;
  /** Each rating as a letter grade or letter range ("?" below 45% scouted for skill ratings). */
  ratings: { rating: RatingKey; name: string; lo: number; hi: number; exact: boolean; key: boolean; letter: string }[];
  archetype: string | null;
  fit: FitLevel | null;
  /** His personality trait, once interviewed (playtest 1 item 8). */
  trait: string | null;
  diamond: DiamondGrade | null;
  feel: DevFeel | null;
  medical: string | null;
  note: string;
  onBoard: boolean;
  region: string;
  progress: number;
  /** What each scouting step reveals, and whether he's there yet. */
  steps: { at: number; text: string; done: boolean }[];
  /** Who covers him, and what a week of their work adds. */
  coverage: string;
  focus: { can: boolean; why: string | null; done: boolean };
  workout: { can: boolean; why: string | null; done: boolean };
  /** Written scout reports (section 4b): one per scout who covers him. */
  reports: (Omit<WrittenReport, "comp"> & { comp: Link | null })[];
  /** Why there's no report, when there's none. */
  noReport: string | null;
  /** The combine interview room (section 4c). */
  interview: {
    open: boolean;
    why: string | null;
    meetingsLeft: number;
    meetings: number;
    questionsPerMeeting: number;
    questions: { topic: InterviewTopic; text: string; can: boolean; why: string | null }[];
    lines: InterviewLine[];
  };
}

/** Madden 26's ladder, in words for the screen. */
const LADDER: { at: number; text: string }[] = [
  { at: SCOUT_REVEALS.ARCHETYPE, text: "His archetype" },
  { at: SCOUT_REVEALS.GRADES, text: "His skill grade ranges (\"C to A−\")" },
  { at: SCOUT_REVEALS.NARROW, text: "Grade ranges narrow to two letters" },
  { at: SCOUT_REVEALS.TALENT, text: "His draft talent: the diamond grade, and an interview (dev feel and personality)" },
  { at: SCOUT_REVEALS.FULL, text: "Exact letter grades and his medical" },
];

function coverageText(clock: ScoutClock, staff: readonly Scout[], p: Prospect, perks: ReturnType<typeof userPerks>): string {
  const on = staff.filter((x) => covers(x, p));
  if (!on.length) {
    return `None of your scouts covers a ${p.player.position} in the ${SCOUT_REGION_NAMES[regionOf(p)]}. A Focus pick (Week ${SCOUT_FOCUS_WEEK} on) or a private workout at the combine can still reach him.`;
  }
  return on.map((x) => {
    const start = x.region === "NATIONAL" ? SCOUT_NATIONAL_WEEK : SCOUT_REGIONAL_WEEK;
    const when = clock.inSeason && scoutActive(x, clock.week) ? "a week" : `a week from Week ${start}`;
    return `${x.name} (${"★".repeat(x.stars)}, ${postName(x.region)}) covers him: +${weeklyGain(x, p, perks)}% ${when}`;
  }).join(". ");
}

function focusState(clock: ScoutClock, state: NonNullable<ViewContext["league"]["scouting"]>, p: Prospect): ProspectDetail["focus"] {
  const done = !!state.focus?.includes(p.player.id);
  const used = state.focus?.length ?? 0;
  const pct = progressOf(state.prospects[p.player.id]!, p);
  const why = done ? "Focus pick" : !focusOpen(clock) ? `Opens in Week ${SCOUT_FOCUS_WEEK}` : used >= SCOUT_FOCUS_PICKS ? "No focus picks left" : pct >= 100 ? "Fully scouted" : null;
  return { can: !why, why, done };
}

function detail(ctx: ViewContext, p: Prospect): ProspectDetail {
  const l = ctx.league;
  const state = l.scouting!;
  const s = state.prospects[p.player.id]!;
  const scale = classScale(l.draftClass!);
  const combineDone = l.draftClass!.stage >= 2;
  const m = p.measurables;
  const keys = new Set(keyRatingsOf(p));
  const shown = shownRatings(p.player.position);
  const pct = progressOf(s, p);
  const region = regionOf(p);
  const clock = scoutClock(l);
  const grades = gradesShown(s, p);
  return {
    key: p.player.id,
    name: `${p.player.firstName} ${p.player.lastName}`,
    pos: p.player.position,
    facts: [p.player.college, SCOUT_REGION_NAMES[region], `Age ${p.player.age}`, `${height(p.player.heightIn)}, ${p.player.weightLb} lb`, `Board #${p.boardRank}`],
    family: familyLines(ctx, p.player),
    measurables: combineDone && p.invited
      ? [{ label: "40 yd", value: m.forty.toFixed(2) }, { label: "Bench", value: String(m.bench) }, { label: "Vertical", value: `${m.vertical}"` }, { label: "Broad", value: `${m.broad}"` }, { label: "3-cone", value: m.cone.toFixed(2) }, { label: "Shuttle", value: m.shuttle.toFixed(2) }]
      : null,
    ratings: shown.map((k) => ({
      rating: k, name: RATING_NAMES[k], lo: s.ranges[k][0], hi: s.ranges[k][1], exact: grades && s.ranges[k][0] === s.ranges[k][1], key: keys.has(k),
      letter: grades ? letters(scale(p.group, k), s.ranges[k]) : "?",
    })),
    archetype: revealedArchetype(s, p) ? archetypeName(p.player.mainArchetype) : null,
    fit: revealedArchetype(s, p) ? userFit(ctx, p.player) : null,
    trait: revealedTrait(s, p) !== undefined ? (p.player.trait ? title(p.player.trait) : "None") : null,
    diamond: talentShown(s, p) ? diamondGrade(p.trueRank, p.boardRank) : null,
    feel: s.devFeel,
    medical: s.medical,
    note: state.notes[p.player.id] ?? "",
    onBoard: state.board.includes(p.player.id),
    region: SCOUT_REGION_NAMES[region],
    progress: pct,
    steps: LADDER.map((x) => ({ ...x, done: pct >= x.at })),
    coverage: coverageText(clock, userScoutDept(l)?.staff ?? [], p, userPerks(l)),
    focus: focusState(clock, state, p),
    workout: {
      can: state.combineOpen && !s.workout && state.workoutsUsed < WORKOUTS_PER_SEASON,
      done: s.workout,
      why: s.workout ? "Done" : !state.combineOpen ? "Combine phase only" : state.workoutsUsed >= WORKOUTS_PER_SEASON ? "No workouts left" : null,
    },
    ...reportsFor(ctx, p, pct),
    interview: interviewOf(ctx, p),
  };
}

/** League players a report can compare a prospect's style with (same archetype; no OVR shown). */
const compCache = new WeakMap<object, CompCandidate[]>();
function compsOf(ctx: ViewContext): CompCandidate[] {
  let c = compCache.get(ctx.league.players);
  if (!c) {
    c = ctx.league.players.filter((x) => x.teamId && !x.retired && !x.practiceSquad).map((x) => ({ id: x.id, name: `${x.firstName} ${x.lastName}`, group: classGroupOf(x.position), archetype: x.mainArchetype }));
    compCache.set(ctx.league.players, c);
  }
  return c;
}

function reportsFor(ctx: ViewContext, p: Prospect, pct: number): Pick<ProspectDetail, "reports" | "noReport"> {
  const staff = userScoutDept(ctx.league)?.staff ?? [];
  const authors = reportAuthors(staff, p, pct);
  const arch = archetypeName(p.player.mainArchetype);
  const reports = authors.map((sc) => {
    const r = writeReport(ctx.league.draftClass!, sc, p, pct, arch, compsOf(ctx));
    const comp = r.comp ? ctx.player(r.comp.id) : undefined;
    return { ...r, comp: comp ? playerLink(comp) : null };
  });
  const noReport = !authors.length
    ? `None of your scouts covers him, so there's no report. A Focus pick or a private workout puts your best scout on him.`
    : pct < SCOUT_REPORT_STEPS.FIRST_LOOK ? `Your scouts haven't seen enough of him yet. The first look comes at ${SCOUT_REPORT_STEPS.FIRST_LOOK}%.` : null;
  return { reports: pct < SCOUT_REPORT_STEPS.FIRST_LOOK ? [] : reports, noReport };
}

function interviewOf(ctx: ViewContext, p: Prospect): ProspectDetail["interview"] {
  const state = ctx.league.scouting!;
  const done = asked(state, p.player.id);
  const why = !state.combineOpen ? (ctx.league.draftClass!.stage >= 2 && done.length ? null : "Interviews open at the combine") : !p.invited ? "Not invited to the combine" : null;
  return {
    open: state.combineOpen && p.invited,
    why,
    meetingsLeft: meetingsLeft(state),
    meetings: INTERVIEW_MEETINGS,
    questionsPerMeeting: INTERVIEW_QUESTIONS,
    questions: INTERVIEW_TOPICS.map((t) => {
      const w = cantAsk(state, p, t);
      return { topic: t, text: INTERVIEW_QUESTIONS_TEXT[t], can: !w, why: w };
    }),
    lines: interviewLines(state, ctx.league.draftClass!, p),
  };
}

export interface ScoutCard {
  id: string;
  name: string;
  stars: number;
  specialties: ClassGroup[];
  region: ScoutPost;
  regionName: string;
  positions: ClassGroup[];
  /** Can his positions still change? */
  positionsOpen: boolean;
  /** When he works, and how fast. */
  status: string;
  /** Prospects he covers in this class. */
  covering: number;
}

export interface BreakdownCell {
  /** Prospects in the top 100 and in draftable range (top 224) on the big board. */
  top100: number;
  draftable: number;
  /** 0-3: how strong this spot is against the class average. */
  heat: number;
}

/** The Regional Breakdown (Madden): each position's talent by region, and the class as a whole (National). */
export interface Breakdown {
  columns: { key: ScoutPost; name: string }[];
  rows: { group: ClassGroup; cells: BreakdownCell[] }[];
}

export interface TimelineStep {
  key: string;
  when: string;
  text: string;
  state: "done" | "now" | "later";
}

export interface ScoutingView {
  open: boolean;
  draftYear: Link | null;
  fullyScouted: number;
  classPct: number;
  /** Prospects with grades shown (45%+) and with draft talent shown (90%+). */
  graded: number;
  talent: number;
  workoutsLeft: number;
  combineOpen: boolean;
  staffOpen: boolean;
  focusOpen: boolean;
  focusLeft: number;
  focusPicks: { key: string; name: Link; pos: string; progress: number }[];
  headlines: string[];
  timeline: TimelineStep[];
  groups: { value: string; label: string }[];
  positionOptions: { value: string; label: string }[];
  regions: { value: string; label: string }[];
  posts: { value: ScoutPost; label: string }[];
  rows: ProspectRow[];
  detail: ProspectDetail | null;
  /** The department (shown even before the class arrives, so scouts can be hired). */
  staff: ScoutCard[];
  pool: ScoutCard[];
  /** Star levels of the empty staff spots. */
  openSlots: number[];
  autoFocus: boolean;
  breakdown: Breakdown | null;
  lastReport: string | null;
  how: string[];
}

function scoutCard(x: Scout, clock: ScoutClock, covering = 0): ScoutCard {
  const start = x.region === "NATIONAL" ? SCOUT_NATIONAL_WEEK : SCOUT_REGIONAL_WEEK;
  const speed = SCOUT_SPEED[x.stars - 1]!;
  const working = clock.inSeason && scoutActive(x, clock.week);
  const pace = `+${speed}% a week on each (+${Math.round(speed * SCOUT_SPECIALTY_MULT)}% on his specialties)`;
  return {
    id: x.id,
    name: x.name,
    stars: x.stars,
    specialties: x.specialties,
    region: x.region,
    regionName: postName(x.region),
    positions: x.positions,
    positionsOpen: positionsOpen(x, clock),
    status: !clock.inSeason && !clock.staffOpen ? `Done for this class: ${pace}` : working ? `Working: ${pace}` : `Starts after Week ${start}'s games: ${pace}`,
    covering,
  };
}

function timeline(clock: ScoutClock, focusLeft: number, combine: "before" | "open" | "after", noClass = false): TimelineStep[] {
  // Between the draft and Week 1 there is no class yet: every step is still ahead (bug hunt 3).
  if (noClass) clock = { ...clock, inSeason: true, week: 0 };
  const started = (week: number) => !clock.staffOpen && (!clock.inSeason || clock.week >= week);
  const steps: TimelineStep[] = [
    { key: "w1", when: "Until Week 1", text: "Hire, let go and send scouts to regions or National. Check the Regional Breakdown.", state: clock.staffOpen ? "now" : noClass ? "later" : "done" },
    { key: "w3", when: `Week ${SCOUT_REGIONAL_WEEK}`, text: "Regional scouts start on their positions in their region.", state: started(SCOUT_REGIONAL_WEEK) ? "done" : "later" },
    { key: "w8", when: `Week ${SCOUT_NATIONAL_WEEK}`, text: "Your national scout starts on his positions across the whole class.", state: started(SCOUT_NATIONAL_WEEK) ? "done" : "later" },
    {
      key: "w13", when: `Week ${SCOUT_FOCUS_WEEK}`, text: `${SCOUT_FOCUS_PICKS} Focus picks: +${SCOUT_FOCUS_GAIN}% each, at once.`,
      state: !focusOpen(clock) ? "later" : focusLeft > 0 && combine !== "after" ? "now" : "done",
    },
    { key: "combine", when: "Combine", text: `Drill results for invitees, and ${WORKOUTS_PER_SEASON} private workouts: +${SCOUT_WORKOUT_GAIN}% each.`, state: combine === "open" ? "now" : combine === "after" ? "done" : "later" },
  ];
  return steps;
}

function howItWorks(): string[] {
  return [
    `You have ${SCOUT_STAFF_STARS.length} scouts: one 3-star, one 2-star and three 1-star. Each has two position specialties. You can only replace a scout with one of the same stars, and only until Week 1 is played.`,
    "Send each scout to a region (Northeast, Southeast, Central or West) or to National. Every prospect's college is in one region. One scout can be National: he covers the whole class.",
    `Give each scout ${SCOUT_POSITIONS} positions. From Week ${SCOUT_REGIONAL_WEEK}, regional scouts raise the scouting % of every prospect at those positions in their region, every week. The national scout starts in Week ${SCOUT_NATIONAL_WEEK}. More stars scout faster, and a scout is faster on his specialties.`,
    `From Week ${SCOUT_FOCUS_WEEK} you get ${SCOUT_FOCUS_PICKS} Focus picks (+${SCOUT_FOCUS_GAIN}% each). At the combine you get ${WORKOUTS_PER_SEASON} private workouts (+${SCOUT_WORKOUT_GAIN}% each, and his athletic ratings exact).`,
    `Each scout writes a report on the players he covers: a first look at ${SCOUT_REPORT_STEPS.FIRST_LOOK}%, strengths and concerns at ${SCOUT_REPORT_STEPS.TRAITS}%, and a round grade with a style comparison at ${SCOUT_REPORT_STEPS.ROUND}%. A 3-star scout is usually right; a 1-star can miss badly.`,
    `At the combine you get ${INTERVIEW_MEETINGS} interview meetings with invited prospects, ${INTERVIEW_QUESTIONS} of 4 questions each. Answers reveal his dev feel, personality, medical, or narrow his key grades, early.`,
    "From the combine, the war room shows how each scout grades the players he knows well, and the draft buzz brings rumors your best scout calls real or smoke.",
    `What the % shows: ${LADDER.map((x) => `${x.at}% ${x.text.charAt(0).toLowerCase()}${x.text.slice(1)}`).join("; ")}.`,
  ];
}

function breakdownOf(cls: NonNullable<ViewContext["league"]["draftClass"]>): Breakdown {
  const columns = SCOUT_POSTS.map((r) => ({ key: r, name: postName(r) }));
  const groups = CLASS_GROUPS.filter((g) => g !== "K" && g !== "P" && g !== "FB");
  const cell = (list: Prospect[], avg: number): BreakdownCell => {
    const top100 = list.filter((p) => p.boardRank <= 100).length;
    const draftable = list.filter((p) => p.boardRank <= DRAFT_PICKS).length;
    const heat = avg <= 0 ? 0 : top100 >= avg * 1.6 ? 3 : top100 >= avg * 1.1 ? 2 : top100 >= avg * 0.6 ? 1 : 0;
    return { top100, draftable, heat };
  };
  return {
    columns,
    rows: groups.map((g) => {
      const all = cls.prospects.filter((p) => p.group === g);
      const avgNational = cls.prospects.filter((p) => p.boardRank <= 100).length / groups.length;
      return {
        group: g,
        cells: SCOUT_POSTS.map((r) => (r === "NATIONAL" ? cell(all, avgNational) : cell(all.filter((p) => regionOf(p) === r), avgNational / SCOUT_REGIONS.length))),
      };
    }),
  };
}

export function scoutingView(ctx: ViewContext, params: { group?: string; region?: string; scouted?: boolean; focus?: boolean; fit?: boolean; id?: string; detailOnly?: boolean } = {}): ScoutingView {
  const l = ctx.league;
  const cls = l.draftClass;
  const state = l.scouting;
  const dept = userScoutDept(l);
  const clock = scoutClock(l);
  const groups = [{ value: "", label: "All positions" }, ...CLASS_GROUPS.map((g) => ({ value: g, label: g }))];
  const regions = [{ value: "", label: "All regions" }, ...SCOUT_REGIONS.map((r) => ({ value: r, label: SCOUT_REGION_NAMES[r] }))];
  const coverCount = (x: Scout) => (cls ? cls.prospects.filter((p) => covers(x, p)).length : 0);
  const base = {
    staff: (dept?.staff ?? []).map((x) => scoutCard(x, clock, coverCount(x))),
    pool: (dept?.pool ?? []).map((x) => scoutCard(x, clock)),
    openSlots: dept ? openSlots(dept) : [],
    autoFocus: dept?.autoFocus ?? true,
    staffOpen: clock.staffOpen,
    focusOpen: focusOpen(clock),
    how: howItWorks(),
    regions,
    groups,
    positionOptions: CLASS_GROUPS.map((g) => ({ value: g, label: g })),
    posts: SCOUT_POSTS.map((r) => ({ value: r, label: postName(r) })),
  };
  if (!cls || !state) {
    return {
      open: false, draftYear: null, fullyScouted: 0, classPct: 0, graded: 0, talent: 0, workoutsLeft: 0, combineOpen: false, focusLeft: SCOUT_FOCUS_PICKS, focusPicks: [],
      headlines: [], timeline: timeline(clock, SCOUT_FOCUS_PICKS, "before", true), rows: [], detail: null, breakdown: null, lastReport: null, ...base,
    };
  }
  const taken = takenMap(ctx);
  const rows = params.detailOnly ? [] : [...cls.prospects]
    .sort((a, b) => a.boardRank - b.boardRank)
    .map((p) => prospectRow(ctx, p, taken))
    .filter((r) => (!params.group || r.group === params.group)
      && (!params.region || r.region === SCOUT_REGION_NAMES[params.region as ScoutRegion])
      && (!params.scouted || r.progress > 0)
      && (!params.focus || r.focus)
      && (!params.fit || r.fit === "GREAT" || r.fit === "GOOD"));
  const p = params.id ? cls.prospects.find((x) => x.player.id === params.id) : undefined;
  const byId = new Map(cls.prospects.map((x) => [x.player.id, x]));
  const rep = state.lastReport;
  const lastReport = rep && rep.gains.length
    ? `${rep.label}: your scouts moved ${rep.gains.length} prospects; ${rep.gains.filter((g) => g.to >= SCOUT_REVEALS.TALENT && g.from < SCOUT_REVEALS.TALENT).length} reached ${SCOUT_REVEALS.TALENT}%.`
    : null;
  return {
    open: true,
    draftYear: seasonLink(cls.draftYear, `${cls.draftYear} draft class`),
    fullyScouted: fullyScoutedCount(state, cls),
    classPct: classScoutedPct(state, cls),
    graded: scoutedAtLeast(state, cls, SCOUT_REVEALS.GRADES),
    talent: scoutedAtLeast(state, cls, SCOUT_REVEALS.TALENT),
    workoutsLeft: WORKOUTS_PER_SEASON - state.workoutsUsed,
    combineOpen: state.combineOpen,
    focusLeft: SCOUT_FOCUS_PICKS - (state.focus?.length ?? 0),
    focusPicks: (state.focus ?? []).flatMap((id) => {
      const x = byId.get(id);
      return x ? [{ key: id, name: prospectLink(x), pos: x.player.position, progress: progressOf(state.prospects[id]!, x) }] : [];
    }),
    headlines: cls.personality.headlines,
    timeline: timeline(clock, SCOUT_FOCUS_PICKS - (state.focus?.length ?? 0), state.combineOpen ? "open" : cls.stage >= 2 ? "after" : "before"),
    rows,
    detail: p ? detail(ctx, p) : null,
    breakdown: breakdownOf(cls),
    lastReport,
    ...base,
  };
}

// --- The Draft Board and the Draft Room ---------------------------------------------------------

export interface TickerPick {
  key: string;
  pick: number;
  round: number;
  team: Link;
  player: Link | null;
  pos: string | null;
  mine: boolean;
  now: boolean;
}

export interface DraftView {
  mode: "none" | "board" | "room";
  draftYear: Link | null;
  board: ProspectRow[];
  mocks: { value: string; label: string }[];
  mock: { key: string; pick: number; team: Link; player: Link; pos: string; mine: boolean }[];
  room: null | {
    onClock: { team: Link; round: number; pick: number; mine: boolean } | null;
    ticker: TickerPick[];
    needs: { group: string; level: string; best: ProspectRow[] }[];
    best: ProspectRow[];
    /** The whole class, best board rank first, drafted players included (playtest 4: "view the entire draft board"). */
    all: ProspectRow[];
    positions: string[];
    yourPicks: Link[];
    drafted: ProspectRow[];
    tradeDown: { key: string; team: Link; gives: Link[]; target: Link }[];
    tradeUp: { gives: Link[] } | { reason: string };
  };
  last: null | { year: Link; picks: { key: string; pick: number; round: number; player: Link; pos: string }[] };
  /** Draft buzz (section 4e), from the combine on. */
  buzz: BuzzRow[];
  /** The war room (section 4d). */
  warRoom: WarRoomView;
}

export interface BuzzRow {
  key: string;
  kind: "RISER" | "FALLER" | "RUMOR" | "MOCK";
  /** "Up 9", "Down 14", "Rumor", "Mock". */
  tag: string;
  prospect: Link;
  pos: string;
  team: Link | null;
  text: string;
  /** Your scout's call on a rumor. */
  take: { scout: string; call: "REAL" | "SMOKE"; line: string } | null;
  /** After the team picks: what happened, and whether your scout called it. */
  outcome: { text: string; right: boolean } | null;
}

export interface WarRoomRow {
  key: string;
  name: Link;
  pos: string;
  college: string;
  boardRank: number;
  consensus: string;
  split: boolean;
  votes: { name: string; stars: number; round: string; covered: boolean }[];
  high: { scoutName: string; quote: string } | null;
  low: { scoutName: string; quote: string } | null;
  onBoard: boolean;
  taken: boolean;
}

export interface WarRoomView {
  open: boolean;
  why: string | null;
  columns: { key: string; label: string; rows: WarRoomRow[] }[];
  splits: number;
}

export function draftView(ctx: ViewContext, params: { mock?: number } = {}): DraftView {
  const l = ctx.league;
  const cls = l.draftClass;
  const uid = l.userTeamId;
  const lastDraft = l.lastDraft && uid
    ? {
      year: seasonLink(l.lastDraft.draftYear, `${l.lastDraft.draftYear} draft`),
      picks: l.lastDraft.selections.filter((s) => s.teamId === uid).flatMap((s) => {
        const p = ctx.player(s.playerId);
        return p ? [{ key: p.id, pick: s.overall, round: s.round, player: playerLink(p), pos: p.position }] : [];
      }),
    }
    : null;
  if (!cls || !l.scouting) return { mode: "none", draftYear: null, board: [], mocks: [], mock: [], room: null, last: lastDraft, buzz: [], warRoom: { open: false, why: "Class arrives Week 1", columns: [], splits: 0 } };
  const taken = takenMap(ctx);
  const byId = new Map(cls.prospects.map((p) => [p.player.id, p]));
  const board = l.scouting.board.flatMap((id) => (byId.get(id) ? [prospectRow(ctx, byId.get(id)!, taken, "draft")] : []));
  const mockIndex = Math.min(params.mock ?? cls.mocks.length - 1, cls.mocks.length - 1);
  const mock = (cls.mocks[mockIndex]?.picks ?? []).slice(0, 32).flatMap((m) => {
    const p = byId.get(m.prospectId);
    return p ? [{ key: String(m.overall), pick: m.overall, team: teamLink(m.teamId, "nickname"), player: prospectLink(p, "draft"), pos: p.player.position, mine: m.teamId === uid }] : [];
  });
  const view: DraftView = {
    mode: l.liveDraft ? "room" : "board",
    draftYear: seasonLink(cls.draftYear, `${cls.draftYear} draft`),
    board,
    mocks: cls.mocks.map((m, i) => ({ value: String(i), label: `Mock: ${m.label}` })),
    mock,
    room: null,
    last: lastDraft,
    buzz: buzzRows(ctx),
    warRoom: warRoomOf(ctx),
  };
  const run = liveDraftRun(l);
  if (!run || !uid) return view;
  const clock = isDone(run) ? null : onClock(run);
  const ticker: TickerPick[] = [];
  for (let i = Math.max(0, run.index - 5); i < Math.min(run.slots.length, run.index + 7); i++) {
    const slot = run.slots[i]!;
    const sel = run.selections[i];
    const team = sel?.teamId ?? slotOwner(run.teams, slot, run.season);
    ticker.push({
      key: String(slot.overall), pick: slot.overall, round: slot.round, team: teamLink(team, "abbrev"),
      player: sel ? prospectLink(sel.prospect, "draft") : null, pos: sel?.prospect.player.position ?? null, mine: team === uid, now: i === run.index,
    });
  }
  const avail = run.available;
  const needs = needsOf(run, uid);
  const order = ["CRITICAL", "HIGH"] as const;
  const top = CLASS_GROUPS.filter((g) => order.includes(needs[g] as (typeof order)[number])).sort((a, b) => order.indexOf(needs[a] as never) - order.indexOf(needs[b] as never)).slice(0, 3);
  const yourPicks = run.slots.slice(run.index).filter((s) => slotOwner(run.teams, s, run.season) === uid).map((s) => {
    const pk = pickForSlot(run.teams, s, run.season);
    return pk ? pickLink(pk, `Rd ${s.round} #${s.overall}`) : seasonLink(run.season, `Rd ${s.round} #${s.overall}`);
  });
  const pkg = clock && !userOnClock(l) ? tradeUpPackage(l) : { reason: clock ? "You're on the clock" : "The draft is over" };
  view.room = {
    onClock: clock ? { team: teamLink(clock.teamId), round: clock.slot.round, pick: clock.slot.overall, mine: clock.teamId === uid } : null,
    ticker,
    needs: top.map((g) => ({ group: g, level: needs[g] === "CRITICAL" ? "Big need" : "Need", best: avail.filter((p) => p.group === g).slice(0, 3).map((p) => prospectRow(ctx, p, taken, "draft")) })),
    best: avail.slice(0, 10).map((p) => prospectRow(ctx, p, taken, "draft")),
    all: [...cls.prospects].sort((a, b) => a.boardRank - b.boardRank).map((p) => prospectRow(ctx, p, taken, "draft")),
    positions: [...new Set(cls.prospects.map((p) => p.player.position))].sort((a, b) => POSITIONS.indexOf(a) - POSITIONS.indexOf(b)),
    yourPicks,
    drafted: run.selections.filter((s) => s.teamId === uid).map((s) => prospectRow(ctx, s.prospect, taken, "draft")),
    // The three nearest callers (suitors come nearest pick first).
    tradeDown: userTradeDownOffers(l).slice(0, 3).map((o) => ({
      key: o.fromTeamId, team: teamLink(o.fromTeamId), gives: o.gives.map((g) => pickLink(g)), target: prospectLink(o.target, "draft"),
    })),
    tradeUp: "picks" in pkg ? { gives: pkg.picks.map((g) => pickLink(g)) } : pkg,
  };
  return view;
}

// --- Draft buzz and the war room (spec 06 sections 4d, 4e) -----------------------------------------

/** Who each team took, from the draft in progress or the one just finished. */
function picksMade(ctx: ViewContext): Map<string, string> {
  const l = ctx.league;
  const m = new Map<string, string>();
  for (const s of l.liveDraft?.selections ?? []) m.set(s.prospectId, s.teamId);
  if (l.lastDraft && l.draftClass && l.lastDraft.draftYear === l.draftClass.draftYear) for (const s of l.lastDraft.selections) m.set(s.playerId, s.teamId);
  return m;
}

function buzzRows(ctx: ViewContext): BuzzRow[] {
  const l = ctx.league;
  const cls = l.draftClass!;
  const byId = new Map(cls.prospects.map((p) => [p.player.id, p]));
  const made = picksMade(ctx);
  const draftOver = !l.liveDraft && !!l.lastDraft && l.lastDraft.draftYear === cls.draftYear;
  return (l.scouting?.buzz ?? []).flatMap((b, i) => {
    const p = byId.get(b.prospectId);
    if (!p) return [];
    const name = `${p.player.firstName} ${p.player.lastName}`;
    const team = b.teamId ? teamLink(b.teamId, "nickname") : null;
    const base = { key: `${i}`, kind: b.kind, prospect: prospectLink(p, "draft"), pos: p.player.position, team, take: null, outcome: null };
    if (b.kind === "MOCK") return [{ ...base, tag: "Mock", text: `Latest mock: ${name} goes No. ${b.pick} to the ${team!.label}.` }];
    if (b.kind === "RISER") {
      const fast = p.invited && p.measurables.forty <= 4.45;
      return [{ ...base, tag: `Up ${b.moved}`, text: `${name} is climbing boards after the combine${fast ? `, helped by a ${p.measurables.forty.toFixed(2)} forty` : ""}. Now No. ${p.boardRank} on the big board.` }];
    }
    if (b.kind === "FALLER") return [{ ...base, tag: `Down ${-b.moved!}`, text: `${name} slid after the combine. Teams have cooled on him, now No. ${p.boardRank}.` }];
    const takenBy = made.get(b.prospectId);
    const decided = takenBy !== undefined || draftOver;
    const happened = takenBy === b.teamId;
    const take = b.read && b.readerName ? { scout: b.readerName, call: b.read, line: (b.read === "REAL" ? BUZZ_REAL_REASONS : BUZZ_SMOKE_REASONS)[b.reason ?? 0]! } : null;
    const outcome = decided ? {
      text: happened ? `It was real: the ${team!.label} took him.` : takenBy ? `Smoke: he went to the ${teamLink(takenBy, "nickname").label}.` : "Smoke: they passed on him.",
      right: (b.read === "REAL") === happened,
    } : null;
    return [{ ...base, tag: "Rumor", text: `The ${team!.label} are said to love ${p.player.position} ${name} with their pick at No. ${b.pick}.`, take, outcome }];
  });
}

function warRoomOf(ctx: ViewContext): WarRoomView {
  const l = ctx.league;
  const cls = l.draftClass!;
  const state = l.scouting!;
  const open = l.phase === "COMBINE" || l.phase === "DRAFT";
  const cols = [
    { key: "1", label: "Round 1", test: (r: number) => r === 1 },
    { key: "2", label: "Round 2", test: (r: number) => r === 2 },
    { key: "3", label: "Round 3", test: (r: number) => r === 3 },
    { key: "4", label: "Rounds 4-7", test: (r: number) => r >= 4 && r <= 7 },
    { key: "8", label: "Undrafted", test: (r: number) => r >= 8 },
  ];
  if (!open) return { open: false, why: "Your scouts meet in the war room at the combine, before the draft.", columns: [], splits: 0 };
  const staff = userScoutDept(l)?.staff ?? [];
  const made = picksMade(ctx);
  const ids = new Set([...state.board, ...[...cls.prospects].sort((a, b) => a.boardRank - b.boardRank).slice(0, WAR_ROOM_TOP).map((p) => p.player.id)]);
  const rows = cls.prospects
    .filter((p) => ids.has(p.player.id) && progressOf(state.prospects[p.player.id]!, p) >= SCOUT_REPORT_STEPS.ROUND)
    .map((p) => {
      const e = warRoomEntry(cls, staff, p, progressOf(state.prospects[p.player.id]!, p));
      return {
        row: {
          key: p.player.id, name: prospectLink(p, "draft"), pos: p.player.position, college: p.player.college, boardRank: p.boardRank,
          consensus: roundLabel(e.consensus), split: e.split,
          votes: e.votes.map((v) => ({ name: v.scoutName, stars: v.stars, round: roundLabel(v.round), covered: v.covered })),
          high: e.high, low: e.low, onBoard: state.board.includes(p.player.id), taken: made.has(p.player.id),
        } satisfies WarRoomRow,
        consensus: e.consensus,
      };
    })
    .sort((a, b) => a.consensus - b.consensus || a.row.boardRank - b.row.boardRank);
  return {
    open: true,
    why: rows.length ? null : `No prospect is ${SCOUT_REPORT_STEPS.ROUND}% scouted yet. Your scouts only grade players they know well.`,
    columns: cols.map((c) => ({ key: c.key, label: c.label, rows: rows.filter((r) => c.test(r.consensus)).map((r) => r.row) })).filter((c) => c.rows.length),
    splits: rows.filter((r) => r.row.split).length,
  };
}

/** The board's one-line family tag (spec 09 section 9b). */
function legacyText(ctx: ViewContext, p: Prospect["player"]): string | null {
  const r = p.bloodline && ctx.playersById.get(p.bloodline.relativeId);
  return r ? `${relationLabel(p.bloodline!.relation)} ${fameTag(r)} ${r.position} ${r.firstName} ${r.lastName}` : null;
}
