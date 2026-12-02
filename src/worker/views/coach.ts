// The Coach screen (specs/11-ui.md section 5.17; rules in spec 09): the coach card, the skill tree
// with its gates and borrowed styles (Unleash "Coming soon"), the owner panel (hidden when firing
// is off), career history and, when he has no team, the openings.
import { goalProgressView, type GoalProgressView } from "./ownerGoal";
import { COACH_LEVEL_XP, TIER_COST, TIER_GATE } from "../../config/config";
import { borrowBlock, nextBorrowCost, nextRankCost, ownRankPoints, rankBlock, rankIndex, raiseBlock, tierBlock } from "../../core/coaching/tree";
import { NOT_IN_V1, STYLES, SUB_UPGRADES, TIERS, TIER_INDEX } from "../../core/coaching/styles";
import { getCoachView, getOpenings } from "../../core/league/coachSteps";
import type { CoachStyle, SubUpgradeId, Tier } from "../../core/model/types";
import type { ViewContext } from "./context";
import { money, STYLE_NAMES, title } from "./format";
import { coachLink, seasonLink, teamLink, type Link } from "./links";
import { shownOvr } from "../../core/ratings/ovr";

/** One line per sub-upgrade, from spec 09 section 5's tables (per rank: Bronze / Silver / Gold / Diamond). */
const SUB_TEXT: Record<SubUpgradeId, string> = {
  QB_CONNOISSEUR: "QB core ratings +1 / +1 all / +2 / +2 all. Diamond: fewer interceptions under pressure",
  BACKFIELD_BOSS: "HB and FB core ratings up. Diamond: fumbles ×0.75",
  ROUTE_MASTER: "WR core ratings up. Diamond: drops ×0.8",
  SEAM_SPECIALIST: "TE core ratings up. Diamond: wins more contested catches",
  TRENCH_GENERAL: "OL core ratings up. Diamond: OL penalties ×0.75",
  PASS_RUSH_GURU: "DL and EDGE core ratings up. Diamond: pressure rate ×1.10",
  SIGNAL_CALLER: "LB core ratings up. Diamond: missed tackles ×0.8",
  NO_FLY_ZONE: "CB and S core ratings up. Diamond: fewer 20+ yard plays allowed",
  SPECIAL_TEAMS_ACE: "K, P and returners up. Diamond: better from 50+",
  TWO_MINUTE_DRILL: "Offense core ratings up in the last two minutes of each half",
  UNLEASH: "Coming soon",
  FOCUS_FACTORY: "Focus players +5 / 10 / 15 / 20% XP",
  SKILL_MENTOR: "QB, HB, FB, WR, TE +5 / 10 / 15 / 20% XP",
  TRENCHES_MENTOR: "OL, DL, EDGE +5 / 10 / 15 / 20% XP",
  BACK_SEVEN_MENTOR: "LB, CB, S +5 / 10 / 15 / 20% XP",
  ROOKIE_SCALE: "Players on rookie deals +5 / 10 / 15 / 20% XP",
  BENCH_BUILDER: "Backups' practice XP +25 / 50 / 75 / 100%",
  VETERANS_TOUCH: "Regression slowed 5 / 10 / 15 / 20%",
  CAMP_DIRECTOR: "Better camps; Diamond adds an 8th camp slot",
  QB_SCOUT: "Scouting QBs costs 10 / 20 / 30 / 40% less",
  SKILL_SCOUT: "Scouting HB, FB, WR, TE costs 10 / 20 / 30 / 40% less",
  TRENCHES_SCOUT: "Scouting OL, DL, EDGE costs 10 / 20 / 30 / 40% less",
  BACK_SEVEN_SCOUT: "Scouting LB, CB, S costs 10 / 20 / 30 / 40% less",
  SLEEPER_RADAR: "Flags 1 / 2 / 3 / 4 likely sleepers per class",
  FILM_ROOM: "Film study shows archetypes, then rating ranges",
  PRO_SCOUT: "Trend arrows on other teams' players",
  UDFA_HUNTER: "Free full scouts on undrafted players; UDFAs like you more",
  SKILL_PULL: "FA interest from QB, HB, FB, WR, TE +2 / 4 / 6 / 8%",
  TRENCHES_PULL: "FA interest from OL, DL, EDGE +2 / 4 / 6 / 8%",
  BACK_SEVEN_PULL: "FA interest from LB, CB, S +2 / 4 / 6 / 8%",
  LATE_ROUND_BARGAINS: "Round 4-7 picks cost 10 / 20 / 30 / 40% less in trades",
  DRAFT_DAY_WHEELER: "Trading up in the draft costs 5 / 10 / 15 / 20% less",
  HOMETOWN_DISCOUNT: "Your players' re-signing asks drop 3 / 6 / 9 / 12%",
  CAP_RELIEF: "Bad contracts you trade away hurt 10 / 20 / 30 / 40% less",
  DEADLINE_DEALER: "1 / 2 / 3 / 4 extra trade offers a week in Weeks 8-9",
  BIG_STAGE: "Playoff wins give 10 / 20 / 30 / 40% more coach XP",
  GOAL_GETTER: "Owner-goal coach XP +10 / 20 / 30 / 40%",
  GIANT_KILLER: "Wins over better teams give 15 / 30 / 45 / 60% more coach XP",
  RESUME_BUILDER: "+1 CSP each season you win 12 / 11 / 10 / 9+ games",
  MEDIA_DARLING: "FA interest +1 / 2 / 3 / 4%, all positions",
  OWNERS_FAVORITE: "Firing grace +1 / 2 / 3 / 4 seasons",
};

