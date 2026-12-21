// Film room (spec 11 section 5.8b; Every play drawn, 2026-12-17). Turns one snap's film (what the
// engine wrote down while it played the snap) into the movement of all 22 players and the ball,
// 10 frames a second, plus tracking stats measured from that movement.
//
// Ian's call (2026-12-17): results stay exactly as the engine decides them. The movement is built
// to match: the ball carrier ends where the play ended, the tackler meets him there, a catch is
// made where the air yards say. Every player runs at his own speed (SPD) and acceleration (ACC),
// so a 99-speed receiver really does pull away from a 70-speed corner on the film.
//
// Frame of reference: x is yards downfield from the line of scrimmage (the offense attacks +x),
// y is yards across, negative to the offense's left. The drawing flips it for the field.
import { FILM } from "../../config/config";
import { createRng } from "../rng";
import type { PlayFilm, PlayLog } from "./types";

// --- Output ------------------------------------------------------------------------------------

export interface FilmPlayer {
  id: string;
  name: string;
  pos: string;
  num: number;
  spd: number;
  acc: number;
  thp: number;
}

export interface FilmActor {
  id: string;
  side: "O" | "D";
  role: string;
  name: string;
  pos: string;
  num: number;
}

export type FilmEventKind =
  | "SNAP" | "HANDOFF" | "THROW" | "CATCH" | "TACKLE" | "SACK" | "TD" | "INT" | "FUMBLE" | "RECOVER" | "KICK" | "FLAG"
  | "INCOMPLETE" | "DROP" | "OUT" | "GOOD" | "NO_GOOD" | "FAIR_CATCH" | "TOUCHBACK" | "PRESSURE" | "KNEEL" | "BLITZ";

export interface FilmEvent {
  /** Seconds from the start of the clip. */
  t: number;
  kind: FilmEventKind;
  /** Actor index. */
  who?: number;
  /** Big text on the field (TOUCHDOWN, INTERCEPTION...). */
  big?: string;
}

export interface FilmStat {
  label: string;
  value: string;
  tone?: "good" | "bad";
}

export interface FilmClip {
  dt: number;
  frames: number;
  snapFrame: number;
  actors: FilmActor[];
  /** Per actor: x, y for every frame. */
  tracks: number[][];
  /** Per actor: speed (yd/s) for every frame. */
  speeds: number[][];
  /** The ball: x, y, height for every frame. */
  ball: number[];
  events: FilmEvent[];
  /** Planned routes and run paths, for the drawing. `key` marks the target or ball carrier. */
  routes: { a: number; pts: [number, number][]; key: boolean }[];
  /** Blocks: offense actor, defense actor, first frame, last frame. */
  locks: [number, number, number, number][];
  /** Actors to label: ball carrier, target, tackler, man in coverage. */
  focus: number[];
  title: string;
  stats: FilmStat[];
  /** The fastest player on the play and his top speed in mph. */
  fastest: { a: number; mph: number } | null;
  /** Where the line of scrimmage and the end zone are in this frame (x of the goal line the offense attacks). */
  goalX: number;
}

const JERSEY_RANGES: Record<string, [number, number][]> = {
  QB: [[1, 19]], HB: [[20, 39], [1, 9]], FB: [[40, 49], [30, 39]], WR: [[10, 19], [80, 89], [1, 9]], TE: [[80, 89], [40, 49]],
  LT: [[60, 79]], LG: [[60, 79]], C: [[50, 79]], RG: [[60, 79]], RT: [[60, 79]],
  LE: [[90, 99], [50, 59]], RE: [[90, 99], [50, 59]], DT: [[90, 99], [70, 79]], MIKE: [[40, 59]], WILL: [[40, 59]], SAM: [[40, 59]],
  CB: [[20, 39], [1, 9]], FS: [[20, 49]], SS: [[20, 49]], K: [[1, 19]], P: [[1, 19]],
};

/**
 * A player's numbers in the order he would take them: NFL ranges for his position, starting from a spot
 * fixed by his id, so the same player always wants the same number (his Ring of Honor number is the first
 * one here that his team hasn't already retired).
 */
export function numberChoices(p: { id: string; position: string }): number[] {
  let h = 2166136261;
  for (let i = 0; i < p.id.length; i++) h = Math.imul(h ^ p.id.charCodeAt(i), 16777619) >>> 0;
  const pool = (JERSEY_RANGES[p.position] ?? [[1, 99]]).flatMap(([lo, hi]) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i));
  return pool.map((_, i) => pool[(h + i) % pool.length]!);
}

/**
 * Jersey numbers in NFL ranges, one per player, no repeats on a team (players have no numbers of their own
 * yet). Numbers the team has retired (spec 09 section 9c) are never handed out.
 */
export function jerseyNumbers(players: readonly { id: string; position: string }[], retired: ReadonlySet<number> = new Set()): Map<string, number> {
  const taken = new Set<number>(retired);
  const out = new Map<string, number>();
  const sorted = [...players].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const p of sorted) {
    let n = numberChoices(p).find((c) => !taken.has(c)) ?? 0;
    if (!n) for (let c = 1; c < 100; c++) if (!taken.has(c)) { n = c; break; }
    if (!n) n = 0;
    taken.add(n);
    out.set(p.id, n);
  }
  return out;
}

// --- The little physics -----------------------------------------------------------------------

type Pt = [number, number];
type Brain = (a: Actor, t: number) => Pt | null;

interface Actor {
  i: number;
  info: FilmActor;
  x: number;
  y: number;
  vx: number;
  vy: number;
  top: number;
  acc: number;
  brain: Brain;
  /** Speed cap this frame (top unless told otherwise). */
  cap: number;
  /** Partner in a block, or -1. */
  lock: number;
  /** A blocker's assigned defender, or -1. */
  block: number;
  /** Can't be locked into a block (a winning rusher, the tackler closing in). */
  free: boolean;
  /** Waypoints this actor follows, the next one, and when he reached the last. */
  path: Pt[] | null;
  wp: number;
  arrived: number;
  /** Stop slowing near the last waypoint (a ball carrier running through contact). */
  through: boolean;
  trk: number[];
  spd: number[];
  down: boolean;
}

const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const lerp = (a: number, b: number, s: number) => a + (b - a) * s;
const SIDELINE = 26.65;

function topSpeed(spd: number): number {
  return Math.max(FILM.speed.min, FILM.speed.base + ((spd - 40) / 59) * FILM.speed.perSpd);
}

const OL = ["LT", "LG", "C", "RG", "RT"];
const DL = ["LE", "RE", "DT1", "DT2", "DTX"];
const LB = ["MIKE", "WILL", "SAM"];
const DB = ["CB1", "CB2", "NCB", "DIME", "FS", "SS"];
const RECEIVERS = ["WR1", "WR2", "SLOT", "WR4", "TE1", "TE2", "HB", "FB"];
/** Pass rusher -> the blocker across from him (engine section 5a). */
const RUSH_PAIRING: Record<string, string> = { LE: "RT", RE: "LT", DT1: "LG", DT2: "RG", DTX: "C" };

const OFF_SPOT: Record<string, Pt> = {
  QB: [-1.1, 0], HB: [-7, 0], FB: [-4.5, 0],
  WR1: [-0.6, -22], WR2: [-1.0, 20.5], SLOT: [-1.0, 13], WR4: [-1.0, -14.5], TE1: [-0.8, 6.1], TE2: [-0.8, -6.1],
  LT: [-0.9, -4.0], LG: [-0.7, -2.0], C: [-0.5, 0], RG: [-0.7, 2.0], RT: [-0.9, 4.0],
};
const DEF_SPOT: Record<string, Pt> = {
  LE: [1.0, 5.3], RE: [1.0, -5.3], DT1: [0.9, -1.5], DT2: [0.9, 1.5], DTX: [0.9, 0],
  MIKE: [4.8, 0], WILL: [4.5, -4.2], SAM: [4.2, 5.6],
  CB1: [6.5, -22], CB2: [6.5, 20.5], NCB: [5.2, 13], DIME: [5.2, -14.5], FS: [13, -5], SS: [11, 6.5],
};

// --- The clip builder ---------------------------------------------------------------------------

export function filmClip(play: PlayLog, players: ReadonlyMap<string, FilmPlayer>, key: string): FilmClip | null {
  const film = play.film;
  if (!film) return null;
  if (film.t === "TWO") return null;
  if (!film.o || !film.d) return null;
  // Run the film a few times: event times found on one run (when the carrier gets to the end of
  // his run, when the receiver reaches the catch point) set up the tackler's and the ball's timing
  // on the next. Same seed every run, so the clip never changes.
  let times: Times = {};
  let clip: FilmClip | null = null;
  for (let pass = 0; pass < 4; pass++) {
    const out = shoot(play, film, players, key, times);
    clip = out.clip;
    const same = Object.keys(out.times).every((k) => Math.abs((out.times[k] ?? 0) - (times[k] ?? -1)) < 1e-6);
    times = out.times;
    if (same && pass > 0) break;
  }
  return clip;
}

type Times = Record<string, number>;

