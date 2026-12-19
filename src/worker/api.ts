// The worker's commands (specs/10-storage.md section 10), with no browser globals of its own: the
// worker entry passes in the lock manager and the browser's storage manager, so the same class runs
// in Node tests with fake-indexeddb.
import { ensureStaff, refreshStaff } from "../core/league/staffSteps";
import { gmState } from "../core/league/gmSteps";
import { FIRST_SEASON } from "../config/config";
import { teamInfo } from "../config/teams";
import { recordUpgrades, snapshotUpgrades } from "../core/league/upgrades";
import { recordSignings, snapshotSignings } from "../core/league/simSignings";
import { phaseLabel } from "./views/format";
import { reactToUserMoves } from "../core/stories";
import { advancePhase, advanceWeek, beginWeek, playUserGame, setGameHook, userGameThisWeek, createLeague as createCoreLeague, createLeagueRosters, hasWeekToPlay, type League, type Phase } from "../core/league/league";
import type { UserCoachOpts } from "../core/league/coachSteps";
import { newLeagueView, type NewLeagueView } from "./views/newLeague";
import { frenzyTick, startFrenzy } from "../core/league/faSteps";
import { draftTurn, roundOnClock, userOnClock } from "../core/league/draftSteps";
import type { Difficulty } from "../core/trades/types";
import type { InjurySetting, WatchSpeed } from "../core/league/settings";

/** What Settings can change (spec 11 section 5.22). */
export interface SettingsChange {
  difficulty?: Difficulty;
  firing?: boolean;
  injuries?: InjurySetting;
  frenzyMinutes?: 10 | 15 | 30;
  watchSpeed?: WatchSpeed;
  contractReminders?: boolean;
  /** Spec 16: rival GMs' phone calls pop up after a sim. */
  gmCalls?: boolean;
  /** Playtest 5: the staff signs for injuries and cuts to 53 for the user in season. */
  autoRoster?: boolean;
  /** Ian, 2026-12-09: the staff runs weekly practice without asking. */
  autoPractice?: boolean;
}
import {
  deleteLeagueDb, deleteMeta, openLeagueDb, readAllRows, readMeta, readMetas, readSeasonStats, writeAllRows, writeMeta, type OpenOptions,
} from "../storage/db";
import { decodeFile, encodeDoc, exportDoc, exportFileName, ImportError, mergeRows, prepareImport, type ExportKind } from "../storage/exportImport";
import { acquireLeagueLock, type HeldLock, type LockApi } from "../storage/lock";
import type { DiffScope } from "../storage/diff";
import type { LeagueMeta, StoreName } from "../storage/schema";
import { LeagueSession } from "../storage/session";
import { splitLeague } from "../storage/split";
import { SIM_TO_DEADLINE_STOPS_AFTER_WEEK } from "../config/config";
import { VIEWS, ViewContext, type ViewName, type ViewParams, type ViewResult } from "./views";
import type { AdvanceTarget } from "./views/shell";
import type { Game } from "../core/league/types";
import { nextLabel, simScore, simSlate, simWeek, weeksLeft, type SimProgress } from "./views/simProgress";
import { gameLabel } from "./views/game";
import { setCoachPlan } from "../core/league/league";
import { setupLiveGame } from "../core/league/liveGame";
import { runLive, type LiveCall, type SkipTarget } from "../core/sim/live";
import { pregameEdge } from "../core/sim/winProb";
import { rngFor } from "../core/rng";
import { liveStatsView, liveView, type LiveSession, type LiveStatsView, type LiveView } from "./views/live";
import { ACTIONS, type ActionArgs, type ActionName, type ActionResult } from "./actions";
import { userRosterGate } from "../core/league/userRoster";
import { FORK_ACTIONS, forkFromMove, runWhatIf, WhatIfStopped, type ForkListItem, type ForkMeta, type WhatIfProgress, type WhatIfResult } from "./whatIf";
import { deleteFork, deleteForksFor, getFork, getSnapshot, listForks, packLeague, putFork, unpackLeague, updateFork } from "../storage/whatIfStore";
import { WHATIF_HORIZONS } from "../config/config";
import { ShareSession, type ChallengeView, type ShareTeamCard, type ShareView } from "./share";
import { acceptChallenge, newChallenge, rematch as duelRematch, type DuelSide } from "../core/share/duel";
import { encodeShare, type ShareTeam } from "../core/share/code";
import { rostersByTeam, teamInput } from "../core/league/games";
import { computeTeamOvr } from "../core/ratings/teamOvr";
import { ROSTER_MAX_SEASON, SHARE_LINKS } from "../config/config";

export interface StorageApi {
  estimate?(): Promise<{ usage?: number; quota?: number }>;
  persisted?(): Promise<boolean>;
}

export interface ApiDeps {
  locks: LockApi;
  storage?: StorageApi;
  now?: () => Date;
  /** League ids and default seeds (not game randomness: the game's draws all come from the seed). */
  newId?: () => string;
  /** Tests only: a different save version and upgrade list. */
  dbOptions?: OpenOptions;
}

export interface CreateLeagueSettings {
  name: string;
  /** Null for an all-AI league. */
  userTeamId: string | null;
  seed?: string;
  difficulty?: Difficulty;
  /** The user's coach (spec 12 section 6): name, style, aggressiveness. */
  coach?: UserCoachOpts;
  /** Coach firing on or off (spec 09; spec 12 section 6). */
  firing?: boolean;
}

export interface LeagueView {
  meta: LeagueMeta;
  season: number;
  phase: Phase;
  week: number;
  /** A phase's steps were cut short by a closed tab; the next advance finishes them. */
  stepsPending: boolean;
  hasWeekToPlay: boolean;
  /** Section 7: the "Export backup" reminder at PRE_OFFSEASON. */
  backupReminder: boolean;
  /** Section 7: a save failed for lack of space. */
  storageFull: boolean;
  /** Another tab took this league over (section 5). */
  lostLock: boolean;
  /** The slowest save of the last command, so the section 9 times can be checked on any machine. */
  lastSave: { label: string; ms: number; rows: number } | null;
}

export type OpenResult = { status: "OPEN"; view: LeagueView } | { status: "LOCKED" };

export class GameApi {
  private session: LeagueSession | null = null;
  private meta: LeagueMeta | null = null;
  private lock: HeldLock | null = null;
  private lostLock = false;
  private stopRequested = false;
  /** Commits made before the current command (for `lastSave`). */
  private commitMark = 0;
  /** Called when another tab takes the open league over. */
  onLockLost: (() => void) | null = null;
  /** The sim screen's feed (playtest 3; spec 11 section 3b): every final score and a summary per week. */
  onProgress: ((p: SimProgress) => void) | null = null;
  private simStep = 0;
  private simTotal = 0;
  /** The What-If screen's feed (Ian, 2026-12-17): both timelines' spot, record and last game, step by step. */
  onWhatIf: ((p: WhatIfProgress) => void) | null = null;
  /** The fork point being saved (it's written after the move returns, so the move isn't slowed down). */
  private forkSaving: Promise<void> = Promise.resolve();

