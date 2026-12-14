// The New League / Team Select screen (specs/11-ui.md section 5.1 → specs/12-opening-rosters.md section 6).
import { DECISIONS, DIFFICULTY_MARGIN, NEW_LEAGUE_DIFFICULTY_RANKS, NEW_LEAGUE_SITUATION_RANKS, PATIENCE, PATIENCE_DIFFICULTY, STYLE_BLURBS, STYLE_DETAILS } from "../../config/config";
import { TEAMS } from "../../config/teams";
import { STYLE_NAMES, STYLES } from "../../core/coaching/styles";
import type { League } from "../../core/league/league";
import { ViewContext } from "./context";
import { money, title } from "./format";
import { shownOvr } from "../../core/ratings/ovr";
import { DEFENSE_SCHEMES, OFFENSE_SCHEMES } from "../../core/sim/types";
import { SCHEME_NAMES, fitsOf } from "../../core/staff/fit";
import { archetypeWithPos } from "./players";
import { IDENTITY_TEXT, schemeLines } from "./staff";

export interface TeamCardView {
  key: string;
  name: string;
  city: string;
  nickname: string;
  abbrev: string;
  colors: [string, string];
  ovr: number;
  offense: number;
  defense: number;
  best: string;
  qb: string;
  capSpace: string;
  lastRecord: string;
  situation: string;
  /** How hard it is to win with this roster now, from its OVR rank (playtest 2 item 2: "Challenge", not the Difficulty setting). */
  challenge: string;
  /** "18th of 32", for the explanations. */
  rankText: string;
  /** The schemes the team runs now (spec 14 section 7). */
  offenseScheme: string;
  defenseScheme: string;
}

export interface SchemeChoice { value: string; label: string; lines: string[] }

/** Plain-language help for every choice on the screen (playtest 2 items 1-2), built from the config values it describes. */
export interface NewLeagueHelp {
  intro: string;
  card: { label: string; text: string }[];
  situations: { tag: string; text: string }[];
  challenges: { tag: string; text: string }[];
  aggressiveness: Record<string, string>;
  aggressivenessIntro: string;
  difficulty: Record<string, string>;
  /** One line per difficulty for the New League picker ("AI wants 10% extra in trades · Owner 25% less patient"). */
  difficultyShort: Record<string, string>;
  difficultyIntro: string;
  firing: Record<"on" | "off", string>;
  startPoint: string;
  leagueName: string;
  coachName: string;
  styleIntro: string;
  seed: string;
}

export interface NewLeagueView {
  seed: string;
  divisions: { name: string; teams: TeamCardView[] }[];
  styles: { value: string; label: string; blurb: string; detail: string }[];
  help: NewLeagueHelp;
  /** Scheme and head coach identity pickers (spec 14 section 7). */
  offenseSchemes: SchemeChoice[];
  defenseSchemes: SchemeChoice[];
  identities: { value: string; label: string; text: string }[];
}

const schemeChoice = (s: (typeof OFFENSE_SCHEMES)[number] | (typeof DEFENSE_SCHEMES)[number]): SchemeChoice => ({
  value: s, label: SCHEME_NAMES[s], lines: [...schemeLines(s), `Wants: ${fitsOf(s).map(archetypeWithPos).join(", ")}`],
});

const bandOf = <T extends { maxRank: number; tag: string }>(bands: readonly T[], rank: number) => bands.find((b) => rank <= b.maxRank)!.tag;

