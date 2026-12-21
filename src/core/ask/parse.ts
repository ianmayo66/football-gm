// Ask your front office (specs/11-ui.md section 5.27; Ian, 2026-12-21): a question in plain English turned
// into a search of the league. No language model: a fixed vocabulary of football words, so it answers
// instantly, offline, the same way every time, and can say exactly how it read the question.
import type { ClassGroup } from "../draft/types";
import type { Position } from "../model/positions";
import type { DevTier } from "../model/types";
import type { RatingKey } from "../model/ratings";
import type { PlayerStatKey } from "../sim/types";

export type AskSort =
  | { by: "ovr" | "age" | "cap" | "value" | "years" }
  | { by: "rating"; rating: RatingKey }
  | { by: "stat"; stats: PlayerStatKey[]; label: string };
export type TeamSort = "cap" | "picks" | "wins" | "ovr";

export interface AskQuery {
  subject: "players" | "teams";
  positions: Position[] | null;
  /** Shown OVR and age, inclusive. */
  ovr: [number, number];
  age: [number, number];
  /** This season's cap hit, whole dollars, inclusive. */
  cap: [number, number];
  expiring: boolean;
  rookieDeal: boolean;
  rookies: boolean;
  /** "players" = on a team (default), "free" = free agents, "any" = both. */
  pool: "players" | "free" | "any";
  teams: string[] | null;
  notTeams: string[];
  injured: boolean | null;
  dev: DevTier[] | null;
  trend: "DECLINING" | "RISING" | null;
  sort: AskSort;
  /** Highest first unless asc. */
  asc: boolean;
  limit: number;
  /** Stats from this season, last season or the whole career. */
  span: "season" | "last" | "career";
  /** Teams questions. */
  need: ClassGroup | null;
  teamSort: TeamSort | null;
  teamAsc: boolean;
  /** How the question was read, one plain phrase per thing understood, in order. */
  read: string[];
}

export interface AskTeam { id: string; city: string; nickname: string; abbrev: string }

const POS_WORDS: [RegExp, Position[], string][] = [
  [/\b(left tackles?|lts?)\b/, ["LT"], "left tackles"],
  [/\b(right tackles?|rts?)\b/, ["RT"], "right tackles"],
  [/\b(defensive tackles?|dts?|interior (?:d|defensive) ?line(?:men|man)?|nose tackles?)\b/, ["DT"], "defensive tackles"],
  [/\b(defensive line(?:men|man)?|d-?line|dl)\b/, ["LE", "RE", "DT"], "defensive linemen"],
  [/\b(offensive line(?:men|man)?|o-?line(?:men|man)?|ol|linemen|lineman|blockers?)\b/, ["LT", "LG", "C", "RG", "RT"], "offensive linemen"],
  [/\b(edge(?: rushers?)?|pass rushers?|defensive ends?|des|edges)\b/, ["LE", "RE"], "edge rushers"],
  [/\b(quarterbacks?|qbs?|signal callers?|passers?)\b/, ["QB"], "quarterbacks"],
  [/\b(running backs?|rbs?|halfbacks?|hbs?|tailbacks?)\b/, ["HB"], "running backs"],
  [/\b(fullbacks?|fbs?)\b/, ["FB"], "fullbacks"],
  [/\b(wide receivers?|wrs?|wideouts?|receivers?)\b/, ["WR"], "wide receivers"],
  [/\b(tight ends?|tes?)\b/, ["TE"], "tight ends"],
  [/\b(guards?|lgs?|rgs?)\b/, ["LG", "RG"], "guards"],
  [/\b(centers?|centres?)\b/, ["C"], "centers"],
  [/\b(offensive tackles?|tackles|ots?)\b/, ["LT", "RT"], "tackles"],
  [/\b(middle linebackers?|mike linebackers?|mlbs?)\b/, ["MIKE"], "middle linebackers"],
  [/\b(outside linebackers?|olbs?)\b/, ["WILL", "SAM"], "outside linebackers"],
  [/\b(linebackers?|lbs?|backers?)\b/, ["MIKE", "WILL", "SAM"], "linebackers"],
  [/\b(cornerbacks?|corners?|cbs?)\b/, ["CB"], "cornerbacks"],
  [/\b(safet(?:y|ies)|free safet(?:y|ies)|strong safet(?:y|ies)|fs|ss)\b/, ["FS", "SS"], "safeties"],
  [/\b(secondary|defensive backs?|dbs?)\b/, ["CB", "FS", "SS"], "defensive backs"],
  [/\b(kickers?|placekickers?)\b/, ["K"], "kickers"],
  [/\b(punters?)\b/, ["P"], "punters"],
];