function subName(id: SubUpgradeId): string {
  const words = id.split("_").map((w) => w.charAt(0) + w.slice(1).toLowerCase()).join(" ");
  return words.replace("Qb", "QB").replace("Udfa", "UDFA").replace("Resume", "Résumé").replace("Owners", "Owner's").replace("Veterans", "Veteran's").replace("Skill Mentor", "Skill Position Mentor").replace("Skill Pull", "Skill Position Pull");
}

export interface SubNode {
  key: string;
  id: SubUpgradeId;
  name: string;
  text: string;
  /** -1 unbought, 0-3 Bronze-Diamond. */
  rank: number;
  cost: number | null;
  block: string | null;
  soon: boolean;
}

export interface StyleTree {
  key: string;
  style: string;
  tier: Tier;
  own: boolean;
  nodes: SubNode[];
  raise: { cost: number | null; block: string | null } | null;
}

export interface CoachScreenView {
  coach: Link;
  isUser: boolean;
  style: string;
  tier: Tier;
  level: number;
  xp: number;
  xpNeed: number;
  csp: number;
  prestige: number;
  age: number;
  team: Link | null;
  nextTier: { tier: Tier; cost: number; gate: number; have: number; block: string | null } | null;
  trees: StyleTree[];
  borrow: { value: CoachStyle; label: string; cost: number | null; block: string | null }[];
  respec: boolean;
  owner: { goal: string; patience: number; warning: boolean; favorite: number | null } | null;
  /** The owner goal progress bar (New Ideas v1), for a coach with a team and this season's goal. */
  goalProgress: GoalProgressView | null;
  career: { key: string; season: Link; team: Link; record: string; result: string }[];
  awards: string[];
  openings: { key: string; team: Link; ovr: number; cap: string; goal: string; args: string }[] | null;
  canQuit: boolean;
}

export function coachView(ctx: ViewContext, params: { id?: string } = {}): CoachScreenView {
  const l = ctx.league;
  const v = getCoachView(l, params.id);
  const c = v.coach;
  const isUser = c.isUser;
  const node = (id: SubUpgradeId): SubNode => ({
    key: id, id, name: subName(id),
    text: SUB_TEXT[id], rank: rankIndex(c, id), cost: nextRankCost(c, id), block: isUser ? rankBlock(c, id) : "not your coach", soon: NOT_IN_V1.has(id),
  });
  const next = TIERS[TIER_INDEX[c.styleTier] + 1] as Exclude<Tier, "BRONZE"> | undefined;
  const trees: StyleTree[] = [
    { key: c.style, style: STYLE_NAMES[c.style]!, tier: c.styleTier, own: true, nodes: SUB_UPGRADES[c.style].map(node), raise: null },
    ...c.borrowed.map((b) => ({ key: b.style, style: STYLE_NAMES[b.style]!, tier: b.tier, own: false, nodes: SUB_UPGRADES[b.style].map(node), raise: { cost: nextBorrowCost(c), block: isUser ? raiseBlock(c, b.style) : "not your coach" } })),
  ];
  const goal = c.ownerGoal;
  return {
    coach: coachLink(c),
    isUser,
    style: STYLE_NAMES[c.style]!,
    tier: c.styleTier,
    level: c.level,
    xp: c.xp,
    xpNeed: COACH_LEVEL_XP,
    csp: c.cspAvailable,
    prestige: Math.round(v.prestige * 100), // shown 0-100
    age: c.age,
    team: c.teamId ? teamLink(c.teamId) : null,
    nextTier: next ? { tier: next, cost: TIER_COST[next], gate: TIER_GATE[next], have: ownRankPoints(c), block: isUser ? tierBlock(c) : "not your coach" } : null,
    trees,
    borrow: STYLES.filter((s) => s !== c.style && !c.borrowed.some((b) => b.style === s)).map((s) => ({ value: s, label: STYLE_NAMES[s]!, cost: nextBorrowCost(c), block: isUser ? borrowBlock(c, s) : "not your coach" })),
    respec: isUser && c.style === "HOT_SHOT" && TIER_INDEX[c.styleTier] >= 2 && l.phase === "PRE_OFFSEASON" && c.lastRespecSeason !== l.season,
    goalProgress: c.teamId ? goalProgressView(ctx, c.teamId) : null,
    owner: v.firing && goal ? { goal: goal.text, patience: v.patience ?? 0, warning: v.warning, favorite: v.ownersFavorite } : null,
    career: [...c.career].reverse().map((s) => ({
      key: `${s.season}-${s.teamId}`, season: seasonLink(s.season), team: teamLink(s.teamId, "full", s.season),
      record: `${s.w}-${s.l}${s.t ? `-${s.t}` : ""}`, result: s.result,
    })),
    awards: c.awards.map((a) => `${a.season} ${title(a.type.replace(/_/g, " "))}`),
    openings: isUser && !c.teamId ? getOpenings(l).map((o) => ({ key: o.teamId, team: teamLink(o.teamId), ovr: shownOvr(o.teamOvr), cap: money(o.capSpace), goal: o.goal, args: o.teamId })) : null,
    canQuit: isUser && !!c.teamId && l.phase === "PRE_OFFSEASON" && l.coaching.openings.some((id) => id !== c.teamId),
  };
}
