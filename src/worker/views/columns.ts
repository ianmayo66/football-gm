// The weekly league column (specs/15-ai-writer.md section 5): one of three columnists writes about the
// week. This view gives the facts the column may use and a built-in version written from templates;
// with the AI writer on, the screen has the model write it from the same facts.
import { recapView, recapWeeks, type RecapView } from "./recap";
import type { ViewContext } from "./context";

export interface Columnist {
  id: "brennan" | "castillo" | "price";
  name: string;
  column: string;
  /** For the AI writer: who he or she is and how they write. */
  voice: string;
}

export const COLUMNISTS: Columnist[] = [
  { id: "brennan", name: "Walt Brennan", column: "The Sunday Notebook", voice: "a gruff old-school beat writer who has covered the league for 30 years. Short punchy sentences, loves defense and toughness, distrusts hype, ends with a dry one-liner" },
  { id: "castillo", name: "Nia Castillo", column: "By the Numbers", voice: "a sharp analytics columnist. Leads with a surprising stat, explains why it matters in plain words, calm and witty, never uses jargon without explaining it" },
  { id: "price", name: "Jimmy Price", column: "Hot Takes", voice: "a loud sports-radio personality who writes like he talks. Bold predictions, big reactions, CAPITAL letters for one or two words, playful exaggeration, but every claim is grounded in the facts" },
];

export interface ColumnView {
  season: number;
  week: number;
  weeks: number[];
  /** Cache key for a written column: season, week, columnist. */
  key: string;
  columnist: Columnist;
  /** The built-in column, used when the AI writer is off. */
  headline: string;
  paragraphs: string[];
  /** The facts, one per line, for the AI writer's prompt. Nothing outside these may be stated as fact. */
  facts: string[];
  userTeam: string | null;
}

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
const choose = <T,>(key: string, xs: readonly T[]): T => xs[hash(key) % xs.length]!;

/** Plain facts from the week's recap (no stat that isn't in the box scores). */
export function columnFacts(r: RecapView): string[] {
  const name = (ab: string) => (r.teams[ab] ? `${r.teams[ab]!.city} ${r.teams[ab]!.name}` : ab);
  const out: string[] = [`Season ${r.season}, week ${r.week} of the regular season.`];
  if (r.userTeam && r.teams[r.userTeam]) out.push(`The reader's team: the ${name(r.userTeam)} (${r.teams[r.userTeam]!.record}).`);
  for (const s of r.scores) {
    const [w, wl, l, ll] = s.homeScore >= s.awayScore ? [s.home, s.homeScore, s.away, s.awayScore] : [s.away, s.awayScore, s.home, s.homeScore];
    out.push(`Final: ${name(w)} ${wl}, ${name(l)} ${ll}${s.ot ? " (overtime)" : ""}${s.tag ? ` [${s.tag}]` : ""}: ${s.headline}`);
  }
  if (r.gameOfWeek) out.push(`Game of the week story: ${r.gameOfWeek.recap.slice(0, 2).join(" ")}`);
  for (const p of r.performers.slice(0, 4)) out.push(`Top performance: ${p.name} (${p.pos}, ${name(p.team)}) ${p.line} in a ${p.game}.`);
  for (const b of r.leaders.slice(0, 3)) if (b.rows[0]) out.push(`${b.title} leader: ${b.rows[0].name} (${name(b.rows[0].team)}) with ${b.rows[0].value} ${b.unit}.`);
  for (const m of r.milestones.slice(0, 2)) out.push(`Milestone: ${m.name} (${name(m.team)}) ${m.big}: ${m.text}`);
  for (const s of r.storylines.slice(0, 3)) out.push(`Storyline: ${s.text}`);
  const top = r.power.slice(0, 5).map((p) => `${p.rank}. ${name(p.team)} (${p.record})${p.prev !== p.rank ? `, was ${p.prev}` : ""}`);
  if (top.length) out.push(`Power rankings top 5: ${top.join("; ")}.`);
  const riser = [...r.power].sort((a, b) => (b.prev - b.rank) - (a.prev - a.rank))[0];
  if (riser && riser.prev - riser.rank >= 3) out.push(`Biggest riser: ${name(riser.team)} up from ${riser.prev} to ${riser.rank} in the power rankings.`);
  if (r.nextUp) out.push(`Next for the reader's team: ${r.nextUp.label}, ${name(r.nextUp.away)} at ${name(r.nextUp.home)}. ${r.nextUp.note}`);
  return out;
}

