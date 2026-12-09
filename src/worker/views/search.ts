// Find any player or team by name (QA pass 2026-12-09): the search box behind "/" and the magnifier in
// the nav row. Active players first, then free agents, then retired; closest name match first.
import type { Player } from "../../core/model/types";
import { shownOvr } from "../../core/ratings/ovr";
import type { ViewContext } from "./context";
import { playerLink, screenLink, teamLabel, teamLink, type Link } from "./links";

export interface SearchHit {
  key: string;
  link: Link;
  /** "QB · 84 OVR · age 27", "Team", "Retired 2031". */
  line: string;
  /** Team abbreviation, "FA", "Draft" or "Ret." */
  tag: string;
}

export interface SearchView {
  q: string;
  hits: SearchHit[];
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, "");

/** 0 = exact, 1 = starts with, 2 = a word starts with, 3 = contains; -1 = no match. */
function rank(name: string, q: string): number {
  if (name === q) return 0;
  if (name.startsWith(q)) return 1;
  if (name.split(" ").some((w) => w.startsWith(q))) return 2;
  return name.includes(q) ? 3 : -1;
}

export function searchView(ctx: ViewContext, params: { q?: string; limit?: number } = {}): SearchView {
  const raw = (params.q ?? "").trim();
  const q = norm(raw);
  const limit = Math.min(params.limit ?? 12, 40);
  if (q.length < 2) return { q: raw, hits: [] };
  const l = ctx.league;
  const scored: { r: number; group: number; ovr: number; hit: SearchHit }[] = [];
  for (const t of l.teams) {
    const r = Math.min(...[`${t.city} ${t.nickname}`, t.nickname, t.city, t.abbrev].map((n) => rank(norm(n), q)).map((x) => (x < 0 ? 99 : x)));
    if (r < 99) scored.push({ r, group: -1, ovr: 0, hit: { key: `team-${t.id}`, link: teamLink(t.id), line: "Team", tag: t.abbrev } });
  }
  const add = (p: Player, group: number, tag: string, line: string, link: Link = playerLink(p)) => {
    const r = rank(norm(`${p.firstName} ${p.lastName}`), q);
    if (r < 0) return;
    scored.push({ r, group, ovr: tag === "Draft" ? 0 : p.ovr, hit: { key: p.id, link, line, tag } });
  };
  for (const p of l.players) {
    if (p.retired) add(p, 2, "Ret.", `${p.position} · retired`);
    else if (p.teamId) add(p, 0, teamLabel(p.teamId, "abbrev"), `${p.position} · ${shownOvr(p.ovr)} OVR · age ${p.age}${p.practiceSquad ? " · practice squad" : ""}${p.injury ? " · injured" : ""}`);
    else add(p, 1, "FA", `${p.position} · ${shownOvr(p.ovr)} OVR · age ${p.age} · free agent`);
  }
  // Prospects open on the Scouting screen (their true ratings stay hidden until drafted).
  const onTeams = new Set(l.players.map((p) => p.id));
  for (const pr of l.draftClass?.prospects ?? []) {
    if (onTeams.has(pr.player.id)) continue;
    add(pr.player, 1, "Draft", `${pr.player.position} · ${l.draftClass!.draftYear} draft prospect`, screenLink(`/scouting?id=${encodeURIComponent(pr.player.id)}`, `${pr.player.firstName} ${pr.player.lastName}`));
  }
  scored.sort((a, b) => a.r - b.r || a.group - b.group || b.ovr - a.ovr || (a.hit.key < b.hit.key ? -1 : 1));
  return { q: raw, hits: scored.slice(0, limit).map((s) => s.hit) };
}