  constructor(private readonly deps: ApiDeps) {}

  private now(): string {
    return (this.deps.now?.() ?? new Date()).toISOString();
  }

  private newId(): string {
    return this.deps.newId?.() ?? crypto.randomUUID();
  }

  // --- The league list ------------------------------------------------------------------------

  /** Section 5: every league, last played first. */
  async listLeagues(): Promise<LeagueMeta[]> {
    return (await readMetas()).sort((a, b) => (a.lastPlayedAt < b.lastPlayedAt ? 1 : a.lastPlayedAt > b.lastPlayedAt ? -1 : 0));
  }

  /** A new league, saved at once and opened (it takes the lock). `firstLeague` tells the page to ask for persistent storage (section 7). */
  async createLeague(settings: CreateLeagueSettings): Promise<{ view: LeagueView; firstLeague: boolean }> {
    const firstLeague = (await readMetas()).length === 0;
    await this.closeLeague();
    const leagueId = this.newId();
    const league = createCoreLeague(settings.seed ?? this.newId(), { userTeamId: settings.userTeamId, coach: settings.coach });
    if (settings.firing !== undefined) league.coaching.firing = settings.firing;
    if (settings.difficulty) {
      league.trades.difficulty = settings.difficulty;
      league.coaching.difficulty = settings.difficulty;
    }
    const lock = await acquireLeagueLock(this.deps.locks, leagueId, { onLost: () => this.lockLost() });
    if (!lock) throw new Error("Couldn't take the new league's lock.");
    const db = await openLeagueDb(leagueId, this.deps.dbOptions);
    let session: LeagueSession;
    try {
      session = await LeagueSession.create(db, league);
    } catch (e) {
      db.close();
      lock.release();
      await deleteLeagueDb(leagueId);
      throw e;
    }
    const created = this.now();
    const meta: LeagueMeta = {
      leagueId, name: settings.name.trim() || "My League", userTeamId: settings.userTeamId, teamName: teamName(settings.userTeamId),
      season: league.season, phase: league.phase, week: league.week, createdAt: created, lastPlayedAt: created, schemaVersion: session.schemaVersion,
    };
    await writeMeta(meta);
    this.session = session;
    this.meta = meta;
    this.lock = lock;
    this.lostLock = false;
    return { view: this.view(), firstLeague };
  }

  /**
   * The New League screen's team cards for a seed (a new random seed if none is given). Starting the
   * league with the same seed gives exactly these teams.
   */
  async previewNewLeague(seed?: string): Promise<NewLeagueView> {
    return newLeagueView(createLeagueRosters(seed?.trim() || this.newId(), null));
  }

  /** Open a league (section 5). If another tab has it, returns LOCKED unless `takeOver`. */
  async openLeague(leagueId: string, opts: { takeOver?: boolean } = {}): Promise<OpenResult> {
    if (this.meta?.leagueId === leagueId && this.session && !this.lostLock) return { status: "OPEN", view: this.view() };
    const meta = await readMeta(leagueId);
    if (!meta) throw new Error("That league doesn't exist any more.");
    await this.closeLeague();
    const lock = await acquireLeagueLock(this.deps.locks, leagueId, { steal: opts.takeOver, onLost: () => this.lockLost() });
    if (!lock) return { status: "LOCKED" };
    try {
      const db = await openLeagueDb(leagueId, this.deps.dbOptions);
      this.session = await LeagueSession.open(db);
      // Spec 14: older saves get their coaching staff on open (seeded, so it's the same every time).
      ensureStaff(this.session.league);
      refreshStaff(this.session.league);
      // Spec 16: older saves get their rival GMs on open (seeded the same way).
      gmState(this.session.league);
    } catch (e) {
      lock.release();
      throw e;
    }
    this.lock = lock;
    this.lostLock = false;
    this.meta = meta;
    // Spec 07 section 7: a reload always resumes a live Frenzy paused (nothing runs while the game is closed).
    const frenzy = this.session.league.fa?.frenzy;
    if (this.session.league.phase === "FA_FRENZY" && frenzy?.stage === "LIVE") frenzy.paused = true;
    if (meta.schemaVersion !== this.session.schemaVersion) await this.touchMeta({ schemaVersion: this.session.schemaVersion });
    return { status: "OPEN", view: this.view() };
  }

  /** Stop saving and let go of the open league. */
  async closeLeague(): Promise<void> {
    const s = this.session;
    this.session = null;
    this.live = null;
    this.meta = null;
    if (s) await s.close().catch(() => undefined);
    this.lock?.release();
    this.lock = null;
  }

  private lockLost(): void {
    // Another tab took over (section 5): stop saving at once and tell the page.
    this.lostLock = true;
    const s = this.session;
    this.session = null;
    this.lock = null;
    if (s) void s.close().catch(() => undefined);
    this.onLockLost?.();
  }

  async renameLeague(leagueId: string, name: string): Promise<LeagueMeta> {
    const meta = await readMeta(leagueId);
    if (!meta) throw new Error("That league doesn't exist any more.");
    const renamed = { ...meta, name: name.trim() || meta.name };
    await writeMeta(renamed);
    if (this.meta?.leagueId === leagueId) this.meta = renamed;
    return renamed;
  }

  /** Section 5: the user types the league's name to confirm; then its database and its list row go, nothing else. */
  async deleteLeague(leagueId: string, typedName: string): Promise<void> {
    const meta = await readMeta(leagueId);
    if (!meta) return;
    if (typedName.trim() !== meta.name) throw new Error("The name you typed doesn't match the league's name.");
    if (this.meta?.leagueId === leagueId) await this.closeLeague();
    await deleteLeagueDb(leagueId);
    await deleteMeta(leagueId);
    await deleteForksFor(leagueId).catch(() => undefined);
  }

  // --- Export and import ----------------------------------------------------------------------

