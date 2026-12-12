// Awards (specs/11-ui.md section 5.19; mockup Awards.dc.html "Award Races"). In season: the top 5 in
// each race with a key stat line, the move since last week (▲ / ▼) and the odds. After the recap:
// the winners, All-Pro 1st and 2nd team and the Pro Bowl. A season dropdown reaches past years.
import { AWARD_RACE_ODDS, SEASON_WEEKS } from "../../config/config";
import { allPro, expectedWins, proBowl, type AwardGroup, type SeasonAwards } from "../../core/coaching/awards";
import { awardCandidates, awardRaces, coachRace, RACE_AWARDS, type RaceAward } from "../../core/league/coachSteps";
import { fgAttempts, fgMade } from "../../core/progression/production";
import { statGroupOf } from "../../core/progression/types";
import type { Player } from "../../core/model/types";
import type { PlayerStatLine } from "../../core/sim/types";
import type { ViewContext } from "./context";
import { STYLE_NAMES, title , plural } from "./format";
import { coachLink, playerLink, seasonLink, teamLabel, teamLink, type Link } from "./links";
import { sumLines } from "./statCols";

export type AwardsTab = "races" | "honors";

const RACE_INFO: Record<RaceAward | "COY", { title: string; basis: string }> = {
  MVP: { title: "Most Valuable Player", basis: "Production, position value and team record" },
  OPOY: { title: "Offensive Player of the Year", basis: "Non-QB production first" },
  DPOY: { title: "Defensive Player of the Year", basis: "Sacks, takeaways, pressures and coverage" },
  OROY: { title: "Offensive Rookie of the Year", basis: "Rookies only" },
  DROY: { title: "Defensive Rookie of the Year", basis: "Rookies only" },
  COMEBACK: { title: "Comeback Player of the Year", basis: "Back from injury or a down year" },
  COY: { title: "Coach of the Year", basis: "Wins vs preseason expectations" },
};

const GROUP_LABEL: Record<AwardGroup, string> = {
  QB: "Quarterback", HB: "Halfback", FB: "Fullback", WR: "Wide receiver", TE: "Tight end", OT: "Tackle", G: "Guard", C: "Center",
  EDGE: "Edge rusher", DT: "Defensive tackle", LB: "Linebacker", CB: "Cornerback", S: "Safety", K: "Kicker", P: "Punter",
};

export interface RaceRow {
  key: string;
  rank: number;
  name: Link;
  /** "CHI · QB", or for coaches "TB · Tactician". */
  sub: string;
  line: string;
  /** Places gained since last week (negative: lost); null when he wasn't in last week's list. */
  move: number | null;
  odds: string;
  mine: boolean;
}

export interface RaceCard {
  key: string;
  title: string;
  basis: string;
  rows: RaceRow[];
  /** Why a race has no one yet. */
  empty: string | null;
}

export interface WinnerCard {
  key: string;
  title: string;
  winner: Link | null;
  team: Link | null;
  sub: string;
  line: string;
  mine: boolean;
}

export interface HonorGroup {
  key: string;
  label: string;
  first: { key: string; player: Link; team: Link | null; mine: boolean }[];
  second: { key: string; player: Link; team: Link | null; mine: boolean }[];
}

export interface AwardsView {
  season: Link;
  seasons: { value: number; label: string }[];
  tab: AwardsTab;
  /** "Updated after Week 12", "Final", or why there is nothing yet. */
  status: string;
  /** True while this season's awards are still races (no winners named yet). */
  live: boolean;
  races: RaceCard[];
  winners: WinnerCard[];
  champion: Link | null;
  /** All-Pro (1st and 2nd team), and the Pro Bowl per conference; "projected" in season. */
  allPro: HonorGroup[];
  proBowl: { key: string; label: string; groups: HonorGroup[] }[];
  honorsNote: string;
}

const num = (x: number | undefined) => Math.round(x ?? 0).toLocaleString("en-US");
const half = (x: number | undefined) => (x ?? 0).toFixed(1).replace(/\.0$/, "");

