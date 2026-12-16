// The after-pick show (Ian 2026-12-16: "there should be some presentation after you draft a player";
// he chose the card flip and grade desk on every pick, plus the phone call and fan reaction on Round 1
// picks; specs/11-ui.md section 5.13b). Everything here is what the user could know at the pick: his
// big-board rank, the scouts' ranges and letters, their need at his group, and the fit the scouts
// revealed. His OVR is shown because it's revealed the moment he's picked (spec 06 section 9).
import { DRAFT_RECAP } from "../../config/config";
import { fanBuzz, needBeforePick, pickGrade, valueNeedle, type NeedLevel, type PickGrade, type Prospect } from "../../core/draft";
import { rookieContract } from "../../core/contracts/rookie";
import { liveDraftRun } from "../../core/league/draftSteps";
import { faceForDisplay, type FaceConfig } from "../../core/model/face";
import type { Position } from "../../core/model/positions";
import { RATING_KEYS, type RatingKey, type Ratings } from "../../core/model/ratings";
import type { DevTier, Player, PlayerTrait } from "../../core/model/types";
import { computeOvrFields, shownOvr } from "../../core/ratings/ovr";
import { draftDayScouting, revealedArchetype } from "../../core/scouting/scouting";
import { FIT_NAMES, SCHEME_NAMES, schemeOf, sideOf } from "../../core/staff/fit";
import type { FitLevel } from "../../core/staff/types";
import type { ViewContext } from "./context";
import { height } from "./format";
import { valueTag } from "./picks";
import { archetypeName, RATING_NAMES } from "./players";
import { takeOf } from "./events";
import { userFit } from "./staff";

export interface PickShowPost {
  who: string;
  kind: "fan" | "analyst" | "teammate";
  text: string;
  /** A teammate's post is warm (mentor) or cool (he just lost his spot). */
  tone: "good" | "bad" | "info";
}

export interface PickShow {
  id: string;
  name: string;
  lastName: string;
  pos: Position;
  college: string;
  build: string;
  forty: string | null;
  face: FaceConfig;
  team: { id: string; city: string; name: string; abbrev: string; colors: [string, string] };
  round: number;
  inRound: number;
  overall: number;
  board: number | null;
  /** Shown OVR, revealed at the pick. */
  ovr: number;
  /** Dev tier when it's revealed (Eagle Eye), else null ("?"). */
  dev: DevTier | null;
  /** The scouts' OVR range at the pick (every rating at the low end, then the high end); null if never scouted. */
  range: { lo: number; hi: number } | null;
  progress: number;
  tag: "Steal" | "Reach" | null;
  /** -1 big reach .. 1 big steal. */
  needle: number;
  need: { level: NeedLevel; group: string } | null;
  fit: { level: FitLevel; label: string; detail: string } | null;
  grade: PickGrade;
  take: string;
  scoutNote: string;
  contract: { years: number; total: number; bonus: number };
  /** Round 1 extras: the phone call and the fan reaction. */
  firstRound: boolean;
  quote: string;
  buzz: number;
  posts: PickShowPost[];
}

export type PickScene = "call" | "card" | "desk" | "fans";
/** Every pick: the card flip, then the grade desk. Round 1: the phone call first and the fan reaction last. */
export function scenesFor(firstRound: boolean): PickScene[] {
  return firstRound ? ["call", "card", "desk", "fans"] : ["card", "desk"];
}

const NEED_NAMES: Record<NeedLevel, string> = { CRITICAL: "Big need", HIGH: "Need", NORMAL: "Depth", FILLED: "Already set" };

/** A steady pick among lines for one player (same line every time the show replays). Not randomness: a hash of his id. */
function choose<T>(id: string, salt: string, list: readonly T[]): T {
  let h = 2166136261;
  for (const ch of id + salt) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return list[(h >>> 0) % list.length]!;
}

type Mood = "star" | "steal" | "grateful";
const CALL_LINES: Record<PlayerTrait | "NONE", Record<Mood, string[]>> = {
  NONE: {
    star: ["Coach, I've been waiting on this call my whole life. You won't regret it.", "I knew it was you. Let's get to work."],
    steal: ["I watched a lot of names go before mine. I'm bringing all of that with me.", "Everybody passed. That's their mistake, Coach."],
    grateful: ["Thank you for believing in me. I'll be the first one in the building.", "I can't even talk right now. Thank you, Coach."],
  },
  WINNER: {
    star: ["I didn't come here to be good. I came here to win a ring.", "Coach, let's go win something. I'm ready now."],
    steal: ["Twenty teams passed. I'll remember every one of them when we beat them.", "Best thing that could happen. Now I get to prove it for a winner."],
    grateful: ["Whatever you need, special teams, anything. I just want to win.", "Put me anywhere. I'm here to win games."],
  },
  LOYAL: {
    star: ["This is where I wanted to be. I'm going to be here a long time.", "My family's going to be wearing your colors for years, Coach."],
    steal: ["Of all the teams, I'm glad it's you. I'm not going anywhere.", "You took a chance on me. I won't forget it."],
    grateful: ["Thank you for picking me. I'll give this team everything I have.", "I'll never forget who gave me my shot."],
  },
  MONEY: {
    star: ["Top of the draft. I'm going to earn every dollar of this, and the next one.", "Let's do big things, Coach. Big things."],
    steal: ["Teams are going to pay for passing on me. You got a bargain.", "Wrong teams, wrong picks. You got the deal of the night."],
    grateful: ["You won't regret this. Next contract, I'll have earned it.", "Thank you, Coach. I'm going to make this pick look cheap."],
  },
  SPOTLIGHT: {
    star: ["The lights are on now, Coach. I'm made for this.", "Tell the cameras to get ready. I'm on my way."],
    steal: ["Everybody's going to be talking about the one who slid. Let them.", "Best story of the draft. Watch what happens next."],
    grateful: ["I've been waiting for a stage like this. I'll make the most of it.", "This is my shot. I'm going to make sure people see it."],
  },
};