  /** Section 6. Works from memory for the open league, even after a failed save. */
  async exportLeague(leagueId: string, kind: ExportKind = "FULL"): Promise<{ fileName: string; bytes: Uint8Array }> {
    const meta = await readMeta(leagueId);
    if (!meta) throw new Error("That league doesn't exist any more.");
    const open = this.meta?.leagueId === leagueId && this.session ? this.session : null;
    let rows;
    if (open) {
      rows = mergeRows(await readAllRows(open.db), splitLeague(open.league));
    } else {
      const db = await openLeagueDb(leagueId, this.deps.dbOptions);
      try {
        rows = await readAllRows(db);
      } finally {
        db.close();
      }
    }
    const season = open ? open.league.season : meta.season;
    const exportedMeta = { ...meta, ...(open ? this.liveMeta(open.league) : {}), lastExportedSeason: season };
    const bytes = await encodeDoc(exportDoc(exportedMeta, rows, kind, this.now()));
    await writeMeta(exportedMeta).catch(() => undefined);
    if (this.meta?.leagueId === leagueId) this.meta = exportedMeta;
    return { fileName: exportFileName(exportedMeta), bytes };
  }

  /** Section 6: always a new league, "<name> (imported)". Nothing is written unless the whole file checks out. */
  async importLeague(bytes: Uint8Array): Promise<LeagueMeta> {
    const doc = prepareImport(await decodeFile(bytes), this.deps.dbOptions?.upgrades, this.deps.dbOptions?.version);
    const leagueId = this.newId();
    const db = await openLeagueDb(leagueId, this.deps.dbOptions);
    try {
      await writeAllRows(db, doc.stores);
    } catch (e) {
      db.close();
      await deleteLeagueDb(leagueId);
      throw e instanceof ImportError ? e : new ImportError(`The league couldn't be saved: ${(e as Error).message}`);
    }
    db.close();
    const now = this.now();
    const { lastExportedSeason: _l, backupReminderDismissed: _d, ...base } = doc.meta;
    const meta: LeagueMeta = { ...base, leagueId, name: `${doc.meta.name} (imported)`, createdAt: now, lastPlayedAt: now, schemaVersion: doc.schemaVersion };
    await writeMeta(meta);
    return meta;
  }

  // --- Storage --------------------------------------------------------------------------------

  /** Section 7: this league's size (its stored data, QUESTIONS spec 10 item 13) and the space the browser reports. */
  async getStorageInfo(leagueId?: string): Promise<{ leagueBytes: number | null; usage: number | null; quota: number | null; persisted: boolean | null }> {
    const id = leagueId ?? this.meta?.leagueId;
    let leagueBytes: number | null = null;
    if (id) {
      const open = this.meta?.leagueId === id && this.session ? this.session : null;
      const db = open?.db ?? (await openLeagueDb(id, this.deps.dbOptions));
      try {
        leagueBytes = storedBytes(await readAllRows(db));
      } finally {
        if (!open) db.close();
      }
    }
    const est = (await this.deps.storage?.estimate?.().catch(() => undefined)) ?? {};
    const persisted = (await this.deps.storage?.persisted?.().catch(() => null)) ?? null;
    return { leagueBytes, usage: est.usage ?? null, quota: est.quota ?? null, persisted };
  }

  /** Section 7: dismiss this PRE_OFFSEASON's backup reminder, or turn it off for this league. */
  async dismissBackupReminder(leagueId: string, forever = false): Promise<void> {
    const meta = await readMeta(leagueId);
    if (!meta) return;
    const updated = forever ? { ...meta, backupReminderOff: true } : { ...meta, backupReminderDismissed: meta.season };
    await writeMeta(updated);
    if (this.meta?.leagueId === leagueId) this.meta = updated;
  }

  // --- Playing (enough to try autosave until the M11 screens) ------------------------------------

  getLeagueView(): LeagueView | null {
    return this.session && this.meta ? this.view() : null;
  }

  /** The open league, for tests and checks in the same thread. */
  get league(): League | null {
    return this.session?.league ?? null;
  }

  get openSession(): LeagueSession | null {
    return this.session;
  }

  /** Stop a multi-week sim between weeks (section 3). */
  stop(): void {
    this.stopRequested = true;
  }

  /**
   * Sim up to `weeks` weeks (or playoff rounds). Each one is a commit; the sim stops early if asked,
   * if a save fails, or if the phase has no week left.
   */
  async simWeeks(weeks: number): Promise<LeagueView> {
    return this.withUpgrades(() => this.simWeeksInner(weeks));
  }

  /**
   * Run a sim step and log the upgrade points the user's players earned in it (playtest 1 item 15):
   * the top bar shows them in one pop-up per step.
   */
  private async withUpgrades(step: () => Promise<LeagueView>): Promise<LeagueView> {
    const s = this.requireSession();
    const snap = snapshotUpgrades(s.league);
    const signSnap = snapshotSignings(s.league);
    const view = await step();
    const l = s.league;
    const when = l.phase === "REGULAR_SEASON" ? (l.week > 0 ? `Week ${l.week}` : "Before Week 1") : phaseLabel(l.phase);
    const signed = recordSignings(l, signSnap, when) !== null;
    if (recordUpgrades(l, snap, when).length || signed) {
      await s.commit("user: upgrade points");
      return this.view();
    }
    return view;
  }

  /** A sim run begins: the sim screen learns how many weeks to expect (it grows if more are played). */
  private startRun(total: number): void {
    this.simStep = 0;
    this.simTotal = total;
    const l = this.session?.league;
    if (l && total > 0) this.onProgress?.({ type: "start", total, label: nextLabel(l) });
  }

  /** Play one week, posting each final score as it lands and the week's summary after. */
  private playWeek(l: League): void {
    if (!this.onProgress) {
      advanceWeek(l);
      return;
    }
    const step = ++this.simStep;
    this.simTotal = Math.max(this.simTotal, step);
    const total = this.simTotal;
    const label = nextLabel(l);
    const seenStories = new Set((l.stories?.stories ?? []).map((x) => x.id));
    const seenTrades = new Set(l.trades.news.map((n) => n.tradeId));
    const played: Game[] = [];
    // "Sim rest of week" after Kick off: your game was played already. The week's summary still shows it.
    const earlierId = l.midWeek?.gameId;
    const earlier = earlierId ? [...l.games, ...l.preseasonGames].find((g) => g.id === earlierId && g.result) : undefined;
    if (earlier) played.push(earlier);
    const ctx = new ViewContext(l);
    this.onProgress({ type: "slate", step, total, label, games: simSlate(ctx) });
    setGameHook(l, (g) => {
      played.push(g);
      this.onProgress?.({ type: "game", step, total, label, score: simScore(ctx, g) });
    });
    try {
      advanceWeek(l);
    } finally {
      setGameHook(l, null);
    }
    const stories = (l.stories?.stories ?? []).filter((x) => !seenStories.has(x.id));
    const trades = l.trades.news.filter((n) => !seenTrades.has(n.tradeId)).map((n) => n.parts.map((p) => (typeof p === "string" ? p : p.label)).join(""));
    this.onProgress({ type: "week", step, total, week: simWeek(new ViewContext(l), label, played, stories, trades) });
  }