/** Group for a teams question ("which team needs a QB"). */
const GROUP_OF_WORDS: Partial<Record<string, ClassGroup>> = {
  quarterbacks: "QB", "running backs": "HB", fullbacks: "FB", "wide receivers": "WR", "tight ends": "TE", "offensive linemen": "OL", "left tackles": "OL",
  "right tackles": "OL", tackles: "OL", guards: "OL", centers: "OL", "edge rushers": "EDGE", "defensive tackles": "DT", "defensive linemen": "DT",
  linebackers: "LB", "middle linebackers": "LB", "outside linebackers": "LB", cornerbacks: "CB", safeties: "S", "defensive backs": "CB", kickers: "K", punters: "P",
};

const STAT_WORDS: [RegExp, PlayerStatKey[], string][] = [
  [/\bpassing (?:yards|yds)\b/, ["passYds"], "passing yards"],
  [/\b(?:passing (?:touchdowns|tds)|touchdown passes|td passes)\b/, ["passTD"], "passing touchdowns"],
  [/\brushing (?:yards|yds)\b/, ["rushYds"], "rushing yards"],
  [/\brushing (?:touchdowns|tds)\b/, ["rushTD"], "rushing touchdowns"],
  [/\breceiving (?:yards|yds)\b/, ["recYds"], "receiving yards"],
  [/\breceiving (?:touchdowns|tds)\b/, ["recTD"], "receiving touchdowns"],
  [/\b(?:receptions|catches)\b/, ["rec"], "catches"],
  [/\b(?:touchdowns|tds)\b/, ["passTD", "rushTD", "recTD", "defTD", "krTD", "prTD"], "touchdowns"],
  [/\bsacks\b/, ["sacks"], "sacks"],
  [/\b(?:interceptions thrown|picks thrown)\b/, ["passInt"], "interceptions thrown"],
  [/\b(?:interceptions|ints)\b/, ["ints"], "interceptions"],
  [/\b(?:tackles for loss|tfls?)\b/, ["tfl"], "tackles for loss"],
  [/\btackles\b/, ["tackles"], "tackles"],
  [/\b(?:pressures|qb hits)\b/, ["pressures"], "pressures"],
  [/\b(?:passes defended|pass deflections|pass breakups|pbus?)\b/, ["passDefended"], "passes defended"],
  [/\bforced fumbles\b/, ["forcedFumbles"], "forced fumbles"],
  [/\bfumbles\b/, ["fumbles"], "fumbles"],
  [/\bpancakes\b/, ["pancakes"], "pancakes"],
  [/\bsacks allowed\b/, ["sacksAllowed"], "sacks allowed"],
  [/\b(?:drops|dropped passes)\b/, ["drops"], "drops"],
  [/\b(?:scrimmage yards|total yards)\b/, ["rushYds", "recYds"], "scrimmage yards"],
  [/\byards\b/, ["passYds", "rushYds", "recYds"], "yards"],
];

