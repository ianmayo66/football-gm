// The press room in the league (specs/15-ai-writer.md sections 2-6): the user's postgame press
// conference, answers and their effects, and agent pitches. The tone comes from the screen (the AI
// writer or the built-in rules); the effects are worked out here, so the screen can't hand out more
// than the table allows.
import { AGENT_PITCH, PRESS, STORIES } from "../../config/config";
import { lastSeason } from "../contracts/money";
import { cappedOwner, liveEffects, pressFx, pressWeekOf } from "../press/effects";
import { pressQuestions, ruleHeadline, type PressInput, type PressPlayer } from "../press/questions";
import { gradePitch, judgeTone } from "../press/tone";
import { newPressState, TONES, type PitchGrade, type PressAnswer, type PressConference, type PressState, type PressVerdict } from "../press/types";
import { pairKey } from "../stories";
import { rngFor } from "../rng";
import type { Player } from "../model/types";
import type { PlayerStatLine } from "../sim/types";
import { updateMoods, userCoach } from "./coachSteps";
import type { League } from "./league";
import type { Game } from "./types";

const ROUND: Record<string, string> = { WILD_CARD: "Wild Card", DIVISIONAL: "Divisional round", CONFERENCE: "Conference title game", SUPER_BOWL: "Super Bowl" };

export function pressState(l: League): PressState {
  return (l.press ??= newPressState());
}

/** The user's game a press conference follows: his latest played game this season, regular season or playoffs. */
export function pressGame(l: League): Game | null {
  const uid = l.userTeamId;
  if (!uid) return null;
  let best: Game | null = null;
  for (const g of l.games) {
    if (g.season !== l.season || !g.result || g.kind === "PRESEASON" || (g.homeId !== uid && g.awayId !== uid)) continue;
    if (!best || g.week > best.week) best = g;
  }
  return best;
}

/** Is there a press conference to take (or finish) right now? */
export function pressOpen(l: League): { game: Game; conference: PressConference | null; done: boolean } | null {
  const g = pressGame(l);
  if (!g) return null;
  const c = l.press?.current?.gameId === g.id ? l.press.current : null;
  return { game: g, conference: c, done: !!c && c.answers.every((a) => a !== null) };
}

const n = (x: PlayerStatLine, k: keyof PlayerStatLine) => x[k] ?? 0;
const name = (p: Player) => `${p.firstName} ${p.lastName}`;
const td = (k: number) => (k ? ` and ${k} TD${k > 1 ? "s" : ""}` : "");

function bigDay(x: PlayerStatLine): number {
  return n(x, "passYds") / 25 + n(x, "passTD") * 4 - n(x, "passInt") * 3 + n(x, "rushYds") / 10 + n(x, "rushTD") * 6 + n(x, "recYds") / 10 + n(x, "recTD") * 6 + n(x, "sacks") * 5 + n(x, "ints") * 6 + n(x, "defTD") * 6;
}
function dayNote(x: PlayerStatLine): string {
  if (n(x, "passAtt") >= 10) return `threw for ${n(x, "passYds")} yards${td(n(x, "passTD"))}`;
  if (n(x, "sacks") >= 2) return `had ${n(x, "sacks")} sacks`;
  if (n(x, "ints") >= 1) return `picked off ${n(x, "ints") > 1 ? `${n(x, "ints")} passes` : "a pass"}`;
  if (n(x, "rushYds") >= n(x, "recYds")) return `ran for ${n(x, "rushYds")} yards${td(n(x, "rushTD"))}`;
  return `caught ${n(x, "rec")} passes for ${n(x, "recYds")} yards${td(n(x, "recTD"))}`;
}