  private async simWeeksInner(weeks: number): Promise<LeagueView> {
    const s = this.requireSession();
    this.commitMark = s.commits.length;
    this.stopRequested = false;
    this.startRun(Math.min(weeks, weeksLeft(s.league)));
    for (let i = 0; i < weeks && hasWeekToPlay(s.league); i++) {
      // Playtest 5: an injured reserve or over-53 pop-up holds the sim until the user fixes his roster.
      if (userRosterGate(s.league)) break;
      this.playWeek(s.league);
      await s.flush();
      await this.touchMeta(this.liveMeta(s.league));
      if (this.stopRequested || this.lostLock) break;
      await yieldToEvents();
    }
    return this.view();
  }

  /** Finish this phase (its weeks first) and enter the next: a commit after every week and step. */
  async advance(): Promise<LeagueView> {
    return this.withUpgrades(() => this.advanceInner());
  }

  private async advanceInner(fresh = true): Promise<LeagueView> {
    const s = this.requireSession();
    this.commitMark = s.commits.length;
    this.stopRequested = false;
    if (fresh) this.startRun(weeksLeft(s.league));
    while (hasWeekToPlay(s.league)) {
      if (userRosterGate(s.league)) break;
      this.playWeek(s.league);
      await s.flush();
      if (this.stopRequested || this.lostLock) return this.view();
      await yieldToEvents();
    }
    // Playtest 5: an injured reserve or over-53 pop-up (cut-down day too) holds the sim until the user
    // fixes his roster himself.
    if (userRosterGate(s.league)) {
      await s.flush();
      await this.touchMeta(this.liveMeta(s.league));
      return this.view();
    }
    // Entering the Super Bowl phase plays the game: the sim screen shows its final like any week's.
    const played: Game[] = [];
    if (this.onProgress) setGameHook(s.league, (g) => played.push(g));
    try {
      advancePhase(s.league);
    } finally {
      if (this.onProgress) setGameHook(s.league, null);
    }
    if (played.length && this.onProgress) {
      const step = ++this.simStep;
      this.simTotal = Math.max(this.simTotal, step);
      this.onProgress({ type: "week", step, total: this.simTotal, week: simWeek(new ViewContext(s.league), gameLabel(played[0]!), played, [], []) });
    }
    this.onProgress?.({ type: "phase", label: phaseLabel(s.league.phase) });
    await s.flush();
    await this.touchMeta(this.liveMeta(s.league));
    return this.view();
  }

  /**
   * The Advance menu (spec 11 section 3). "game" plays until the user's team has played once more
   * (two weeks over a bye); "phase" finishes this phase and enters the next. Each week is a commit.
   */
  async advanceTo(target: AdvanceTarget): Promise<LeagueView> {
    return this.withUpgrades(() => this.advanceToInner(target));
  }

  private async advanceToInner(target: AdvanceTarget): Promise<LeagueView> {
    if (target === "phase") return this.advanceInner();
    if (target === "draftPick" || target === "myPick" || target === "roundEnd" || target === "draftEnd") return this.simDraft(target);
    const s = this.requireSession();
    const l = s.league;
    if (target === "nextWeek") {
      // "Advance to Week N+1" (playtest 1 item 5): expiries happen here; nothing is played.
      this.commitMark = s.commits.length;
      beginWeek(l);
      await s.flush();
      await this.touchMeta(this.liveMeta(l));
      return this.view();
    }
    if (target === "game") return this.playMyGame();
    // The sim screen's estimate: the weeks to the deadline, to the end, or one week.
    this.startRun(target === "deadline" ? Math.max(0, SIM_TO_DEADLINE_STOPS_AFTER_WEEK - l.week) : target === "regularSeasonEnd" ? weeksLeft(l) : 1);
    this.commitMark = s.commits.length;
    this.stopRequested = false;
    const done = (): boolean => {
      if (target === "week" || target === "weekAndAdvance") return true;
      if (target === "deadline") return l.week >= SIM_TO_DEADLINE_STOPS_AFTER_WEEK;
      return false;
    };
    while (hasWeekToPlay(l)) {
      if (target === "deadline" && l.week >= SIM_TO_DEADLINE_STOPS_AFTER_WEEK) break;
      if (userRosterGate(l)) break;
      this.playWeek(l);
      await s.flush();
      await this.touchMeta(this.liveMeta(l));
      if (this.stopRequested || this.lostLock || done()) break;
      await yieldToEvents();
    }
    // "Sim it and advance" (Ian's week-to-week notes v1): the game is played, then the next week opens.
    if (target === "weekAndAdvance" && !this.stopRequested && !this.lostLock && l.phase === "REGULAR_SEASON" && hasWeekToPlay(l)) {
      beginWeek(l);
      this.onProgress?.({ type: "phase", label: `Week ${l.week + 1}` });
      await s.flush();
      await this.touchMeta(this.liveMeta(l));
    }
    return this.view();
  }

  /**
   * "Sim game" / "Kick off" (Ian, 2026-12-09): play only the user's game. The rest of the week waits for
   * "Sim rest of week". From the Week 1 preview after the preseason games, the preseason finishes first
   * (its cut to 53 runs as usual, playtest 1 bug 2). On a bye the bye week is simmed first; the screens
   * say so before they call this.
   */
  private async playMyGame(): Promise<LeagueView> {
    const s = this.requireSession();
    const l = s.league;
    this.commitMark = s.commits.length;
    this.stopRequested = false;
    this.startRun(userGameThisWeek(l) ? 1 : 2);
    if (l.phase === "PRESEASON" && !hasWeekToPlay(l)) {
      await this.advanceInner(false);
      if (this.stopRequested || this.lostLock) return this.view();
    }
    for (let i = 0; i < 3 && hasWeekToPlay(l) && !userGameThisWeek(l); i++) {
      if (userRosterGate(l)) return this.view();
      this.playWeek(l);
      await s.flush();
      await this.touchMeta(this.liveMeta(l));
      if (this.stopRequested || this.lostLock) return this.view();
      await yieldToEvents();
    }
    if (!userGameThisWeek(l) || userRosterGate(l)) return this.view();
    this.playMine(l);
    await s.flush();
    await this.touchMeta(this.liveMeta(l));
    return this.view();
  }

