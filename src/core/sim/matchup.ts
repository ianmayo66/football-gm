// The matchup function: specs/03-sim-engine.md section 4.
// Every rating-vs-rating chance in the engine goes through p(), so tuning happens here.
import { SCALE } from "../../config/config";

export function logit(probability: number): number {
  return Math.log(probability / (1 - probability));
}

export function logistic(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

/** edge(a, b) = (a - b) / SCALE. */
export function edge(a: number, b: number, scale: number = SCALE): number {
  return (a - b) / scale;
}

/**
 * p(base, a, b) = logistic(logit(base) + edge(a, b)): the chance of an event that
 * happens `base` of the time between equal sides, when side a (rating a) is trying to
 * make it happen against side b. Base 0 or 1 stays 0 or 1.
 */
export function p(base: number, a: number, b: number, scale: number = SCALE): number {
  if (base <= 0) return 0;
  if (base >= 1) return 1;
  return logistic(logit(base) + edge(a, b, scale));
}
