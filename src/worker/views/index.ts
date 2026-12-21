// One view per screen (specs/11-ui.md section 7): the worker builds it, the screen draws it.
import { ViewContext } from "./context";
import { homeView } from "./home";
import { newsView } from "./news";
import { pressView } from "./press";
import { columnView } from "./columns";
import { shellView } from "./shell";
import { rosterView } from "./roster";
import { playerView } from "./player";
import { depthEditView, depthView } from "./depth";
import { boxView, previewView, watchView } from "./game";
import { scheduleView, standingsView } from "./season";
import { statsView } from "./stats";
import { capView, offerView } from "./cap";
import { tradeView } from "./trade";
import { coachView } from "./coach";
import { staffView } from "./staff";
import { franchiseView } from "./franchise";
import { draftView, scoutingView } from "./draft";
import { faOfferView, faView } from "./fa";
import { campView } from "./camp";
import { awardsView } from "./awards";
import { historyView } from "./history";
import { settingsView } from "./settings";
import { draftResultsView, pickView } from "./picks";
import { upgradesView } from "./upgrades";
import { readinessView } from "./scan";
import { practiceView } from "./practice";
import { recapView } from "./recap";
import { calendarView } from "./calendar";
import { searchView } from "./search";
import { advanceCheckView } from "./advanceCheck";
import { awardsShowView, draftCastView, superBowlShowView } from "./events";
import { pickShowView } from "./pickShow";
import { filmClipView, filmView } from "./film";
import { gmsView } from "./gms";
import { askView } from "./ask";

export { ViewContext };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Builder = (ctx: ViewContext, params: any) => unknown;

export const VIEWS = {
  shell: (ctx: ViewContext) => shellView(ctx),
  home: (ctx: ViewContext) => homeView(ctx),
  news: (ctx: ViewContext, params: Parameters<typeof newsView>[1]) => newsView(ctx, params),
  /** Spec 15: the press room and the weekly column. */
  press: (ctx: ViewContext) => pressView(ctx),
  column: (ctx: ViewContext, params: Parameters<typeof columnView>[1]) => columnView(ctx, params),
  roster: (ctx: ViewContext, params: Parameters<typeof rosterView>[1]) => rosterView(ctx, params),
  player: (ctx: ViewContext, params: Parameters<typeof playerView>[1]) => playerView(ctx, params),
  depth: (ctx: ViewContext, params: Parameters<typeof depthView>[1]) => depthView(ctx, params),
  preview: (ctx: ViewContext, params: Parameters<typeof previewView>[1]) => previewView(ctx, params),
  box: (ctx: ViewContext, params: Parameters<typeof boxView>[1]) => boxView(ctx, params),
  watch: (ctx: ViewContext, params: Parameters<typeof watchView>[1]) => watchView(ctx, params),
  film: (ctx: ViewContext, params: Parameters<typeof filmView>[1]) => filmView(ctx, params),
  filmClip: (ctx: ViewContext, params: Parameters<typeof filmClipView>[1]) => filmClipView(ctx, params),
  schedule: (ctx: ViewContext, params: Parameters<typeof scheduleView>[1]) => scheduleView(ctx, params),
  standings: (ctx: ViewContext, params: Parameters<typeof standingsView>[1]) => standingsView(ctx, params),
  stats: (ctx: ViewContext, params: Parameters<typeof statsView>[1]) => statsView(ctx, params),
  cap: (ctx: ViewContext, params: Parameters<typeof capView>[1]) => capView(ctx, params),
  offer: (ctx: ViewContext, params: Parameters<typeof offerView>[1]) => offerView(ctx, params),
  trade: (ctx: ViewContext, params: Parameters<typeof tradeView>[1]) => tradeView(ctx, params),
  coach: (ctx: ViewContext, params: Parameters<typeof coachView>[1]) => coachView(ctx, params),
  staff: (ctx: ViewContext, params: Parameters<typeof staffView>[1]) => staffView(ctx, params),
  franchise: (ctx: ViewContext) => franchiseView(ctx),
  scouting: (ctx: ViewContext, params: Parameters<typeof scoutingView>[1]) => scoutingView(ctx, params),
  draft: (ctx: ViewContext, params: Parameters<typeof draftView>[1]) => draftView(ctx, params),
  fa: (ctx: ViewContext, params: Parameters<typeof faView>[1]) => faView(ctx, params),
  faOffer: (ctx: ViewContext, params: Parameters<typeof faOfferView>[1]) => faOfferView(ctx, params),
  camp: (ctx: ViewContext, params: Parameters<typeof campView>[1]) => campView(ctx, params),
  awards: (ctx: ViewContext, params: Parameters<typeof awardsView>[1]) => awardsView(ctx, params),
  history: (ctx: ViewContext, params: Parameters<typeof historyView>[1]) => historyView(ctx, params),
  draftResults: (ctx: ViewContext, params: Parameters<typeof draftResultsView>[1]) => draftResultsView(ctx, params),
  pick: (ctx: ViewContext, params: Parameters<typeof pickView>[1]) => pickView(ctx, params),
  settings: (ctx: ViewContext) => settingsView(ctx),
  depthEdit: (ctx: ViewContext, params: Parameters<typeof depthEditView>[1]) => depthEditView(ctx, params),
  upgrades: (ctx: ViewContext) => upgradesView(ctx),
  readiness: (ctx: ViewContext, params: Parameters<typeof readinessView>[1]) => readinessView(ctx, params),
  practice: (ctx: ViewContext, params: Parameters<typeof practiceView>[1]) => practiceView(ctx, params),
  recap: (ctx: ViewContext, params: Parameters<typeof recapView>[1]) => recapView(ctx, params),
  calendar: (ctx: ViewContext) => calendarView(ctx),
  advanceCheck: (ctx: ViewContext) => advanceCheckView(ctx),
  search: (ctx: ViewContext, params: Parameters<typeof searchView>[1]) => searchView(ctx, params),
  draftCast: (ctx: ViewContext) => draftCastView(ctx),
  pickShow: (ctx: ViewContext, params: Parameters<typeof pickShowView>[1]) => pickShowView(ctx, params),
  superBowlShow: (ctx: ViewContext) => superBowlShowView(ctx),
  awardsShow: (ctx: ViewContext, params: Parameters<typeof awardsShowView>[1]) => awardsShowView(ctx, params),
  gms: (ctx: ViewContext, params: Parameters<typeof gmsView>[1]) => gmsView(ctx, params),
  /** Section 5.27: Ask your front office. */
  ask: (ctx: ViewContext, params: Parameters<typeof askView>[1]) => askView(ctx, params),
} satisfies Record<string, Builder>;

export type ViewName = keyof typeof VIEWS;
export type ViewParams<N extends ViewName> = Parameters<(typeof VIEWS)[N]> extends [ViewContext, infer P, ...unknown[]] ? P : undefined;
export type ViewResult<N extends ViewName> = Awaited<ReturnType<(typeof VIEWS)[N]>>;