interface World {
  t: number;
  /** Actor holding the ball, or -1. */
  holder: number;
  flight: { from: [number, number, number]; to: [number, number, number]; t0: number; t1: number; peak: number } | null;
  /** The ball sits here when nobody holds it and it isn't flying. */
  loose: [number, number, number];
  over: number;
}

function shoot(play: PlayLog, film: PlayFilm, players: ReadonlyMap<string, FilmPlayer>, key: string, prev: Times): { clip: FilmClip; times: Times } {
  const rng = createRng(`film|${key}`);
  const dt = 1 / FILM.fps;
  const los = play.yardLine;
  const goalX = 100 - los;
  const ownGoalX = -los;
  const times: Times = {};
  const events: FilmEvent[] = [];
  const routes: FilmClip["routes"] = [];
  const locks: FilmClip["locks"] = [];
  const lockStart = new Map<string, number>();
  const blends: { a: Actor; to: () => Pt; t0: number; t1: number }[] = [];
  const ball: number[] = [];
  const W: World = { t: 0, holder: -1, flight: null, loose: [0, 0, 0], over: Infinity };
  const actors: Actor[] = [];
  const byId = new Map<string, Actor>();
  const byRole = new Map<string, Actor>();

  const add = (id: string, side: "O" | "D", role: string, at: Pt): Actor => {
    const p = players.get(id);
    const a: Actor = {
      i: actors.length,
      info: { id, side, role, name: p?.name ?? "", pos: p?.pos ?? "", num: p?.num ?? 0 },
      x: at[0], y: at[1], vx: 0, vy: 0,
      top: topSpeed(p?.spd ?? 60), acc: FILM.accel.base + ((p?.acc ?? 60) / 99) * FILM.accel.perAcc,
      brain: () => null, cap: 0, lock: -1, block: -1, free: false, path: null, wp: 0, arrived: -1, through: false, trk: [], spd: [], down: false,
    };
    actors.push(a);
    byId.set(id, a);
    byRole.set(`${side}:${role}`, a);
    return a;
  };
  const O = (role: string) => byRole.get(`O:${role}`);
  const D = (role: string) => byRole.get(`D:${role}`);
  const who = (id: string | undefined) => (id ? byId.get(id) : undefined);
  const ev = (kind: FilmEventKind, a?: Actor, big?: string) => {
    if (events.some((e) => e.kind === kind && e.who === a?.i && kind !== "TACKLE")) return;
    events.push({ t: W.t, kind, ...(a ? { who: a.i } : {}), ...(big ? { big } : {}) });
  };
  const offense = () => actors.filter((a) => a.info.side === "O");
  const defense = () => actors.filter((a) => a.info.side === "D");
  const hold = (a: Actor | undefined) => { if (a) { W.holder = a.i; W.flight = null; } };
  const throwTo = (to: Pt, t1: number, peak: number) => {
    const h = W.holder >= 0 ? actors[W.holder]! : null;
    const from: [number, number, number] = h ? [h.x, h.y, 2] : [...W.loose];
    W.holder = -1;
    W.flight = { from, to: [to[0], to[1], 1.2], t0: W.t, t1: Math.max(W.t + dt, t1), peak };
  };
  const fieldY = (y: number) => clamp(y, -SIDELINE + 0.6, SIDELINE - 0.6);
  const maxX = goalX + 9;
  const minX = ownGoalX - 9;
  const fieldX = (x: number) => clamp(x, minX, maxX);
  const snap = FILM.preSnap;

  // Brains -------------------------------------------------------------------------------------
  const stay: Brain = (a) => [a.x, a.y];
  const follow = (cap?: number): Brain => (a, t) => {
    if (!a.path) return null;
    if (cap !== undefined) a.cap = Math.min(a.cap, cap);
    while (a.wp < a.path.length) {
      const [px, py] = a.path[a.wp]!;
      const last = a.wp === a.path.length - 1;
      const d = dist(a.x, a.y, px, py);
      // Moving fast he can pass a point between two frames: count it once he's within a frame's run.
      const reach = Math.max(last ? (a.through ? 0.45 : 0.3) : 0.9, Math.hypot(a.vx, a.vy) * (1 / FILM.fps) * 1.05);
      if (d < reach) {
        if (last) {
          if (a.arrived < 0) {
            a.arrived = t;
            // He gets to the exact spot (the play's end) and is stopped there.
            a.x = px; a.y = py;
            if (a.through) { a.vx *= 0.15; a.vy *= 0.15; }
          }
          return a.through ? null : [px, py];
        }
        a.wp++;
      } else return [px, py];
    }
    return null;
  };
  /** Where to run to cut off a moving target. */
  const intercept = (a: Actor, b: Actor, lead = 1): Pt => {
    const d = dist(a.x, a.y, b.x, b.y);
    const look = Math.min(1.4, (d / a.top) * 0.7) * lead;
    return [b.x + b.vx * look, b.y + b.vy * look];
  };
  const carrier = () => (W.holder >= 0 ? actors[W.holder]! : null);
  /** Chase the ball (carrier or where it's going). */
  const pursue = (delay = 0): Brain => (a, t) => {
    if (t < delay) return null;
    const c = carrier();
    if (c && c !== a) {
      if (c.info.side === a.info.side) return null;
      return intercept(a, c);
    }
    if (W.flight) return [W.flight.to[0], W.flight.to[1]];
    return [W.loose[0], W.loose[1]];
  };
  /** Block: go at the assigned defender (or the nearest one), the lock does the rest. */
  const blocker = (pick?: () => Actor | undefined): Brain => (a) => {
    let d = a.block >= 0 ? actors[a.block] : pick?.();
    if (!d || d.free) {
      d = undefined;
      let best = 8;
      for (const x of defense()) {
        if (x.lock >= 0 || x.free) continue;
        const dd = dist(a.x, a.y, x.x, x.y);
        if (dd < best) { best = dd; d = x; }
      }
      a.block = d ? d.i : -1;
    }
    if (!d) return null;
    const c = carrier();
    // Stand between the defender and the ball.
    if (c && c.info.side === "O") {
      const dx = c.x - d.x, dy = c.y - d.y, n = Math.hypot(dx, dy) || 1;
      return [d.x + (dx / n) * 0.9, d.y + (dy / n) * 0.9];
    }
    return [d.x - 0.8, d.y];
  };
  const blend = (a: Actor | undefined, to: () => Pt, t1: number, len: number = FILM.closeIn) => {
    if (!a || !isFinite(t1)) return;
    a.free = true;
    blends.push({ a, to, t0: t1 - len, t1 });
  };
  const beside = (target: Actor | undefined, from: Actor | undefined, gap = 0.75): (() => Pt) => () => {
    if (!target || !from) return [0, 0];
    const dx = from.x - target.x, dy = from.y - target.y, n = Math.hypot(dx, dy) || 1;
    return [target.x + (dx / n) * gap, target.y + (dy / n) * gap];
  };

  // Set up the play ----------------------------------------------------------------------------
  let title = "Tracking";
  let onFrame: (t: number) => void = () => {};
  const stats: () => FilmStat[] = buildPlay();

  function buildPlay(): () => FilmStat[] {
    switch (film.t) {
      case "KICKOFF": case "FREE_KICK": case "ONSIDE": return kickoff();
      case "PUNT": return punt();
      case "FG": case "XP": return fieldGoal();
      default: return scrimmage();
    }
  }

  // Scrimmage plays ---------------------------------------------------------------------------
  function scrimmage(): () => FilmStat[] {
    const o = film.o!, d = film.d!;
    const t = film.t;
    const pass = t === "PASS" || t === "SACK" || t === "SCRAMBLE" || t === "THROWAWAY";
    const shotgun = t === "KNEEL" ? false : pass ? rng.next() < 0.75 : film.pers === "10" || (film.pers === "11" && rng.next() < 0.45);
    const flip = rng.next() < 0.5 ? -1 : 1;
    // Offense.
    for (const [role, id] of Object.entries(o)) {
      let at: Pt = OFF_SPOT[role] ?? [-1, 0];
      if (role === "QB" && shotgun) at = [-5, 0];
      if (role === "HB") at = shotgun ? [-5.2, 1.9 * flip] : o.FB ? [-7, 0] : [-6.5, 0];
      if (role === "FB" && shotgun) at = [-5.2, -1.9 * flip];
      if (role === "TE2" && !o.TE1) at = OFF_SPOT.TE1!;
      add(id, "O", role, [fieldX(at[0]), at[1]]);
    }
    // Defense: man defenders line up over their receiver.
    const manOn = new Map<string, Actor>();
    if (film.cov) for (const [rid, did] of Object.entries(film.cov)) { const r = who(rid); if (r) manOn.set(did, r); }
    for (const [role, id] of Object.entries(d)) {
      let at: Pt = DEF_SPOT[role] ?? [5, 0];
      const r = manOn.get(id);
      if (r && !DL.includes(role)) {
        const press = role.startsWith("CB") && rng.next() < 0.3;
        const lbOrS = LB.includes(role) || role === "FS" || role === "SS";
        at = [press ? 1.4 : lbOrS ? Math.max(4, at[0] * 0.7) : 6, r.y - Math.sign(r.y || 1) * 0.8];
      }
      if (film.pkg === "GOAL_LINE" && (role === "DT1" || role === "DT2")) at = [0.9, role === "DT1" ? -2.6 : 2.6];
      // Near the goal line the defense can't stand deeper than the end zone.
      at = [Math.min(at[0], Math.max(1, goalX + 8 - (DB.includes(role) ? 0 : 6))), at[1]];
      add(id, "D", role, at);
    }
    const qb = O("QB") ?? offense()[0]!;
    W.loose = [0, 0, 0];
    hold(O("C") ?? qb);

    const g = film.g ?? 0;
    const endSpot = (x: number, y: number, td: boolean, oob: boolean): Pt => {
      if (td) return [goalX + 1.5 + rng.next() * 3, fieldY(y)];
      return [x, oob ? Math.sign(y || 1) * (SIDELINE + 0.8) : fieldY(y)];
    };

    // Everyone's default job.
    for (const a of offense()) {
      if (OL.includes(a.info.role)) a.brain = blocker();
      else a.brain = blocker();
    }
    for (const a of defense()) a.brain = pursue(snap + (DL.includes(a.info.role) ? 0 : LB.includes(a.info.role) ? 0.35 : 0.6));
    for (const a of actors) { const b = a.brain; a.brain = (x, tt) => (tt < snap ? stay(x, tt) : b(x, tt)); }

    const flag = who(film.flag);
    if (t === "FLAG") {
      title = "Pre-snap penalty";
      for (const a of actors) a.brain = stay;
      if (flag) {
        const dir = flag.info.side === "O" ? 1 : -1;
        const start: Pt = [flag.x, flag.y];
        flag.brain = (_a, tt) => (tt < snap - 0.3 ? start : [start[0] + dir * 1.6, start[1]]);
      }
      onFrame = (tt) => {
        if (tt >= snap && W.over === Infinity) { ev("FLAG", flag, "FLAG"); W.over = tt; }
      };
      return () => [{ label: "Flag", value: flag ? `#${flag.info.num} ${flag.info.name}` : "—", tone: "bad" }];
    }

    if (t === "KNEEL") {
      title = "Kneel";
      const kneelAt: Pt = [-1, qb.y];
      qb.brain = (a, tt) => (tt < snap ? [a.x, a.y] : kneelAt);
      for (const a of actors) if (a !== qb) a.brain = (x, tt) => (tt < snap ? [x.x, x.y] : [x.x + (x.info.side === "O" ? 0.4 : -0.4), x.y]);
      onFrame = (tt) => {
        if (tt >= snap && W.holder !== qb.i && !W.over) { hold(qb); ev("SNAP"); }
        if (tt >= snap) hold(qb);
        if (tt >= snap + 1.2 && W.over === Infinity) { qb.down = true; ev("KNEEL", qb); W.over = tt; }
      };
      return () => [{ label: "Clock", value: "Runs" }];
    }

    // Pass protection: who blocks whom.
    if (pass) {
      for (const [dr, ol] of Object.entries(RUSH_PAIRING)) {
        const rusher = D(dr), b = O(ol);
        if (rusher && b) b.block = rusher.i;
      }
    }

    const car = who(film.car);
    const tkl = who(film.tkl);
    const rec = who(film.fum);
    if (t === "RUN") return run(qb, car ?? qb, tkl, rec, g, endSpot);
    return passPlay(qb, tkl, rec, g, endSpot);
  }

  function run(qb: Actor, car: Actor, tkl: Actor | undefined, rec: Actor | undefined, g: number, endSpot: (x: number, y: number, td: boolean, oob: boolean) => Pt): () => FilmStat[] {
    title = film.sneak ? "Tracking · QB sneak" : "Tracking · Run";
    const side = film.dir === "L" ? -1 : film.dir === "R" ? 1 : rng.next() < 0.5 ? -1 : 1;
    const outside = film.dir !== "M";
    const holeY = car.y * 0 + (film.sneak ? 0 : outside ? side * (6.5 + rng.next() * 2.5) : side * (0.5 + rng.next() * 2));
    const mesh: Pt = [Math.min(-3, car.x + 1.5), qb.y + side * 0.8];
    const yEnd = film.oob ? side * SIDELINE : holeY + side * (outside ? 2 : 0) + (rng.next() - 0.5) * Math.min(12, Math.abs(g)) * 0.8;
    const end = endSpot(g, yEnd, !!film.td, !!film.oob);
    const pts: Pt[] = [];
    if (car !== qb) pts.push(mesh);
    if (g <= 0) pts.push([Math.min(g, -0.5), holeY]);
    else {
      pts.push([0.3, holeY]);
      if (g > 4) pts.push([Math.min(g * 0.4, 5), holeY + side * (outside ? 1.5 : 0.5) + (rng.next() - 0.5) * 2]);
      if (film.broke && g > 10) pts.push([g * 0.6, fieldY(holeY + (rng.next() - 0.5) * 12)]);
    }
    pts.push(end);
    car.path = pts;
    car.through = !film.td;
    routes.push({ a: car.i, pts: [[car.x, car.y], ...pts], key: true });
    car.brain = (a, tt) => (tt < snap + (car === qb ? 0 : 0.15) ? [a.x, a.y] : follow(tt - snap < 1 ? a.top * 0.75 : undefined)(a, tt));
    if (car !== qb) {
      // The QB turns and hands off, then carries out his fake.
      qb.brain = (a, tt) => (tt < snap ? [a.x, a.y] : W.holder === qb.i ? [mesh[0] + 0.6, mesh[1] - side * 0.4] : [Math.min(-4, a.x), -side * 3]);
    }
    // Run blocking: OL fire out toward the play side.
    for (const r of OL) {
      const b = O(r);
      if (!b) continue;
      const near = defense().filter((x) => x.x < 6).sort((p, q) => dist(b.x + 1, b.y + side, p.x, p.y) - dist(b.x + 1, b.y + side, q.x, q.y))[0];
      if (near) b.block = near.i;
    }
    const tEnd = prev.tEnd ?? Infinity;
    if (tkl) {
      blend(tkl, beside(car, tkl), tEnd);
      const b = tkl.brain;
      tkl.brain = (a, tt) => (tt > tEnd - 1.4 ? intercept(a, car, 1.2) : b(a, tt));
    }
    let handed = car === qb;
    onFrame = (tt) => {
      if (tt >= snap && W.holder >= 0 && actors[W.holder]!.info.role === "C") { hold(qb); ev("SNAP"); }
      if (!handed && tt > snap && (dist(car.x, car.y, qb.x, qb.y) < 1.2 || car.wp >= 1)) { handed = true; hold(car); ev("HANDOFF", car); }
      if (tkl && tt > tEnd - 1.0) tkl.free = true;
      if (car.arrived >= 0 && times.tEnd === undefined) {
        times.tEnd = car.arrived;
        if (film.td) { ev("TD", car, "TOUCHDOWN"); W.over = tt; }
        else if (film.oob) { ev("OUT", car); W.over = tt; }
        else {
          ev("TACKLE", tkl ?? car);
          car.down = true;
          if (tkl) tkl.down = true;
          if (rec) {
            ev("FUMBLE", car, "FUMBLE");
            W.holder = -1;
            W.loose = [car.x + 1.5, fieldY(car.y + (rng.next() - 0.5) * 3), 0];
            rec.free = true;
            rec.brain = () => [W.loose[0], W.loose[1]];
          } else W.over = tt;
        }
      }
      if (rec && W.holder < 0 && times.tEnd !== undefined && dist(rec.x, rec.y, W.loose[0], W.loose[1]) < 0.8 && times.tRec === undefined) {
        times.tRec = tt;
        hold(rec);
        ev("RECOVER", rec, film.td ? undefined : "TURNOVER");
        if (film.td) {
          rec.path = [[ownGoalX - 2, fieldY(rec.y)]];
          rec.wp = 0;
          rec.brain = follow();
        } else { W.over = tt + 0.3; rec.brain = stay; }
      }
      if (rec && film.td && rec.arrived >= 0 && W.over === Infinity) { ev("TD", rec, "TOUCHDOWN"); W.over = tt; }
    };
    return () => {
      const tSnap = snap, tE = times.tEnd ?? W.t;
      // Yards before contact: where the first defender got within a yard and a half of him.
      let contactX: number | null = null;
      const f0 = Math.round(tSnap / dt), f1 = Math.round(tE / dt);
      for (let f = f0; f <= f1 && contactX === null; f++) {
        const cx = car.trk[2 * f]!, cy = car.trk[2 * f + 1]!;
        if (cx < -0.5 && g > 0) continue;
        for (const x of defense()) if (dist(cx, cy, x.trk[2 * f]!, x.trk[2 * f + 1]!) < 1.5) { contactX = cx; break; }
      }
      const box = defense().filter((x) => x.trk[2 * Math.round(tSnap / dt)]! <= 7 && Math.abs(x.trk[2 * Math.round(tSnap / dt) + 1]!) <= 7).length;
      const ybc = contactX === null ? g : Math.round(Math.min(g, contactX));
      const top = Math.max(...car.spd) * FILM.mph;
      const timeBehind = (() => { for (let f = f0; f <= f1; f++) if (car.trk[2 * f]! > 0) return (f - f0) * dt; return tE - tSnap; })();
      return [
        { label: "Yards before contact", value: String(ybc), tone: ybc >= 3 ? "good" : ybc < 0 ? "bad" : undefined },
        { label: "Yards after contact", value: String(Math.max(0, g - ybc)), tone: g - ybc >= 4 ? "good" : undefined },
        { label: "Top speed", value: `${top.toFixed(1)} mph` },
        { label: "Defenders in box", value: String(box), tone: box >= 8 ? "bad" : undefined },
        { label: "Time behind line", value: `${timeBehind.toFixed(2)} s` },
        { label: "Rush yards", value: String(g), tone: g >= 10 ? "good" : g < 0 ? "bad" : undefined },
      ];
    };
  }

  function passPlay(qb: Actor, tkl: Actor | undefined, rec: Actor | undefined, g: number, endSpot: (x: number, y: number, td: boolean, oob: boolean) => Pt): () => FilmStat[] {
    const t = film.t;
    const depth = film.depth ?? "SHORT";
    const air = film.air ?? 0;
    const tgt = who(film.tgt);
    const cover = tgt && film.cov ? who(film.cov[tgt.info.id]) : undefined;
    const rusher = who(film.rush);
    const blitzer = who(film.blitz);
    const keep = new Set((film.keep ?? []).map((id) => who(id)).filter((a): a is Actor => !!a));
    const pressure = !!rusher;
    title = t === "SACK" ? "Tracking · Sack" : t === "SCRAMBLE" ? "Tracking · Scramble" : "Tracking · Pass";
    // QB drop.
    const shotgun = qb.x <= -4;
    const sackX = t === "SACK" ? clamp(g, ownGoalX + 0.5, -0.5) : 0;
    let throwAt = snap + FILM.throwTime[depth] + (rng.next() - 0.5) * 2 * FILM.throwSpread - (pressure ? FILM.pressureEarlier : 0) + (film.pa ? FILM.playActionLater : 0);
    const dropX = t === "SACK" ? sackX : shotgun ? -6.5 : film.pa ? -6.5 : -7;
    const hb = O("HB");
    qb.brain = (a, tt) => {
      if (tt < snap) return [a.x, a.y];
      if (film.pa && hb && tt < snap + 0.8) return [-3.5, hb.y * 0.3];
      if (t === "SCRAMBLE" && tt > snap + 2.0) return null;
      if (W.holder !== qb.i && t !== "SACK") return [a.x + 0.3, a.y];
      return [dropX + (t === "SACK" ? 0 : Math.min(1.2, Math.max(0, tt - snap - 1.6))), a.y * 0.9];
    };
    // Receivers run routes.
    const lib = (rcv: Actor, dep: string): Pt[] => {
      const s = Math.sign(rcv.y || (rng.next() < 0.5 ? -1 : 1));
      const x0 = rcv.x, y0 = rcv.y;
      const back = rcv.info.role === "HB" || rcv.info.role === "FB";
      if (back) return rng.next() < 0.5 ? [[x0 + 1, y0 + s * 3], [2.5, fieldY(y0 + s * 9)]] : [[1, y0 + s * 1], [5, fieldY(y0 - s * 2)]];
      const r = rng.next();
      if (dep === "SHORT") return r < 0.33 ? [[3, y0], [7, fieldY(y0 - s * 4)]] : r < 0.66 ? [[5, y0], [5, fieldY(y0 + s * 4)]] : [[6, y0], [5, y0 - s * 0.5]];
      if (dep === "MEDIUM") return r < 0.4 ? [[12, y0], [12, fieldY(y0 - s * 8)]] : r < 0.7 ? [[13, y0], [11, y0 - s * 1]] : [[16, y0 - s * 1]];
      return r < 0.5 ? [[40, fieldY(y0 + s * 1)]] : r < 0.75 ? [[12, y0], [34, fieldY(y0 - s * 10)]] : [[12, y0], [27, fieldY(y0 + s * 8)]];
    };
    const depths = ["SHORT", "MEDIUM", "DEEP"];
    let catchPt: Pt = [air, 0];
    for (const a of offense()) {
      if (!RECEIVERS.includes(a.info.role) || keep.has(a)) continue;
      let pts: Pt[];
      if (a === tgt) {
        const s = Math.sign(a.y || 1);
        const back = a.info.role === "HB" || a.info.role === "FB";
        const lateral = air <= 2 ? (back ? s * 5 : -s * 1) : depth === "SHORT" ? (rng.next() < 0.5 ? -s * 4 : s * 3.5) : depth === "MEDIUM" ? (rng.next() < 0.6 ? -s * 7 : s * 4) : (rng.next() < 0.6 ? s * 2 : -s * 9);
        catchPt = [Math.min(air, goalX + 8), fieldY(a.y + lateral)];
        const stem = air <= 2 ? null : Math.max(2, Math.min(air - 2, air * 0.55));
        pts = stem === null ? [[Math.max(a.x, air - 1), a.y + lateral * 0.4], catchPt] : [[stem, a.y], catchPt];
        // After the catch: run to where the play ended.
        if (t === "PASS" && !film.int && !film.drop && film.g !== undefined) {
          const yac = g - air;
          if (yac > 1 || film.td) {
            if (film.broke && yac > 10) pts.push([air + yac * 0.5, fieldY(catchPt[1] + (rng.next() - 0.5) * 12)]);
            pts.push(endSpot(g, catchPt[1] + (rng.next() - 0.5) * Math.min(14, yac), !!film.td, !!film.oob));
          }
        }
      } else {
        const dep = rng.next() < 0.5 ? depth : depths[Math.floor(rng.next() * 3)]!;
        pts = lib(a, dep).map(([x, y]) => [Math.min(x, goalX + 8), y] as Pt);
      }
      a.path = pts;
      if (a === tgt) a.through = !film.td && pts.length > 2;
      routes.push({ a: a.i, pts: [[a.x, a.y], ...pts], key: a === tgt });
      a.block = -1;
      // The target waits at the catch point for the ball (a screen thrown late, a back-shoulder throw).
      const wait = (x: Actor, tt: number): Pt | null => {
        const ci = x.path!.indexOf(catchPt);
        if (!caught && ci >= 0 && (x.wp > ci || x.arrived >= 0)) { x.wp = Math.max(x.wp, ci); return catchPt; }
        return follow()(x, tt);
      };
      // Routes are run under full speed until the catch (stance, breaks, reading the coverage).
      const routeCap = depth === "DEEP" ? 0.92 : depth === "MEDIUM" ? 0.8 : 0.72;
      const run = a === tgt ? (x: Actor, tt: number) => { if (!caught) x.cap = Math.min(x.cap, x.top * routeCap); return wait(x, tt); } : null;
      const job = run ? run : (() => { const f = follow(); const b = blocker(); return (x: Actor, tt: number) => (carrier() && carrier()!.info.side === "O" && carrier() !== qb ? b(x, tt) : f(x, tt)); })();
      a.brain = (x, tt) => (tt < snap ? [x.x, x.y] : job(x, tt));
    }
    for (const k of keep) {
      const spot: Pt = [-3.8, k.y >= 0 ? 2.5 : -2.5];
      k.brain = (a, tt) => (tt < snap ? [a.x, a.y] : blitzer && dist(a.x, a.y, blitzer.x, blitzer.y) < 6 ? [blitzer.x - 0.8, blitzer.y] : spot);
    }
    // OL pass sets.
    for (const r of OL) {
      const b = O(r);
      if (!b) continue;
      const set: Pt = [-2.0, b.y * 1.15];
      const blk = blocker();
      b.brain = (a, tt) => (tt < snap ? [a.x, a.y] : a.block >= 0 && a.lock < 0 && dist(a.x, a.y, actors[a.block]!.x, actors[a.block]!.y) < 3.5 ? blk(a, tt) : tt < snap + 0.7 ? set : blk(a, tt));
    }
    // Rushers go at the QB.
    const rushQb: Brain = (a, tt) => (tt < snap ? [a.x, a.y] : carrier() === qb || W.holder < 0 && !W.flight ? [qb.x, qb.y] : pursue()(a, tt));
    for (const r of DL) { const a = D(r); if (a) a.brain = rushQb; }
    if (blitzer) { blitzer.brain = rushQb; blitzer.free = true; }
    // A linebacker or back credited with the pressure rushes from the snap, not from his drop.
    const lateRusher = rusher && rusher.info.side === "D" && !DL.includes(rusher.info.role) && rusher !== blitzer ? rusher : undefined;
    if (lateRusher) { lateRusher.brain = rushQb; lateRusher.free = true; }
    // Coverage.
    const manOf = new Map<Actor, Actor>();
    if (film.cov) for (const [rid, did] of Object.entries(film.cov)) { const r = who(rid), dd = who(did); if (r && dd) manOf.set(dd, r); }
    const sep = film.int ? 0.2 : film.drop ? 1.4 + rng.next() * 1.8 : t === "PASS" && film.g !== undefined && film.tgt && !film.int && g !== 0 ? (depth === "DEEP" ? 0.8 + rng.next() * 2.2 : 1.3 + rng.next() * 2.8) : 0.5 + rng.next() * 0.8;
    const zoneSpot = (a: Actor): Pt => {
      const r = a.info.role;
      if (r === "FS") return [Math.min(goalX + 6, 17), -8];
      if (r === "SS") return [Math.min(goalX + 6, 15), 8];
      if (r === "CB1" || r === "CB2") return [Math.min(goalX + 6, 14), Math.sign(a.y || 1) * 18];
      if (LB.includes(r)) return [Math.min(goalX + 3, 8), a.y * 1.3];
      return [Math.min(goalX + 4, 9), a.y * 0.9];
    };
    for (const a of defense()) {
      if (DL.includes(a.info.role) || a === blitzer || a === lateRusher) continue;
      const man = manOf.get(a);
      const zone = zoneSpot(a);
      a.brain = (x, tt) => {
        if (tt < snap) return [x.x, x.y];
        const c = carrier();
        if (c && c.info.side === "O" && c !== qb) return intercept(x, c);
        if (W.flight) {
          if (x === cover) return null; // set by the blend below
          if (tt > W.flight.t0 + 0.25) return [W.flight.to[0], W.flight.to[1]];
        }
        if (film.man && man) {
          const goal = x === cover ? sep : 0.9;
          const ox = man.x > 2 ? 0.6 : 1.2, oy = -Math.sign(man.y || 1) * 0.6;
          const n = Math.hypot(ox, oy);
          return [man.x + (ox / n) * goal + man.vx * 0.2, man.y + (oy / n) * goal + man.vy * 0.2];
        }
        if (tt < snap + 0.4) return [x.x + 0.5, x.y];
        // Zone: drop, then sit on the nearest route in the zone.
        let near: Actor | null = null, best = 7;
        for (const r of offense()) if (r.path && dist(zone[0], zone[1], r.x, r.y) < best) { best = dist(zone[0], zone[1], r.x, r.y); near = r; }
        return near ? [lerp(zone[0], near.x, 0.55), lerp(zone[1], near.y, 0.55)] : zone;
      };
    }
    // First run: guess when the target gets to the catch point from his route length and speed.
    const routeGuess = (): number => {
      if (!tgt?.path) return Infinity;
      let len = 0, px = tgt.x, py = tgt.y;
      for (const p of tgt.path) { len += dist(px, py, p[0], p[1]); px = p[0]; py = p[1]; if (p === catchPt) break; }
      return snap + 0.4 + len / (tgt.top * (depth === "DEEP" ? 0.85 : depth === "MEDIUM" ? 0.74 : 0.66));
    };
    const tCatch = prev.tCatch ?? routeGuess();
    // Once found, the catch time stays put (later runs only line the others up with it).
    if (prev.tCatch !== undefined) times.tCatch = prev.tCatch;
    let flightEnd = Infinity;
    let caught = false;
    if (tgt) {
      const bf = FILM.ballSpeed.base + ((players.get(qb.info.id)?.thp ?? 70) / 99) * FILM.ballSpeed.perThp;
      const flight = clamp(dist(dropX, 0, catchPt[0], catchPt[1]) / bf, 0.35, 2.6);
      // The QB lets it go on time with the route, but not before his drop is done (the receiver
      // settles at the catch point if he gets there first).
      if (isFinite(tCatch)) throwAt = Math.max(snap + 0.9, throwAt * 0 + snap + (FILM.throwTime[depth] - (pressure ? FILM.pressureEarlier : 0)) * 0.8, tCatch - flight);
      times.throwAt = throwAt;
      flightEnd = isFinite(tCatch) ? Math.max(tCatch, throwAt + flight) : Infinity;
    }
    // The man in coverage gets to the ball on time (a pick, a breakup); the rusher who won gets home.
    if (cover && tgt && (film.int || t === "PASS" && (film.g ?? 0) === 0 && !film.drop)) {
      blend(cover, film.int ? () => [catchPt[0] - 0.4, catchPt[1]] : beside(tgt, cover, 0.6), flightEnd, 0.9);
    } else if (cover && tgt) {
      blend(cover, beside(tgt, cover, sep), flightEnd, 0.5);
    }
    // The target is at the catch point when the ball gets there.
    if (tgt && t === "PASS") blend(tgt, () => catchPt, flightEnd, 0.4);
    const tSack = snap + 2.3 + rng.next() * 0.8;
    if (t === "SACK" && rusher) blend(rusher, beside(qb, rusher, 0.6), tSack, 1.0);
    if (rusher && t !== "SACK") blend(rusher, beside(qb, rusher, 1.0), t === "SCRAMBLE" ? snap + 2.0 : throwAt, 0.9);
    if (rusher) { const tw = (t === "SACK" ? tSack : throwAt) - 1.1; const b = rusher.brain; rusher.brain = (a, tt) => { if (tt > tw) { a.free = true; if (a.lock >= 0) unlock(a); } return b(a, tt); }; }
    const tEnd = prev.tEnd ?? Infinity;
    if (tkl && t !== "SACK") {
      blend(tkl, beside(t === "SCRAMBLE" ? qb : tgt, tkl), tEnd);
      const b = tkl.brain;
      tkl.brain = (a, tt) => { if (tt > tEnd - 1.2) { a.free = true; if (a.lock >= 0) unlock(a); } return b(a, tt); };
    }
    // Scramble path.
    if (t === "SCRAMBLE") {
      const s = rng.next() < 0.5 ? -1 : 1;
      qb.path = [[-4, s * 5], [Math.min(g * 0.5, 3), s * 9], endSpot(g, s * (10 + rng.next() * 6), !!film.td, !!film.oob)];
      qb.through = !film.td;
      const b = qb.brain;
      qb.brain = (a, tt) => (tt > snap + 2.0 ? follow()(a, tt) : b(a, tt));
      routes.push({ a: qb.i, pts: [[-6, 0], ...qb.path], key: true });
    }
    let thrown = false;
    const intReturnEnd = (): Pt => film.td ? [ownGoalX - 2, 0] : [catchPt[0] - (film.ret ?? 0), fieldY(catchPt[1] + (rng.next() - 0.5) * 10)];
    const intEnd = intReturnEnd();
    onFrame = (tt) => {
      if (tt >= snap && W.holder >= 0 && actors[W.holder]!.info.role === "C") { hold(qb); ev("SNAP"); if (blitzer) ev("BLITZ", blitzer); }
      if (t === "SACK") {
        if (tt >= tSack && W.over === Infinity) {
          ev("SACK", rusher ?? qb, "SACK");
          qb.x = sackX;
          qb.down = true;
          if (rusher) { const [bx, by] = beside(qb, rusher, 0.6)(); rusher.x = bx; rusher.y = by; rusher.down = true; }
          if (rec) {
            ev("FUMBLE", qb, "FUMBLE");
            W.holder = -1;
            W.loose = [qb.x - 1, qb.y + 1, 0];
            rec.free = true;
            rec.brain = () => [W.loose[0], W.loose[1]];
            times.tEnd = tt;
          } else W.over = tt;
        }
        if (rec && W.holder < 0 && times.tEnd !== undefined && dist(rec.x, rec.y, W.loose[0], W.loose[1]) < 0.8) {
          hold(rec); ev("RECOVER", rec, film.td ? "TOUCHDOWN" : "TURNOVER"); W.over = tt + 0.4; rec.brain = stay;
        }
        return;
      }
      if (rusher && !events.some((e) => e.kind === "PRESSURE") && dist(rusher.x, rusher.y, qb.x, qb.y) < 2.2) ev("PRESSURE", rusher);
      if (t === "SCRAMBLE") {
        if (qb.arrived >= 0 && times.tEnd === undefined) {
          times.tEnd = qb.arrived;
          if (film.td) ev("TD", qb, "TOUCHDOWN"); else if (film.oob) ev("OUT", qb); else { ev("TACKLE", tkl ?? qb); qb.down = true; }
          W.over = tt;
        }
        return;
      }
      if (t === "THROWAWAY") {
        if (!thrown && tt >= snap + 2.2) {
          thrown = true;
          const s = qb.y >= 0 ? 1 : -1;
          throwTo([8 + rng.next() * 8, s * (SIDELINE + 3)], tt + 1.0, 4);
          ev("THROW", qb);
        }
        if (thrown && W.flight && tt >= W.flight.t1) { W.loose = [W.flight.to[0], W.flight.to[1], 0]; W.flight = null; ev("INCOMPLETE"); W.over = tt; }
        return;
      }
      if (!tgt) return;
      // Catch point reached on the route (the waypoint before any after-catch run).
      const catchIdx = tgt.path!.findIndex((p) => p === catchPt);
      if (times.tCatch === undefined && catchIdx >= 0 && (tgt.wp > catchIdx || (tgt.wp === catchIdx && tgt.arrived >= 0))) times.tCatch = tt;
      if (!thrown && tt >= throwAt) {
        thrown = true;
        throwTo(catchPt, isFinite(flightEnd) ? flightEnd : tt + 1, depth === "DEEP" ? 9 + air * 0.12 : depth === "MEDIUM" ? 4.5 : 2.2);
        ev("THROW", qb);
      }
      if (thrown && !caught && W.flight && tt >= W.flight.t1 - 1e-9) {
        caught = true;
        W.flight = null;
        if (film.int && cover) {
          cover.x = catchPt[0] - 0.3; cover.y = catchPt[1];
          hold(cover);
          ev("INT", cover, "INTERCEPTION");
          cover.path = [intEnd];
          cover.wp = 0;
          cover.arrived = -1;
          cover.through = !film.td;
          cover.brain = follow();
          blends.splice(0, blends.length, ...blends.filter((b) => b.a !== cover));
          for (const a of offense()) a.brain = (x) => intercept(x, cover);
          for (const a of defense()) if (a !== cover) a.brain = blocker2(cover);
        } else if (film.drop) {
          W.loose = [catchPt[0] + 0.6, catchPt[1] + 0.5, 0];
          ev("DROP", tgt, "DROPPED");
          W.over = tt + 0.2;
          tgt.path = [[tgt.x + 1, tgt.y]];
          tgt.wp = 0;
        } else if (t === "PASS" && (film.g ?? 0) === 0 && !film.td) {
          W.loose = [catchPt[0] + 0.6, catchPt[1] + (rng.next() - 0.5) * 1.5, 0];
          ev("INCOMPLETE", cover);
          W.over = tt + 0.2;
          tgt.path = [[tgt.x + 1.5, tgt.y]];
          tgt.wp = 0;
        } else {
          hold(tgt);
          ev("CATCH", tgt);
          if (tgt.path!.length - 1 <= catchIdx) {
            // Tackled at the catch.
            times.tEnd = tt;
            if (film.td) ev("TD", tgt, "TOUCHDOWN"); else if (film.oob) ev("OUT", tgt); else { ev("TACKLE", tkl ?? tgt); tgt.down = true; }
            W.over = tt;
          }
        }
      }
      if (caught && film.int && cover && cover.arrived >= 0 && W.over === Infinity) {
        times.tEnd = cover.arrived;
        if (film.td) ev("TD", cover, "PICK SIX"); else ev("TACKLE", cover);
        W.over = tt;
      }
      if (caught && W.holder === tgt.i && tgt.arrived >= 0 && tgt.wp >= tgt.path!.length - 1 && times.tEnd === undefined) {
        times.tEnd = tgt.arrived;
        if (film.td) ev("TD", tgt, "TOUCHDOWN");
        else if (film.oob) ev("OUT", tgt);
        else {
          ev("TACKLE", tkl ?? tgt);
          tgt.down = true;
          if (tkl) tkl.down = true;
          if (rec) { ev("FUMBLE", tgt, "FUMBLE"); hold(rec); ev("RECOVER", rec, "TURNOVER"); }
        }
        W.over = tt;
      }
    };
    const clip_catchT = () => events.find((e) => e.kind === "CATCH" || e.kind === "INT" || e.kind === "INCOMPLETE" || e.kind === "DROP")?.t;
    return () => {
      const out: FilmStat[] = [];
      const tThrow = events.find((e) => e.kind === "THROW")?.t;
      if (t === "SACK") {
        const tS = events.find((e) => e.kind === "SACK")?.t ?? tSack;
        out.push({ label: "Time to sack", value: `${(tS - snap).toFixed(2)} s`, tone: tS - snap < 2.5 ? "bad" : undefined });
        if (rusher) out.push({ label: "Rusher top speed", value: `${(Math.max(...rusher.spd) * FILM.mph).toFixed(1)} mph` });
        out.push({ label: "Sack yards", value: String(g), tone: "bad" });
        out.push({ label: "Blitz", value: blitzer ? "Yes" : "No" });
        return out;
      }
      if (t === "SCRAMBLE") {
        out.push({ label: "Time in pocket", value: "2.00 s" });
        out.push({ label: "QB top speed", value: `${(Math.max(...qb.spd) * FILM.mph).toFixed(1)} mph` });
        out.push({ label: "Scramble yards", value: String(g), tone: g >= 10 ? "good" : undefined });
        out.push({ label: "Pass rush win", value: pressure ? "Yes" : "No", tone: pressure ? "bad" : undefined });
        return out;
      }
      if (tThrow !== undefined) out.push({ label: "Time to throw", value: `${(tThrow - snap).toFixed(2)} s`, tone: tThrow - snap < 2.5 ? "good" : undefined });
      if (t === "THROWAWAY") {
        out.push({ label: "Pass rush win", value: pressure ? "Yes" : "No", tone: "bad" });
        return out;
      }
      out.push({ label: "Air yards", value: String(air) });
      const tc = clip_catchT();
      if (tgt && tc !== undefined) {
        const f = Math.min(tgt.trk.length / 2 - 1, Math.round(tc / dt));
        const tx = tgt.trk[2 * f]!, ty = tgt.trk[2 * f + 1]!;
        let s = 99;
        for (const x of defense()) s = Math.min(s, dist(tx, ty, x.trk[2 * f]!, x.trk[2 * f + 1]!));
        if (film.int) s = Math.min(s, 0.3);
        const C = FILM.completionProb;
        const cp = 1 / (1 + Math.exp(-(C.base + C.perSep * s - C.perAir * air - (pressure ? C.pressure : 0))));
        out.push({ label: "Separation", value: `${s.toFixed(1)} yds`, tone: s >= 2.5 ? "good" : s < 1 ? "bad" : undefined });
        out.push({ label: "Completion prob.", value: `${Math.round(cp * 100)}%` });
      }
      if (t === "PASS" && !film.int && !film.drop && (film.g ?? 0) !== 0) out.push({ label: "Yards after catch", value: String(Math.max(0, g - air)), tone: g - air >= 8 ? "good" : undefined });
      out.push({ label: "Pass rush win", value: pressure ? "Yes" : "No", tone: pressure ? "bad" : undefined });
      if (tgt) out.push({ label: "Receiver top speed", value: `${(Math.max(...tgt.spd) * FILM.mph).toFixed(1)} mph` });
      return out;
    };
  }

  /** After a turnover: the defense blocks for the man with the ball. */
  function blocker2(ball: Actor): Brain {
    return (a) => {
      let best: Actor | null = null, bd = 9;
      for (const o of offense()) { const d = dist(a.x, a.y, o.x, o.y); if (d < bd) { bd = d; best = o; } }
      return best ? [lerp(best.x, ball.x, 0.3), lerp(best.y, ball.y, 0.3)] : null;
    };
  }

  function unlock(a: Actor) {
    const b = a.lock >= 0 ? actors[a.lock] : null;
    if (b) b.lock = -1;
    a.lock = -1;
  }

  // Kicks --------------------------------------------------------------------------------------
  function unitList(rec: Record<string, string>, side: "O" | "D") {
    // Older films could list the kicker or returner in the unit too: draw each player once.
    const named = new Set(Object.entries(rec).filter(([r]) => !r.startsWith("U")).map(([, id]) => id));
    return Object.entries(rec).filter(([r, id]) => r.startsWith("U") && !named.has(id)).map(([r, id]) => ({ r, id, side }));
  }

  function kickoff(): () => FilmStat[] {
    const o = film.o!, d = film.d!;
    title = film.t === "ONSIDE" ? "Onside kick" : "Tracking · Kickoff";
    const k = o.K ? add(o.K, "O", "K", [-7, 0]) : null;
    unitList(o, "O").forEach(({ r, id }, i) => { const n = i < 5 ? -(i + 1) : i - 4; add(id, "O", r, [-1, n * 4.8 + (n < 0 ? 2 : -2)]); });
    const catchX = film.t === "ONSIDE" ? 11 : film.tb ? goalX + 6 : goalX - 1 + rng.next() * 4;
    const ret = d.R ? add(d.R, "D", "R", [Math.min(goalX + 2, catchX), 0]) : null;
    unitList(d, "D").forEach(({ r, id }, i) => {
      const at: Pt = film.t === "ONSIDE" ? [11, (i - 4.5) * 4] : i < 5 ? [11 + rng.next(), (i - 2) * 9] : i < 8 ? [goalX - 18, (i - 6) * 6] : [goalX - 10, (i - 8.5) * 8];
      add(id, "D", r, at);
    });
    const kickT = snap + 1.0;
    const hang = film.t === "ONSIDE" ? 1.2 : FILM.hang.kickoff;
    W.loose = [0, 0, 0];
    // The kicker hangs back as the last man.
    const safetyX = Math.min(catchX - 25, 28);
    if (k) k.brain = (a, tt) => (tt < snap ? [a.x, a.y] : tt < kickT ? [0, 0] : carrier() && carrier()!.info.side === "D" && dist(a.x, a.y, carrier()!.x, carrier()!.y) < 15 ? intercept(a, carrier()!) : [safetyX, 0]);
    const endX = film.td ? ownGoalX - 2 : goalX - (film.ret ?? 25);
    const returner = ret;
    const cover = offense().filter((a) => a !== k);
    for (const a of cover) a.brain = (x, tt) => (tt < kickT - 0.3 ? [x.x, x.y] : carrier() && carrier()!.info.side === "D" ? intercept(x, carrier()!) : [catchX - 8, x.y * 0.7]);
    // The return unit drops back to set up its wall, then blocks the nearest cover man.
    for (const a of defense()) {
      if (a === ret) continue;
      const set: Pt = [Math.max(a.x, Math.min(catchX - 12, a.x + 16)), a.y * 0.7];
      a.brain = (x, tt) => (tt < kickT + 0.3 ? [x.x, x.y] : carrier() === returner ? blockerFor(x, "O", 22) ?? [returner!.x - 5, returner!.y] : set);
    }
    let tackler: Actor | undefined;
    const tEnd = prev.tEnd ?? Infinity;
    if (returner && !film.tb && film.t === "KICKOFF" && !film.td) {
      tackler = cover.slice().sort((p, q) => (p.top - q.top))[cover.length - 1 - Math.floor(rng.next() * 3)];
      if (tackler) blend(tackler, beside(returner, tackler), tEnd);
    }
    let kicked = false, landed = false;
    onFrame = (tt) => {
      if (!kicked && tt >= kickT) {
        kicked = true;
        ev("KICK", k ?? undefined);
        W.loose = [0, 0, 0];
        W.flight = { from: [0, 0, 0.3], to: [catchX, film.tb ? 0 : ret?.y ?? 0, film.t === "ONSIDE" ? 0 : 1.5], t0: tt, t1: tt + hang, peak: film.t === "ONSIDE" ? 1.5 : 22 };
      }
      if (kicked && !landed && W.flight && tt >= W.flight.t1) {
        landed = true;
        W.flight = null;
        if (film.t === "ONSIDE") {
          const winners = film.rec ? cover : defense();
          const r = winners.sort((p, q) => dist(p.x, p.y, catchX, 0) - dist(q.x, q.y, catchX, 0))[0];
          W.loose = [catchX, 0, 0];
          if (r) { hold(r); ev("RECOVER", r, film.rec ? "RECOVERED!" : undefined); }
          W.over = tt + 0.4;
        } else if (film.tb) {
          W.loose = [catchX, 0, 0];
          ev("TOUCHBACK", undefined, "TOUCHBACK");
          W.over = tt;
        } else if (returner) {
          hold(returner);
          ev("CATCH", returner);
          returner.path = [[catchX - 10, fieldY(returner.y + (rng.next() - 0.5) * 10)], [endX, fieldY((rng.next() - 0.5) * 30)]];
          returner.through = !film.td;
          routes.push({ a: returner.i, pts: [[catchX, returner.y], ...returner.path], key: true });
        } else W.over = tt;
      }
      if (ret && !landed) ret.brain = (a) => (W.flight ? [W.flight.to[0], W.flight.to[1]] : [a.x, a.y]);
      if (ret && landed && W.holder === ret.i) ret.brain = follow();
      if (returner && returner.arrived >= 0 && W.over === Infinity) {
        times.tEnd = returner.arrived;
        if (film.td) ev("TD", returner, "TOUCHDOWN"); else { ev("TACKLE", tackler ?? returner); returner.down = true; }
        W.over = tt;
      }
    };
    return () => {
      const out: FilmStat[] = [{ label: "Hang time", value: `${hang.toFixed(1)} s` }];
      if (film.t === "KICKOFF" && !film.tb && returner) {
        out.push({ label: "Return yards", value: film.td ? "TD" : String(Math.round(catchX - endX)), tone: film.td ? "good" : undefined });
        out.push({ label: "Returner top speed", value: `${(Math.max(...returner.spd) * FILM.mph).toFixed(1)} mph` });
      }
      return out;
    };
  }

  /** On a return, block the nearest player of the other team. */
  function blockerFor(a: Actor, other: "O" | "D", range = 12): Pt | null {
    let best: Actor | null = null, bd = range;
    for (const x of actors) if (x.info.side === other && !x.free) { const d = dist(a.x, a.y, x.x, x.y); if (d < bd) { bd = d; best = x; } }
    const c = carrier();
    if (!best || !c) return null;
    return [lerp(best.x, c.x, 0.25), lerp(best.y, c.y, 0.25)];
  }

  function punt(): () => FilmStat[] {
    const o = film.o!, d = film.d!;
    title = "Tracking · Punt";
    const units = unitList(o, "O");
    const p = o.K ? add(o.K, "O", "P", [-14, 0]) : null;
    units.forEach(({ r, id }, i) => {
      const at: Pt = i === 0 ? [-0.5, 0] : i < 7 ? [-0.8, (i <= 3 ? -1 : 1) * (((i - 1) % 3) + 1) * 1.6] : i === 7 ? [-5, -1.5] : [-0.8, (i === 8 ? -1 : 1) * 22];
      add(id, "O", r, at);
    });
    const dist0 = film.dist ?? 40;
    const landX = Math.min(dist0, goalX + 5);
    const landY = (rng.next() - 0.5) * 16;
    const r = d.R ? add(d.R, "D", "R", [Math.min(goalX - 2, 40), 0]) : null;
    unitList(d, "D").forEach(({ r: role, id }, i) => {
      const at: Pt = i < 6 ? [1.2, (i - 2.5) * 2.2] : i < 8 ? [1.5, (i === 6 ? -1 : 1) * 21] : [Math.min(goalX - 8, 25), (i - 8.5) * 10];
      add(id, "D", role, at);
    });
    const snapT = snap, kickT = snap + 1.4;
    hold(byRole.get("O:U1"));
    if (p) p.brain = (a, tt) => (tt < kickT ? [a.x, a.y] : [a.x + 3, a.y]);
    // Punt team: block until the kick, then cover. Gunners release at the snap.
    for (const a of offense()) {
      if (a === p) continue;
      const hold: Pt = [a.x - 0.7, a.y];
      const gunner = Math.abs(a.y) > 15;
      a.brain = (x, tt) => (tt < snapT ? [x.x, x.y] : tt < kickT + 0.2 && !gunner ? hold : carrier() && carrier()!.info.side === "D" ? intercept(x, carrier()!) : [landX - 4, landY + x.y * 0.35]);
    }
    // Return team: the front rushes, the jammers ride the gunners, then everyone blocks for the returner.
    for (const a of defense()) {
      if (a === r) continue;
      const rush: Pt = [Math.max(0.5, a.x - 3), a.y * 0.8];
      const back: Pt = [Math.min(landX - 8, a.x + 25), a.y * 0.6];
      a.brain = (x, tt) => (tt < snapT ? [x.x, x.y] : tt < kickT + 0.4 ? rush : carrier() === r ? blockerFor(x, "O", 20) ?? [r!.x - 6, r!.y] : back);
    }
    const endX = film.td ? ownGoalX - 2 : landX - (film.ret ?? 0);
    let tackler: Actor | undefined;
    const tEnd = prev.tEnd ?? Infinity;
    if (r && film.ret && !film.td) {
      const cov = offense().filter((a) => a !== p);
      tackler = cov[Math.floor(rng.next() * cov.length)];
      blend(tackler, beside(r, tackler), tEnd);
    }
    let kicked = false, landed = false;
    onFrame = (tt) => {
      if (tt >= snapT && W.holder >= 0 && actors[W.holder]!.info.role === "U1" && p) { throwTo([p.x, p.y], tt + 0.7, 1); ev("SNAP"); }
      if (W.flight && !kicked && tt >= W.flight.t1 && p) { hold(p); W.flight = null; }
      if (!kicked && tt >= kickT) {
        kicked = true;
        W.holder = -1;
        W.flight = { from: [p?.x ?? -14, p?.y ?? 0, 1], to: [landX, landY, film.fair || film.ret ? 1.5 : 0], t0: tt, t1: tt + FILM.hang.punt, peak: 25 };
        ev("KICK", p ?? undefined);
      }
      if (r && !landed) r.brain = (a, tt2) => (tt2 < kickT ? [a.x, a.y] : film.tb ? [goalX - 6, landY] : [landX, landY]);
      if (kicked && !landed && W.flight && tt >= W.flight.t1) {
        landed = true;
        W.flight = null;
        if (r && (film.ret || film.td)) {
          hold(r);
          ev("CATCH", r);
          r.path = [[landX - (endX < landX ? 4 : 0), fieldY(landY + (rng.next() - 0.5) * 8)], [endX, fieldY(landY + (rng.next() - 0.5) * 20)]];
          r.wp = 0;
          r.through = !film.td;
          r.brain = follow();
          routes.push({ a: r.i, pts: [[landX, landY], ...r.path], key: true });
        } else if (film.fair && r && dist(r.x, r.y, landX, landY) < 3) {
          hold(r);
          ev("FAIR_CATCH", r, "FAIR CATCH");
          W.over = tt;
        } else {
          W.loose = [film.tb ? goalX + 4 : landX + 3, landY, 0];
          ev(film.tb ? "TOUCHBACK" : "FAIR_CATCH", undefined, film.tb ? "TOUCHBACK" : "DOWNED");
          W.over = tt + 0.8;
        }
      }
      if (r && r.arrived >= 0 && W.holder === r.i && W.over === Infinity) {
        times.tEnd = r.arrived;
        if (film.td) ev("TD", r, "TOUCHDOWN"); else { ev("TACKLE", tackler ?? r); r.down = true; }
        W.over = tt;
      }
    };
    return () => {
      const out: FilmStat[] = [
        { label: "Punt distance", value: `${dist0} yds` },
        { label: "Hang time", value: `${FILM.hang.punt.toFixed(1)} s`, tone: "good" },
      ];
      if (r && film.ret) out.push({ label: "Return yards", value: String(film.ret) }, { label: "Returner top speed", value: `${(Math.max(...r.spd) * FILM.mph).toFixed(1)} mph` });
      return out;
    };
  }

  function fieldGoal(): () => FilmStat[] {
    const o = film.o!, d = film.d!;
    title = film.t === "XP" ? "Extra point" : "Tracking · Field goal";
    const units = unitList(o, "O");
    units.forEach(({ r, id }, i) => {
      const at: Pt = i === 0 ? [-0.5, 0] : i < 7 ? [-0.8, (i <= 3 ? -1 : 1) * (((i - 1) % 3) + 1) * 1.6] : i < 9 ? [-1.4, (i === 7 ? -1 : 1) * 6.2] : [-7, 0.4];
      add(id, "O", r, at);
    });
    const k = o.K ? add(o.K, "O", "K", [-9.5, -2]) : null;
    unitList(d, "D").forEach(({ r, id }, i) => add(id, "D", r, i < 8 ? [1, (i - 3.5) * 1.8] : [9 + i, (i - 8.5) * 8]));
    const holder = byRole.get("O:U10") ?? null;
    hold(byRole.get("O:U1"));
    const kickT = snap + 1.25;
    if (k) k.brain = (a, tt) => (tt < snap + 0.6 ? [a.x, a.y] : tt < kickT ? [-7.6, -0.3] : [a.x + 1.5, a.y + 0.5]);
    for (const a of offense()) if (a !== k && a !== holder) a.brain = (x, tt) => (tt < snap ? [x.x, x.y] : [x.x - 0.4, x.y]);
    for (const a of defense()) a.brain = (x, tt) => (tt < snap ? [x.x, x.y] : [Math.max(0.2, x.x - 1), x.y * 0.9]);
    if (holder) holder.brain = (a) => [a.x, a.y];
    const postsX = goalX + 10;
    const missY = (rng.next() < 0.5 ? -1 : 1) * (3.6 + rng.next() * 3);
    let kicked = false;
    onFrame = (tt) => {
      if (tt >= snap && W.holder >= 0 && actors[W.holder]!.info.role === "U1") { throwTo([-7, 0], tt + 0.4, 0.5); ev("SNAP"); }
      if (W.flight && !kicked && tt >= W.flight.t1) { W.flight = null; W.loose = [-7, 0, 0.2]; }
      if (!kicked && tt >= kickT) {
        kicked = true;
        W.flight = { from: [-7, 0, 0.2], to: [postsX + 4, film.good ? (rng.next() - 0.5) * 2 : missY * 1.25, 12], t0: tt, t1: tt + FILM.hang.fg * (1 + (postsX - 10) / 60), peak: 14 + (postsX - 10) * 0.12 };
        ev("KICK", k ?? undefined);
      }
      if (kicked && W.flight && tt >= lerp(W.flight.t0, W.flight.t1, 0.85) && W.over === Infinity) {
        ev(film.good ? "GOOD" : "NO_GOOD", k ?? undefined, film.good ? "IT'S GOOD" : "NO GOOD");
        W.over = tt + 0.3;
      }
    };
    return () => [
      { label: "Distance", value: film.t === "XP" ? "33 yds" : `${film.dist ?? 0} yds` },
      { label: "Result", value: film.good ? "Good" : "No good", tone: film.good ? "good" : "bad" },
    ];
  }

  // Play it ------------------------------------------------------------------------------------
  const maxFrames = Math.round(20 / dt);
  let f = 0;
  for (; f < maxFrames; f++) {
    const t = f * dt;
    W.t = t;
    onFrame(t);
    for (const a of actors) {
      a.cap = a.lock >= 0 ? FILM.lockSpeed : a.top;
      let target: Pt | null = a.down ? null : a.brain(a, t);
      if (t > W.over + 0.3) target = null; // whistle: everyone pulls up
      step(a, target, dt);
    }
    // Blocks.
    for (const a of actors) {
      if (a.info.side !== "O" || a.block < 0 || a.lock >= 0 || t < snap) continue;
      const d = actors[a.block]!;
      if (d.lock >= 0 || d.free || d.down || W.over < t) continue;
      if (dist(a.x, a.y, d.x, d.y) < FILM.lockRange) { a.lock = d.i; d.lock = a.i; lockStart.set(`${a.i}:${d.i}`, f); }
    }
    for (const a of actors) {
      if (a.info.side !== "O" || a.lock < 0) continue;
      const d = actors[a.lock]!;
      if (d.free || t > W.over + 0.3) { locks.push([a.i, d.i, lockStart.get(`${a.i}:${d.i}`) ?? f, f]); unlock(a); continue; }
      const dd = dist(a.x, a.y, d.x, d.y) || 1;
      const fix = (dd - 1.0) / 2;
      const ux = (d.x - a.x) / dd, uy = (d.y - a.y) / dd;
      a.x += ux * fix; a.y += uy * fix; d.x -= ux * fix; d.y -= uy * fix;
    }
    for (const b of blends) {
      if (t < b.t0 || t > b.t1 + dt / 2) continue;
      const w = clamp((t - b.t0) / (b.t1 - b.t0), 0, 1) ** 2;
      const [tx, ty] = b.to();
      b.a.x = lerp(b.a.x, tx, w);
      b.a.y = lerp(b.a.y, ty, w);
    }
    for (const a of actors) {
      a.trk.push(round1(a.x), round1(a.y));
      a.spd.push(Math.round(Math.hypot(a.vx, a.vy) * 100) / 100);
    }
    ballFrame(t);
    if (t > W.over + FILM.postWhistle) break;
  }
  for (const a of actors) if (a.lock >= 0 && a.info.side === "O") locks.push([a.i, a.lock, lockStart.get(`${a.i}:${a.lock}`) ?? f, f]);

  function ballFrame(t: number) {
    let x: number, y: number, z: number;
    if (W.flight) {
      const fl = W.flight;
      const s = clamp((t - fl.t0) / (fl.t1 - fl.t0), 0, 1);
      x = lerp(fl.from[0], fl.to[0], s);
      y = lerp(fl.from[1], fl.to[1], s);
      z = lerp(fl.from[2], fl.to[2], s) + 4 * fl.peak * s * (1 - s);
    } else if (W.holder >= 0) {
      const h = actors[W.holder]!;
      x = h.x + (h.down ? 0 : h.info.side === "O" ? 0.25 : -0.25);
      y = h.y + 0.25;
      z = h.down ? 0.3 : 1.1;
    } else [x, y, z] = W.loose;
    ball.push(round1(x), round1(y), round1(z));
  }

  const frames = actors[0]?.trk.length ? actors[0].trk.length / 2 : 0;
  const focus = [film.car, film.tgt, film.tkl, film.r, film.k, film.rush, film.flag, film.tgt && film.cov?.[film.tgt]].map((id) => (id ? byId.get(id)?.i : undefined)).filter((i): i is number => i !== undefined);
  let fastest: FilmClip["fastest"] = null;
  for (const a of actors) {
    const m = Math.max(0, ...a.spd) * FILM.mph;
    if (!fastest || m > fastest.mph) fastest = { a: a.i, mph: Math.round(m * 10) / 10 };
  }
  return {
    clip: {
      dt, frames, snapFrame: Math.round(snap / dt), actors: actors.map((a) => a.info), tracks: actors.map((a) => a.trk), speeds: actors.map((a) => a.spd),
      ball, events, routes, locks, focus: [...new Set(focus)], title, stats: stats(), fastest, goalX,
    },
    times,
  };
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

/** Steer toward a target at up to the actor's cap, within his acceleration (or ease to a stop). */
function step(a: Actor, target: Pt | null, dt: number): void {
  let dvx: number, dvy: number;
  if (!target) {
    dvx = -a.vx; dvy = -a.vy;
  } else {
    const dx = target[0] - a.x, dy = target[1] - a.y;
    const d = Math.hypot(dx, dy);
    const s = Math.min(a.cap, a.through && a.path && a.wp >= a.path.length - 1 ? a.cap : d / 0.45);
    dvx = (d > 1e-6 ? (dx / d) * s : 0) - a.vx;
    dvy = (d > 1e-6 ? (dy / d) * s : 0) - a.vy;
  }
  const dv = Math.hypot(dvx, dvy);
  const lim = a.acc * dt * (target ? 1 : 1.6);
  if (dv > lim) { dvx *= lim / dv; dvy *= lim / dv; }
  a.vx += dvx; a.vy += dvy;
  const sp = Math.hypot(a.vx, a.vy);
  if (sp > a.cap && sp > 0) { const k = Math.max(a.cap, sp - a.acc * dt * 1.6) / sp; a.vx *= k; a.vy *= k; }
  a.x += a.vx * dt;
  a.y += a.vy * dt;
}
