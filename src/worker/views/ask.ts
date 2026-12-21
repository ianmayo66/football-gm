// Ask your front office (specs/11-ui.md section 5.27; Ian, 2026-12-21): a plain-English question in, a
// clickable table out, with a line saying how the question was read.
import { answerPlayers, answerTeams, type TeamFacts } from "../../core/ask/answer";
import { parseQuestion, type AskQuery } from "../../core/ask/parse";
import { lastSeason } from "../../core/contracts/money";
import { starterAverages, teamNeeds } from "../../core/draft/ai";
import type { ViewContext } from "./context";
import { playerLink, teamLink, type Link } from "./links";
import { searchView } from "./search";

export interface AskCell {
  text: string;
  link?: Link;
  /** Right-aligned number columns. */
  num?: boolean;
}

export interface AskView {
  q: string;
  /** How the question was read, one chip per idea. */
  read: string[];
  subject: AskQuery["subject"];
  cols: string[];
  rows: { key: string; cells: AskCell[] }[];
  /** Nothing matched: what to try instead. */
  none: string | null;
  /** Name matches when the question looks like a name. */
  names: { key: string; link: Link; line: string }[];
  examples: string[];
}

const EXAMPLES = [
  "best edge rusher under 27 making less than $10M",
  "who's in the last year of his deal and declining",
  "which teams need a QB and have picks",
  "fastest wide receivers on rookie deals",
  "most sacks this season",
  "cheapest 80+ OVR cornerbacks on other teams",
  "young diamond dev players",
  "teams with the most cap space",
];

const money = (n: number) => (n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1)}M` : n > 0 ? `$${Math.round(n / 1000)}K` : "—");
const DEV: Record<string, string> = { BRONZE: "Bronze", SILVER: "Silver", GOLD: "Gold", DIAMOND: "Diamond" };

export function askView(ctx: ViewContext, params: { q?: string } = {}): AskView {
  const q = (params.q ?? "").trim().slice(0, 200);
  const base: AskView = { q, read: [], subject: "players", cols: [], rows: [], none: null, names: [], examples: EXAMPLES };
  if (!q) return base;
  const l = ctx.league;
  const query = parseQuestion(q, l.teams, l.userTeamId);
  base.read = query.read;
  base.subject = query.subject;
  const played = l.games.some((g) => g.season === l.season && g.kind === "REGULAR" && g.result);
  const statSeason = played ? l.season : l.season - 1;

  if (query.subject === "teams") {
    const rosters = l.teams.map((t) => ctx.roster(t.id).filter((p) => !p.practiceSquad));
    const avg = starterAverages(rosters);
    const nextDraft = l.draftClass?.draftYear ?? l.season + 1;
    const facts: TeamFacts[] = l.teams.map((t, i) => {
      const r = ctx.standings.get(t.id)?.overall ?? { w: 0, l: 0, t: 0 };
      return {
        id: t.id, wins: r.w, losses: r.l, ties: r.t, capRoom: ctx.capRoom(t.id), picks: t.draftPicks.filter((p) => p.season === nextDraft).length,
        ovr: ctx.teamOvr(t.id).team, needs: teamNeeds(rosters[i]!, avg, l.season),
      };
    });
    const rows = answerTeams(query, facts);
    base.cols = ["Team", "Record", "OVR", "Cap space", `${nextDraft} picks`, ...(query.need ? [`Need at ${query.need}`] : [])];
    base.rows = rows.map((r) => ({
      key: r.facts.id,
      cells: [
        { text: "", link: teamLink(r.facts.id) },
        { text: `${r.facts.wins}-${r.facts.losses}${r.facts.ties ? `-${r.facts.ties}` : ""}` },
        { text: String(r.facts.ovr), num: true },
        { text: money(r.facts.capRoom), num: true },
        { text: String(r.facts.picks), num: true },
        ...(query.need ? [{ text: r.need === "CRITICAL" ? "Critical" : "High" }] : []),
      ],
    }));
    if (!rows.length) base.none = query.need ? "No team has a big need there right now." : "No team matches that.";
    return base;
  }

  const startOvr = l.coaching.ovrMarks.find((m) => m.season === l.season)?.start ?? {};
  const rows = answerPlayers(query, { players: l.players, season: l.season, statSeason, startOvr });
  const sortCol = query.sort.by === "stat" ? query.sort.label.replace(/^./, (c) => c.toUpperCase()) : query.sort.by === "rating" ? query.sort.rating : query.sort.by === "value" ? "OVR per $1M" : null;
  base.cols = ["Player", "Pos", "Team", "Age", "OVR", "Dev", "Cap hit", "Through", ...(sortCol ? [sortCol] : [])];
  base.rows = rows.map((r) => {
    const p = r.player;
    return {
      key: p.id,
      cells: [
        { text: "", link: playerLink(p) },
        { text: p.position },
        p.teamId ? { text: "", link: teamLink(p.teamId, "abbrev") } : { text: "FA" },
        { text: String(p.age), num: true },
        { text: String(r.ovr), num: true },
        { text: p.devRevealed ? DEV[p.devTier]! : "?" },
        { text: p.contract && p.teamId ? money(r.cap) : "—", num: true },
        { text: p.contract && p.teamId ? String(lastSeason(p.contract)) : "—", num: true },
        ...(sortCol ? [{ text: r.value === null ? "" : query.sort.by === "stat" ? r.value.toLocaleString("en-US") : String(r.value), num: true }] : []),
      ],
    };
  });
  if (!rows.length) {
    base.none = "No one matches all of that. Try loosening one part, like the age or the money.";
    // Maybe it was a name.
    const hits = searchView(ctx, { q, limit: 6 }).hits;
    base.names = hits.map((h) => ({ key: h.key, link: h.link, line: `${h.tag} · ${h.line}` }));
  }
  return base;
}
