// Position groups for tags, option tiers and market value: specs/05-contracts-and-cap.md section 5.
import { weightGroupOf, type Position } from "../model/positions";
import type { TagGroup } from "./types";

/** HB and FB share a tag group (section 5); the rest follow the spec 01 weight groups. */
/**
 * The group a player is priced with in the market: his tag group, except FBs, who get their own
 * scale on the HB tag (Ian's M7 round 2 notes, 2026-10-21).
 */
export function marketGroupOf(position: Position): MarketGroup {
  return position === "FB" ? "FB" : tagGroupOf(position);
}

export type MarketGroup = TagGroup | "FB";

export function tagGroupOf(position: Position): TagGroup {
  const g = weightGroupOf(position);
  return g === "FB" ? "HB" : g;
}