function fanLines(p: { tag: PickShow["tag"]; need: NeedLevel | null; grade: string; pos: string; board: number | null; overall: number }): { hype: string[]; doubt: string[] } {
  const great = /^A/.test(p.grade);
  const hype = p.tag === "Steal"
    ? [`Board #${p.board} at ${p.overall}?? Steal of the night.`, `How did he slide to us? Nobody tell the league.`]
    : p.need === "CRITICAL"
      ? [`FINALLY a real ${p.pos}. Been begging for this for years.`, `That's the hole fixed. Great pick.`]
      : great
        ? [`Love this pick. Day 1 starter.`, `Front office cooked tonight.`]
        : [`I'll trust the scouts on this one.`, `Didn't know much about him, but the tape looks good.`];
  const doubt = p.tag === "Reach"
    ? [`#${p.board} on the board and we take him HERE? We could have traded down.`, `Reach. Big reach.`]
    : p.need === "FILLED"
      ? [`We already had ${p.pos}s. What about the rest of the roster?`, `Nice player, wrong need.`]
      : great
        ? [`Not mad at all. Let's go.`, `Better than what I wanted, honestly.`]
        : [`Not who I wanted. We'll see.`, `Hope the scouts know something we don't.`];
  return { hype, doubt };
}

function analystPost(city: string, grade: string, tag: PickShow["tag"], pos: string): string {
  const head = `${city} gets ${/^[AF]/.test(grade) ? "an" : "a"} ${grade} from us.`;
  if (tag === "Steal") return `${head} That ${pos} should not have been on the board there.`;
  if (tag === "Reach") return `${head} Talented ${pos}, but they could have waited.`;
  if (/^A/.test(grade)) return `${head} Need, value and fit all line up.`;
  if (/^B/.test(grade)) return `${head} Solid pick, nothing flashy.`;
  return `${head} We'd have gone another way here.`;
}

/** OVR from every rating at its scouted low end, then its high end. */
function scoutedOvrRange(p: Player, ranges: Record<RatingKey, [number, number]>): { lo: number; hi: number } {
  const at = (side: 0 | 1) => {
    const r = { ...p.ratings } as Ratings;
    for (const k of RATING_KEYS) if (ranges[k]) r[k] = ranges[k][side];
    return shownOvr(computeOvrFields(r, p.position).ovr);
  };
  return { lo: at(0), hi: at(1) };
}

/**
 * The show for one of the user's picks this draft (params.id: the player; none = their latest pick).
 * Null when he isn't one of the user's picks in this draft.
 */
