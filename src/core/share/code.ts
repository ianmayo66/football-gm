// Share links (Ian 2026-12-17, "Your league in a link"; QUESTIONS "Share links"). A game is its sim input,
// its random seed and the play calls made in it: the same three always give the same game (the slow sim
// already relies on this). A link carries just the parts of the input the engine reads, packed and
// compressed, so any browser can replay the game exactly, with no server and no league of its own.
import { deflateSync, inflateSync, strFromU8, strToU8 } from "fflate";
import { SHARE_LINKS } from "../../config/config";
import type { CoachGameInput, RatingBoosts } from "../coaching/boosts";
import { createPlayer } from "../model/player";
import { RATING_KEYS, type Ratings } from "../model/ratings";
import { computeOvrFields } from "../ratings/ovr";
import type { Player, Team } from "../model/types";
import type { SimGameInput, SimTeamInput } from "../sim/engine";
import type { LiveCall } from "../sim/live";
import type { Weather } from "../sim/types";

/** replay: watch a played game. duel: a head-to-head game passed back and forth between two coaches. */
export type ShareKind = "replay" | "duel";

/** What the screens show for a team (a link has no league to look it up in). */
export type ShareTeamInfo = Pick<Team, "id" | "city" | "nickname" | "abbrev" | "colors" | "logo" | "stadium" | "offenseScheme" | "defenseScheme" | "schemeInstall">;

export interface ShareTeam extends SimTeamInput {
  team: ShareTeamInfo;
  /** The coach's name for head-to-head games (whatever he typed), else unset. */
  coachName?: string;
}

export interface SharedGame {
  kind: ShareKind;
  /** The league's game id (replay) or a fresh id (duel). */
  id: string;
  /** The random seed key: the game draws from createRng(key). */
  key: string;
  /** "Week 5", "Divisional", "Head to head". */
  label: string;
  season: number;
  week: number;
  playoff: boolean;
  neutralSite: boolean;
  weather?: Weather;
  injuryRate?: number;
  starterSnapShare?: number;
  home: ShareTeam;
  /** A duel waiting for its second coach has no away team yet. */
  away: ShareTeam | null;
  /** Replay: the team whose coach called plays (null: the AI called everything). Duel: unused. */
  caller: string | null;
  /** Every call in the order the engine asked for it (a duel interleaves both coaches). */
  calls: LiveCall[];
}

// --- Packing ---------------------------------------------------------------------------------------

const CALL_CHARS: Record<LiveCall, string> = {
  RUN_INSIDE: "i", RUN_OUTSIDE: "o", SHORT_PASS: "s", DEEP_PASS: "d", PLAY_ACTION: "p", GO: "g", FG: "f", PUNT: "u", AUTO: "a",
};
const CHAR_CALLS = Object.fromEntries(Object.entries(CALL_CHARS).map(([k, v]) => [v, k])) as Record<string, LiveCall>;

export function packCalls(calls: readonly LiveCall[]): string {
  return calls.map((c) => CALL_CHARS[c]).join("");
}

export function unpackCalls(s: string): LiveCall[] {
  return [...s].map((ch) => {
    const c = CHAR_CALLS[ch];
    if (!c) throw new Error("This link has a play call the game doesn't know.");
    return c;
  });
}

/**
 * The parts of a player the engine reads (scripts/share-probe.ts lists them). Ratings travel as bytes
 * after the JSON (see encodeShare); OVR fields only when they differ from what his ratings give (upgrades).
 */
interface PackedPlayer {
  i: string; f: string; l: string; p: Player["position"]; a: number;
  o?: number; m?: Player["mainArchetype"]; x?: Player["archetypeOvrs"];
  j?: Player["injury"]; h?: number; b?: [number, number, string | 0, ...number[]]; t?: string;
}

const sameOvrs = (a: Player["archetypeOvrs"], b: Player["archetypeOvrs"]) => {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k as keyof typeof a] === b[k as keyof typeof b]);
};

function packPlayer(p: Player, ratings: number[]): PackedPlayer {
  const out: PackedPlayer = { i: p.id, f: p.firstName, l: p.lastName, p: p.position, a: p.age };
  ratings.push(...RATING_KEYS.map((k) => p.ratings[k]));
  const calc = computeOvrFields(p.ratings, p.position, p.mainArchetype);
  if (calc.ovr !== p.ovr || calc.mainArchetype !== p.mainArchetype || !sameOvrs(calc.archetypeOvrs, p.archetypeOvrs)) {
    out.o = p.ovr;
    out.m = p.mainArchetype;
    out.x = p.archetypeOvrs;
  }
  if (p.injury) out.j = p.injury;
  if (p.healthCampSeason !== null && p.healthCampSeason !== undefined) out.h = p.healthCampSeason;
  // The body parts the sim reads: season, readiness, this week's practice plan and strain by area.
  if (p.body) out.b = [p.body.season, p.body.readiness, p.body.weekPlan ?? 0, ...p.body.strain];
  if (p.teamId) out.t = p.teamId;
  return out;
}

