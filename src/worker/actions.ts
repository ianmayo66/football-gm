// The screens' commands (specs/11-ui.md section 7: "actions go back as commands"). Each runs on the
// open league through GameApi.act, which commits right after (spec 10 section 3).
import { agentPitch, answerPress, startPress } from "../core/league/pressSteps";
import type { PitchGrade, PressVerdict } from "../core/press/types";
import { runUserPractice, userPracticeDone, type League } from "../core/league/league";
import { makeTradeWork, proposeTrade, respondToProposal, setTradingBlock, setUntouchable, type TradeProposalInput } from "../core/league/tradeSteps";
import type { TradeAsset } from "../core/trades/types";
import { autoDepth, setDepthAi, setDepthOrder } from "../core/league/userDepth";
import type { RatingKey } from "../core/model/ratings";
import { ARCHETYPES } from "../core/ratings/archetypes";
import { shownOvr } from "../core/ratings/ovr";
import { archetypeName, RATING_NAMES } from "./views/players";
import { autoUpgradeAll, autoUpgradePlayer, randomizeFace, releasePlayer, setAutoUpgrade, setFace, setGameplan, upgradePlayer } from "../core/league/userPlayers";
import { offerExtension, setAutoContracts, tagPlayer } from "../core/league/userContracts";
import type { CoachStyle, Contract, Player, PracticeSettings, SubUpgradeId } from "../core/model/types";
import { cmdBorrowStyle, cmdBuyRank, cmdBuyStyleTier, cmdRaiseBorrowed, cmdRespec, quitJob, takeJob } from "../core/league/coachSteps";
import { acceptTradeDown, tradeUp, userDraftPick } from "../core/league/draftSteps";
import { boardFromWarRoom, editBoard, interviewAsk, scoutFocus, scoutProspect, scoutStaffCommand, type ScoutActivity } from "../core/league/userScouting";
import { answerOfferSheetMatch, makeOffer, pauseFrenzy, resumeFrenzy, setAutoFreeAgency, simFrenzyToEnd, withdrawOffer } from "../core/league/faSteps";
import { assignCamp, autoFillCamps, removeCamp, runUserCamp, skipCamp } from "../core/league/userCamp";
import type { Camp } from "../core/progression/camps";
import type { ArchetypeId } from "../core/ratings/archetypes";
import type { DepthTab } from "../core/sim/depthChart";
import type { DefenseScheme, Gameplan, OffenseScheme } from "../core/sim/types";
import { cmdAnswerPoach, cmdFireCoordinator, cmdHireCoordinator, cmdSetIdentity, cmdSetScheme } from "../core/league/staffSteps";
import type { CoachIdentity, Side, StaffRole } from "../core/staff/types";
import { psPoach, psPromote, psProtect, psRelease, psSign } from "../core/league/userPracticeSquad";
import { releasePlayers, signStaffPick, signToRoster } from "../core/league/userRoster";
import { setAllBodyPlans, setBodyPlan, setFocusPlayers, setPractice, setTrainingFocus, toggleFocusPlayer } from "../core/league/bodySteps";
import type { BodyPlan, TrainingFocus } from "../core/body";
import type { RelocationChoice } from "../core/owner/relocation";
import { userRelocate } from "../core/league/userRelocation";
import { answerCall, dismissCalls } from "../core/league/gmSteps";

