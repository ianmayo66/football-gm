// Training camp: specs/04-player-development.md section 9. Opens after the dev tier update.
import { CALIBRATION, CAMPS } from "../../config/config";
import type { Player, Team } from "../model/types";
import type { ArchetypeId } from "../ratings/archetypes";
import type { Calibration } from "../ratings/ovr";
import { setDevTier } from "./devTiers";
import { upgradeArchetype } from "./leveling";
import { TIER_OF_RANK, TIER_RANK } from "./types";
import { knownTierRank, starterIds } from "./weekly";
import { campDirector, campSlotsFor, NO_PERKS, perksOf, type CoachPerks } from "../coaching/perks";

export type Camp =
  | { kind: "ARCHETYPE"; archetype: ArchetypeId; playerId: string }
  | { kind: "DEV_BOOST"; playerId: string }
  | { kind: "REVEAL"; playerId: string }
  /** PREVENT: −30% injury chance this season. HEAL: halve a current injury's remaining weeks. */
  | { kind: "HEALTH"; playerId: string; mode: "PREVENT" | "HEAL" };

/** Each camp can be run once per offseason; archetype camps are one per archetype. */
export function campKey(camp: Camp): string {
  return camp.kind === "ARCHETYPE" ? `ARCHETYPE:${camp.archetype}` : camp.kind;
}

/** Camp slots per team: 5, Godfather 5-7 and Camp Director Diamond +1 (spec 09 section 5b). */
export function campSlots(perks: CoachPerks = NO_PERKS): number {
  return campSlotsFor(perks);
}

/** Why this camp can't be run for this player, or null if it can. */
export function campError(camp: Camp, player: Player): string | null {
  switch (camp.kind) {
    case "ARCHETYPE":
      return player.archetypeOvrs[camp.archetype] === undefined ? `${camp.archetype} is not a ${player.position} archetype` : null;
    case "DEV_BOOST":
      if (player.devBoostUsed) return "dev boost camp is once per career";
      if (!player.devRevealed) return "dev tier is still hidden"; // Milestone 4 plan item 7
      return player.devTier === "BRONZE" || player.devTier === "SILVER" ? null : "dev boost camp is for Bronze and Silver";
    case "REVEAL":
      return player.devRevealed ? "dev tier is already revealed" : null;
    case "HEALTH":
      return camp.mode === "HEAL" && !player.injury ? "no current injury to heal" : null;
  }
}

/** Free archetype upgrades from an archetype camp: Bronze 1, Silver 2, Gold 2, Diamond 3; hidden-dev rookie 2 (Camp Director: 3). */
export function archetypeCampUpgrades(player: Player, perks: CoachPerks = NO_PERKS): number {
  if (player.devRevealed) return CAMPS.archetypeUpgrades[player.devTier];
  return campDirector(perks).hiddenUpgrades ?? CAMPS.hiddenRookieUpgrades;
}

/** One camp's effect. No camp has a downside. */
export function applyCamp(player: Player, camp: Camp, season: number, calibration: Calibration = CALIBRATION, perks: CoachPerks = NO_PERKS): Player {
  const error = campError(camp, player);
  if (error) throw new Error(error);
  switch (camp.kind) {
    case "ARCHETYPE": {
      let next = player;
      for (let i = archetypeCampUpgrades(player, perks); i > 0; i--) next = upgradeArchetype(next, camp.archetype, calibration);
      return next;
    }
    case "DEV_BOOST": {
      const boosted = { ...setDevTier(player, TIER_OF_RANK[TIER_RANK[player.devTier] + 1]!, calibration), devBoostUsed: true };
      // Camp Director Silver (spec 09 section 5b): the dev boost camp also gives an archetype upgrade.
      return campDirector(perks).devBoostUpgrade ? upgradeArchetype(boosted, boosted.mainArchetype, calibration) : boosted;
    }
    case "REVEAL":
      return { ...player, devRevealed: true };
    case "HEALTH":
      return camp.mode === "HEAL"
        ? { ...player, injury: { ...player.injury!, weeksOut: Math.ceil(player.injury!.weeksOut / 2) } }
        : { ...player, healthCampSeason: season };
  }
}