const RATING_WORDS: [RegExp, RatingKey, string][] = [
  [/\b(fastest|quickest|speed(?:iest)?|speedsters?|burners?)\b/, "SPD", "speed"],
  [/\b(strongest arm|best arm|biggest arm|cannon)\b/, "THP", "throw power"],
  [/\b(most accurate|best accuracy)\b/, "DAC", "deep accuracy"],
  [/\b(strongest|most powerful)\b/, "STR", "strength"],
  [/\b(best hands|surest hands)\b/, "CTH", "catching"],
  [/\b(best route runners?|best routes)\b/, "MRR", "route running"],
  [/\b(best cover(?:age)?|best in coverage|shutdown)\b/, "MCV", "man coverage"],
  [/\b(hardest hitters?|biggest hitters?)\b/, "HTP", "hit power"],
  [/\b(best pass blockers?|pass protectors?)\b/, "PBK", "pass blocking"],
  [/\b(best run blockers?|road graders?)\b/, "RBK", "run blocking"],
  [/\b(most elusive|shiftiest|juke)\b/, "JKM", "juke move"],
  [/\b(biggest leg|strongest leg|longest leg)\b/, "KPW", "kick power"],
  [/\b(smartest|most aware|highest awareness)\b/, "AWR", "awareness"],
  [/\b(most durable|toughest|iron ?man)\b/, "TGH", "toughness"],
];

const MONEY_WORDS = /\b(making|makes|earning|earns|paid|pay|salary|salaries|cap hit|costs?|costing|contracts?|deals?|money|\$)\b|\$/;

function money(n: number, unit: string | undefined): number {
  if (unit === "m" || unit === "mil" || unit === "million" || unit === "mm") return Math.round(n * 1_000_000);
  if (unit === "k" || unit === "thousand") return Math.round(n * 1000);
  return n < 1000 ? Math.round(n * 1_000_000) : Math.round(n);
}

function dollars(n: number): string {
  return n >= 1_000_000 ? `$${+(n / 1_000_000).toFixed(1)}M` : `$${Math.round(n / 1000)}K`;
}

