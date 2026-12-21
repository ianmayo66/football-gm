// League news (specs/11-ui.md sections 5.2 and 5.21; QUESTIONS spec 10 item 7): trades, coaching moves,
// big signings, every item with its players and teams linked.
import { PHASES, type League } from "../../core/league/league";
import type { CoachNews } from "../../core/league/coachSteps";
import type { SeasonAwards } from "../../core/coaching/awards";
import type { TradeLink } from "../../core/trades/types";
import type { ViewContext } from "./context";
import { money, phaseLabel, injuryName } from "./format";
import type { StoryKind } from "../../core/stories";
import { playerLink, teamLink, type Link } from "./links";
import { gamesAfter } from "./game";

export type NewsCategory = "TRANSACTIONS" | "INJURIES" | "AWARDS" | "DRAFT" | "COACHING" | "STORIES";
export type RichText = (string | Link)[];

export interface NewsItem {
  key: string;
  when: string;
  category: NewsCategory;
  parts: RichText;
  mine: boolean;
  /** For ordering: season, phase, week. */
  order: number;
  /** Stories (playtest 3): the second line, the kind as a short tag, and a reaction's letter grade. */
  detail?: string;
  tag?: string;
  grade?: string;
}

const STORY_TAG: Record<StoryKind, string> = {
  RIVALRY: "Rivalry", HOLDOUT: "Holdout", BREAKOUT: "Breakout", BUST: "Bust watch", STREAK: "Streak", RECORD: "Record watch", REACTION: "Reaction",
};