/** A two- or three-stat line for a player's season, the way the mockup reads ("3,412 yds · 26 TD · 8-3"). */
export function awardLine(p: Player, s: PlayerStatLine, record?: string): string {
  const parts: string[] = [];
  switch (statGroupOf(p.position)) {
    case "QB": parts.push(`${num(s.passYds)} yds`, `${num(s.passTD)} TD`); if (record) parts.push(record); break;
    case "HB": case "FB": parts.push(`${num(s.rushYds)} rush yds`, `${num((s.rushTD ?? 0) + (s.recTD ?? 0))} TD`); break;
    case "WR": case "TE": parts.push(`${num(s.rec)} rec`, `${num(s.recYds)} yds`, `${num(s.recTD)} TD`); break;
    case "OL": parts.push(`${num(s.sacksAllowed)} sack${s.sacksAllowed === 1 ? "" : "s"} allowed`, `${num(s.pbSnaps)} pass-block snaps`); break;
    case "EDGE": case "DT": parts.push(plural(half(s.sacks), "sack"), plural(num(s.pressures), "pressure")); if (s.forcedFumbles) parts.push(`${s.forcedFumbles} FF`); break;
    case "LB": parts.push(`${num(s.tackles)} tkl`, plural(half(s.sacks), "sack")); if (s.ints) parts.push(`${s.ints} INT`); break;
    case "CB": case "S": parts.push(`${num(s.ints)} INT`, `${num(s.passDefended)} PD`, `${num(s.tackles)} tkl`); break;
    case "K": parts.push(`${fgMade(s)}/${fgAttempts(s)} FG`, `${num(s.xpMade)} XP`); break;
    case "P": parts.push(`${num(s.punts)} punts`, `${num(s.puntIn20)} inside 20`); break;
  }
  return parts.join(" · ");
}

/** Softmax of the race scores; the temperature shrinks as the season goes (config AWARD_RACE_ODDS). */
function odds(scores: number[], weeksPlayed: number): string[] {
  if (!scores.length) return [];
  const f = Math.min(1, weeksPlayed / SEASON_WEEKS);
  const temp = AWARD_RACE_ODDS.tempStart + (AWARD_RACE_ODDS.tempEnd - AWARD_RACE_ODDS.tempStart) * f;
  const top = Math.max(...scores);
  const e = scores.map((s) => Math.exp((s - top) / temp));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((x) => (x / sum < AWARD_RACE_ODDS.minShown ? "<1%" : `${Math.round((x / sum) * 100)}%`));
}

