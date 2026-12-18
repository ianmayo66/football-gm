// The section 3a link check (QUESTIONS spec 11 item 12): a view may show a player, team or season only
// inside a Link. Ids may still appear as row keys, option values and command arguments.
import type { League } from "../../core/league/league";
import { isLink } from "./links";

/**
 * Keys whose values are allowed to be bare ids: row keys, dropdown values, command arguments, and a
 * team's abbreviation on a score bug that sits beside the team's link (most abbreviations are the team id),
 * and `form`: a command's starting values, such as a contract offer the screen edits and sends back;
 * `ask`: the contract a player asks for, shown beside that form (playtest 2 item 3);
 * `film`: a snap's recorded film names players by id, and the film room looks each one up in its linked
 * `players` list (spec 11 section 5.8b).
 */
const ID_KEYS = new Set(["key", "value", "id", "cmd", "args", "params", "face", "teamColors", "colors", "abbrev", "form", "ask", "film"]);

export function strayIds(view: unknown, league: League): string[] {
  const players = new Set(league.players.map((p) => p.id));
  const teams = new Set(league.teams.map((t) => t.id));
  const out: string[] = [];
  const walk = (v: unknown, path: string, key: string) => {
    if (ID_KEYS.has(key)) return;
    if (typeof v === "string") {
      if (players.has(v)) out.push(`${path}: player id "${v}"`);
      else if (teams.has(v)) out.push(`${path}: team id "${v}"`);
    } else if (typeof v === "number") {
      if (/^season$|Season$/.test(key)) out.push(`${path}: season ${v}`);
    } else if (Array.isArray(v)) {
      v.forEach((x, i) => walk(x, `${path}[${i}]`, key));
    } else if (v && typeof v === "object") {
      if (isLink(v)) return;
      for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`, k);
    }
  };
  walk(view, "view", "");
  return out;
}