export function newLeagueView(league: League): NewLeagueView {
  const ctx = new ViewContext(league);
  const ovrs = league.teams.map((t) => ({ id: t.id, ...ctx.teamOvr(t.id) })).sort((a, b) => b.team - a.team);
  const rank = new Map(ovrs.map((o, i) => [o.id, i + 1]));
  const card = (id: string): TeamCardView => {
    const info = TEAMS.find((t) => t.id === id)!;
    const o = ovrs.find((x) => x.id === id)!;
    const roster = ctx.roster(id);
    // "Best" skips kickers and punters: a 90 punter is not who a new GM wants to read about (bug hunt 2).
    const best = [...roster].filter((p) => p.position !== "K" && p.position !== "P").sort((a, b) => b.ovr - a.ovr)[0];
    const qbId = ctx.team(id).depthChart.QB?.[0];
    const qb = qbId ? ctx.player(qbId) : undefined;
    const r = rank.get(id)!;
    return {
      key: id,
      name: `${info.city} ${info.nickname}`,
      city: info.city,
      nickname: info.nickname,
      abbrev: info.abbrev,
      colors: [...info.colors] as [string, string],
      ovr: shownOvr(o.team),
      offense: o.offense,
      defense: o.defense,
      // Names only: this league doesn't exist yet, so there's no Player Card to link to.
      best: best ? `${best.position} ${best.firstName} ${best.lastName} · ${shownOvr(best.ovr)}` : "—",
      qb: qb ? `${qb.firstName} ${qb.lastName} · ${shownOvr(qb.ovr)}` : "—",
      capSpace: money(ctx.capRoom(id)),
      lastRecord: "—",
      situation: bandOf(NEW_LEAGUE_SITUATION_RANKS, r),
      challenge: bandOf(NEW_LEAGUE_DIFFICULTY_RANKS, r),
      rankText: `${ordinal(r)} of ${ovrs.length}`,
      offenseScheme: ctx.team(id).offenseScheme,
      defenseScheme: ctx.team(id).defenseScheme,
    };
  };
  const divisions: NewLeagueView["divisions"] = [];
  for (const conf of ["AFC", "NFC"] as const) {
    for (const div of ["EAST", "NORTH", "SOUTH", "WEST"] as const) {
      divisions.push({ name: `${conf} ${title(div)}`, teams: TEAMS.filter((t) => t.conference === conf && t.division === div).map((t) => card(t.id)) });
    }
  }
  return {
    seed: league.seed,
    divisions,
    styles: STYLES.map((s) => ({ value: s, label: STYLE_NAMES[s], blurb: STYLE_BLURBS[s] ?? "", detail: STYLE_DETAILS[s] ?? "" })),
    help: newLeagueHelp(league.teams.length),
    offenseSchemes: OFFENSE_SCHEMES.map(schemeChoice),
    defenseSchemes: DEFENSE_SCHEMES.map(schemeChoice),
    identities: (["CEO", "OFFENSE", "DEFENSE"] as const).map((k) => ({ value: k, label: IDENTITY_TEXT[k].name, text: IDENTITY_TEXT[k].text })),
  };
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}

const pct = (x: number) => Math.round(Math.abs(x) * 100);

/** Rank bands as text: "the 6 best rosters", "rosters ranked 7th to 14th", "the 10 weakest". */
function bandTexts(bands: readonly { maxRank: number; tag: string }[], teams: number): { tag: string; range: string }[] {
  return bands.map((b, i) => {
    const from = i === 0 ? 1 : bands[i - 1]!.maxRank + 1;
    const to = Math.min(b.maxRank, teams);
    const range = from === 1 ? `the ${to} best rosters` : to === teams ? `the ${to - from + 1} weakest rosters` : `rosters ranked ${ordinal(from)} to ${ordinal(to)}`;
    return { tag: b.tag, range };
  });
}