  /** Play the user's game alone, posting it to the sim screen as a one-game week. */
  private playMine(l: League): void {
    if (!this.onProgress) {
      playUserGame(l);
      return;
    }
    const step = ++this.simStep;
    this.simTotal = Math.max(this.simTotal, step);
    const total = this.simTotal;
    const label = nextLabel(l);
    const played: Game[] = [];
    const ctx = new ViewContext(l);
    this.onProgress({ type: "slate", step, total, label, games: simSlate(ctx).filter((g) => g.user) });
    setGameHook(l, (g) => {
      played.push(g);
      this.onProgress?.({ type: "game", step, total, label, score: simScore(ctx, g) });
    });
    try {
      playUserGame(l);
    } finally {
      setGameHook(l, null);
    }
    this.onProgress({ type: "week", step, total, week: simWeek(new ViewContext(l), label, played, [], []) });
  }

  /**
   * The Draft Room's "Sim to my pick" and "Sim rest of draft" (spec 11 section 5.13): a save after
   * every pick (QUESTIONS spec 10 item 30). A pick changes only the league row and pick ownership;
   * the last one (rookies sign, UDFAs join the pool) compares everything.
   */
  private async simDraft(target: "draftPick" | "myPick" | "roundEnd" | "draftEnd"): Promise<LeagueView> {
    const s = this.requireSession();
    const l = s.league;
    this.commitMark = s.commits.length;
    this.stopRequested = false;
    let first = true;
    const round = roundOnClock(l);
    // Playtest 4: one pick, to the user's next pick, to the end of this round, or to the end.
    const more = () =>
      target === "draftEnd" ? true
      : target === "draftPick" ? first
      : target === "roundEnd" ? roundOnClock(l) === round
      : first || !userOnClock(l);
    while (l.liveDraft && more()) {
      // "Sim to my pick" while on the clock means: let the game pick for me, then on to my next one.
      first = false;
      draftTurn(l);
      await s.commit(`DRAFT: pick ${l.liveDraft?.selections.length ?? "last"}`, l.liveDraft ? DRAFT_PICK_SCOPE : undefined);
      if (this.stopRequested || this.lostLock) break;
      if (l.liveDraft && l.liveDraft.selections.length % 8 === 0) await yieldToEvents();
    }
    await this.touchMeta(this.liveMeta(l));
    return this.view();
  }

  /** A screen's command (spec 11 section 7), committed on its own. */
  async act<N extends ActionName>(name: N, ...args: ActionArgs<N>): Promise<ActionResult<N>> {
    const fn = ACTIONS[name] as (l: League, ...a: unknown[]) => ActionResult<N>;
    const undoable = UNDOABLE[name];
    const forkable = FORK_ACTIONS.has(name);
    if (!undoable && !forkable) return this.userCommand(name, (l) => fn(l, ...args));
    // QA pass 2026-12-09: a release, trade, practice squad move, tag or staff change can be undone
    // until anything else changes the league (a sim, another move).
    const before = undoSnapshot(this.requireSession().league);
    const out = await this.userCommand(name, (l) => fn(l, ...args));
    // The What-If Machine (2026-12-17): a trade or a draft pick keeps the league from just before it.
    const forkId = forkable ? this.saveFork(name, args as unknown[], out, before) : null;
    if (!undoable) return out;
    const label = undoable(out as unknown, args as unknown[]);
    this.undoState = label ? { label, before, mark: this.requireSession().changeCount, forkId } : null;
    return out;
  }

  /**
   * Keep a fork point for this move, if it is one. The copy is turned into text at once (an undo can
   * hand the copy's objects back to the live league); packing and writing it run in the background.
   */
  private saveFork(name: ActionName, args: unknown[], out: unknown, before: League): string | null {
    const s = this.session;
    const leagueId = this.meta?.leagueId;
    if (!s || !leagueId) return null;
    let meta: ForkMeta | null = null;
    try {
      meta = forkFromMove(name, args, out, before, s.league);
    } catch {
      meta = null;
    }
    if (!meta) return null;
    const id = this.newId();
    const json = JSON.stringify(before);
    const createdAt = this.now();
    const fork = { id, leagueId, createdAt, meta };
    this.forkSaving = this.forkSaving.then(async () => putFork(fork, await packLeague(json))).catch(() => undefined);
    return id;
  }

  // --- The What-If Machine (Ian, 2026-12-17) --------------------------------------------------------

  /** The open league's fork points, newest first. */
  async whatIfList(): Promise<{ forks: ForkListItem[]; horizons: { value: number; season: number }[]; userTeamId: string | null }> {
    const s = this.requireSession();
    await this.forkSaving;
    const forks = await listForks<ForkMeta>(this.meta!.leagueId);
    return {
      forks: forks.map((f) => ({
        id: f.id, createdAt: f.createdAt, kind: f.meta.kind, title: f.meta.title, when: f.meta.when, season: f.meta.season,
        gave: f.meta.gave, got: f.meta.got, choices: f.meta.choices, partnerId: f.meta.partnerId, last: f.meta.last ?? null,
      })),
      horizons: WHATIF_HORIZONS.map((h) => ({ value: h, season: s.league.season + h })),
      userTeamId: s.league.userTeamId,
    };
  }

  /**
   * Replay a fork point down both paths to the end of the season `horizon` seasons from now. Progress
   * goes to onWhatIf after every step; Stop ends it early. The result is kept with the fork point.
   */
  async whatIfRun(forkId: string, choiceId: string, horizon: number): Promise<WhatIfResult> {
    const s = this.requireSession();
    if (!(WHATIF_HORIZONS as readonly number[]).includes(horizon)) throw new Error("That isn't one of the replay lengths.");
    await this.forkSaving;
    const fork = await getFork<ForkMeta>(forkId);
    const bytes = await getSnapshot(forkId);
    if (!fork || !bytes || fork.leagueId !== this.meta?.leagueId) throw new Error("That fork point is gone.");
    const copies: [League, League] = [await unpackLeague<League>(bytes), await unpackLeague<League>(bytes)];
    this.stopRequested = false;
    try {
      const result = await runWhatIf({
        forkId, meta: fork.meta, copies, choiceId, real: s.league, horizon, now: this.now(),
        onProgress: (p) => this.onWhatIf?.(p),
        stopped: () => this.stopRequested || this.lostLock,
        yieldNow: yieldToEvents,
      });
      await updateFork({ ...fork, meta: { ...fork.meta, last: result } });
      return result;
    } catch (e) {
      if (e instanceof WhatIfStopped) throw new Error("Replay stopped.");
      throw e;
    }
  }

  /** Forget a fork point. */
  async whatIfDelete(forkId: string): Promise<void> {
    const fork = await getFork(forkId);
    if (fork && fork.leagueId === this.meta?.leagueId) await deleteFork(forkId);
  }

