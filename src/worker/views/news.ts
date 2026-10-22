// League news (specs/11-ui.md sections 5.2 and 5.21; QUESTIONS spec 10 item 7): trades, coaching moves,
// big signings, every item with its players and teams linked.
import { PHASES, type League } from "../../core/league/league";
import type { CoachNews } from "../../core/league/coachSteps";
import type { TradeLink } from "../../core/trades/types";
import type { ViewContext } from "./context";
import { money, phaseLabel } from "./format";
import { playerLink, teamLink, type Link } from "./links";

export type NewsCategory = "TRANSACTIONS" | "INJURIES" | "AWARDS" | "DRAFT" | "COACHING";
export type RichText = (string | Link)[];

export interface NewsItem {
  key: string;
  when: string;
  category: NewsCategory;
  parts: RichText;
  mine: boolean;
  /** For ordering: season, phase, week. */
  order: number;
}

/** Where coaching news happens in the league year, for ordering. */
const COACH_PHASE: Record<CoachNews["kind"], string> = {
  WARNING: "REGULAR_SEASON", FIRED: "PRE_OFFSEASON", RETIRED: "PRE_OFFSEASON", HALL_OF_FAME: "PRE_OFFSEASON", HOF_FORMER_PLAYER: "PRE_OFFSEASON", HIRED: "FA_FRENZY",
};

const orderOf = (season: number, phase: string, week = 0) => season * 1000 + PHASES.indexOf(phase as never) * 30 + week;
const whenOf = (phase: string, week?: number) => (phase === "REGULAR_SEASON" && week ? `Week ${week}` : phaseLabel(phase));

function tradeLink(l: TradeLink, league: League): Link {
  if (l.kind === "team") return teamLink(l.id);
  if (l.kind === "player") return { kind: "player", id: l.id, label: l.label };
  // Pick ids are "2028-2-CHI" (or "2028-C3" for comp picks).
  const [season, round, original] = l.id.split("-");
  if (round?.startsWith("C") || !original) return { kind: "draft", season: Number(season), label: l.label };
  void league;
  return { kind: "pick", season: Number(season), round: Number(round), originalTeamId: original, label: l.label };
}

/** Split "Las Vegas fires its coach" into text and links wherever a link's label appears. */
export function linkText(text: string, links: Link[]): RichText {
  let parts: RichText = [text];
  for (const link of [...links].sort((a, b) => b.label.length - a.label.length)) {
    parts = parts.flatMap((p) => {
      if (typeof p !== "string" || !p.includes(link.label)) return [p];
      const bits = p.split(link.label);
      return bits.flatMap((b, i) => (i < bits.length - 1 ? [b, link] : [b])).filter((x) => x !== "");
    });
  }
  return parts;
}

export function newsItems(ctx: ViewContext): NewsItem[] {
  const l = ctx.league;
  const uid = l.userTeamId;
  const items: NewsItem[] = [];
  l.trades.news.forEach((n, i) => {
    const parts = n.parts.map((p) => (typeof p === "string" ? p : tradeLink(p, l)));
    const mine = !!uid && n.parts.some((p) => typeof p !== "string" && p.kind === "team" && p.id === uid);
    items.push({ key: `T${i}`, when: `${n.date.season} · ${whenOf(n.date.phase, n.date.week)}`, category: "TRANSACTIONS", parts: ["Trade: ", ...parts], mine, order: orderOf(n.date.season, n.date.phase, n.date.week) + 0.5 });
  });
  l.coaching.news.forEach((n, i) => {
    const links: Link[] = n.links.map((x) => (x.kind === "team" ? { kind: "team", id: x.id, label: x.label } : x.kind === "player" ? { kind: "player", id: x.id, label: x.label } : { kind: "coach", id: x.id, label: x.label }));
    const phase = COACH_PHASE[n.kind];
    items.push({
      key: `C${i}`, when: `${n.season} · ${phaseLabel(phase)}`, category: n.kind.startsWith("HALL") || n.kind === "HOF_FORMER_PLAYER" ? "AWARDS" : "COACHING",
      parts: linkText(n.text, links), mine: !!uid && n.links.some((x) => x.kind === "team" && x.id === uid), order: orderOf(n.season, phase) + i / 1e4,
    });
  });
  // Signings of 80+ players (league-wide headlines, QUESTIONS spec 10 item 7).
  for (const t of l.transactions.entries) {
    if ((t.kind !== "SIGN" && t.kind !== "RESIGN") || !t.teamId) continue;
    const p = ctx.player(t.playerId);
    if (!p || p.ovr < 80) continue;
    const terms = t.contract ? `: ${t.contract.years} yr${t.contract.years > 1 ? "s" : ""}, ${money(t.contract.years * t.contract.salaryPerYear)}` : "";
    items.push({
      key: `S${t.id}`, when: `${t.season} · ${whenOf(t.phase, t.week)}`, category: "TRANSACTIONS",
      parts: [teamLink(t.teamId), t.kind === "RESIGN" ? " re-sign " : " sign ", `${p.position} `, playerLink(p), `${terms}.`],
      mine: t.teamId === uid, order: orderOf(t.season, t.phase, t.week) + t.n / 1e7,
    });
  }
  return items.sort((a, b) => b.order - a.order);
}
