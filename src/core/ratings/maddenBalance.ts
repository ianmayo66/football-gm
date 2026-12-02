// Madden-style rating balance (playtest 4, Ian 2026-12-01: "i want the rating system like maddens").
// Upgrades raise an archetype's key ratings, so over a career ratings shared by many archetypes (a
// linebacker's tackling and pursuit) climb past anything Madden shows while others (a back's
// carrying) fall behind. Each offseason a few skill points move from ratings far above his
// position's Madden norm to ones far below it. Physical ratings never move here.
import { BASE_WEIGHTS, CALIBRATION, MADDEN_ANCHORS, MADDEN_BALANCE, MADDEN_NORMS } from "../../config/config";
import { refreshOvr } from "../model/player";
import { weightGroupOf } from "../model/positions";
import { RATING_GROUP_OF, type RatingKey } from "../model/ratings";
import type { Player } from "../model/types";
import { shownOvr } from "./ovr";

export function maddenBalance(p: Player): Player {
  const norms = MADDEN_NORMS[p.position];
  if (!norms) return p;
  const weights = BASE_WEIGHTS[weightGroupOf(p.position)] as Partial<Record<RatingKey, number>>;
  // The norm is for a typical starter; a better or worse player sits that much higher or lower.
  const shift = shownOvr(p.ovr) - MADDEN_BALANCE.normOvr;
  const skill = (k: RatingKey) => RATING_GROUP_OF[k] !== "PHYSICAL" && (weights[k] ?? 0) > 0;
  const keys = (Object.keys(weights) as RatingKey[]).filter(skill);
  // Skill ratings Madden's table doesn't list (a linebacker's play recognition) hold their season-1
  // level (MADDEN_ANCHORS); any still missing take the average of the listed ones.
  const anchors = MADDEN_ANCHORS[p.position] ?? {};
  const listed = (Object.keys(norms) as RatingKey[]).filter(skill);
  const avg = listed.reduce((a, k) => a + norms[k]!, 0) / Math.max(1, listed.length);
  const gap = (r: Player["ratings"], k: RatingKey) => r[k] - ((norms[k] ?? anchors[k] ?? avg) + shift);
  const ratings = { ...p.ratings };
  let moved = 0;
  for (let i = 0; i < MADDEN_BALANCE.maxSwaps; i++) {
    const high = [...keys].sort((a, b) => gap(ratings, b) - gap(ratings, a))[0];
    const low = [...keys].sort((a, b) => gap(ratings, a) - gap(ratings, b))[0];
    if (!high || !low || high === low) break;
    // Far above the norm and something below it, or (when physical ratings lag and every skill sits
    // above its norm) a wide spread between his skills: either way the point goes high to low.
    const absolute = gap(ratings, high) > MADDEN_BALANCE.over && gap(ratings, low) < -MADDEN_BALANCE.under;
    if (!absolute && gap(ratings, high) - gap(ratings, low) <= MADDEN_BALANCE.spread) break;
    ratings[high] -= 1;
    ratings[low] += 1;
    moved++;
  }
  if (!moved) return p;
  // OVR stays put: the receiving ratings weigh differently, so top up or trim until it's back.
  let out = refreshOvr({ ...p, ratings }, CALIBRATION);
  for (let i = 0; i < 20 && out.ovr !== p.ovr; i++) {
    const r = { ...out.ratings };
    if (out.ovr < p.ovr) {
      const low = [...keys].filter((k) => r[k] < 99).sort((a, b) => gap(r, a) - gap(r, b))[0];
      if (!low) break;
      r[low] += 1;
    } else {
      const high = [...keys].filter((k) => r[k] > 1).sort((a, b) => gap(r, b) - gap(r, a))[0];
      if (!high) break;
      r[high] -= 1;
    }
    out = refreshOvr({ ...out, ratings: r }, CALIBRATION);
  }
  return out;
}
