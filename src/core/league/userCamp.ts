// The user's Training Camp (specs/04-player-development.md section 9; specs/11-ui.md section 5.18):
// AI teams run their camps on entering TRAINING_CAMP; the user's team assigns its own and presses
// Run camp. Leaving the phase without running it auto-fills by the AI's priority list and runs
// (QUESTIONS spec 11), so an untouched league plays exactly as before.
import { CALIBRATION } from "../../config/config";
import { perksOf } from "../coaching/perks";
import type { DevTier, Player } from "../model/types";
import { RATING_KEYS, type RatingKey } from "../model/ratings";
import { aiCamps, applyCamp, campError, campKey, campSlots, runCamps, type Camp } from "../progression/camps";
import { refreshDepthCharts } from "./games";
import type { League } from "./league";

export interface CampResult {
  camp: Camp;
  ovrBefore: number;
  ovrAfter: number;
  /** Dev tier after the camp when it shows a tier (reveal, dev boost). */
  tier: DevTier | null;
  tierBefore: DevTier | null;
  changes: { key: RatingKey; from: number; to: number }[];
  /** Health camps: what they did. */
  note: string | null;
}

export interface UserCamp {
  season: number;
  camps: Camp[];
  ran: boolean;
  skipped: boolean;
  results: CampResult[];
}

const userRoster = (league: League) => league.players.filter((p) => p.teamId === league.userTeamId && !p.retired && !p.practiceSquad);
const userTeam = (league: League) => league.teams.find((t) => t.id === league.userTeamId)!;

export function userCampSlots(league: League): number {
  return campSlots(perksOf(userTeam(league)));
}

/** What a camp would do to a player, without doing it (the preview panel). */
export function campPreview(league: League, camp: Camp): CampResult {
  const p = league.players.find((x) => x.id === camp.playerId)!;
  const after = applyCamp(p, camp, league.season, CALIBRATION, perksOf(userTeam(league)));
  return resultOf(p, after, camp);
}

function resultOf(before: Player, after: Player, camp: Camp): CampResult {
  const showsTier = camp.kind === "REVEAL" || camp.kind === "DEV_BOOST";
  return {
    camp,
    ovrBefore: before.ovr,
    ovrAfter: after.ovr,
    tier: showsTier ? after.devTier : null,
    tierBefore: camp.kind === "DEV_BOOST" ? before.devTier : null,
    changes: RATING_KEYS.filter((k) => after.ratings[k] !== before.ratings[k]).map((k) => ({ key: k, from: before.ratings[k], to: after.ratings[k] })),
    note: camp.kind === "HEALTH" ? (camp.mode === "HEAL" ? `Injury: ${before.injury?.weeksOut ?? 0} → ${after.injury?.weeksOut ?? 0} weeks` : "−30% injury risk this season") : null,
  };
}

function open(league: League, closing = false): UserCamp | string {
  const c = league.userCamp;
  if ((!closing && league.phase !== "TRAINING_CAMP") || !c || c.season !== league.season) return "Training camp isn't open";
  if (c.ran) return "Camp has already run this year";
  return c;
}

/** Put a camp in slot `index` (or the first open slot). Returns why not, or null. */
export function assignCamp(league: League, camp: Camp, index?: number): string | null {
  const c = open(league);
  if (typeof c === "string") return c;
  const p = userRoster(league).find((x) => x.id === camp.playerId);
  if (!p) return "He's not on your team";
  const err = campError(camp, p);
  if (err) return err;
  const others = c.camps.filter((_, i) => i !== index);
  if (others.some((x) => campKey(x) === campKey(camp))) return camp.kind === "ARCHETYPE" ? "That archetype camp is already used this year" : "That camp is already used this year";
  if (index !== undefined && index < c.camps.length) c.camps[index] = camp;
  else if (c.camps.length >= userCampSlots(league)) return "All your camp slots are full";
  else c.camps.push(camp);
  return null;
}

export function removeCamp(league: League, index: number): string | null {
  const c = open(league);
  if (typeof c === "string") return c;
  c.camps.splice(index, 1);
  return null;
}

/** "Auto-fill my slots": the AI's priority list (section 9) fills the open slots. */
export function autoFillCamps(league: League, closing = false): string | null {
  const c = open(league, closing);
  if (typeof c === "string") return c;
  const used = new Set(c.camps.map(campKey));
  for (const camp of aiCamps(userTeam(league), userRoster(league), userCampSlots(league))) {
    if (c.camps.length >= userCampSlots(league)) break;
    if (used.has(campKey(camp)) || c.camps.some((x) => x.playerId === camp.playerId && x.kind === camp.kind)) continue;
    used.add(campKey(camp));
    c.camps.push(camp);
  }
  return null;
}

/** "Run camp": every assigned camp runs; the results are kept for the reveal. */
export function runUserCamp(league: League, closing = false): string | null {
  const c = open(league, closing);
  if (typeof c === "string") return c;
  const roster = userRoster(league);
  const before = new Map(roster.map((p) => [p.id, { ...p, ratings: { ...p.ratings } }]));
  const team = userTeam(league);
  runCamps(c.camps, roster, league.season, campSlots(perksOf(team)), perksOf(team));
  c.results = c.camps.map((camp) => resultOf(before.get(camp.playerId)!, roster.find((p) => p.id === camp.playerId)!, camp));
  c.ran = true;
  refreshDepthCharts(league.teams, league.players);
  return null;
}

export function skipCamp(league: League): string | null {
  const c = open(league);
  if (typeof c === "string") return c;
  c.camps = [];
  c.ran = true;
  c.skipped = true;
  return null;
}

/** TRAINING_CAMP: the user's camp opens (empty). */
export function openUserCamp(league: League): void {
  league.userCamp = league.userTeamId ? { season: league.season, camps: [], ran: false, skipped: false, results: [] } : null;
}

/** PRESEASON's first step: a camp left unrun in TRAINING_CAMP is auto-filled and run. */
export function closeUserCamp(league: League): void {
  const c = league.userCamp;
  if (!c || c.ran || c.season !== league.season) return;
  autoFillCamps(league, true);
  runUserCamp(league, true);
}