  /** What "Undo" would take back right now, or null. */
  async undoInfo(): Promise<{ label: string } | null> {
    const s = this.session;
    if (!s || !this.undoState || this.undoState.mark !== s.changeCount) return null;
    return { label: this.undoState.label };
  }

  /** Take back the last undoable move (QA pass 2026-12-09). Returns what was undone, or throws. */
  async undo(): Promise<string> {
    const s = this.requireSession();
    const u = this.undoState;
    if (!u || u.mark !== s.changeCount) {
      this.undoState = null;
      throw new Error("Nothing to undo: the league has moved on since that move.");
    }
    this.undoState = null;
    if (this.live && !this.live.committed) this.live = null;
    restoreLeague(s.league, u.before);
    // An undone trade never happened: its fork point goes too.
    if (u.forkId) {
      const id = u.forkId;
      this.forkSaving = this.forkSaving.then(() => deleteFork(id)).catch(() => undefined);
    }
    await s.commit(`user: undo ${u.label}`);
    await s.flush();
    return u.label;
  }

  private undoState: { label: string; before: League; mark: number; forkId?: string | null } | null = null;

  /** A screen's view model (spec 11 section 7). */
  // --- The slow play-by-play sim (2026-11-29; QUESTIONS spec 11 "Slow sim") ----------------------------

  /** The live game on screen. Kept in memory only: the league itself keeps the user's calls until it plays the game. */
  private live: LiveSession | null = null;

  /**
   * Start watching (coach = false) or coaching the user's next game live. Watching records the game right
   * away (it is the same game a quick sim plays); coaching records it when it ends. Opening the same game
   * again picks up where it was.
   */
  async liveStart(gameId: string, coach: boolean): Promise<LiveView> {
    const s = this.requireSession();
    const l = s.league;
    if (this.live?.game.id === gameId && (this.live.coach === coach || this.live.committed)) return this.liveView();
    const g = [...l.preseasonGames, ...l.games].find((x) => x.id === gameId);
    if (!g) throw new Error("That game isn't in this season's schedule.");
    if (g.result) throw new Error("This game has already been played.");
    // Playtest 5: like a sim, a live game waits for the roster pop-up (sign for IR, or cut to 53).
    if (userRosterGate(l)) throw new Error("Fix your roster first: sign or release players in the pop-up.");
    if (this.live?.game.id === gameId) setCoachPlan(l, gameId, null);
    const setup = setupLiveGame(l);
    if (!setup || setup.game.id !== gameId) throw new Error("This isn't your team's next game. Play the games before it first.");
    const ctx = new ViewContext(l);
    const edge = pregameEdge(ctx.teamOvr(g.homeId).team, ctx.teamOvr(g.awayId).team, g.neutralSite);
    const teamId = coach ? l.userTeamId : null;
    const run = runLive(setup.input, () => rngFor(l.seed, "game", gameId), { teamId, calls: [] });
    this.live = { game: setup.game, input: setup.input, coach, userTeamId: l.userTeamId, calls: [], run, edge, committed: false, recorded: null };
    if (!coach) await this.liveCommit();
    return this.liveView();
  }

  /** The live game as it stands, or null if none is open for this game. */
  async liveGet(gameId: string): Promise<LiveView | null> {
    return this.live?.game.id === gameId ? this.liveView() : null;
  }

  /** Coach mode: the user's call for the waiting snap. */
  async liveCall(call: LiveCall): Promise<LiveView> {
    return this.liveStep(call, null);
  }

  /** Coach mode: let the coach call every snap until the next drive, quarter, the last two minutes or the end. */
  async liveSkip(target: SkipTarget): Promise<LiveView> {
    return this.liveStep(null, target);
  }

  /** The box score and player grades after the first `plays` plays. */
  async liveStats(plays: number): Promise<LiveStatsView> {
    const s = this.requireSession();
    const lv = this.requireLive();
    const run = runLive(lv.input, () => rngFor(s.league.seed, "game", lv.game.id), {
      teamId: lv.coach ? lv.userTeamId : null, calls: lv.calls, skip: { target: "end" }, stopAfterPlays: Math.max(1, plays),
    });
    return liveStatsView(new ViewContext(s.league), lv, run);
  }

  private requireLive(): LiveSession {
    if (!this.live) throw new Error("No live game is on. Start it again from the game preview.");
    return this.live;
  }

  private async liveStep(call: LiveCall | null, skip: SkipTarget | null): Promise<LiveView> {
    const s = this.requireSession();
    const lv = this.requireLive();
    if (lv.committed || lv.run.done || !lv.run.pending) return this.liveView();
    const calls = call ? [...lv.calls, call] : lv.calls;
    lv.run = runLive(lv.input, () => rngFor(s.league.seed, "game", lv.game.id), {
      teamId: lv.userTeamId, calls, skip: skip ? { target: skip, from: lv.run.pending } : null,
    });
    lv.calls = lv.run.calls;
    // The league keeps the calls so far: if the user leaves and plays on, the coach finishes this game.
    if (lv.userTeamId) setCoachPlan(s.league, lv.game.id, { teamId: lv.userTeamId, calls: lv.calls });
    if (lv.run.done) await this.liveCommit();
    return this.liveView();
  }

  /** Record the live game: the league plays to it ("Play game") with the user's calls, quietly (no sim screen). */
  private async liveCommit(): Promise<void> {
    const s = this.requireSession();
    const lv = this.requireLive();
    const l = s.league;
    if (lv.coach && lv.userTeamId) setCoachPlan(l, lv.game.id, { teamId: lv.userTeamId, calls: lv.calls });
    const progress = this.onProgress;
    this.onProgress = null;
    try {
      await this.advanceTo("game");
    } finally {
      this.onProgress = progress;
      setCoachPlan(l, lv.game.id, null);
    }
    this.liveSync();
  }

  /** Notice the league having played the game (here or elsewhere) and whether its final matches. */
  private liveSync(): void {
    const lv = this.live;
    const l = this.session?.league;
    if (!lv || !l) return;
    const g = [...l.preseasonGames, ...l.games].find((x) => x.id === lv.game.id);
    if (!g?.result) return;
    lv.committed = true;
    const r = lv.run.result;
    lv.recorded = !lv.run.done || g.result.homeScore !== r.homeScore || g.result.awayScore !== r.awayScore ? { home: g.result.homeScore, away: g.result.awayScore } : null;
  }

  private liveView(): LiveView {
    const s = this.requireSession();
    this.liveSync();
    return liveView(new ViewContext(s.league), this.requireLive());
  }

  // --- Share links (Ian 2026-12-17, "Your league in a link"; QUESTIONS "Share links") ----------------------