/** Everything the reporters could ask about after this game (section 3). */
export function pressInput(l: League, g: Game): PressInput {
  const uid = l.userTeamId!;
  const team = l.teams.find((t) => t.id === uid)!;
  const oppId = g.homeId === uid ? g.awayId : g.homeId;
  const opp = l.teams.find((t) => t.id === oppId)!;
  const r = g.result!;
  const us = g.homeId === uid ? r.homeScore : r.awayScore;
  const them = g.homeId === uid ? r.awayScore : r.homeScore;
  const byId = new Map(l.players.map((p) => [p.id, p]));
  const mine = Object.entries(r.details?.players ?? {}).filter(([id, x]) => (x.teamId ?? byId.get(id)?.teamId) === uid && byId.has(id));
  const pp = (p: Player, note: string): PressPlayer => ({ id: p.id, name: name(p), pos: p.position, note });

  const sorted = [...mine].sort((a, b) => bigDay(b[1]) - bigDay(a[1]));
  const top = sorted[0];
  const star = top && bigDay(top[1]) >= 12 ? pp(byId.get(top[0])!, dayNote(top[1])) : null;
  const bad = mine.find(([, x]) => n(x, "passInt") >= PRESS.struggleInts) ?? mine.find(([, x]) => n(x, "fumblesLost") >= 1 && n(x, "rushAtt") >= 5);
  const struggle = bad ? pp(byId.get(bad[0])!, n(bad[1], "passInt") >= PRESS.struggleInts ? `threw ${n(bad[1], "passInt")} interceptions` : "lost a fumble") : null;
  const roster = l.players.filter((p) => p.teamId === uid && !p.retired && !p.practiceSquad);
  const sour = roster.filter((p) => p.mood && (p.mood.label === "Unhappy" || p.mood.label === "Furious") && p.ovr >= 70).sort((a, b) => b.ovr - a.ovr)[0];
  const unhappy = sour ? pp(sour, `${sour.mood!.label}: ${[...sour.mood!.factors].sort((a, b) => a.points - b.points)[0]?.reason.toLowerCase() ?? "unhappy"}`) : null;
  const hurt = (r.details?.injuries ?? []).filter((i) => i.teamId === uid).map((i) => ({ i, p: byId.get(i.playerId) })).filter((x) => x.p).sort((a, b) => b.p!.ovr - a.p!.ovr)[0];
  const injury = hurt && hurt.p!.ovr >= 70 ? pp(hurt.p!, `${hurt.i.type.toLowerCase()}, about ${hurt.i.weeksOut} week${hurt.i.weeksOut === 1 ? "" : "s"}`) : null;
  const expiring = roster.filter((p) => p.contract && lastSeason(p.contract) === l.season && p.ovr >= 78).sort((a, b) => b.ovr - a.ovr)[0];
  const contract = expiring ? pp(expiring, "final contract year") : null;

  const played = l.games.filter((x) => x.season === l.season && x.kind === "REGULAR" && x.result && (x.homeId === uid || x.awayId === uid));
  let w = 0, lo = 0, t = 0;
  for (const x of played) {
    const a = x.homeId === uid ? x.result!.homeScore : x.result!.awayScore;
    const b = x.homeId === uid ? x.result!.awayScore : x.result!.homeScore;
    if (a > b) w++;
    else if (a < b) lo++;
    else t++;
  }
  const coach = userCoach(l);
  const owner = coach?.ownerGoal && played.length >= 3 && (w + t / 2) / played.length < 0.5 ? { goal: coach.ownerGoal.text } : null;
  const next = l.games.filter((x) => x.season === l.season && !x.result && (x.homeId === uid || x.awayId === uid)).sort((a, b) => a.week - b.week)[0];
  const nextOpp = next ? l.teams.find((x) => x.id === (next.homeId === uid ? next.awayId : next.homeId)) : null;
  const heat = nextOpp ? l.stories?.rivalries[pairKey(uid, nextOpp.id)]?.heat ?? 0 : 0;
  return {
    team: team.nickname, coach: coach?.name ?? "Coach", opponent: opp.nickname, us, them, won: us === them ? null : us > them,
    label: g.kind === "REGULAR" ? `Week ${g.week}` : ROUND[g.kind] ?? "Playoffs", playoff: g.kind !== "REGULAR",
    record: `${w}-${lo}${t ? `-${t}` : ""}`, star, struggle, unhappy, injury, contract, owner,
    next: nextOpp ? { opponent: nextOpp.nickname, rival: heat >= STORIES.rivalryStartHeat + 2 } : null,
  };
}

/** Open the press conference for the user's latest game (once; reopening returns the same one). */
export function startPress(l: League): PressConference {
  const open = pressOpen(l);
  if (!open) throw new Error("There's no game to talk about yet.");
  if (open.conference) return open.conference;
  const input = pressInput(l, open.game);
  const questions = pressQuestions(input, rngFor(l.seed, "press", open.game.id));
  const c: PressConference = {
    gameId: open.game.id, season: l.season, week: open.game.week, label: input.label, opponent: input.opponent,
    score: `${input.us}-${input.them}`, won: input.won, questions, answers: questions.map(() => null),
  };
  pressState(l).current = c;
  return c;
}

/**
 * Answer question `index` (section 4). `verdict` is the screen's judgment (AI or rules); a missing or
 * malformed one is judged here by the rules, and an answer the rules find hostile stays hostile.
 */
