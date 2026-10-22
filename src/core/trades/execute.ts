// Making a trade: specs/08-trades.md sections 6 (dead money follows spec 05 section 7), 10d (news)
// and 13 (the trade record). The caller has already checked the bar and the blockers.
import { assumedContract, departureCharges } from "../contracts/deadMoney";
import { transferPick } from "../draft/picks";
import type { Contract } from "../model/types";
import { autoDepthChart } from "../sim/depthChart";
import { arrival, isRookie, refreshContext, teamById, teamState, tradeDate, windowKey, type TradeContext } from "./context";
import { getsStartingQb, modeOf, nameOf, startingQb, valueSide, type Resolved } from "./evaluate";
import { isFutureFirst } from "./picks";
import type { TradeLink, TradeRecord } from "./types";
import { logTransaction } from "../history/transactions";

const ordinal = (n: number) => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`);

export function pickLabel(ctx: TradeContext, r: Resolved & { pick: NonNullable<Resolved["pick"]> }): string {
  const p = r.pick;
  const orig = teamById(ctx, p.originalTeamId).abbrev;
  return p.comp !== undefined ? `${p.season} comp ${ordinal(p.round)} (${orig})` : `${p.season} ${ordinal(p.round)} (${orig})`;
}

export type TradeWindow = TradeRecord["window"];

/**
 * Move every asset: each player's contract goes to his new team without its bonus, the old team
 * keeps the proration as dead money (spec 05 section 7); picks change owners. Depth charts are
 * redone, arrivals are noted for the hold rule, and a record and news item are stored.
 */
export function executeTrade(ctx: TradeContext, teamIds: readonly [string, string], assets: readonly Resolved[], kind: TradeRecord["kind"], window: TradeWindow): TradeRecord {
  const sides = teamIds.map((id) => valueSide(ctx, id, assets));
  const qbWithoutQb = teamIds.filter((id) => {
    const qb = startingQb(teamById(ctx, id));
    return !!qb && assets.some((a) => a.player?.id === qb && a.asset.fromTeamId === id) && !getsStartingQb(ctx, id, assets);
  });
  const labels = assets.map((a) => ({
    ...a.asset,
    label: a.player ? `${a.player.position} ${nameOf(a.player)}` : pickLabel(ctx, a as Resolved & { pick: NonNullable<Resolved["pick"]> }),
    ...(a.player ? { age: a.player.age, ovr: a.player.ovr, rookie: isRookie(ctx, a.player) } : {}),
  }));
  const clock = ctx.money.clock;
  for (const a of assets) {
    if (a.pick) {
      if (isFutureFirst(ctx, a.pick)) {
        const st = teamState(ctx, a.asset.fromTeamId);
        st.futureFirsts = { season: ctx.season, n: (st.futureFirsts?.season === ctx.season ? st.futureFirsts.n : 0) + 1 };
      }
      transferPick(ctx.money.teams, a.pick, a.asset.toTeamId);
      continue;
    }
    const p = a.player;
    const from = teamById(ctx, a.asset.fromTeamId);
    const contracts = [p.contract, p.extension].filter((c): c is Contract => !!c);
    from.ledger.push(...departureCharges(p.id, contracts, clock, "TRADE"));
    p.contract = p.contract ? assumedContract(p.contract, clock) : null;
    p.extension = p.extension ? assumedContract(p.extension, clock) : null;
    p.teamId = a.asset.toTeamId;
    p.seasonsWithTeam = 0;
    p.practiceSquad = false;
    teamState(ctx, a.asset.toTeamId).acquired.push(arrival(ctx, p.id, true));
    from.focusPlayerIds = from.focusPlayerIds.filter((id) => id !== p.id);
  }
  for (const id of teamIds) {
    const st = teamState(ctx, id);
    const key = windowKey(ctx);
    st.made[key] = (st.made[key] ?? 0) + 1;
    st.untouchables = st.untouchables.filter((pid) => ctx.money.players.find((p) => p.id === pid)?.teamId === id);
    st.tradingBlock = st.tradingBlock.filter((b) => !assets.some((a) => a.asset.id === b.id));
  }
  refreshContext(ctx);
  for (const id of teamIds) {
    const team = teamById(ctx, id);
    team.depthChart = autoDepthChart(ctx.rosters.get(id) ?? [], team.defenseScheme);
  }
  if (ctx.state.seen) for (const id of teamIds) ctx.state.seen[id] = ctx.money.players.filter((p) => p.teamId === id && !p.retired).map((p) => p.id);

  const record: TradeRecord = {
    id: `T${++ctx.state.seq}`,
    date: tradeDate(ctx),
    kind,
    window,
    assets: labels,
    sides: [0, 1].map((i) => ({ teamId: teamIds[i]!, mode: modeOf(ctx, teamIds[i]!), get: sides[i]!.get, give: sides[i]!.give })) as TradeRecord["sides"],
    qbWithoutQb,
  };
  ctx.state.records.push(record);
  for (const a of assets) {
    if (a.player) logTransaction(ctx.money.log, clock, { kind: "TRADE", playerId: a.player.id, teamId: a.asset.toTeamId, fromTeamId: a.asset.fromTeamId, tradeId: record.id });
  }
  const team = (id: string): TradeLink => {
    const t = teamById(ctx, id);
    return { kind: "team", id, label: `${t.city} ${t.nickname}` };
  };
  const parts: (string | TradeLink)[] = [];
  teamIds.forEach((id, i) => {
    if (i > 0) parts.push(". ");
    parts.push(team(id), " get ");
    const got = labels.filter((l) => l.toTeamId === id);
    if (!got.length) parts.push("nothing");
    got.forEach((l, j) => {
      if (j > 0) parts.push(j === got.length - 1 ? " and " : ", ");
      parts.push({ kind: l.kind === "PLAYER" ? "player" : "pick", id: l.id, label: l.label });
    });
  });
  ctx.state.news.push({ date: record.date, tradeId: record.id, parts: [...parts, "."] });
  return record;
}