/** Where coaching news happens in the league year, for ordering. */
const COACH_PHASE: Record<CoachNews["kind"], string> = {
  WARNING: "REGULAR_SEASON", FIRED: "PRE_OFFSEASON", RETIRED: "PRE_OFFSEASON", HALL_OF_FAME: "PRE_OFFSEASON", RING_OF_HONOR: "PRE_OFFSEASON", HOF_FORMER_PLAYER: "PRE_OFFSEASON", HIRED: "FA_FRENZY", RELOCATED: "PRE_OFFSEASON", REBRANDED: "PRE_OFFSEASON", STAFF: "PRE_OFFSEASON", GM: "PRE_OFFSEASON",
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
    const terms = t.contract ? `: ${t.contract.years} yr${t.contract.years > 1 ? "s" : ""}, ${money(t.contract.years * t.contract.salaryPerYear + (t.contract.signingBonus ?? 0))}` : "";
    items.push({
      key: `S${t.id}`, when: `${t.season} · ${whenOf(t.phase, t.week)}`, category: "TRANSACTIONS",
      parts: [teamLink(t.teamId), t.kind === "RESIGN" ? " re-sign " : " sign ", `${p.position} `, playerLink(p), `${terms}.`],
      mine: t.teamId === uid, order: orderOf(t.season, t.phase, t.week) + t.n / 1e7,
    });
  }
  // Your own moves, whatever the player's OVR (the "My team" chip).
  const MOVE: Partial<Record<string, string>> = { SIGN: " sign ", CUT: " release ", CLAIM: " claim ", EXTEND: " extend ", TAG: " tag " };
  // A signing that put him on the practice squad (his latest move, and he's still there) says so.
  const lastMove = new Map<string, string>();
  for (const t of l.transactions.entries) lastMove.set(t.playerId, t.id);
  for (const t of l.transactions.entries) {
    // Bug hunt 3: another team signing a player off your practice squad (NFL poaching) was never mentioned.
    if (uid && t.kind === "SIGN" && t.fromTeamId === uid && t.teamId && t.teamId !== uid) {
      const p = ctx.player(t.playerId);
      if (p) items.push({ key: `P${t.id}`, when: `${t.season} · ${whenOf(t.phase, t.week)}`, category: "TRANSACTIONS", parts: [teamLink(t.teamId), " sign ", `${p.position} `, playerLink(p), " off your practice squad."], mine: true, order: orderOf(t.season, t.phase, t.week) + t.n / 1e7 });
      continue;
    }
    const verb = MOVE[t.kind];
    if (!verb || !uid || t.teamId !== uid) continue;
    const p = ctx.player(t.playerId);
    if (!p || (t.kind === "SIGN" && p.ovr >= 80)) continue; // 80+ signings are already a headline
    // A practice squad signing: he's still there, or his next move was another team signing him off it.
    const next = l.transactions.entries.find((x) => x.playerId === p.id && x.n > t.n);
    const ps = t.kind === "SIGN" && ((p.practiceSquad && p.teamId === uid && lastMove.get(p.id) === t.id) || (next?.kind === "SIGN" && next.fromTeamId === uid && next.teamId !== uid));
    items.push({ key: `M${t.id}`, when: `${t.season} · ${whenOf(t.phase, t.week)}`, category: "TRANSACTIONS", parts: [teamLink(uid), verb, `${p.position} `, playerLink(p), ps ? " to the practice squad." : "."], mine: true, order: orderOf(t.season, t.phase, t.week) + t.n / 1e7 });
  }
  // The draft: every first-round pick, and all of yours.
  for (const t of l.transactions.entries) {
    if (t.kind !== "DRAFT" || !t.teamId || !t.draft || (t.draft.round > 1 && t.teamId !== uid)) continue;
    const p = ctx.player(t.playerId);
    if (!p) continue;
    items.push({
      key: `D${t.id}`, when: `${t.season} · Draft`, category: "DRAFT",
      parts: [teamLink(t.teamId), ` take ${p.position} `, playerLink(p), ` (Rd ${t.draft.round} #${t.draft.pick}).`], mine: t.teamId === uid, order: orderOf(t.season, "DRAFT") + t.n / 1e7,
    });
  }
  // Injuries: three weeks or more, and every one on your team.
  for (const g of l.games) {
    for (const inj of g.result?.details?.injuries ?? []) {
      if (inj.weeksOut < 3 && inj.teamId !== uid) continue;
      const p = ctx.player(inj.playerId);
      if (!p) continue;
      items.push({
        key: `I${g.id}-${inj.playerId}`, when: `${g.season} · ${g.kind === "REGULAR" ? `Week ${g.week}` : phaseLabel(g.kind === "PRESEASON" ? "PRESEASON" : "PLAYOFFS")}`, category: "INJURIES",
        parts: [teamLink(inj.teamId), ` ${p.position} `, playerLink(p), ` is out ${g.kind !== "PRESEASON" && inj.weeksOut > gamesAfter(g) ? "for the season" : `${inj.weeksOut} week${inj.weeksOut === 1 ? "" : "s"}`} (${injuryName(inj.type)}).`],
        mine: inj.teamId === uid, order: orderOf(g.season, g.kind === "REGULAR" ? "REGULAR_SEASON" : g.kind === "PRESEASON" ? "PRESEASON" : "PLAYOFFS", g.week) + 0.2,
      });
    }
  }
  // Storylines (playtest 3): rivalries, holdouts, breakouts, busts, streaks, record chases, reactions.
  (l.stories?.stories ?? []).forEach((st, i) => {
    const links: Link[] = st.links.map((x) => (x.kind === "team" ? teamLink(x.id) : { kind: "player" as const, id: x.id, label: x.label }));
    // Team links read "Chicago Bears"; the story says "Bears", so link by the story's own words.
    const named = links.map((lk, j) => ({ ...lk, label: st.links[j]!.label }));
    items.push({
      key: `ST${st.id}`, when: `${st.season} · ${whenOf(st.phase, st.week)}`, category: "STORIES", parts: linkText(st.text, named),
      mine: !!uid && st.teamIds.includes(uid), order: orderOf(st.season, st.phase, st.week) + 0.6 + i / 1e5,
      detail: st.detail, tag: STORY_TAG[st.kind], grade: st.grade,
    });
  });
  // Spec 15: what the user's coach said at press conferences, as the papers ran it.
  (l.press?.log ?? []).forEach((x, i) => {
    const phase = x.week > 18 ? "PLAYOFFS" : "REGULAR_SEASON";
    items.push({
      key: `PR${x.season}-${x.week}-${i}`, when: `${x.season} · ${x.label}`, category: "STORIES", parts: [`${x.headline}`],
      mine: true, order: orderOf(x.season, phase, x.week > 18 ? 0 : x.week) + 0.7 + i / 1e5, detail: `“${x.answer}”`, tag: "Presser",
    });
  });
  // Season awards and the Super Bowl.
  const AWARD_TITLE: [keyof SeasonAwards & ("MVP" | "OPOY" | "DPOY" | "OROY" | "DROY" | "COMEBACK"), string][] = [
    ["MVP", "MVP"], ["OPOY", "Offensive Player of the Year"], ["DPOY", "Defensive Player of the Year"], ["OROY", "Offensive Rookie of the Year"], ["DROY", "Defensive Rookie of the Year"], ["COMEBACK", "Comeback Player of the Year"],
  ];
  for (const a of l.coaching.awards) {
    AWARD_TITLE.forEach(([k, label], i) => {
      const w = a[k];
      const p = w ? ctx.player(w.playerId) : undefined;
      if (!w || !p) return;
      items.push({ key: `A${a.season}${k}`, when: `${a.season} · Awards`, category: "AWARDS", parts: [`${a.season} ${label}: `, playerLink(p), " (", teamLink(w.teamId), ")."], mine: w.teamId === uid, order: orderOf(a.season, "PRE_OFFSEASON") + 0.1 - i / 100 });
    });
  }
  for (const h of l.history) {
    items.push({ key: `SB${h.season}`, when: `${h.season} · Super Bowl`, category: "AWARDS", parts: [teamLink(h.championId), ` win the ${h.season} Super Bowl.`], mine: h.championId === uid, order: orderOf(h.season, "SUPER_BOWL") + 0.9 });
  }
  return items.sort((a, b) => b.order - a.order);
}

export type NewsFilter = "ALL" | "MINE" | "STORIES" | "TRANSACTIONS" | "INJURIES" | "AWARDS" | "DRAFT";

/** The News screen (section 5.21): the Home feed's items with filter chips, 50 to a page. */
export function newsView(ctx: ViewContext, params: { filter?: NewsFilter; page?: number } = {}) {
  const filter: NewsFilter = params.filter ?? "ALL";
  const all = newsItems(ctx);
  const items = all.filter((n) => filter === "ALL" || (filter === "MINE" ? n.mine : n.category === filter || (filter === "TRANSACTIONS" && n.category === "COACHING")));
  const pages = Math.max(1, Math.ceil(items.length / 50));
  const page = Math.min(Math.max(0, params.page ?? 0), pages - 1);
  const count = (f: NewsFilter) => all.filter((n) => f === "ALL" || (f === "MINE" ? n.mine : n.category === f || (f === "TRANSACTIONS" && n.category === "COACHING"))).length;
  const chips = ([["ALL", "All"], ["MINE", "My team"], ["STORIES", "Stories"], ["TRANSACTIONS", "Transactions"], ["INJURIES", "Injuries"], ["AWARDS", "Awards"], ["DRAFT", "Draft"]] as const)
    .map(([value, label]) => ({ value, label: `${label} (${count(value)})` }));
  return { filter, chips, items: items.slice(page * 50, page * 50 + 50), page, pages, total: items.length };
}
