// Ian's UI notes v1 (2026-12-02): "a simple pop-up when a free agent signs with you during the season".
// In season the user's offers are answered when the week is played, so the news lands during a sim.
// The worker snapshots before a sim step and records after it: who signed with you (or was claimed
// off waivers), and who you offered who signed somewhere else.
import type { League } from "./league";

export interface SigningNews {
  /** One pop-up per sim step that had any news. */
  key: string;
  when: string;
  signed: { playerId: string; kind: "SIGN" | "CLAIM"; years: number; salaryPerYear: number; signingBonus?: number }[];
  missed: { playerId: string; teamId: string }[];
}

export interface SigningSnapshot {
  seq: number;
  offered: Set<string>;
}

/** Phases where signings come from the sim (the Frenzy has its own live screen). */
const SIM_PHASES = new Set(["PRESEASON", "REGULAR_SEASON", "PLAYOFFS", "SUPER_BOWL", "PRE_OFFSEASON", "COMBINE", "DRAFT", "TRAINING_CAMP"]);

export function snapshotSignings(league: League): SigningSnapshot {
  const uid = league.userTeamId;
  const offered = new Set((league.fa?.offers ?? []).filter((o) => o.teamId === uid && o.status === "ACTIVE").map((o) => o.playerId));
  return { seq: league.transactions.seq, offered };
}

/** Record the step's signings for the user; returns the news, or null when there was none. */
export function recordSignings(league: League, snap: SigningSnapshot, when: string): SigningNews | null {
  const uid = league.userTeamId;
  if (!uid) return null;
  const byId = new Map(league.players.map((p) => [p.id, p]));
  const news: SigningNews = { key: `${league.season}-${snap.seq}`, when, signed: [], missed: [] };
  for (const t of league.transactions.entries) {
    if (t.n <= snap.seq || !SIM_PHASES.has(t.phase)) continue;
    if ((t.kind === "SIGN" || t.kind === "CLAIM") && t.teamId === uid) {
      // Practice squad fills on cut-down day are the staff's housekeeping, not news.
      if (byId.get(t.playerId)?.practiceSquad) continue;
      // So are the minimum-deal camp bodies that fill the 90-man roster after the draft (bug hunt 3: a
      // pop-up listed 32 of them).
      const p = byId.get(t.playerId);
      if ((t.phase === "DRAFT" || t.phase === "TRAINING_CAMP") && !snap.offered.has(t.playerId) && p?.contract?.type === "MINIMUM" && !t.contract?.signingBonus) continue;
      news.signed.push({ playerId: t.playerId, kind: t.kind, years: t.contract?.years ?? 1, salaryPerYear: t.contract?.salaryPerYear ?? 0, signingBonus: t.contract?.signingBonus ?? 0 });
    } else if (t.kind === "SIGN" && t.teamId && t.teamId !== uid && snap.offered.has(t.playerId)) {
      news.missed.push({ playerId: t.playerId, teamId: t.teamId });
    }
  }
  if (!news.signed.length && !news.missed.length) return null;
  league.signingNews = news;
  return news;
}