export function pickShowView(ctx: ViewContext, params: { id?: string } = {}): PickShow | null {
  const l = ctx.league;
  const uid = l.userTeamId;
  const run = liveDraftRun(l);
  if (!uid) return null;
  // No id (Auto-pick): the user's latest pick.
  const id = params.id
    ?? [...(run?.selections ?? [])].reverse().find((x) => x.teamId === uid)?.prospect.player.id
    ?? l.players.filter((x) => x.draft?.teamId === uid && x.draft.year === l.season).sort((a, b) => b.draft!.pick - a.draft!.pick)[0]?.id;
  if (!id) return null;
  let prospect: Prospect | null = null;
  let overall: number;
  let round: number;
  let board: number | null;
  let player: Player;
  let need: NeedLevel | null = null;
  let lastPick: number;
  let season: number;
  const sel = run?.selections.find((s) => s.prospect.player.id === id && s.teamId === uid);
  if (run && sel) {
    prospect = sel.prospect;
    player = sel.prospect.player;
    overall = sel.overall;
    round = sel.round;
    board = sel.prospect.boardRank;
    need = needBeforePick(run, uid, sel.overall);
    lastPick = run.slots.length;
    season = run.season;
  } else {
    // His pick ended the draft: he's a league player now.
    const p = l.players.find((x) => x.id === id && x.draft?.teamId === uid && x.draft.year === l.season);
    if (!p?.draft) return null;
    player = p;
    overall = p.draft.pick;
    round = p.draft.round;
    board = p.draft.board ?? null;
    lastPick = l.players.filter((x) => x.draft?.year === l.season).length;
    season = l.season;
    prospect = l.draftClass?.prospects.find((x) => x.player.id === p.id) ?? null;
  }
  const firstOverall = (run?.slots ?? []).find((s) => s.round === round)?.overall;
  const inRound = firstOverall ? overall - firstOverall + 1 : overall - (round - 1) * 32;
  const t = ctx.team(uid);
  const s = prospect ? l.scouting?.prospects[player.id] : undefined;
  const seen = prospect && l.scouting && l.draftClass ? draftDayScouting(l.draftClass, l.scouting, prospect) : null;
  const tag = valueTag(overall, board);
  const steal = board === null ? 1 : Math.max(DRAFT_RECAP.valueMin, board * DRAFT_RECAP.valueShare);
  const archetype = s && prospect ? revealedArchetype(s, prospect) : null;
  const fitLevel = archetype ? userFit(ctx, player) : null;
  const side = sideOf(player.position);
  const fit = fitLevel && archetype
    ? { level: fitLevel, label: FIT_NAMES[fitLevel], detail: `${archetypeName(archetype)}${side ? ` in your ${SCHEME_NAMES[schemeOf(t, side)]}` : ""}` }
    : null;
  const grade = pickGrade(tag, need, fitLevel);
  const ovr = shownOvr(player.ovr);
  const forty = prospect ? prospect.measurables.forty.toFixed(2) : null;
  const take = takeOf({ overall, round, board, pos: player.position, college: player.college, forty, tag, need: need === "CRITICAL" || need === "HIGH", teamName: t.nickname });
  // Scout's note: his best and weakest board ratings as the scouts saw them.
  let scoutNote = "Your scouts never got eyes on him.";
  if (seen && seen.ratings.length) {
    const mid = (r: (typeof seen.ratings)[number]) => (r.lo + r.hi) / 2;
    const sorted = [...seen.ratings].sort((a, b) => mid(b) - mid(a));
    const best = sorted[0]!;
    const worst = sorted[sorted.length - 1]!;
    const g = (r: typeof best) => (r.letter && r.letter !== "?" ? ` (${r.letter})` : "");
    scoutNote = `Best tool: ${RATING_NAMES[best.k]}${g(best)}. Needs work: ${RATING_NAMES[worst.k]}${g(worst)}.`;
  }
  const c = rookieContract(overall, round, lastPick, season, l.money);
  const mood: Mood = tag === "Steal" ? "steal" : overall <= 10 || (board !== null && board <= 10) ? "star" : round === 1 ? "star" : "grateful";
  const quote = choose(player.id, "call", CALL_LINES[player.trait ?? "NONE"][mood]);
  // Fan reaction: two fans, an analyst, and the veteran at his position.
  const lines = fanLines({ tag, need, grade: grade.grade, pos: player.position, board, overall });
  const vet = l.players
    .filter((x) => x.teamId === uid && !x.retired && x.position === player.position && x.id !== player.id && x.entrySeason < season)
    .sort((a, b) => b.ovr - a.ovr)[0];
  const posts: PickShowPost[] = [
    { who: `${t.city} Faithful`, kind: "fan", text: choose(player.id, "f1", lines.hype), tone: "good" },
    { who: "Draft Board Daily", kind: "analyst", text: analystPost(t.city, grade.grade, tag, player.position), tone: "info" },
  ];
  if (vet) {
    const threat = player.ovr >= vet.ovr - 2;
    const vetText = threat
      ? choose(player.id, "vet", ["Competition makes everybody better. Come get it, rook.", "Nobody's taking my spot without a fight. Welcome."])
      : choose(player.id, "vet", ["Welcome to the room, rook. Bring your lunch pail.", "Glad to have you. I'll show you how we do it here."]);
    posts.push({ who: `${vet.firstName.charAt(0)}. ${vet.lastName}`, kind: "teammate", text: vetText, tone: threat ? "bad" : "good" });
  }
  posts.push({ who: `${t.nickname}Talk`, kind: "fan", text: choose(player.id, "f2", lines.doubt), tone: tag === "Reach" || need === "FILLED" ? "bad" : "info" });
  return {
    id: player.id, name: `${player.firstName} ${player.lastName}`, lastName: player.lastName, pos: player.position, college: player.college,
    build: `${height(player.heightIn)}, ${player.weightLb} lb`, forty, face: faceForDisplay(player.face, t.colors),
    team: { id: t.id, city: t.city, name: t.nickname, abbrev: t.abbrev, colors: t.colors },
    round, inRound, overall, board, ovr, dev: player.devRevealed ? player.devTier : null,
    range: s ? scoutedOvrRange(player, s.ranges) : null, progress: seen?.progress ?? 0,
    tag, needle: valueNeedle(overall, board, steal),
    need: need ? { level: need, group: NEED_NAMES[need] } : null,
    fit, grade, take, scoutNote,
    contract: { years: c.years, total: c.salaryPerYear * c.years + c.signingBonus, bonus: c.signingBonus },
    firstRound: round === 1, quote, buzz: fanBuzz(grade.points), posts,
  };
}