  /** The replay or head-to-head game opened from a link (no league needed). */
  private shared: ShareSession | null = null;
  /** The league a friend with no league of his own picks a head-to-head team from (built once). */
  private stock: League | null = null;

  private requireShared(): ShareSession {
    if (!this.shared) throw new Error("Open the link again.");
    return this.shared;
  }

  /** Open a replay or head-to-head link. `moves` is a short move link's calls for a game this browser already has. */
  async shareOpen(code: string, opts: { me?: DuelSide | null; moves?: string | null; alt?: string | null } = {}): Promise<ShareView | ChallengeView> {
    this.shared = ShareSession.open(code, opts);
    return this.shared.view();
  }

  async shareGet(): Promise<ShareView | ChallengeView> {
    return this.requireShared().view();
  }

  /** Head to head: which coach this browser is. */
  async shareSide(side: DuelSide): Promise<ShareView | ChallengeView> {
    const s = this.requireShared();
    s.setSide(side);
    return s.view();
  }

  async shareCall(call: LiveCall): Promise<ShareView | ChallengeView> {
    const s = this.requireShared();
    s.call(call);
    return s.view();
  }

  async shareSkip(target: SkipTarget): Promise<ShareView | ChallengeView> {
    const s = this.requireShared();
    s.skip(target);
    return s.view();
  }

  async shareStats(plays: number): Promise<LiveStatsView> {
    return this.requireShared().stats(plays);
  }

  /** A team as a head-to-head side: its 53 (depth chart first, then the best by OVR) and its plan. */
  private duelTeam(l: League, teamId: string, name: string): ShareTeam {
    const team = l.teams.find((t) => t.id === teamId);
    if (!team) throw new Error("That team isn't in this league.");
    const all = rostersByTeam(l.players).get(teamId) ?? [];
    const onChart = new Set(Object.values(team.depthChart).flatMap((ids) => ids ?? []));
    const roster = [...all].sort((a, b) => Number(onChart.has(b.id)) - Number(onChart.has(a.id)) || b.ovr - a.ovr || (a.id < b.id ? -1 : 1)).slice(0, Math.max(ROSTER_MAX_SEASON, onChart.size));
    const input = teamInput(team, roster);
    return { ...input, team: { ...team }, coachName: name.trim().slice(0, 24) || undefined };
  }

  private shortId(): string {
    return this.newId().replace(/-/g, "").slice(0, 12);
  }

  /** Challenge a friend with your team as it is today: returns the link code. */
  async shareChallenge(name: string): Promise<{ code: string; id: string; title: string }> {
    const l = this.requireSession().league;
    if (!l.userTeamId) throw new Error("Pick a team first.");
    const g = newChallenge(this.duelTeam(l, l.userTeamId, name), { id: this.shortId(), season: l.season });
    return { code: encodeShare(g), id: g.id, title: `${g.home.team.abbrev} vs ?` };
  }

  /** Take the open challenge with your team in the open league. */
  async shareAcceptLeague(name: string): Promise<ShareView | ChallengeView> {
    const l = this.requireSession().league;
    if (!l.userTeamId) throw new Error("This league has no team of yours.");
    const s = this.requireShared();
    s.accept(this.duelTeam(l, l.userTeamId, name), acceptChallenge);
    return s.view();
  }

  private stockLeague(): League {
    if (!this.stock) this.stock = createCoreLeague(SHARE_LINKS.stockSeed);
    return this.stock;
  }

  /** The 32 teams a friend without a league can pick from. */
  async shareStockTeams(): Promise<ShareTeamCard[]> {
    const l = this.stockLeague();
    const byId = new Map(l.players.map((p) => [p.id, p]));
    return l.teams
      .map((t) => {
        const ovr = computeTeamOvr(t.depthChart, byId);
        return { side: "away" as const, name: `${t.city} ${t.nickname}`, city: t.city, abbrev: t.abbrev, teamId: t.id, colors: t.colors, coach: null, ovr: ovr.team, offense: ovr.offense, defense: ovr.defense };
      })
      .sort((a, b) => b.ovr - a.ovr || a.name.localeCompare(b.name));
  }

  /** Take the open challenge with one of the stock teams. */
  async shareAcceptStock(teamId: string, name: string): Promise<ShareView | ChallengeView> {
    const s = this.requireShared();
    s.accept(this.duelTeam(this.stockLeague(), teamId, name), acceptChallenge);
    return s.view();
  }

  /** Same two teams again, sides swapped, a new seed: returns the new link code. */
  async shareRematch(): Promise<{ code: string; id: string; title: string }> {
    const s = this.requireShared();
    const g = duelRematch(s.game, this.shortId());
    return { code: encodeShare(g), id: g.id, title: `${g.home.team.abbrev} vs ${g.away!.team.abbrev}` };
  }

  async getView<N extends ViewName>(name: N, params?: ViewParams<N>): Promise<ViewResult<N>> {
    const s = this.requireSession();
    const build = VIEWS[name] as (ctx: ViewContext, p: unknown) => unknown;
    return (await build(new ViewContext(s.league), params)) as ViewResult<N>;
  }

  // --- User commands (section 3: a commit after each) ------------------------------------------
  // The Milestone 11 screens add their commands (signings, trades, depth chart, scouting, camps,
  // CSP) through `userCommand`, so each one commits on its own.

  /** Run one user command on the open league, then commit. */
  async userCommand<T>(label: string, fn: (league: League) => T): Promise<T> {
    const s = this.requireSession();
    const out = fn(s.league);
    // The press reacts to the user's moves at once (playtest 3 stories).
    reactToUserMoves(s.league);
    await s.commit(`user: ${label}`);
    return out;
  }

  /** Settings change (spec 11 section 5.22), saved at once. Missing values keep what they were. */
  async updateSettings(settings: SettingsChange): Promise<LeagueView> {
    await this.userCommand("settings", (l) => {
      if (settings.difficulty) {
        l.trades.difficulty = settings.difficulty;
        l.coaching.difficulty = settings.difficulty;
      }
      if (settings.firing !== undefined) l.coaching.firing = settings.firing;
      const { difficulty: _d, firing: _f, ...rest } = settings;
      l.settings = { ...(l.settings ?? {}), ...rest };
    });
    return this.view();
  }

  /** Start the user's Frenzy (spec 07 section 7). */
  async startFrenzy(): Promise<LeagueView> {
    await this.userCommand("start the Frenzy", startFrenzy);
    return this.view();
  }

  /** One Frenzy tick, committed on its own (section 3). */
  async frenzyTick(): Promise<{ view: LeagueView; ticksRemaining: number | null }> {
    const s = this.requireSession();
    await s.commit("FA_FRENZY: tick", runFrenzyTick(s.league));
    return { view: this.view(), ticksRemaining: s.league.fa?.frenzy.ticksRemaining ?? null };
  }

