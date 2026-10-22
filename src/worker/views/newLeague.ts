// The New League / Team Select screen (specs/11-ui.md section 5.1 → specs/12-opening-rosters.md section 6).
import { NEW_LEAGUE_DIFFICULTY_RANKS, NEW_LEAGUE_SITUATION_RANKS, STYLE_BLURBS } from "../../config/config";
import { TEAMS } from "../../config/teams";
import { STYLE_NAMES, STYLES } from "../../core/coaching/styles";
import type { League } from "../../core/league/league";
import { ViewContext } from "./context";
import { money, title } from "./format";

export interface TeamCardView {
  key: string;
  name: string;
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
  difficulty: string;
}

export interface NewLeagueView {
  seed: string;
  divisions: { name: string; teams: TeamCardView[] }[];
  styles: { value: string; label: string; blurb: string }[];
}

const bandOf = <T extends { maxRank: number; tag: string }>(bands: readonly T[], rank: number) => bands.find((b) => rank <= b.maxRank)!.tag;

export function newLeagueView(league: League): NewLeagueView {
  const ctx = new ViewContext(league);
  const ovrs = league.teams.map((t) => ({ id: t.id, ...ctx.teamOvr(t.id) })).sort((a, b) => b.team - a.team);
  const rank = new Map(ovrs.map((o, i) => [o.id, i + 1]));
  const card = (id: string): TeamCardView => {
    const info = TEAMS.find((t) => t.id === id)!;
    const o = ovrs.find((x) => x.id === id)!;
    const roster = ctx.roster(id);
    const best = [...roster].sort((a, b) => b.ovr - a.ovr)[0];
    const qbId = ctx.team(id).depthChart.QB?.[0];
    const qb = qbId ? ctx.player(qbId) : undefined;
    const r = rank.get(id)!;
    return {
      key: id,
      name: `${info.city} ${info.nickname}`,
      abbrev: info.abbrev,
      colors: [...info.colors] as [string, string],
      ovr: o.team,
      offense: o.offense,
      defense: o.defense,
      // Names only: this league doesn't exist yet, so there's no Player Card to link to.
      best: best ? `${best.position} ${best.firstName} ${best.lastName} · ${best.ovr}` : "—",
      qb: qb ? `${qb.firstName} ${qb.lastName} · ${qb.ovr}` : "—",
      capSpace: money(ctx.capRoom(id)),
      lastRecord: "—",
      situation: bandOf(NEW_LEAGUE_SITUATION_RANKS, r),
      difficulty: bandOf(NEW_LEAGUE_DIFFICULTY_RANKS, r),
    };
  };
  const divisions: NewLeagueView["divisions"] = [];
  for (const conf of ["AFC", "NFC"] as const) {
    for (const div of ["EAST", "NORTH", "SOUTH", "WEST"] as const) {
      divisions.push({ name: `${conf} ${title(div)}`, teams: TEAMS.filter((t) => t.conference === conf && t.division === div).map((t) => card(t.id)) });
    }
  }
  return { seed: league.seed, divisions, styles: STYLES.map((s) => ({ value: s, label: STYLE_NAMES[s], blurb: STYLE_BLURBS[s] ?? "" })) };
}