export function answerPress(l: League, index: number, text: string, verdict?: Partial<PressVerdict> | null): PressAnswer {
  const open = pressOpen(l);
  const c = open?.conference;
  if (!open || !c) throw new Error("The press conference is over.");
  const q = c.questions[index];
  if (!q) throw new Error("No such question.");
  if (c.answers[index]) throw new Error("You already answered that one.");
  const answer = text.trim().slice(0, PRESS.maxAnswer);
  const rules = judgeTone(answer, q);
  const aiTone = verdict?.tone && TONES.includes(verdict.tone) ? verdict.tone : null;
  const tone = rules.tone === "HOSTILE" || !aiTone ? rules.tone : aiTone;
  const by = tone === aiTone && verdict?.by === "ai" ? "ai" : "rules";
  const coach = userCoach(l);
  const v: PressVerdict = {
    tone, by,
    why: by === "ai" && verdict?.why ? String(verdict.why).slice(0, 200) : rules.why,
    headline: by === "ai" && verdict?.headline ? String(verdict.headline).slice(0, 120) : ruleHeadline(l.teams.find((t) => t.id === l.userTeamId)!.nickname, coach?.name ?? "Coach", q, tone),
  };
  const fx = pressFx(q.kind, tone, !!q.playerId);
  const s = pressState(l);
  const owner = coach ? cappedOwner(s, l.season, fx.owner) : 0;
  if (coach && owner) {
    coach.patience = Math.max(0, Math.min(100, coach.patience + owner));
    s.owner = { season: l.season, total: (s.owner.season === l.season ? s.owner.total : 0) + owner };
  }
  const week = pressWeekOf(l.games, l.season);
  s.effects = liveEffects(s.effects, l.season, week);
  const untilWeek = week + PRESS.effectWeeks;
  const label = `${c.label} press conference`;
  if (fx.player && q.playerId) s.effects.push({ teamId: l.userTeamId!, playerId: q.playerId, points: fx.player, reason: `${fx.player > 0 ? "Coach backed him" : "Coach called him out"} (${label})`, season: l.season, untilWeek });
  if (fx.team) s.effects.push({ teamId: l.userTeamId!, playerId: null, points: fx.team, reason: `${fx.team > 0 ? "The locker room liked what Coach said" : "Coach's words didn't sit well"} (${label})`, season: l.season, untilWeek });
  const a: PressAnswer = { text: answer, verdict: v, effects: { player: fx.player, team: fx.team, owner } };
  c.answers[index] = a;
  s.log.push({ season: l.season, week: c.week, label: c.label, question: q.text, answer: answer || "(no answer)", tone, headline: v.headline, playerId: q.playerId });
  if (s.log.length > PRESS.logKeep) s.log.splice(0, s.log.length - PRESS.logKeep);
  if (fx.player || fx.team) updateMoods(l);
  return a;
}

// --- Agent talks (section 6) ---

/** His pitch this league year, if the user already made one. */
export function pitchMade(l: League, playerId: string) {
  const p = l.press?.pitches[playerId];
  return p && p.season === l.season ? p : null;
}

/**
 * The user's pitch to a player's agent (section 6b): once per player per league year. The grade comes
 * from the screen (AI) or the rules; a rude pitch the rules catch stays Bad. On his team it moves his mood.
 */
export function agentPitch(l: League, playerId: string, text: string, aiGrade?: PitchGrade | null, reply?: string | null): { grade: PitchGrade; why: string; mood: number } {
  const p = l.players.find((x) => x.id === playerId);
  if (!p) throw new Error("No such player.");
  if (p.teamId && p.teamId !== l.userTeamId) throw new Error("He's under contract with another team.");
  if (p.teamId && p.contract && lastSeason(p.contract) > l.season + 1) throw new Error("His agent only takes pitches when his deal is up for extension.");
  if (pitchMade(l, playerId)) throw new Error("You've already made your pitch to his agent this year.");
  const t = text.trim().slice(0, AGENT_PITCH.maxLength);
  if (!t) throw new Error("Type your pitch first.");
  const rules = gradePitch(t, p.trait);
  const grade: PitchGrade = rules.grade === "BAD" || !aiGrade || !["GREAT", "GOOD", "FLAT", "BAD"].includes(aiGrade) ? rules.grade : aiGrade;
  const s = pressState(l);
  s.pitches[playerId] = { season: l.season, grade, text: t, reply: String(reply ?? "").slice(0, 400) };
  const mood = AGENT_PITCH[grade.toLowerCase() as "great" | "good" | "flat" | "bad"];
  if (mood && p.teamId && p.teamId === l.userTeamId) {
    const week = pressWeekOf(l.games, l.season);
    s.effects.push({ teamId: p.teamId, playerId, points: mood, reason: mood > 0 ? "Liked your pitch to his agent" : "Didn't like your pitch to his agent", season: l.season, untilWeek: week + PRESS.effectWeeks });
    updateMoods(l);
  }
  return { grade, why: grade === rules.grade ? rules.why : grade === "GREAT" ? "His agent loved it." : grade === "GOOD" ? "His agent liked it." : "His agent shrugged.", mood };
}
