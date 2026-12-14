// Training Camp (specs/11-ui.md section 5.18; mockup TrainingCamp.dc.html; spec 04 section 9): the
// slot strip, the four camp tiles, the eligible-player picker, the before → after preview, and
// the results reveal after Run camp.
import { perksOf } from "../../core/coaching/perks";
import { campPreview, userCampSlots, type CampResult } from "../../core/league/userCamp";
import type { Player } from "../../core/model/types";
import { archetypeCampUpgrades, campError, campKey, type Camp } from "../../core/progression/camps";
import type { ArchetypeId } from "../../core/ratings/archetypes";
import type { ViewContext } from "./context";
import { title, injuryName } from "./format";
import { playerLink, seasonLink, teamLink, type Link } from "./links";
import { archetypeName, devKey, miniCard, RATING_NAMES, type DevKey, type MiniCard } from "./players";
import { shownOvr } from "../../core/ratings/ovr";

export type CampKind = Camp["kind"];

export const CAMP_INFO: Record<CampKind, { name: string; icon: string; desc: string; color: string; from: string }> = {
  ARCHETYPE: { name: "Archetype", icon: "ball", desc: "Free upgrades in one archetype. Bronze +1 · Silver/Gold +2 · Diamond +3.", color: "#FF8A7A", from: "#3A1A20" },
  DEV_BOOST: { name: "Dev boost", icon: "chart", desc: "Bronze → Silver or Silver → Gold. Once per career.", color: "#F5B83D", from: "#2A2310" },
  REVEAL: { name: "Reveal", icon: "scope", desc: "Learn a rookie's hidden dev tier now.", color: "#C08CFF", from: "#24183A" },
  HEALTH: { name: "Health", icon: "health", desc: "−30% injury chance, or halve a current injury.", color: "#4FB6D6", from: "#10283A" },
};

export interface CampSlot {
  key: string;
  index: number;
  camp: string | null;
  color: string;
  player: Link | null;
  sub: string;
  result: string;
}

export interface CampPreviewView {
  card: MiniCard;
  player: Link;
  line: string;
  heading: string;
  ovrBefore: number;
  ovrAfter: number;
  gains: { name: string; from: number; to: number }[];
  note: string | null;
  archetypes: { value: string; label: string }[];
  archetype: string | null;
  /** The command's camp, sent back as is. */
  form: Camp;
  why: string | null;
}

export interface CampView {
  open: boolean;
  season: Link | null;
  team: Link | null;
  slots: CampSlot[];
  used: number;
  max: number;
  ran: boolean;
  skipped: boolean;
  tiles: { kind: CampKind; name: string; icon: string; desc: string; color: string; from: string; status: string; ok: boolean }[];
  pick: { kind: CampKind; players: { key: string; player: Link; pos: string; age: number; ovr: number; dev: DevKey; sub: string }[] } | null;
  preview: CampPreviewView | null;
  results: { key: string; card: MiniCard; player: Link; camp: string; color: string; ovrBefore: number; ovrAfter: number; badge: string | null; gains: { name: string; from: number; to: number }[]; note: string | null }[];
}

function resultLine(r: CampResult, p: Player, hideTier: boolean): string {
  switch (r.camp.kind) {
    case "ARCHETYPE":
      return `+${shownOvr(r.ovrAfter) - shownOvr(r.ovrBefore)} OVR · ${archetypeName(r.camp.archetype)}`;
    case "DEV_BOOST":
      return `${title(r.tier!)} dev ▲`;
    case "REVEAL":
      return hideTier ? "Dev tier revealed" : `Dev: ${title(r.tier!)}`;
    case "HEALTH":
      return r.camp.mode === "HEAL" ? `Injury halved (${p.injury?.weeksOut ?? 0} wk)` : "−30% injury risk";
  }
}

function subLine(p: Player, kind: CampKind): string {
  const yrs = p.draft ? `Rd ${p.draft.round}` : "";
  if (kind === "DEV_BOOST") return `${p.position} · ${p.age} · ${title(p.devTier)} → ${p.devTier === "BRONZE" ? "Silver" : "Gold"}`;
  if (kind === "REVEAL") return `${p.position} · Rookie${yrs ? ` · ${yrs}` : ""}`;
  if (kind === "HEALTH") return `${p.position} · ${p.age}${p.injury ? ` · ${injuryName(p.injury.type)}` : ` · injury ${p.ratings.INJ}`}`;
  return `${p.position} · ${p.age} · ${archetypeName(p.mainArchetype)}`;
}

/** The camp for a player and kind, as the picker would build it. */
function campFor(kind: CampKind, p: Player, archetype?: string): Camp {
  if (kind === "ARCHETYPE") return { kind, playerId: p.id, archetype: (archetype && p.archetypeOvrs[archetype as ArchetypeId] !== undefined ? archetype : p.mainArchetype) as ArchetypeId };
  if (kind === "HEALTH") return { kind, playerId: p.id, mode: p.injury ? "HEAL" : "PREVENT" };
  return { kind, playerId: p.id };
}