function unpackPlayer(q: PackedPlayer, r: ArrayLike<number>, at: number): Player {
  const ratings = Object.fromEntries(RATING_KEYS.map((k, n) => [k, r[at + n] ?? 0])) as Ratings;
  const p = createPlayer({ id: q.i, position: q.p, ratings, teamId: q.t ?? null, age: q.a, firstName: q.f, lastName: q.l } as Parameters<typeof createPlayer>[0]);
  if (q.x) {
    p.ovr = q.o!;
    p.mainArchetype = q.m!;
    p.archetypeOvrs = q.x;
  } else if (q.m) {
    Object.assign(p, computeOvrFields(ratings, q.p, q.m));
  }
  p.injury = q.j ?? null;
  p.healthCampSeason = q.h ?? null;
  if (q.b) {
    const [season, readiness, weekPlan, ...strain] = q.b;
    p.body = { season, readiness, strain, plan: "AUTO", focus: "BALANCED", focusReps: 0, focusGains: 0, seasonSnaps: 0, log: [], ...(weekPlan ? { weekPlan } : {}) } as unknown as NonNullable<Player["body"]>;
  }
  return p;
}

type PackedBoosts = [string, RatingBoosts][];
interface PackedCoach { b: PackedBoosts; t: PackedBoosts; k?: PackedBoosts; s: CoachGameInput["signatures"] }

const packMap = (m: Map<string, RatingBoosts>): PackedBoosts => [...m.entries()];

function packCoach(c: CoachGameInput | undefined): PackedCoach | undefined {
  if (!c) return undefined;
  return { b: packMap(c.boosts), t: packMap(c.twoMinute), ...(c.keySpot ? { k: packMap(c.keySpot) } : {}), s: c.signatures };
}

function unpackCoach(c: PackedCoach | undefined): CoachGameInput | undefined {
  if (!c) return undefined;
  return { boosts: new Map(c.b), twoMinute: new Map(c.t), ...(c.k ? { keySpot: new Map(c.k) } : {}), signatures: c.s };
}

interface PackedTeam {
  /** Depth chart: role -> player numbers in P (an id not on the roster stays a string). */
  t: ShareTeamInfo; P: PackedPlayer[]; d: Partial<Record<string, (number | string)[]>>; g: SimTeamInput["gameplan"]; ag: SimTeamInput["aggressiveness"];
  c?: PackedCoach; ch?: number; n?: string;
}

function teamInfo(t: SimTeamInput["team"] & Partial<Team>): ShareTeamInfo {
  const info: ShareTeamInfo = {
    id: t.id, city: t.city ?? t.id, nickname: t.nickname ?? t.id, abbrev: t.abbrev ?? t.id.slice(0, 3).toUpperCase(),
    colors: t.colors ? [t.colors[0], t.colors[1]] : ["#2A313D", "#F2B544"], stadium: t.stadium, offenseScheme: t.offenseScheme, defenseScheme: t.defenseScheme,
  };
  if (t.logo) info.logo = t.logo;
  if (t.schemeInstall) info.schemeInstall = { ...t.schemeInstall };
  return info;
}

function packTeam(t: SimTeamInput & { coachName?: string }, ratings: number[]): PackedTeam {
  const index = new Map(t.players.map((p, n) => [p.id, n]));
  const d = Object.fromEntries(Object.entries(t.depthChart).map(([role, ids]) => [role, (ids ?? []).map((id) => index.get(id) ?? id)]));
  const out: PackedTeam = { t: teamInfo(t.team), P: t.players.map((p) => packPlayer(p, ratings)), d, g: t.gameplan, ag: t.aggressiveness };
  const c = packCoach(t.coach);
  if (c) out.c = c;
  if (t.chemistry !== undefined) out.ch = t.chemistry;
  if (t.coachName) out.n = t.coachName;
  return out;
}

function unpackTeam(t: PackedTeam, r: ArrayLike<number>, at: number): ShareTeam {
  const players = t.P.map((q, n) => unpackPlayer(q, r, at + n * RATING_KEYS.length));
  const depthChart = Object.fromEntries(Object.entries(t.d).map(([role, ids]) => [role, (ids ?? []).map((x) => (typeof x === "number" ? players[x]!.id : x))])) as SimTeamInput["depthChart"];
  const out: ShareTeam = { team: t.t, players, depthChart, gameplan: t.g, aggressiveness: t.ag };
  const c = unpackCoach(t.c);
  if (c) out.coach = c;
  if (t.ch !== undefined) out.chemistry = t.ch;
  if (t.n) out.coachName = t.n;
  return out;
}