  /** The last commits' timings (the section 9 speed checks). */
  getCommitStats(): { label: string; rows: number; diffMs: number; writeMs: number }[] {
    return this.session ? [...this.session.commits] : [];
  }

  getOpenTimings(): { readMs: number; joinMs: number } | null {
    return this.session?.openTimings ?? null;
  }

  /** Section 9: one past season's stats, sorted in the worker through the season index. */
  async getSeasonStats(season: number, sortBy = "passYds"): Promise<Record<string, unknown>[]> {
    const s = this.requireSession();
    const rows = await readSeasonStats(s.db, season);
    return rows.filter((r) => r.po === 0).sort((a, b) => ((b[sortBy] as number) ?? 0) - ((a[sortBy] as number) ?? 0));
  }

  private requireSession(): LeagueSession {
    if (this.lostLock) throw new Error("This league was opened elsewhere.");
    if (!this.session) throw new Error("No league is open.");
    if (this.session.failure) throw this.session.failure;
    this.session.ensureSnapshot();
    return this.session;
  }

  private liveMeta(l: League): Partial<LeagueMeta> {
    return { season: l.season, phase: l.phase, week: l.week, userTeamId: l.userTeamId, teamName: teamName(l.userTeamId), lastPlayedAt: this.now() };
  }

  private async touchMeta(update: Partial<LeagueMeta>): Promise<void> {
    if (!this.meta) return;
    this.meta = { ...this.meta, ...update };
    // The list row is in its own database, so it's written after the league's commit (best effort).
    await writeMeta(this.meta).catch(() => undefined);
  }

  private view(): LeagueView {
    const s = this.session!;
    const l = s.league;
    const meta = this.meta!;
    return {
      meta,
      season: l.season,
      phase: l.phase,
      week: l.week,
      stepsPending: l.phaseStep !== null,
      hasWeekToPlay: hasWeekToPlay(l),
      backupReminder: backupReminderDue(meta, l),
      storageFull: s.storageFull,
      lostLock: this.lostLock,
      lastSave: slowest(s.commits.slice(this.commitMark)),
    };
  }
}

const DRAFT_PICK_SCOPE: DiffScope = { stores: new Set<StoreName>(["league", "teams", "draftPicks"]), players: new Set() };

const TICK_STORES: ReadonlySet<StoreName> = new Set(["league", "teams", "draftPicks", "coaches", "freeAgency", "trades", "transactions", "news"]);

/**
 * One Frenzy tick, and what its commit must compare. A tick changes the free agency state, teams,
 * picks and trade records, and only the players it signs, cuts, claims or trades, which are all in
 * the transaction log, so only those are compared (section 9: a tick commit under 100 ms).
 * Phase steps and game days compare everything.
 */
export function runFrenzyTick(l: League): DiffScope {
  const fromN = l.transactions.seq;
  frenzyTick(l);
  return { stores: TICK_STORES, players: new Set(l.transactions.entries.filter((t) => t.n > fromN).map((t) => t.playerId)) };
}

function slowest(commits: readonly { label: string; rows: number; diffMs: number; writeMs: number }[]): LeagueView["lastSave"] {
  let best: LeagueView["lastSave"] = null;
  for (const c of commits) {
    const ms = Math.round(c.diffMs + c.writeMs);
    if (!best || ms > best.ms) best = { label: c.label, ms, rows: c.rows };
  }
  return best;
}

/** Section 7: at PRE_OFFSEASON, if the league hasn't been exported in the last season. */
export function backupReminderDue(meta: LeagueMeta, league: Pick<League, "phase" | "season">): boolean {
  if (league.phase !== "PRE_OFFSEASON" || meta.backupReminderOff || meta.backupReminderDismissed === league.season) return false;
  return (meta.lastExportedSeason ?? FIRST_SEASON - 1) < league.season - 1;
}

/** The stored data's size (QUESTIONS spec 10 item 13). */
export function storedBytes(rows: Record<string, unknown[]>): number {
  let n = 0;
  for (const list of Object.values(rows)) for (const r of list) n += JSON.stringify(r).length;
  return n;
}

function teamName(teamId: string | null): string {
  const t = teamInfo(teamId);
  return t ? `${t.city} ${t.nickname}` : "No team";
}

/** Let other messages (Stop, a lock take-over) in between weeks. */
function yieldToEvents(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}


// --- Undo (QA pass 2026-12-09) ------------------------------------------------------------------------

type UndoLabel = (result: unknown, args: unknown[]) => string | null;
const okString = (label: string): UndoLabel => (r) => (r === null || r === undefined ? label : null);

/** Moves that can be undone, and how each one names itself (null: the move didn't happen, nothing to undo). */
const UNDOABLE: Partial<Record<ActionName, UndoLabel>> = {
  releasePlayer: okString("release"),
  releasePlayers: (r) => ((r as { released: string[] }).released.length ? `release of ${(r as { released: string[] }).released.length} player${(r as { released: string[] }).released.length === 1 ? "" : "s"}` : null),
  psRelease: okString("practice squad release"),
  psSign: okString("practice squad signing"),
  psPromote: okString("promotion"),
  signToRoster: okString("signing"),
  signStaffPick: okString("signing"),
  proposeTrade: (r) => ((r as { accepted: boolean }).accepted ? "trade" : null),
  respondToOffer: (r, a) => (a[1] === true && (r as { accepted: boolean }).accepted ? "trade" : null),
  tagPlayer: okString("franchise tag"),
  fireCoordinator: okString("firing"),
  hireCoordinator: okString("hiring"),
  setScheme: okString("scheme change"),
  autoDepth: () => "auto depth chart",
  autoUpgradeAll: (r) => ((r as { points: number }).points ? "auto upgrade" : null),
  boardFromWarRoom: okString("board from the war room"),
};

/**
 * A copy of the league to undo back to. Finished games never change, so they're shared rather than
 * copied (that keeps the copy quick and lets storage keep its cached rows for them).
 */
function undoSnapshot(l: League): League {
  const finished = (gs: League["games"]) => gs.map((g) => (g.result ? g : structuredClone(g)));
  const { games, preseasonGames, ...rest } = l;
  return { ...structuredClone(rest), games: finished(games), preseasonGames: finished(preseasonGames) } as League;
}

/** Put the league back as it was, in place (the session and its hooks keep the same league object). */
function restoreLeague(l: League, before: League): void {
  const target = l as unknown as Record<string, unknown>;
  for (const k of Object.keys(target)) if (!(k in before)) delete target[k];
  Object.assign(target, before);
}