/** Playtest 2 items 1-2: what every choice on the New League screen means. */
export function newLeagueHelp(teams: number): NewLeagueHelp {
  const agg = DECISIONS.aggressiveMult;
  const tradeLine = (d: keyof typeof DIFFICULTY_MARGIN) => {
    const m = DIFFICULTY_MARGIN[d];
    return m === 1 ? "AI teams take a trade with you when it's even in their eyes" : m < 1 ? `AI teams take a trade with you even when they get ${pct(1 - m)}% less value than they give` : `AI teams want ${pct(m - 1)}% more value than they give before they take a trade with you`;
  };
  const patienceLine = (d: keyof typeof PATIENCE_DIFFICULTY) => {
    const m = PATIENCE_DIFFICULTY[d];
    return m === 1 ? "missed owner goals cost the normal amount of patience" : m < 1 ? `missed owner goals cost ${pct(1 - m)}% less patience` : `missed owner goals cost ${pct(m - 1)}% more patience`;
  };
  const difficulty = Object.fromEntries((Object.keys(DIFFICULTY_MARGIN) as (keyof typeof DIFFICULTY_MARGIN)[]).map((d) => [d, `${tradeLine(d)}, and ${patienceLine(d)}.`]));
  const difficultyShort = Object.fromEntries(
    (Object.keys(DIFFICULTY_MARGIN) as (keyof typeof DIFFICULTY_MARGIN)[]).map((d) => {
      const m = DIFFICULTY_MARGIN[d];
      const p = PATIENCE_DIFFICULTY[d];
      const trade = m === 1 ? "Fair trades" : m < 1 ? `AI takes trades ${pct(1 - m)}% in your favour` : `AI wants ${pct(m - 1)}% extra in trades`;
      const owner = p === 1 ? "normal owner patience" : p < 1 ? `owner ${pct(1 - p)}% more patient` : `owner ${pct(p - 1)}% less patient`;
      return [d, `${trade} · ${owner}`];
    }),
  );
  const challengeText: Record<string, string> = {
    Easy: "Talent to win now. Expect to make the playoffs.",
    Medium: "A mix of strengths and holes. Smart moves get you into the playoffs.",
    Hard: "Thin roster. Expect a rebuild through the draft and free agency.",
  };
  const situationText: Record<string, string> = {
    Contender: "Built to win the Super Bowl this year.",
    "Playoff hopeful": "Good enough to chase a playoff spot.",
    Middle: "An average roster that could go either way.",
    Rebuilding: "Among the weakest rosters: start building for later.",
  };
  return {
    intro: "Pick the team you'll run as general manager and head coach. Every card shows where that roster stands today; the panels below set up your coach and the league's rules. Hover or read the notes under each choice to see exactly what it changes.",
    card: [
      { label: "Big number (OVR)", text: "Team overall: how good the starting lineup is today, 0-99." },
      { label: "OFF · DEF", text: "The offense's and the defense's overall ratings." },
      { label: "Situation tag", text: "Where the roster ranks among all 32 teams by OVR (see below)." },
      { label: "Challenge tag", text: "How hard it will be to win with this roster. It doesn't change any rules: the Difficulty setting does that." },
      { label: "Best", text: "The team's highest-rated player." },
      { label: "QB", text: "The starting quarterback." },
      { label: "Cap space", text: "Money left under this season's salary cap to sign players." },
    ],
    situations: bandTexts(NEW_LEAGUE_SITUATION_RANKS, teams).map((b) => ({ tag: b.tag, text: `${b.range[0]!.toUpperCase()}${b.range.slice(1)}. ${situationText[b.tag] ?? ""}`.trim() })),
    challenges: bandTexts(NEW_LEAGUE_DIFFICULTY_RANKS, teams).map((b) => ({ tag: b.tag, text: `${b.range[0]!.toUpperCase()}${b.range.slice(1)}. ${challengeText[b.tag] ?? ""}`.trim() })),
    aggressivenessIntro: "How your coach calls 4th downs and 2-point tries in games you sim or watch. It doesn't change your players or your game plan.",
    aggressiveness: {
      CONSERVATIVE: `Goes for it on 4th down and tries 2-point conversions ${pct(1 - agg.CONSERVATIVE)}% less often than a normal coach. More punts and field goals.`,
      NORMAL: "Makes the usual NFL calls: goes for it on short 4th downs near midfield and beyond, kicks otherwise.",
      AGGRESSIVE: `Goes for it on 4th down and tries 2-point conversions ${pct(agg.AGGRESSIVE - 1)}% more often than a normal coach. More points when it works, short fields for the other team when it doesn't.`,
    },
    difficultyIntro: "How tough the AI general managers and your owner are. It applies to you only; AI teams play by the same rules at every difficulty.",
    difficulty,
    difficultyShort,
    firing: {
      on: `Each season the owner sets a goal. Missing it costs patience; if patience falls below ${PATIENCE.FIRE_BELOW} out of 100 after your first ${PATIENCE.GRACE} seasons, you're fired and can take another job.`,
      off: "You can never be fired. The owner still sets goals and you can still see his patience.",
    },
    startPoint: "You start in 2026 training camp with a 90-man roster: play the preseason, cut down to 53, then Week 1. Re-signings, free agency and the draft come after the season.",
    leagueName: "Only a label for your saved league.",
    coachName: "Your head coach. Leave it blank for a random name.",
    styleIntro: "Your coach's specialty. Each style has its own upgrade tree that you unlock with coach points as you win and level up.",
    seed: "The seed decides every random roll that builds the league: the same seed gives the same players and teams. Change it for a different league, or leave it.",
  };
}
