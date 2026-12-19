// The Rival GMs screen, the phone call pop-up and the GM chip on the Trade screen (specs/16-rival-gms.md section 10).
import { GM_JOBS, GM_RELATION } from "../../config/config";
import { isFrozen, PERSONALITY_INFO, priceMult, priceText, relationLabel, type Gm, type PhoneCall } from "../../core/gms";
import { faceForDisplay, type FaceConfig } from "../../core/model/face";
import { phaseLabel } from "./format";
import { screenLink, teamLink, type Link } from "./links";
import type { ViewContext } from "./context";

export type RelationTone = "ally" | "friendly" | "neutral" | "cold" | "feud";

export interface GmChip {
  key: string;
  name: string;
  link: Link;
  face: FaceConfig;
  personality: string;
  blurb: string;
  relation: number;
  label: string;
  tone: RelationTone;
  price: string;
  priceMult: number;
  frozen: boolean;
  team: Link | null;
  colors: [string, string];
}

export interface GmCard extends GmChip {
  age: number;
  hotSeat: boolean;
  /** Seasons in his current job. */
  tenure: number;
  career: { key: string; team: Link; years: string; fired: boolean }[];
  memories: { key: string; when: string; text: string; delta: number }[];
  lastMemory: string | null;
}

export interface CallView {
  id: string;
  gm: GmChip;
  kind: PhoneCall["kind"];
  title: string;
  when: string;
  lines: string[];
  choices: { label: string; tone: "good" | "bad" | "plain" }[];
  answered: string | null;
  missed: boolean;
}

export interface GmsView {
  employed: GmCard[];
  outOfWork: GmCard[];
  selected: GmCard | null;
  calls: CallView[];
  counts: { ally: number; friendly: number; neutral: number; cold: number; feud: number };
  feudFloor: number;
  frozenFloor: number;
}

const TITLES: Record<PhoneCall["kind"], string> = {
  TRADE_PITCH: "Trade pitch", THANKS: "Good business", HEIST: "After the heist", THREAT: "You took his player",
  TRASH_TALK: "Trash talk", GLOAT: "Gloating", SORE: "Sore loser", FAREWELL: "Fired", NEW_JOB: "New job",
  RAID: "Staff raid", REVENGE: "Revenge", TIP: "Inside tip",
};

export function toneOf(r: number): RelationTone {
  return relationLabel(r).toLowerCase() as RelationTone;
}

const gmLink = (gm: Gm): Link => screenLink(`/gms?id=${gm.id}`, gm.name);

export function gmChip(ctx: ViewContext, gm: Gm): GmChip {
  const team = gm.teamId ? ctx.team(gm.teamId) : null;
  const colors: [string, string] = team ? team.colors : ["#3A4250", "#9AA3B2"];
  const mult = priceMult(gm);
  return {
    key: gm.id, name: gm.name, link: gmLink(gm), face: faceForDisplay(gm.face, team ? team.colors : null),
    personality: PERSONALITY_INFO[gm.personality].name, blurb: PERSONALITY_INFO[gm.personality].blurb,
    relation: gm.relation, label: relationLabel(gm.relation), tone: toneOf(gm.relation),
    price: gm.teamId ? priceText(mult) : "Out of work", priceMult: mult, frozen: !!gm.teamId && isFrozen(gm),
    team: gm.teamId ? teamLink(gm.teamId) : null, colors,
  };
}

function gmCard(ctx: ViewContext, gm: Gm): GmCard {
  const l = ctx.league;
  const stint = gm.career.find((c) => c.to === null);
  const mems = [...gm.memories].reverse();
  return {
    ...gmChip(ctx, gm),
    age: gm.age,
    hotSeat: !!gm.teamId && gm.heat >= GM_JOBS.hotSeatHeat,
    tenure: stint ? l.season - stint.from + 1 : 0,
    career: [...gm.career].reverse().map((c, i) => ({ key: `${c.teamId}-${c.from}-${i}`, team: teamLink(c.teamId), years: c.to === null ? `${c.from}-now` : c.from === c.to ? `${c.from}` : `${c.from}-${c.to}`, fired: c.fired })),
    memories: mems.map((m, i) => ({ key: `${m.season}-${i}`, when: `${m.season} · ${m.week ? `Week ${m.week}` : phaseLabel(m.phase as never)}`, text: m.text, delta: m.delta })),
    lastMemory: mems[0]?.text ?? null,
  };
}

export function callView(ctx: ViewContext, call: PhoneCall): CallView | null {
  const gm = ctx.league.gms?.gms.find((g) => g.id === call.gmId);
  if (!gm) return null;
  return {
    id: call.id, gm: gmChip(ctx, gm), kind: call.kind, title: TITLES[call.kind],
    when: `${call.season} · ${call.week ? `Week ${call.week}` : phaseLabel(call.phase as never)}`,
    lines: call.lines,
    choices: call.choices.map((c) => ({ label: c.label, tone: c.delta > 0 ? "good" : c.delta < 0 || c.action === "RIVALRY" ? "bad" : "plain" })),
    answered: call.answered === null ? null : call.choices[call.answered]?.label ?? null,
    missed: !!call.missed,
  };
}

/** Calls ringing now, oldest first (the pop-up shows the first; at most 3 travel). */
export function ringingView(ctx: ViewContext): CallView[] {
  const st = ctx.league.gms;
  if (!st || !ctx.league.userTeamId) return [];
  return st.calls.filter((c) => !c.heard).slice(0, 3).map((c) => callView(ctx, c)).filter((c): c is CallView => !!c);
}

export function gmsView(ctx: ViewContext, params: { id?: string } = {}): GmsView {
  const l = ctx.league;
  const gms = l.gms?.gms ?? [];
  const employed = gms.filter((g) => g.teamId && !g.retired).map((g) => gmCard(ctx, g)).sort((a, b) => a.relation - b.relation || a.name.localeCompare(b.name));
  const outOfWork = gms.filter((g) => !g.teamId && !g.retired).map((g) => gmCard(ctx, g)).sort((a, b) => Math.abs(b.relation) - Math.abs(a.relation) || a.name.localeCompare(b.name));
  const all = [...employed, ...outOfWork];
  const pick = params.id ? gms.find((g) => g.id === params.id) : undefined;
  const selected = pick ? (all.find((c) => c.key === pick.id) ?? gmCard(ctx, pick)) : null;
  const calls = (l.gms?.calls ?? []).filter((c) => !pick || c.gmId === pick.id).slice().reverse().slice(0, 40)
    .map((c) => callView(ctx, c)).filter((c): c is CallView => !!c);
  const counts = { ally: 0, friendly: 0, neutral: 0, cold: 0, feud: 0 };
  for (const c of employed) counts[c.tone]++;
  return { employed, outOfWork, selected, calls, counts, feudFloor: GM_RELATION.feud, frozenFloor: GM_RELATION.frozen };
}

/** The partner team's GM, for the Trade screen. */
export function partnerGm(ctx: ViewContext, teamId: string): GmChip | null {
  const gm = ctx.league.gms?.gms.find((g) => g.teamId === teamId && !g.retired);
  return gm && teamId !== ctx.league.userTeamId ? gmChip(ctx, gm) : null;
}