export const ACTIONS = {
  // Training Camp (spec 11 section 5.18).
  assignCamp: (l: League, camp: Camp, index?: number) => assignCamp(l, camp, index),
  removeCamp: (l: League, index: number) => removeCamp(l, index),
  autoFillCamps: (l: League) => autoFillCamps(l),
  runCamp: (l: League) => runUserCamp(l),
  skipCamp: (l: League) => skipCamp(l),
  // Free agency (spec 11 section 5.14; spec 07 section 18). The Frenzy's start and ticks are GameApi commands.
  faOffer: (l: League, id: string, contract: Contract) => makeOffer(l, id, contract),
  faWithdraw: (l: League, id: string) => withdrawOffer(l, id),
  pauseFrenzy: (l: League, on: boolean, elapsedMs?: number) => (on ? pauseFrenzy(l, elapsedMs) : resumeFrenzy(l)),
  simFrenzyToEnd: (l: League) => simFrenzyToEnd(l),
  answerMatch: (l: League, match: boolean) => answerOfferSheetMatch(l, match),
  // Scouting, the Draft Board and the Draft Room (spec 11 sections 5.12-5.13): each pick saves.
  scout: (l: League, id: string, activity: ScoutActivity) => scoutProspect(l, id, activity),
  /** Scouting staff: hire, let go, send a scout to a region or National, set his positions; auto focus. */
  scoutStaff: (l: League, op: Parameters<typeof scoutStaffCommand>[1]) => scoutStaffCommand(l, op),
  scoutFocus: (l: League, op: Parameters<typeof scoutFocus>[1]) => scoutFocus(l, op),
  editBoard: (l: League, id: string, op: Parameters<typeof editBoard>[2]) => editBoard(l, id, op),
  /** Combine interviews and the war room (spec 06 sections 4c, 4d). */
  interview: (l: League, id: string, topic: Parameters<typeof interviewAsk>[2]) => interviewAsk(l, id, topic),
  boardFromWarRoom: (l: League, ids: string[]) => boardFromWarRoom(l, ids),
  draftPick: (l: League, id: string | null) => userDraftPick(l, id),
  tradeUp: (l: League) => tradeUp(l),
  acceptTradeDown: (l: League, fromTeamId: string) => acceptTradeDown(l, fromTeamId),
  /** Answer an AI trade offer (spec 08 section 10c). */
  respondToOffer: (l: League, proposalId: string, accept: boolean) => respondToProposal(l, proposalId, accept),
  /** Trades (spec 11 section 5.15). */
  proposeTrade: (l: League, input: TradeProposalInput) => {
    const r = proposeTrade(l, input);
    return { accepted: r.accepted, reason: r.evaluation.blockers[0] ?? r.evaluation.hint ?? null };
  },
  makeTradeWork: (l: League, input: TradeProposalInput) => makeTradeWork(l, input)?.assets ?? null,
  setTradingBlock: (l: League, assets: TradeAsset[]) => setTradingBlock(l, assets),
  setUntouchable: (l: League, playerId: string, on: boolean) => setUntouchable(l, playerId, on),
  /** Coach (spec 11 section 5.17). */
  buyStyleTier: (l: League) => cmdBuyStyleTier(l),
  buyRank: (l: League, id: SubUpgradeId) => cmdBuyRank(l, id),
  borrowStyle: (l: League, style: CoachStyle) => cmdBorrowStyle(l, style),
  raiseBorrowed: (l: League, style: CoachStyle) => cmdRaiseBorrowed(l, style),
  respec: (l: League) => cmdRespec(l),
  takeJob: (l: League, teamId: string) => takeJob(l, teamId),
  quitJob: (l: League) => quitJob(l),
  /** Staff & Schemes (spec 14 section 7). */
  hireCoordinator: (l: League, id: string) => cmdHireCoordinator(l, id),
  fireCoordinator: (l: League, role: StaffRole) => cmdFireCoordinator(l, role),
  setScheme: (l: League, side: Side, scheme: OffenseScheme | DefenseScheme) => cmdSetScheme(l, side, scheme),
  setIdentity: (l: League, identity: CoachIdentity) => cmdSetIdentity(l, identity),
  answerPoach: (l: League, id: string, answer: "KEEP" | "LET_GO") => cmdAnswerPoach(l, id, answer),
  /** Rival GMs (spec 16 section 5): answer a phone call (null: hang up), or close every ringing call. */
  answerCall: (l: League, id: string, choice: number | null) => answerCall(l, id, choice),
  dismissCalls: (l: League) => dismissCalls(l),
  /** Relocate or rebrand the user's team (New Ideas v1): an error message, or null when done. */
  relocate: (l: League, choice: RelocationChoice) => userRelocate(l, choice),
  /** Depth chart edits (spec 11 section 5.6). */
  setDepthOrder: (l: League, tab: DepthTab, order: string[]) => setDepthOrder(l, tab, order),
  autoDepth: (l: League, tab: DepthTab | "ALL") => autoDepth(l, tab),
  setDepthAi: (l: League, on: boolean) => setDepthAi(l, on),
  /** Player Card (spec 11 section 5.4). */
  /** Returns what the random rolls gave, for the holo card reveal. */
  upgradePlayer: (l: League, id: string, archetype: ArchetypeId) => {
    const r = upgradePlayer(l, id, archetype);
    const keys = ARCHETYPES[archetype].keyRatings as readonly RatingKey[];
    const gains = (Object.entries(r.gains) as [RatingKey, number][])
      .map(([k, n]) => ({ name: RATING_NAMES[k], n, inside: keys.includes(k) }))
      .sort((a, b) => Number(b.inside) - Number(a.inside) || b.n - a.n);
    return { archetype: archetypeName(archetype), ovrBefore: shownOvr(r.ovrBefore), ovrAfter: shownOvr(r.ovrAfter), archBefore: shownOvr(r.archBefore), archAfter: shownOvr(r.archAfter), gains };
  },
  autoUpgradePlayer: (l: League, id: string) => autoUpgradePlayer(l, id),
  /** Ian, 2026-12-16: one button spends every banked point on his team (Upgrades screen, weekly pop-up). */
  autoUpgradeAll: (l: League) => {
    const r = autoUpgradeAll(l);
    const name = (id: string) => {
      const p = l.players.find((x) => x.id === id)!;
      return { id, name: `${p.firstName.charAt(0)}. ${p.lastName}`, pos: p.position };
    };
    return { points: r.points, players: r.players.map((x) => ({ ...name(x.id), points: x.points, ovrBefore: shownOvr(x.ovrBefore), ovrAfter: shownOvr(x.ovrAfter) })) };
  },
  randomizeFace: (l: League, id: string, draw: number) => randomizeFace(l, id, draw),
  setFace: (l: League, id: string, face: Player["face"]) => setFace(l, id, face),
  releasePlayer: (l: League, id: string, postJune1: boolean) => releasePlayer(l, id, postJune1),
  /** Practice squad, NFL rules (Ian, 2026-12-01; spec 07 section 11a): on the Roster screen. */
  // Playtest 5: release several at once (Roster → Release, the over-53 pop-up); sign to the 53 now (the IR pop-up).
  releasePlayers: (l: League, ids: string[], postJune1 = false) => releasePlayers(l, ids, postJune1),
  signToRoster: (l: League, id: string) => signToRoster(l, id),
  signStaffPick: (l: League) => signStaffPick(l),
  psSign: (l: League, id: string) => psSign(l, id),
  psPromote: (l: League, id: string) => psPromote(l, id),
  psRelease: (l: League, id: string) => psRelease(l, id),
  psProtect: (l: League, id: string, on: boolean) => psProtect(l, id, on),
  psPoach: (l: League, id: string) => psPoach(l, id),
  /** Player Scan and team readiness (spec 13 sections 3, 6 and 8). */
  setBodyPlan: (l: League, id: string, plan: BodyPlan) => setBodyPlan(l, id, plan),
  setTrainingFocus: (l: League, id: string, focus: TrainingFocus) => setTrainingFocus(l, id, focus),
  setAllBodyPlans: (l: League, plan: BodyPlan) => setAllBodyPlans(l, plan),
  /** Weekly practice (spec 13 section 10). */
  setPractice: (l: League, settings: Partial<PracticeSettings>) => setPractice(l, settings),
  toggleFocusPlayer: (l: League, id: string) => (focusOpen(l), toggleFocusPlayer(l, id)),
  setFocusPlayers: (l: League, ids: string[]) => (focusOpen(l), setFocusPlayers(l, ids)),
  /** Ian, 2026-12-09: practice runs when he presses Run practice, not inside the game sim. */
  runPractice: (l: League) => runUserPractice(l),
  /** Game Preview (spec 11 section 5.7). */
  setGameplan: (l: League, plan: Partial<Gameplan>) => setGameplan(l, plan),
  /** Contracts & Cap (spec 11 section 5.16). */
  offerExtension: (l: League, id: string, offer: Contract) => offerExtension(l, id, offer),
  tagPlayer: (l: League, id: string) => tagPlayer(l, id),
  setAutoContracts: (l: League, on: boolean) => setAutoContracts(l, on),
  setAutoFreeAgency: (l: League, on: boolean) => setAutoFreeAgency(l, on),
  /** Settings (spec 11 section 5.22). */
  setAutoUpgrade: (l: League, on: boolean) => setAutoUpgrade(l, on),
  /** Spec 15: the press room and agent talks. The screen sends its judgment; the effects are worked out in core. */
  startPress: (l: League) => startPress(l),
  answerPress: (l: League, index: number, text: string, verdict: Partial<PressVerdict> | null) => answerPress(l, index, text, verdict),
  agentPitch: (l: League, playerId: string, text: string, grade: PitchGrade | null, reply: string | null) => agentPitch(l, playerId, text, grade, reply),
} satisfies Record<string, (l: League, ...args: never[]) => unknown>;

/** Focus players train in practice and earn the week's focus XP, so they are set before practice runs. */
function focusOpen(l: League): void {
  if (userPracticeDone(l)) throw new Error("This week's practice is done, so your focus players are set until the week's games are played.");
}

export type ActionName = keyof typeof ACTIONS;
type Rest<F> = F extends (l: League, ...args: infer A) => unknown ? A : never;
export type ActionArgs<N extends ActionName> = Rest<(typeof ACTIONS)[N]>;
export type ActionResult<N extends ActionName> = ReturnType<(typeof ACTIONS)[N]>;