export function awardsView(ctx: ViewContext, params: { season?: number; tab?: AwardsTab } = {}): AwardsView {
  const l = ctx.league;
  const uid = l.userTeamId;
  const seasons = [...new Set([l.season, ...l.coaching.awards.map((a) => a.season)])].sort((a, b) => b - a);
  // Before this season's first game, open on last season's winners (Awards Night just named them).
  const started = l.games.some((g) => g.season === l.season && g.kind === "REGULAR" && g.result);
  const fallback = started ? l.season : (seasons.find((s) => s < l.season && l.coaching.awards.some((a) => a.season === s && a.MVP)) ?? l.season);
  const season = params.season !== undefined && seasons.includes(params.season) ? params.season : fallback;
  const tab: AwardsTab = params.tab === "honors" ? "honors" : "races";
  const saved: SeasonAwards | undefined = l.coaching.awards.find((a) => a.season === season);
  const live = season === l.season && !saved?.MVP;
  const abbrev = (teamId: string) => teamLabel(teamId, "abbrev");
  const seasonLine = (p: Player) => sumLines(p.stats.filter((r) => r.season === season && !r.playoffs));
  const st = ctx.standings;
  const record = (teamId: string) => {
    const r = st.get(teamId)?.overall;
    return r ? `${r.w}-${r.l}${r.t ? `-${r.t}` : ""}` : "";
  };
  const weeksPlayed = Math.max(0, ...l.games.filter((g) => g.season === l.season && g.kind === "REGULAR" && g.result).map((g) => g.week));

  const base: AwardsView = {
    season: seasonLink(season), seasons: seasons.map((s) => ({ value: s, label: String(s) })), tab, status: "", live,
    races: [], winners: [], champion: saved?.championId ? teamLink(saved.championId) : null, allPro: [], proBowl: [], honorsNote: "",
  };

  // Honors: the saved ones, or in season "if the season ended today".
  const cands = live ? awardCandidates(l) : [];
  const honors = live ? { ...allPro(cands), proBowl: proBowl(cands) } : saved;
  const honorRow = (id: string, i: number) => {
    const p = ctx.player(id);
    if (!p) return [];
    const teamId = saved?.season === season && !live ? (p.stats.filter((r) => r.season === season && !r.playoffs).sort((a, b) => (b.gp ?? 0) - (a.gp ?? 0))[0]?.teamId ?? p.teamId) : p.teamId;
    return [{ key: `${id}-${i}`, player: playerLink(p), team: teamId ? teamLink(teamId, "abbrev") : null, mine: !!uid && teamId === uid }];
  };
  const groups = (first: Partial<Record<AwardGroup, string[]>>, second: Partial<Record<AwardGroup, string[]>>) =>
    (Object.keys(GROUP_LABEL) as AwardGroup[])
      .filter((g) => first[g]?.length || second[g]?.length)
      .map((g) => ({ key: g, label: GROUP_LABEL[g], first: (first[g] ?? []).flatMap(honorRow), second: (second[g] ?? []).flatMap(honorRow) }));
  if (honors) {
    base.allPro = groups(honors.allPro1, honors.allPro2);
    base.proBowl = (["AFC", "NFC"] as const).map((conf) => ({ key: conf, label: conf, groups: groups(honors.proBowl[conf], {}) })).filter((c) => c.groups.length);
  }
  const named = !!saved && Object.keys(saved.proBowl.AFC).length > 0;
  base.honorsNote = live ? (named ? "Pro Bowl named · All-Pro projected if the season ended today" : "Projected: if the season ended today") : "Final";

  if (live) {
    if (!weeksPlayed) return { ...base, status: "The races start after Week 1" };
    const races = awardRaces(l, 5);
    const prev = l.coaching.raceOrder?.order ?? {};
    const moveOf = (award: string, id: string, rank: number) => {
      const was = prev[award]?.indexOf(id) ?? -1;
      return was < 0 ? null : was + 1 - rank;
    };
    const cards: RaceCard[] = RACE_AWARDS.map((a) => {
      const rows = races[a];
      const o = odds(rows.map((r) => r.score), weeksPlayed);
      const first = !l.history.some((h) => h.season === l.season - 1);
      const empty = rows.length ? null : a === "COMEBACK" && first ? "Starts in the league's second season" : (a === "OROY" || a === "DROY") && first ? "No rookies in the league's first season" : "No one qualifies yet";
      return {
        key: a, ...RACE_INFO[a], empty,
        rows: rows.map((r, i) => {
          const p = ctx.player(r.playerId)!;
          return {
            key: r.playerId, rank: i + 1, name: playerLink(p), sub: `${abbrev(r.teamId)} · ${p.position}`,
            line: awardLine(p, seasonLine(p), record(r.teamId)), move: moveOf(a, r.playerId, i + 1), odds: o[i]!, mine: r.teamId === uid,
          };
        }),
      };
    });
    const coy = coachRace(l, 5);
    const co = odds(coy.map((c) => c.over / AWARD_RACE_ODDS.coachWinsPerPoint), weeksPlayed);
    cards.push({
      key: "COY", ...RACE_INFO.COY, empty: coy.length ? null : "No one qualifies yet",
      rows: coy.map((c, i) => {
        const coach = l.coaching.coaches.find((x) => x.id === c.coachId)!; // coachRace only lists hired coaches
        const picked = Math.round(expectedWins(l.coaching.preseasonRanks[c.teamId] ?? 16));
        return {
          key: c.coachId, rank: i + 1, name: coachLink(coach, coach.isUser ? `You (${teamLabel(c.teamId)})` : coach.name),
          sub: `${abbrev(c.teamId)} · ${STYLE_NAMES[coach.style] ?? title(coach.style)} · ${title(coach.styleTier)}`,
          line: `${record(c.teamId)} · picked ${picked}-${SEASON_WEEKS - 1 - picked} preseason`, move: moveOf("COY", c.coachId, i + 1), odds: co[i]!, mine: c.teamId === uid,
        };
      }),
    });
    return { ...base, status: `Updated after Week ${weeksPlayed}`, races: cards };
  }

  if (!saved) return { ...base, status: "No awards this season" };
  const winners: WinnerCard[] = RACE_AWARDS.map((a) => {
    const w = saved[a];
    const p = w ? ctx.player(w.playerId) : undefined;
    return {
      key: a, title: RACE_INFO[a].title, winner: p ? playerLink(p) : null, team: w ? teamLink(w.teamId) : null,
      sub: w && p ? `${abbrev(w.teamId)} · ${w.position}` : "Not awarded", line: p ? awardLine(p, seasonLine(p)) : "", mine: !!w && w.teamId === uid,
    };
  });
  const coy = saved.COACH_OF_THE_YEAR;
  const coach = coy ? l.coaching.coaches.find((c) => c.id === coy.coachId) : undefined;
  winners.push({
    key: "COY", title: RACE_INFO.COY.title, winner: coach ? coachLink(coach) : null, team: coy ? teamLink(coy.teamId) : null,
    sub: coy ? `${abbrev(coy.teamId)} · ${coach ? (STYLE_NAMES[coach.style] ?? title(coach.style)) : ""}` : "Not awarded",
    line: coy ? `${plural(coy.wins, "win")} · ${Math.round(coy.expected * 10) / 10} expected` : "", mine: !!coy && coy.teamId === uid,
  });
  return { ...base, status: "Final", winners };
}