/**
 * Run a team's camps: at most `slots` camps, each camp once, one player per camp.
 * Players are updated in place. Throws on a camp that breaks the rules.
 */
export function runCamps(camps: readonly Camp[], roster: Player[], season: number, slots = campSlots(), perks: CoachPerks = NO_PERKS): void {
  // Camp Director Gold: the reveal camp uses no slot.
  const counted = campDirector(perks).freeReveal ? camps.filter((c) => c.kind !== "REVEAL") : camps;
  if (counted.length > slots) throw new Error(`Only ${slots} camp slots`);
  const used = new Set<string>();
  const byId = new Map(roster.map((p) => [p.id, p]));
  for (const camp of camps) {
    const key = campKey(camp);
    if (used.has(key)) throw new Error(`${key} camp already used this offseason`);
    used.add(key);
    const player = byId.get(camp.playerId);
    if (!player) throw new Error(`${camp.playerId} is not on this team`);
    Object.assign(player, applyCamp(player, camp, season, CALIBRATION, perks));
    if (camp.kind === "ARCHETYPE" || camp.kind === "DEV_BOOST") player.devCamps = (player.devCamps ?? 0) + 1;
  }
}

/**
 * The AI's camps (section 9): archetype camps for its best young high-dev starters first,
 * then the reveal camp for its first-round rookie, then a health camp for its most valuable
 * injured or injury-prone player. The reveal and health camps keep a slot when they apply
 * (QUESTIONS.md, spec 04); the rest go to archetype camps.
 */
export function aiCamps(team: Team, roster: readonly Player[], slots = campSlots(perksOf(team))): Camp[] {
  const freeReveal = campDirector(perksOf(team)).freeReveal;
  const firstRounder = roster
    .filter((p) => !p.devRevealed && p.draft?.round === 1)
    .sort((a, b) => (a.draft!.pick - b.draft!.pick))[0];
  const healthPick = roster
    .filter((p) => p.injury || p.ratings.INJ < CAMPS.aiInjuryProneInj)
    .sort((a, b) => b.ovr - a.ovr || (a.id < b.id ? -1 : 1))[0];
  const reserved = (firstRounder && !freeReveal ? 1 : 0) + (healthPick ? 1 : 0);

  const camps: Camp[] = [];
  const usedArchetypes = new Set<ArchetypeId>();
  const starters = starterIds(team);
  const focus = roster
    .filter((p) => starters.has(p.id))
    .sort((a, b) => knownTierRank(b) - knownTierRank(a) || a.age - b.age || b.ovr - a.ovr || (a.id < b.id ? -1 : 1));
  for (const p of focus) {
    if (camps.length >= slots - reserved) break;
    const options = (Object.entries(p.archetypeOvrs) as [ArchetypeId, number][])
      .sort((a, b) => Number(b[0] === p.mainArchetype) - Number(a[0] === p.mainArchetype) || b[1] - a[1])
      .map(([id]) => id);
    const archetype = options.find((id) => !usedArchetypes.has(id));
    if (!archetype) continue;
    usedArchetypes.add(archetype);
    camps.push({ kind: "ARCHETYPE", archetype, playerId: p.id });
  }
  if (firstRounder && (freeReveal || camps.length < slots)) camps.push({ kind: "REVEAL", playerId: firstRounder.id });
  if (healthPick && camps.filter((c) => !freeReveal || c.kind !== "REVEAL").length < slots) {
    // Injuries heal at the start of the season anyway, so the AI takes the injury-chance cut.
    camps.push({ kind: "HEALTH", playerId: healthPick.id, mode: "PREVENT" });
  }
  return camps;
}