/** Turns a question into a league search (section 5.27). */
export function parseQuestion(text: string, teams: readonly AskTeam[], userTeamId: string | null): AskQuery {
  let s = ` ${text.toLowerCase().replace(/[’']/g, "'").replace(/[?!.;:]/g, " ").replace(/\s+/g, " ")} `;
  const q: AskQuery = {
    subject: "players", positions: null, ovr: [0, 99], age: [0, 99], cap: [0, Number.MAX_SAFE_INTEGER], expiring: false, rookieDeal: false, rookies: false,
    pool: "players", teams: null, notTeams: [], injured: null, dev: null, trend: null, sort: { by: "ovr" }, asc: false, limit: 25, span: "season",
    need: null, teamSort: null, teamAsc: false, read: [],
  };
  const read = (phrase: string) => q.read.push(phrase);
  const cut = (re: RegExp) => { const m = re.exec(s); if (m) s = s.replace(m[0], " "); return m; };

  // Is it about teams? "which teams need a QB", "teams with the most cap space", "who needs an edge rusher".
  if (/\b(which|what) (teams?|franchises?|clubs?)\b|\bteams? (that|with|who|needing|in need)\b|\bwho needs?\b|^ *teams?\b|\bteam needs\b/.test(s)) q.subject = "teams";

  // Limit: "top 10", "best 5", "10 best".
  const lim = cut(/\b(?:top|best|first) (\d{1,2})\b|\b(\d{1,2}) (?:best|top)\b/);
  if (lim) { q.limit = Math.min(50, Math.max(1, Number(lim[1] ?? lim[2]))); read(`top ${q.limit}`); }

  // Contract year before the stat span, so "last year of his deal" isn't read as last season.
  if (cut(/\b(expiring|final year|contract year|last year of (?:his|their|the) (?:deal|contract)|walk year|deals? (?:ending|that end|up)|up for (?:a )?new (?:deal|contract)|hitting free agency|free agents? (?:next|after the season|to be)|pending free agents?)\b/)) { q.expiring = true; read("in the last year of their deal"); }
  // Stat span.
  if (cut(/\b(career|all[- ]time|ever)\b/)) { q.span = "career"; read("career totals"); }
  else if (cut(/\b(last|previous) (season|year)\b/)) { q.span = "last"; read("last season"); }
  else cut(/\b(this|current) (season|year)\b/);

  // Money: "making less than $10M", "under 5 million", "cap hit over $20M", "between $2M and $8M".
  const between = /\bbetween \$?(\d[\d,.]*) ?(m|mil|million|mm|k|thousand)? and \$?(\d[\d,.]*) ?(m|mil|million|mm|k|thousand)?\b/.exec(s);
  if (between && (MONEY_WORDS.test(s) || between[2] || between[4])) {
    q.cap = [money(parseFloat(between[1]!.replace(/,/g, "")), between[2] ?? between[4]), money(parseFloat(between[3]!.replace(/,/g, "")), between[4])];
    s = s.replace(between[0], " ");
    read(`cap hit ${dollars(q.cap[0])} to ${dollars(q.cap[1])}`);
  }
  const cmp = /\b(under|less than|below|at most|no more than|cheaper than|over|more than|above|at least|greater than|north of|south of)\s+(\$)?(\d[\d,.]*)\s*(m|mil|million|mm|k|thousand)?\b\+?/g;
  let m: RegExpExecArray | null;
  const found: { all: string; max: boolean; n: number; unit?: string; dollar: boolean; at: number }[] = [];
  while ((m = cmp.exec(s))) found.push({ all: m[0], max: /under|less|below|at most|no more|cheaper|south/.test(m[1]!), n: parseFloat(m[3]!.replace(/,/g, "")), unit: m[4], dollar: !!m[2], at: m.index });
  for (const f of found) {
    const before = s.slice(Math.max(0, f.at - 28), f.at);
    const after = s.slice(f.at + f.all.length, f.at + f.all.length + 14);
    const isMoney = f.dollar || !!f.unit || MONEY_WORDS.test(before) || f.n >= 100;
    const isAge = !isMoney && (/\b(age|aged|years? old|yo|younger|older)\b/.test(before + after) || (f.n <= 45 && !/\b(ovr|overall|rated|rating)\b/.test(before + after)));
    if (isMoney) {
      const v = money(f.n, f.unit);
      if (f.max) q.cap[1] = v; else q.cap[0] = v;
      read(`cap hit ${f.max ? "under" : "over"} ${dollars(v)}`);
    } else if (isAge) {
      if (f.max) q.age[1] = Math.round(f.n) - 1; else q.age[0] = Math.round(f.n) + 1;
      read(`age ${f.max ? "under" : "over"} ${Math.round(f.n)}`);
    } else {
      if (f.max) q.ovr[1] = Math.round(f.n) - 1; else q.ovr[0] = Math.round(f.n) + 1;
      read(`OVR ${f.max ? "under" : "over"} ${Math.round(f.n)}`);
    }
    s = s.replace(f.all, " ");
  }
  // "80+ OVR", "OVR 85+", "rated 80 or better", "80 overall or higher".
  const ovrPlus = cut(/\b(\d{2})\+? ?(?:ovr|overall)(?: or (?:better|higher|more|above))?\b|\b(?:ovr|overall|rated) (\d{2})\+?(?: or (?:better|higher|more|above))?\b|\b(\d{2})\+/);
  if (ovrPlus) { q.ovr[0] = Number(ovrPlus[1] ?? ovrPlus[2] ?? ovrPlus[3]); read(`OVR ${q.ovr[0]}+`); }
  const ageOr = cut(/\b(\d{2}) (?:years? old )?or (younger|under|less|older|over|more)\b/);
  if (ageOr) {
    const n = Number(ageOr[1]);
    if (/younger|under|less/.test(ageOr[2]!)) q.age[1] = n; else q.age[0] = n;
    read(`age ${n} or ${/younger|under|less/.test(ageOr[2]!) ? "younger" : "older"}`);
  }
  const ageRange = cut(/\b(?:aged?|ages) (\d{2}) ?(?:-|to|through) ?(\d{2})\b/);
  if (ageRange) { q.age = [Number(ageRange[1]), Number(ageRange[2])]; read(`age ${q.age[0]}-${q.age[1]}`); }
  const twenties = cut(/\b(?:in (?:his|their) )?(20s|twenties|30s|thirties)\b/);
  if (twenties) { q.age = /20|twent/.test(twenties[1]!) ? [20, 29] : [30, 39]; read(`in their ${/20|twent/.test(twenties[1]!) ? "20s" : "30s"}`); }

  // Sort words. Stats first ("most sacks"), then ratings ("fastest"), then plain orderings.
  const mostStat = /\b(most|leading|leaders? in|led the league in|top|highest|best|fewest|least)\b/.exec(s);
  let statHit = false;
  for (const [re, stats, label] of STAT_WORDS) {
    const sm = re.exec(s);
    if (!sm) continue;
    // "tackles" alone is a position unless it reads as a stat ("most tackles", "tackles leaders").
    if (label === "tackles" && !mostStat && !/\btackles? leaders?\b/.test(s)) continue;
    q.sort = { by: "stat", stats, label };
    q.asc = !!mostStat && /fewest|least/.test(mostStat[1]!);
    s = s.replace(sm[0], " ");
    statHit = true;
    read(`${q.asc ? "fewest" : "most"} ${label}${q.span === "career" ? "" : q.span === "last" ? "" : " this season"}`);
    break;
  }
  if (!statHit) {
    for (const [re, rating, label] of RATING_WORDS) {
      const rm = cut(re);
      if (!rm) continue;
      q.sort = { by: "rating", rating };
      read(`sorted by ${label}`);
      break;
    }
  }
  if (q.sort.by === "ovr") {
    if (cut(/\b(cheapest|least expensive|lowest paid|cheap(?:est)? deals?)\b/)) { q.sort = { by: "cap" }; q.asc = true; read("cheapest first"); }
    else if (cut(/\b(most expensive|highest paid|best paid|richest|biggest contracts?|overpaid)\b/)) { q.sort = { by: "cap" }; read("highest paid first"); }
    else if (cut(/\b(youngest)\b/)) { q.sort = { by: "age" }; q.asc = true; read("youngest first"); }
    else if (cut(/\b(oldest)\b/)) { q.sort = { by: "age" }; read("oldest first"); }
    else if (cut(/\b(bargains?|best value|underpaid|value contracts?|steals?)\b/)) { q.sort = { by: "value" }; read("best value for the money"); }
    else if (cut(/\b(worst|lowest rated)\b/)) { q.asc = true; read("lowest OVR first"); }
  }
  if (cut(/\bcheap\b/) && q.cap[1] === Number.MAX_SAFE_INTEGER) { q.cap[1] = 5_000_000; read("cap hit under $5M"); }

  // Contracts.
  if (cut(/\b(on )?(rookie deals?|rookie contracts?|rookie scale)\b/)) { q.rookieDeal = true; read("on rookie deals"); }
  if (cut(/\b(rookies?|first[- ]year(?: players?)?)\b/)) { q.rookies = true; read("rookies"); }
  if (cut(/\b(free agents?|unsigned|out of work|on the street)\b/)) { q.pool = "free"; read("free agents"); }

  // Teams named, mine, or everyone else's.
  if (cut(/\b(not on my team|other teams?|elsewhere|around the league|trade targets?|trade for|to trade for|i (?:could|can) (?:get|trade for|acquire))\b/)) {
    if (userTeamId) q.notTeams.push(userTeamId);
    read("on other teams");
  }
  if (userTeamId && cut(/\b(on my team|my team'?s?|my roster|mine|we have|on our team|our team|our|my)\b/)) { q.teams = [userTeamId]; read("your team"); }
  for (const t of [...teams].sort((a, b) => b.city.length - a.city.length || (a.id < b.id ? -1 : 1))) {
    const names = [`${t.city} ${t.nickname}`, t.nickname, t.city].map((n) => n.toLowerCase().replace(/[^a-z0-9 ]/g, ""));
    let hit = false;
    for (const n of names) {
      const re = new RegExp(`\\b${n}(?:'s)?\\b`);
      if (re.test(s)) { s = s.replace(re, " "); hit = true; break; }
    }
    // Abbreviations only when typed in capitals ("CHI", "KC"), so "no" and "la" stay words.
    if (!hit && new RegExp(`\\b${t.abbrev}\\b`).test(text)) { s = s.replace(new RegExp(`\\b${t.abbrev.toLowerCase()}\\b`), " "); hit = true; }
    if (hit) {
      if (!(q.teams ??= []).includes(t.id)) q.teams.push(t.id);
      read(`${t.city} ${t.nickname}`);
    }
  }

  // Health, development, direction.
  if (cut(/\b(injured|hurt|on ir|banged up|out injured)\b/)) { q.injured = true; read("injured"); }
  else if (cut(/\b(healthy|not injured|fit)\b/)) { q.injured = false; read("healthy"); }
  const dev: DevTier[] = [];
  if (cut(/\b(diamonds?|x[- ]factors?|superstar dev|elite dev)\b/)) dev.push("DIAMOND");
  if (cut(/\b(gold(?: dev)?|star dev)\b/)) dev.push("GOLD");
  if (cut(/\b(silver(?: dev)?)\b/)) dev.push("SILVER");
  if (cut(/\b(bronze(?: dev)?|normal dev)\b/)) dev.push("BRONZE");
  if (cut(/\b(high dev|fast developers?|high upside|high ceiling|upside|potential)\b/)) dev.push("GOLD", "DIAMOND");
  if (dev.length) { q.dev = [...new Set(dev)]; read(`${q.dev.map((d) => d.charAt(0) + d.slice(1).toLowerCase()).join(" or ")} dev`); }
  if (cut(/\b(declining|decline|getting worse|falling off|regressing|aging|over the hill|past (?:his|their) prime)\b/)) { q.trend = "DECLINING"; read("past their position's peak age"); }
  else if (cut(/\b(improving|rising|breakouts?|breaking out|getting better|on the rise|ascending)\b/)) { q.trend = "RISING"; read("up in OVR since the season started"); }
  if (cut(/\b(young|youngsters?|kids?)\b/) && q.age[1] === 99) { q.age[1] = 25; read("age 25 or younger"); }
  if (cut(/\b(veterans?|vets?|old|older)\b/) && q.age[0] === 0) { q.age[0] = 30; read("age 30 or older"); }

  // Positions (after stats, so "most tackles" isn't read as tackles the position).
  const pos: Position[] = [];
  const posLabels: string[] = [];
  for (const [re, ps, label] of POS_WORDS) {
    const pm = re.exec(s);
    if (!pm) continue;
    s = s.replace(pm[0], " ");
    pos.push(...ps);
    posLabels.push(label);
  }
  if (pos.length) {
    q.positions = [...new Set(pos)];
    if (q.subject === "players") read(posLabels.join(" and "));
  }

  // Teams questions.
  if (q.subject === "teams") {
    if (posLabels.length && /\b(needs?|need(?:ing)?|in need of|hole at|weak at|lacking|looking for|could use|want)\b/.test(` ${text.toLowerCase()} `)) {
      q.need = GROUP_OF_WORDS[posLabels[0]!] ?? null;
      if (q.need) read(`need at ${posLabels[0]}`);
    }
    if (/\b(cap space|cap room|room under the cap|money to spend|most money|spend)\b/.test(text.toLowerCase())) { q.teamSort = "cap"; read("most cap space"); }
    else if (/\b(picks?|draft capital|ammo)\b/.test(text.toLowerCase())) { q.teamSort = "picks"; read("most picks in the next draft"); }
    else if (/\bworst record\b/.test(text.toLowerCase())) { q.teamSort = "wins"; q.teamAsc = true; read("worst record"); }
    else if (/\b(best record|most wins|winning)\b/.test(text.toLowerCase())) { q.teamSort = "wins"; read("best record"); }
    else if (/\b(best|strongest|most talented|best roster|highest rated)\b/.test(text.toLowerCase())) { q.teamSort = "ovr"; read("best roster"); }
  }
  if (!q.read.length && q.subject === "players") read("best players in the league");
  return q;
}
