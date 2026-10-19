// Position groups for tags, option tiers and market value: specs/05-contracts-and-cap.md section 5.
import { weightGroupOf, type Position } from "../model/positions";
import type { TagGroup } from "./types";

/** HB and FB share a tag group (section 5); the rest follow the spec 01 weight groups. */
export function tagGroupOf(position: Position): TagGroup {
  const g = weightGroupOf(position);
  return g === "FB" ? "HB" : g;
}
