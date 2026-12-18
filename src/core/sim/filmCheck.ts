// Checks that a filmed snap matches what the engine decided (Every play drawn, 2026-12-17; spec 11
// section 5.8b). Used by the tests and scripts/film-check.ts. Returns a list of problems, empty when good.
import { FILM } from "../../config/config";
import type { FilmClip, FilmPlayer } from "./film";
import type { PlayLog } from "./types";

const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

export function checkClip(play: PlayLog, clip: FilmClip, players: ReadonlyMap<string, FilmPlayer>): string[] {
  const out: string[] = [];
  const film = play.film!;
  const frame = (t: number) => Math.min(clip.frames - 1, Math.max(0, Math.round(t / clip.dt)));
  const ballAt = (t: number) => { const f = frame(t); return [clip.ball[3 * f]!, clip.ball[3 * f + 1]!, clip.ball[3 * f + 2]!] as const; };
  const posAt = (a: number, t: number) => { const f = frame(t); return [clip.tracks[a]![2 * f]!, clip.tracks[a]![2 * f + 1]!] as const; };
  const evt = (k: string) => clip.events.find((e) => e.kind === k);

  const expected = new Set([...Object.values(film.o ?? {}), ...Object.values(film.d ?? {})]).size;
  if (clip.actors.length !== expected) out.push(`players: ${clip.actors.length} on the film, ${expected} on the field`);
  if (new Set(clip.actors.map((a) => a.id)).size !== clip.actors.length) out.push("players: someone is drawn twice");
  if (film.t !== "KNEEL" && film.t !== "FLAG" && clip.actors.length !== 22) out.push(`players: ${clip.actors.length}, not 22`);
  if (clip.tracks.some((t) => t.some((v) => !Number.isFinite(v))) || clip.ball.some((v) => !Number.isFinite(v))) out.push("NaN: a position isn't a number");
  if (clip.frames * clip.dt > 20.5) out.push(`length: ${(clip.frames * clip.dt).toFixed(1)} s`);
  // Nobody runs faster than his speed rating allows.
  clip.actors.forEach((a, i) => {
    const p = players.get(a.id);
    const top = Math.max(FILM.speed.min, FILM.speed.base + (((p?.spd ?? 60) - 40) / 59) * FILM.speed.perSpd);
    const max = Math.max(...clip.speeds[i]!);
    if (max > top * 1.02 + 0.05) out.push(`speed: ${a.name} ${max.toFixed(1)} > ${top.toFixed(1)}`);
  });
  const end = evt("TACKLE") ?? evt("OUT") ?? evt("TD") ?? evt("SACK");
  const g = film.g ?? 0;
  const scrimmageEnd = (film.t === "RUN" || film.t === "SCRAMBLE" || film.t === "SACK" || (film.t === "PASS" && film.tgt && !film.int && !film.drop && g !== 0)) && !film.fum;
  if (scrimmageEnd) {
    if (!end) out.push("end: the play never ended");
    else {
      const [bx] = ballAt(end.t);
      if (film.td) { if (bx < clip.goalX) out.push(`td: ball at ${bx.toFixed(1)}, goal line ${clip.goalX}`); }
      else if (!near(bx, g, 1.0)) out.push(`spot: ball at ${bx.toFixed(1)}, play gained ${g}`);
      const tk = film.tkl ? clip.actors.findIndex((a) => a.id === film.tkl) : -1;
      if (tk >= 0 && !film.td && !film.oob && end.kind !== "SACK") {
        const holder = end.who ?? -1;
        const c = clip.actors.findIndex((a) => a.id === (film.car ?? film.tgt));
        const [tx, ty] = posAt(tk, end.t);
        const [cx, cy] = posAt(c >= 0 ? c : holder, end.t);
        if (Math.hypot(tx - cx, ty - cy) > 1.6) out.push(`tackler: ${Math.hypot(tx - cx, ty - cy).toFixed(1)} yds away at the tackle`);
      }
      if (end.kind === "SACK" && film.rush) {
        const r = clip.actors.findIndex((a) => a.id === film.rush);
        const q = clip.actors.findIndex((a) => a.id === film.o?.QB);
        const [rx, ry] = posAt(r, end.t), [qx, qy] = posAt(q, end.t);
        if (Math.hypot(rx - qx, ry - qy) > 1.6) out.push(`sacker: ${Math.hypot(rx - qx, ry - qy).toFixed(1)} yds away`);
      }
    }
  }
  if (film.t === "PASS" && film.tgt && film.air !== undefined) {
    const c = evt("CATCH") ?? evt("INT") ?? evt("INCOMPLETE") ?? evt("DROP");
    if (!c) out.push("catch: the ball never arrived");
    else {
      const [bx] = ballAt(c.t);
      const want = Math.min(film.air, clip.goalX + 8);
      if (!near(bx, want, 1.2)) out.push(`air: ball arrived at ${bx.toFixed(1)}, air yards ${film.air}`);
    }
    if (film.int && !evt("INT")) out.push("int: no interception on the film");
  }
  if (film.t === "KICKOFF" && film.r && film.ret !== undefined && !film.td) {
    const e = evt("TACKLE");
    if (!e) out.push("return: never tackled");
    else { const [bx] = ballAt(e.t); if (!near(bx, clip.goalX - film.ret, 1.2)) out.push(`return: ball at ${bx.toFixed(1)}, want ${clip.goalX - film.ret}`); }
  }
  if (film.t === "PUNT" && film.ret && !film.td) {
    const e = evt("TACKLE");
    const land = Math.min(film.dist ?? 40, clip.goalX + 5);
    if (!e) out.push("punt return: never tackled");
    else { const [bx] = ballAt(e.t); if (!near(bx, land - film.ret, 1.2)) out.push(`punt return: ball at ${bx.toFixed(1)}, want ${land - film.ret}`); }
  }
  if ((film.t === "FG" || film.t === "XP") && !evt(film.good ? "GOOD" : "NO_GOOD")) out.push("kick: no result on the film");
  return out;
}