/** The column written from templates in the columnist's voice (always available). */
export function templateColumn(r: RecapView, c: Columnist): { headline: string; paragraphs: string[] } {
  const k = `${r.season}-${r.week}-${c.id}`;
  const name = (ab: string) => r.teams[ab]?.name ?? ab;
  const gow = r.scores.find((s) => s.id === r.gameOfWeek?.id) ?? r.scores[0];
  const top = r.performers[0];
  const p: string[] = [];
  let headline = `Week ${r.week}: notes from around the league`;
  if (gow) {
    const [w, wl, l, ll] = gow.homeScore >= gow.awayScore ? [gow.home, gow.homeScore, gow.away, gow.awayScore] : [gow.away, gow.awayScore, gow.home, gow.homeScore];
    headline = choose(k + "h", c.id === "price"
      ? [`The ${name(w)} just made a STATEMENT`, `Nobody's talking about the ${name(w)}. They should be.`, `${wl}-${ll}. Let that sink in.`]
      : c.id === "castillo"
        ? [`What ${wl}-${ll} really tells us about the ${name(w)}`, `The ${name(w)} won the week, and the numbers agree`]
        : [`${name(w)} ${wl}, ${name(l)} ${ll}. That's football.`, `The ${name(w)} did it the hard way`]);
    const lede = c.id === "price"
      ? `Folks, I said it in the preseason and I'll say it again: the ${name(w)} are for REAL. ${gow.headline}`
      : c.id === "castillo"
        ? `Start with the scoreboard: ${name(w)} ${wl}, ${name(l)} ${ll}. ${gow.headline}`
        : `${gow.headline} ${choose(k + "l", ["Nobody said it would be pretty.", "Old-fashioned football, and I loved every snap.", "That one will leave a mark."])}`;
    p.push(lede);
  }
  if (top) {
    p.push(c.id === "castillo"
      ? `The best individual line of the week belonged to ${top.name}: ${top.line}. That's the kind of production that moves a team's whole season.`
      : c.id === "price"
        ? `And can we talk about ${top.name}? ${top.line}! Give that man a raise. Give him two.`
        : `${top.name} put up ${top.line}. The film will show it was even better than the numbers.`);
  }
  const story = r.storylines[0];
  if (story) p.push(c.id === "brennan" ? `Around the league: ${story.text}` : c.id === "price" ? `Here's what has me fired up: ${story.text}` : `One trend worth watching: ${story.text}`);
  const riser = [...r.power].sort((a, b) => (b.prev - b.rank) - (a.prev - a.rank))[0];
  if (riser && riser.prev > riser.rank) p.push(`The ${name(riser.team)} climb from ${riser.prev} to ${riser.rank} in my power rankings at ${riser.record}. ${riser.note}`);
  if (r.userTeam && r.teams[r.userTeam]) {
    const t = r.teams[r.userTeam]!;
    p.push(c.id === "price"
      ? `As for the ${t.name} at ${t.record}? ${choose(k + "u", ["I want to believe. Show me something.", "The ceiling is higher than people think.", "Buckle up, it's going to be a ride."])}`
      : c.id === "castillo"
        ? `The ${t.name} sit at ${t.record}. ${r.nextUp ? `Next: ${r.nextUp.label}, ${name(r.nextUp.away)} at ${name(r.nextUp.home)}.` : ""}`.trim()
        : `The ${t.name} are ${t.record}. ${choose(k + "u", ["Plenty of football left.", "We'll know more in a month.", "Same as always: block, tackle, win."])}`);
  }
  p.push(c.id === "brennan" ? "See you next Sunday." : c.id === "price" ? "That's my take. Come at me." : "Numbers don't lie, but they do whisper. Listen closely.");
  return { headline, paragraphs: p };
}

export function columnView(ctx: ViewContext, params: { week?: number } = {}): ColumnView | null {
  const weeks = recapWeeks(ctx.league);
  if (!weeks.length) return null;
  const week = params.week && weeks.includes(params.week) ? params.week : weeks[weeks.length - 1]!;
  const r = recapView(ctx, { week });
  const columnist = COLUMNISTS[(week + ctx.league.season) % COLUMNISTS.length]!;
  const t = templateColumn(r, columnist);
  return { season: r.season, week, weeks, key: `${ctx.league.seed}|${r.season}|${week}|${columnist.id}`, columnist, headline: t.headline, paragraphs: t.paragraphs, facts: columnFacts(r), userTeam: r.userTeam };
}