export function campView(ctx: ViewContext, params: { camp?: CampKind; player?: string; archetype?: string } = {}): CampView {
  const l = ctx.league;
  const uid = l.userTeamId;
  const c = l.userCamp;
  const empty: CampView = { open: false, season: null, team: null, slots: [], used: 0, max: 0, ran: false, skipped: false, tiles: [], pick: null, preview: null, results: [] };
  if (!uid || !c || c.season !== l.season) return empty;
  const max = userCampSlots(l);
  const roster = ctx.roster(uid).filter((p) => !p.practiceSquad);
  const usedKeys = new Set(c.camps.map(campKey));
  const slots: CampSlot[] = Array.from({ length: max }, (_, i) => {
    const camp = c.camps[i];
    if (!camp) return { key: String(i), index: i, camp: null, color: "#3A4C6E", player: null, sub: "Pick a camp, then a player", result: "+" };
    const p = ctx.player(camp.playerId)!;
    const info = CAMP_INFO[camp.kind];
    const r = c.ran ? c.results[i] : campPreview(l, camp);
    return {
      key: String(i), index: i, camp: camp.kind === "ARCHETYPE" ? `${info.name} · ${archetypeName(camp.archetype)}` : info.name, color: info.color,
      player: playerLink(p), sub: subLine(p, camp.kind), result: r ? resultLine(r, p, !c.ran) : "",
    };
  });
  const eligible = (kind: CampKind) => roster.filter((p) => !campError(campFor(kind, p), p) && !c.camps.some((x) => x.playerId === p.id && x.kind === kind));
  const archetypesOpen = new Set(roster.flatMap((p) => Object.keys(p.archetypeOvrs)).filter((a) => !usedKeys.has(`ARCHETYPE:${a}`))).size;
  const tiles = (Object.keys(CAMP_INFO) as CampKind[]).map((kind) => {
    const used = kind !== "ARCHETYPE" && usedKeys.has(kind);
    const n = eligible(kind).length;
    const status = used ? "Used this year" : kind === "ARCHETYPE" ? `${archetypesOpen} archetypes open` : n ? `${n} eligible` : "No one eligible";
    return { kind, ...CAMP_INFO[kind], status, ok: !used && n > 0 && !c.ran };
  });
  let pick: CampView["pick"] = null;
  let preview: CampPreviewView | null = null;
  if (params.camp && !c.ran) {
    const kind = params.camp;
    pick = {
      kind,
      players: eligible(kind)
        .sort((a, b) => b.ovr - a.ovr)
        .map((p) => ({ key: p.id, player: playerLink(p), pos: p.position, age: p.age, ovr: shownOvr(p.ovr), dev: devKey(p), sub: subLine(p, kind) })),
    };
    const p = params.player ? roster.find((x) => x.id === params.player) : undefined;
    if (p) {
      const camp = campFor(kind, p, params.archetype);
      const r = campPreview(l, camp);
      const info = CAMP_INFO[kind];
      const upgrades = kind === "ARCHETYPE" ? archetypeCampUpgrades(p, perksOf(ctx.team(uid))) : 0;
      preview = {
        card: miniCard(ctx, p),
        player: playerLink(p),
        line: `${p.position} · Age ${p.age}${p.draft ? ` · Drafted ${p.draft.year} Rd ${p.draft.round} #${p.draft.pick}` : ""} · ${devKey(p) === "UNKNOWN" ? "Dev ?" : `${title(p.devTier)} dev`}`,
        heading: camp.kind === "ARCHETYPE" ? `${info.name} camp · ${archetypeName(camp.archetype)}` : `${info.name} camp`,
        ovrBefore: shownOvr(r.ovrBefore),
        ovrAfter: shownOvr(r.ovrAfter),
        gains: r.changes.map((g) => ({ name: RATING_NAMES[g.key], from: g.from, to: g.to })),
        note: camp.kind === "ARCHETYPE" ? `+${upgrades} upgrades · projected gains` : camp.kind === "REVEAL" ? "His dev tier is revealed when camp runs." : camp.kind === "DEV_BOOST" ? `${title(p.devTier)} → ${title(r.tier!)} dev` : r.note,
        archetypes: camp.kind === "ARCHETYPE" ? (Object.keys(p.archetypeOvrs) as ArchetypeId[]).map((a) => ({ value: a, label: `${archetypeName(a)}${usedKeys.has(`ARCHETYPE:${a}`) ? " (used)" : ""}` })) : [],
        archetype: camp.kind === "ARCHETYPE" ? camp.archetype : null,
        form: camp,
        why: usedKeys.has(campKey(camp)) ? (camp.kind === "ARCHETYPE" ? "That archetype camp is already used this year" : "That camp is already used this year") : c.camps.length >= max ? "All your camp slots are full" : null,
      };
    }
  }
  const results = c.ran
    ? c.results.map((r, i) => {
      const p = ctx.player(r.camp.playerId)!;
      const info = CAMP_INFO[r.camp.kind];
      return {
        key: String(i), card: miniCard(ctx, p), player: playerLink(p), camp: info.name, color: info.color, ovrBefore: shownOvr(r.ovrBefore), ovrAfter: shownOvr(r.ovrAfter),
        badge: r.tier ? `${title(r.tier)} dev` : null, gains: r.changes.map((g) => ({ name: RATING_NAMES[g.key], from: g.from, to: g.to })), note: resultLine(r, p, false),
      };
    })
    : [];
  return { open: true, season: seasonLink(l.season, `${l.season} offseason`), team: teamLink(uid), slots, used: c.camps.length, max, ran: c.ran, skipped: c.skipped, tiles, pick, preview, results };
}
