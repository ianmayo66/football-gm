// A trade asset as the Trade and offer screens show it (mockup Trade.dc.html): a big OVR or round,
// the name, one line of detail and the money.
import { capHit, apy, lastSeason } from "../../core/contracts/money";
import { tradeContext } from "../../core/league/tradeSteps";
import { projectedOrder } from "../../core/trades/picks";
import { pickId } from "../../core/trades/context";
import type { TradeAsset } from "../../core/trades/types";
import type { ViewContext } from "./context";
import { money, title } from "./format";
import { pickLink, playerLink, type Link } from "./links";
import { archetypeName } from "./players";
import { shownOvr } from "../../core/ratings/ovr";
import type { FitLevel } from "../../core/staff/types";
import { userFit } from "./staff";

export interface AssetView {
  key: string;
  link: Link;
  big: string;
  sub: string;
  money: string;
  isPick: boolean;
  /** A player's fit with the user's schemes (spec 14 section 2). */
  fit?: FitLevel | null;
}

export function assetView(ctx: ViewContext, a: TradeAsset): AssetView {
  const l = ctx.league;
  if (a.kind === "PLAYER") {
    const p = ctx.player(a.id)!;
    const c = p.contract;
    const years = c ? lastSeason(c) - l.season + 1 : 0;
    return {
      key: a.id, isPick: false, link: playerLink(p, `${p.firstName.charAt(0)}. ${p.lastName} · ${p.position}`), big: String(shownOvr(p.ovr)),
      sub: `${p.age} · ${archetypeName(p.mainArchetype)} · ${p.devRevealed ? title(p.devTier) : "?"} dev`,
      // A signed extension goes with him in a trade, so the card says so (bug hunt 3: an extended DT read "× 1 yr").
      money: c ? `${money(capHit(c, l.season))} × ${years} yr${years === 1 ? "" : "s"}${p.extension ? `, then ${money(apy(p.extension))} × ${p.extension.years}` : ""}` : "",
      fit: userFit(ctx, p),
    };
  }
  const pick = l.teams.flatMap((t) => t.draftPicks).find((x) => pickId(x) === a.id);
  if (!pick) return { key: a.id, isPick: true, link: { kind: "draft", season: l.season, label: a.id }, big: "R?", sub: "", money: "" };
  const order = projectedOrder(tradeContext(l));
  const slot = order.indexOf(pick.originalTeamId) + 1;
  const proj = pick.comp === undefined && slot > 0 ? ` · Projected pick ~${(pick.round - 1) * 32 + slot}` : "";
  return {
    key: a.id, isPick: true, link: pickLink(pick, `${pick.season} ${["1st", "2nd", "3rd", "4th", "5th", "6th", "7th"][pick.round - 1]}-round pick`), big: `R${pick.round}`,
    sub: `${ctx.team(pick.originalTeamId).nickname}${pick.originalTeamId !== pick.ownerTeamId ? " (via trade)" : ""}${proj}`, money: "",
  };
}