interface Packed {
  k: ShareKind; id: string; key: string; lb: string; s: number; w: number; po?: 1; ns?: 1; wx?: Weather; ir?: number; ss?: number;
  h: PackedTeam; a?: PackedTeam; cl?: string; c: string;
}

// --- Codes -----------------------------------------------------------------------------------------

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** A game as a link code: the version character, then the packed game, compressed, in URL-safe base64. */
export function encodeShare(g: SharedGame): string {
  const ratings: number[] = [];
  const p: Packed = { k: g.kind, id: g.id, key: g.key, lb: g.label, s: g.season, w: g.week, h: packTeam(g.home, ratings), c: packCalls(g.calls) };
  if (g.playoff) p.po = 1;
  if (g.neutralSite) p.ns = 1;
  if (g.weather) p.wx = g.weather;
  if (g.injuryRate !== undefined && g.injuryRate !== 1) p.ir = g.injuryRate;
  if (g.starterSnapShare !== undefined) p.ss = g.starterSnapShare;
  if (g.away) p.a = packTeam(g.away, ratings);
  if (g.caller) p.cl = g.caller;
  // Ratings are whole numbers 0-99: one byte each, after the JSON (half the size of writing them out).
  if (ratings.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) throw new Error("A rating is out of range for a share link.");
  const json = strToU8(JSON.stringify(p));
  const bytes = new Uint8Array(4 + json.length + ratings.length);
  new DataView(bytes.buffer).setUint32(0, json.length);
  bytes.set(json, 4);
  bytes.set(ratings, 4 + json.length);
  return SHARE_LINKS.version + toBase64Url(deflateSync(bytes, { level: SHARE_LINKS.level }));
}

/** A link code back into its game. Throws a plain-language error for anything that isn't one. */
export function decodeShare(code: string): SharedGame {
  const clean = code.trim();
  if (!clean || clean.length > SHARE_LINKS.maxCodeChars) throw new Error("That link is broken or too long.");
  if (clean[0] !== SHARE_LINKS.version) throw new Error("That link was made by a different version of the game.");
  let p: Packed;
  let r: Uint8Array;
  try {
    const bytes = inflateSync(fromBase64Url(clean.slice(1)));
    const n = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
    p = JSON.parse(strFromU8(bytes.subarray(4, 4 + n))) as Packed;
    r = bytes.subarray(4 + n);
  } catch {
    throw new Error("That link is broken. Ask for it again, and copy the whole thing.");
  }
  const want = ((p?.h?.P?.length ?? 0) + (p?.a?.P?.length ?? 0)) * RATING_KEYS.length;
  if (!p || (p.k !== "replay" && p.k !== "duel") || !p.h || typeof p.key !== "string" || r.length !== want) throw new Error("That link is broken. Ask for it again, and copy the whole thing.");
  return {
    kind: p.k, id: p.id, key: p.key, label: p.lb, season: p.s, week: p.w, playoff: !!p.po, neutralSite: !!p.ns,
    ...(p.wx ? { weather: p.wx } : {}), ...(p.ir !== undefined ? { injuryRate: p.ir } : {}), ...(p.ss !== undefined ? { starterSnapShare: p.ss } : {}),
    home: unpackTeam(p.h, r, 0), away: p.a ? unpackTeam(p.a, r, p.h.P.length * RATING_KEYS.length) : null, caller: p.cl ?? null, calls: unpackCalls(p.c ?? ""),
  };
}

/** The engine's input for a shared game (both teams must be in it). */
export function shareInput(g: SharedGame): SimGameInput {
  if (!g.away) throw new Error("This game is still waiting for its second coach.");
  return {
    home: g.home, away: g.away, playoff: g.playoff, week: g.week, neutralSite: g.neutralSite, season: g.season,
    ...(g.weather ? { weather: g.weather } : {}), ...(g.injuryRate !== undefined ? { injuryRate: g.injuryRate } : {}),
    ...(g.starterSnapShare !== undefined ? { starterSnapShare: g.starterSnapShare } : {}), keepPlays: true,
  };
}

/** A replay of a league game, taken from its input before kickoff. */
export function replayOf(input: SimGameInput, opts: { id: string; key: string; label: string; caller: string | null; calls: readonly LiveCall[] }): SharedGame {
  return {
    kind: "replay", id: opts.id, key: opts.key, label: opts.label, season: input.season ?? 0, week: input.week, playoff: input.playoff,
    neutralSite: input.neutralSite, ...(input.weather ? { weather: input.weather } : {}), ...(input.injuryRate !== undefined ? { injuryRate: input.injuryRate } : {}),
    ...(input.starterSnapShare !== undefined ? { starterSnapShare: input.starterSnapShare } : {}),
    home: { ...input.home, team: teamInfo(input.home.team) }, away: { ...input.away, team: teamInfo(input.away.team) },
    caller: opts.caller, calls: [...opts.calls],
  };
}
