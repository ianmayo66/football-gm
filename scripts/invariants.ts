// League invariants over several seasons, with a user team: rosters, money, ratings, depth charts,
// box scores. Prints every broken rule once (with a count). Usage: npx tsx scripts/invariants.ts [seed] [seasons] [userTeam]
import { advancePhase, advanceWeek, beginWeek, createLeague, hasWeekToPlay, type League } from "../src/core/league/league";
import { ROSTER_MAX_OFFSEASON, ROSTER_MAX_SEASON, PRACTICE_SQUAD_MAX, PRACTICE_SQUAD_INTL_EXTRA } from "../src/config/config";
import { capRoom } from "../src/core/contracts/cap";
import { capClock } from "../src/core/league/contractSteps";
import { RATING_KEYS } from "../src/core/model/ratings";
import { isLongInjured } from "../src/core/freeAgency/offers";
import { contractProblems } from "../src/core/contracts/money";
import type { Game } from "../src/core/league/types";
import { ACTIONS } from "../src/worker/actions";
import { rngFor } from "../src/core/rng";
import { DEPTH_TAB_IDS } from "../src/core/sim/depthChart";
import { extensionTerms } from "../src/core/league/userContracts";
import { offerContract } from "../src/core/freeAgency/offers";
import { minimumSalary } from "../src/core/contracts/money";
import { faContext } from "../src/core/league/faSteps";
import { releasePlayers, signStaffPick, suggestedCuts, userRosterGate } from "../src/core/league/userRoster";

/** Answer the user's roster pop-up the way the staff would (like a player pressing the suggested buttons). A gate that can't be cleared is a stuck state. */
function answerGate(l: League, where: string): void {
  for (let i = 0; i < 12; i++) {
    const gate = userRosterGate(l);
    if (!gate) return;
    if (gate.kind === "OVER") {
      const cuts = suggestedCuts(l);
      if (!cuts.length) return bad("STUCK: over-53 pop-up with no suggested cuts", `${where} ${gate.active}`);
      const r = releasePlayers(l, cuts);
      if (!r.released.length) return bad("STUCK: over-53 pop-up and the suggested cuts all fail", `${where} ${r.failed[0]?.why}`);
    } else {
      const why = signStaffPick(l);
      if (why) return bad("STUCK: sign pop-up but the staff pick can't be signed", `${where} ${why}`);
    }
  }
  if (userRosterGate(l)) bad("STUCK: roster pop-up still open after 12 answers", where);
}

const seed = process.argv[2] ?? "inv";
/** FUZZ=n: the user team makes n random moves (cuts, signings, trades, depth, plans...) before every step. */
const FUZZ = Number(process.env.FUZZ ?? 0);
const seasons = Number(process.argv[3] ?? 3);
const user = process.argv[4] === "none" ? null : (process.argv[4] ?? "DAL");
const found = new Map<string, { n: number; first: string }>();
function bad(rule: string, where: string): void {
  const f = found.get(rule);
  if (f) f.n++;
  else {
    found.set(rule, { n: 1, first: where });
    console.log(`  !! ${rule}  @ ${where}`);
  }
}

function deepNumbers(x: unknown, path: string, where: string, seen = new Set<unknown>()): void {
  if (typeof x === "number") {
    if (!Number.isFinite(x)) bad(`non-finite number at ${path.replace(/\[\d+\]/g, "[]").replace(/\.[A-Za-z0-9_-]*\d[A-Za-z0-9_-]*(?=\.|$)/g, ".<id>")}`, `${where} ${path}`);
    return;
  }
  if (!x || typeof x !== "object" || seen.has(x)) return;
  seen.add(x);
  if (Array.isArray(x)) x.forEach((v, i) => deepNumbers(v, `${path}[${i}]`, where, seen));
  else for (const [k, v] of Object.entries(x)) deepNumbers(v, `${path}.${k}`, where, seen);
}

const checkedGames = new Set<string>();
function checkGame(g: Game, where: string): void {
  if (!g.result || checkedGames.has(g.id)) return;
  checkedGames.add(g.id);
  const r = g.result;
  const w = `${where} game ${g.id}`;
  if (!Number.isInteger(r.homeScore) || r.homeScore < 0 || !Number.isInteger(r.awayScore) || r.awayScore < 0) bad("score not a whole number >= 0", w);
  if (r.homeScore === 1 || r.awayScore === 1) bad("a score of 1", w);
  if (g.kind !== "REGULAR" && g.kind !== "PRESEASON" && r.homeScore === r.awayScore) bad("playoff game tied", w);
  const d = r.details;
  if (!d) return;
  // Every touchdown shows as a play where that team's score jumps by 6 (the scoring summary relies on it).
  if (d.plays.length) {
    let ph = 0, pa = 0, tdH = 0, tdA = 0;
    for (const pl of d.plays) {
      if (pl.homeScore - ph >= 6) tdH++;
      if (pl.awayScore - pa >= 6) tdA++;
      ph = pl.homeScore; pa = pl.awayScore;
    }
    if (tdH !== d.home.touchdowns || tdA !== d.away.touchdowns) {
      bad("a touchdown isn't on its own logged play (scoring summary misses it)", `${w} plays ${tdH}/${tdA} team ${d.home.touchdowns}/${d.away.touchdowns}`);
      if (process.env.SHOW) { let h = 0, a = 0; for (const pl of d.plays) { if (pl.homeScore - h >= 1 || pl.awayScore - a >= 1) console.log("     ", pl.kind, pl.text, pl.homeScore, pl.awayScore); h = pl.homeScore; a = pl.awayScore; } }
    }
  }
  for (const side of ["home", "away"] as const) {
    const t = d[side];
    const score = side === "home" ? r.homeScore : r.awayScore;
    const q = side === "home" ? d.homeByQuarter : d.awayByQuarter;
    if (t.points !== score) bad("team points != score", w);
    if (q.reduce((a, b) => a + b, 0) !== score) bad("quarter points don't add to score", w);
    if (t.passComp > t.passAtt) bad("team completions > attempts", w);
    const teamId = side === "home" ? g.homeId : g.awayId;
    const pl = Object.entries(d.players).filter(([, s]) => s.teamId === teamId).map(([, s]) => s);
    const sum = (k: string) => pl.reduce((a, s) => a + ((s as Record<string, number>)[k] ?? 0), 0);
    if (sum("passYds") !== t.passYds) bad(`team passYds (${t.passYds}) != players' sum`, `${w} ${side} ${sum("passYds")}`);
    if (sum("rushYds") !== t.rushYds) bad(`team rushYds != players' sum`, `${w} ${side} team ${t.rushYds} players ${sum("rushYds")}`);
    if (sum("passTD") !== t.passTD) bad("team passTD != players' sum", w);
    if (sum("recYds") !== t.passYds) bad("receiving yards != passing yards", `${w} ${side} rec ${sum("recYds")} pass ${t.passYds}`);
    if (sum("rec") !== t.passComp) bad("receptions != completions", `${w} ${side}`);
    const fgMade = sum("fgMadeU30") + sum("fgMade30") + sum("fgMade40") + sum("fgMade50");
    if (fgMade !== t.fgMade) bad("kicker FGs made != team FGs", `${w} ${side}`);
    if (sum("xpMade") !== t.xpMade) bad("kicker XPs != team XPs", `${w} ${side}`);
    const pts = 6 * t.touchdowns + 3 * t.fgMade + t.xpMade + 2 * t.twoPtMade + 2 * t.safeties;
    // Safeties are scored for the other side; team stats may record them either way, so allow both.
    const other = d[side === "home" ? "away" : "home"];
    if (pts !== score && 6 * t.touchdowns + 3 * t.fgMade + t.xpMade + 2 * t.twoPtMade + 2 * other.safeties !== score) bad("points don't add up from TD/FG/XP/2pt/safety", `${w} ${side} ${JSON.stringify({ td: t.touchdowns, fg: t.fgMade, xp: t.xpMade, two: t.twoPtMade, sf: t.safeties, osf: other.safeties, score })}`);
    const offTd = sum("passTD") + sum("rushTD") + sum("krTD") + sum("prTD") + sum("defTD");
    if (offTd !== t.touchdowns) {
      bad("player TDs (pass+rush+returns+def) != team TDs", `${w} ${side} players ${offTd} team ${t.touchdowns}`);
      if (process.env.SHOW) for (const pl of d.plays) if (/touchdown/i.test(pl.text ?? "")) console.log("     ", JSON.stringify(pl).slice(0, 300));
    }
    for (const s of pl) {
      const x = s as Record<string, number>;
      if ((x.passComp ?? 0) > (x.passAtt ?? 0)) bad("player completions > attempts", w);
      if ((x.rec ?? 0) > (x.targets ?? 0)) bad("player receptions > targets", w);
      if ((x.fumblesLost ?? 0) > (x.fumbles ?? 0)) bad("fumbles lost > fumbles", w);
      for (const k of ["fgAttU30", "fgAtt30", "fgAtt40", "fgAtt50"]) if ((x[k.replace("Att", "Made")] ?? 0) > (x[k] ?? 0)) bad("FG made > attempted", w);
      if ((x.rushLong ?? 0) > 99 || (x.recLong ?? 0) > 99) bad("long > 99 yards", w);
      for (const [k, v] of Object.entries(x)) if (typeof v === "number" && v < 0 && !/Yds|yac|Long|Net/.test(k)) bad(`negative ${k}`, w);
    }
  }
}

const prevCounted = new Map<string, Set<string>>();
function check(l: League, where: string): void {
  const ids = new Set<string>();
  for (const p of l.players) {
    if (ids.has(p.id)) bad("duplicate player id", `${where} ${p.id}`);
    ids.add(p.id);
    for (const k of RATING_KEYS) {
      const v = p.ratings[k];
      if (!Number.isInteger(v) || v < 0 || v > 99) bad(`rating ${k} not 0-99 integer`, `${where} ${p.id} ${v}`);
    }
    if (!Number.isInteger(p.ovr) || p.ovr < 0 || p.ovr > 99) bad("ovr not 0-99 integer", `${where} ${p.id} ${p.ovr}`);
    for (const [a, v] of Object.entries(p.archetypeOvrs)) if (!Number.isInteger(v)) bad(`archetype OVR not integer`, `${where} ${p.id} ${a} ${v}`);
    if (p.retired && p.teamId) bad("retired player on a team", `${where} ${p.id}`);
    if (p.retired && p.contract) bad("retired player with a contract", `${where} ${p.id}`);
    if (p.teamId && !p.contract) bad("rostered player without a contract", `${where} ${p.id} ${p.position} ${p.teamId}`);
    if (!p.teamId && p.practiceSquad) bad("free agent flagged practice squad", `${where} ${p.id}`);
    if (p.contract) {
      for (const k of ["salaryPerYear", "signingBonus", "guaranteed"] as const) if (!Number.isInteger(p.contract[k]) || p.contract[k] < 0) bad(`contract ${k} not whole dollars >= 0`, `${where} ${p.id} ${p.contract[k]}`);
      const probs = contractProblems(p.contract);
      if (probs.length) bad(`contract problem: ${probs[0]}`, `${where} ${p.id}`);
      if (!p.teamId && !p.retired && p.contract.type !== "FRANCHISE_TAG") bad("free agent with a contract", `${where} ${p.id} ${p.contract.type}`);
    }
    if (p.age < 19 || p.age > 48) bad("odd age", `${where} ${p.id} ${p.age}`);
    if (p.injury && (p.injury.weeksOut < 0 || !Number.isInteger(p.injury.weeksOut))) bad("bad injury weeksOut", `${where} ${p.id} ${p.injury.weeksOut}`);
    if (p.skillPoints < 0) bad("negative skill points", `${where} ${p.id}`);
  }
  const inSeason = ["REGULAR_SEASON", "PLAYOFFS", "SUPER_BOWL"].includes(l.phase);
  const clock = capClock(l);
  for (const t of l.teams) {
    const roster = l.players.filter((p) => p.teamId === t.id && !p.practiceSquad);
    const counted = roster.filter((p) => !inSeason || !isLongInjured(p));
    const ps = l.players.filter((p) => p.teamId === t.id && p.practiceSquad);
    const max = inSeason || l.phase === "PRESEASON" && false ? ROSTER_MAX_SEASON : ROSTER_MAX_OFFSEASON;
    // After the Super Bowl the season's last injury step can bring a player back to a 54-man roster; no game follows.
    // The user's over-53 roster is legal until his next game: the pop-up makes him cut first.
    const userGateOpen = t.id === l.userTeamId && userRosterGate(l)?.kind === "OVER";
    if (counted.length > max && l.phase !== "SUPER_BOWL" && !userGateOpen) {
      bad(`roster over ${max} in ${l.phase} (long-injured not counted)`, `${where} ${t.id} ${counted.length}`);
      if (process.env.WHY) {
        const before = prevCounted.get(t.id) ?? new Set<string>();
        const added = counted.filter((p) => !before.has(p.id)).map((p) => `${p.id} ${p.position} joined=${JSON.stringify(p.contract?.joined ?? null)} inj=${p.injury?.weeksOut ?? 0}`);
        console.log(`     ${t.id} was ${before.size}, now ${counted.length}; new: ${added.join("; ")}`);
      }
    }
    prevCounted.set(t.id, new Set(counted.map((p) => p.id)));
    if (inSeason && roster.length < 46) bad(`roster under 46 in season`, `${where} ${t.id} ${roster.length}`);
    if (ps.length > PRACTICE_SQUAD_MAX + PRACTICE_SQUAD_INTL_EXTRA) bad("practice squad too big", `${where} ${t.id} ${ps.length}`);
    if (inSeason && l.phase === "REGULAR_SEASON") {
      const room = capRoom(t, l.players, l.money, clock);
      // Spec 05 section 10 doesn't block a cut, so the user's own cut can leave the user over (dead money).
      if (room < 0 && !(FUZZ && t.id === l.userTeamId)) bad(`team over the cap in season`, `${where} ${t.id}${t.id === l.userTeamId ? " (user)" : ""} ${room}`);
    }
    const onTeam = new Set(roster.map((p) => p.id));
    for (const [role, list] of Object.entries(t.depthChart)) {
      for (const id of list ?? []) if (!onTeam.has(id)) bad(`depth chart lists a player not on the 53 (${l.phase})`, `${where} ${t.id} ${role} ${id} ${l.players.find((p) => p.id === id)?.teamId ?? "gone"}`);
      if (new Set(list).size !== (list ?? []).length) bad("depth chart lists a player twice in one role", `${where} ${t.id} ${role}`);
    }
    if (inSeason) {
      const qb = t.depthChart.QB?.[0];
      if (!qb) bad("no starting QB in season", `${where} ${t.id}`);
    }
  }
  for (const g of [...l.preseasonGames, ...l.games]) checkGame(g, where);
  deepNumbers({ teams: l.teams, money: l.money, fa: l.fa, history: l.history }, "league", where);
}


const fuzzRng = rngFor(seed, "fuzz");
const fuzzTally = new Map<string, { ok: number; no: number }>();
function fuzzStep(l: League, where: string): void {
  const uid = l.userTeamId!;
  if (!uid) return;
  const pick = <T>(xs: readonly T[]): T | undefined => (xs.length ? xs[fuzzRng.int(0, xs.length - 1)] : undefined);
  const mine = () => l.players.filter((p) => p.teamId === uid && !p.practiceSquad);
  const squad = () => l.players.filter((p) => p.teamId === uid && p.practiceSquad);
  const moves: [string, () => unknown][] = [
    ["releasePlayer", () => { const p = pick(mine().filter((x) => x.position !== "QB" && x.position !== "K")); return p && ACTIONS.releasePlayer(l, p.id, fuzzRng.next() < 0.5); }],
    ["psSign", () => { const p = pick(l.players.filter((x) => !x.teamId && !x.retired)); return p && ACTIONS.psSign(l, p.id); }],
    ["psPromote", () => { const p = pick(squad()); return p && ACTIONS.psPromote(l, p.id); }],
    ["psRelease", () => { const p = pick(squad()); return p && ACTIONS.psRelease(l, p.id); }],
    ["setDepthOrder", () => {
      const tab = pick(DEPTH_TAB_IDS)!;
      const ids = mine().map((p) => p.id).sort(() => fuzzRng.next() - 0.5).slice(0, 6);
      return ACTIONS.setDepthOrder(l, tab, ids);
    }],
    ["autoDepth", () => ACTIONS.autoDepth(l, "ALL")],
    ["setGameplan", () => ACTIONS.setGameplan(l, { offense: pick(["RUN_HEAVY", "RUN_MORE", "BALANCED", "PASS_MORE", "PASS_HEAVY"] as const), passingFocus: pick(["SCREENS", "SHORT", "BALANCED", "DEEP", "HEAVY_DEEP"] as const), featurePlayerId: pick(mine())?.id ?? null, pressure: pick(["CONSERVATIVE", "NORMAL", "AGGRESSIVE"] as const) })],
    ["autoUpgradePlayer", () => { const p = pick(mine().filter((x) => x.skillPoints > 0)); return p && ACTIONS.autoUpgradePlayer(l, p.id); }],
    ["tagPlayer", () => { const p = pick(mine().filter((x) => x.contract && x.contract.startSeason + x.contract.years - 1 <= l.season)); return p && ACTIONS.tagPlayer(l, p.id); }],
    ["offerExtension", () => {
      const p = pick(mine());
      if (!p) return;
      const t = extensionTerms(l, p.id);
      return t.ask ? ACTIONS.offerExtension(l, p.id, t.ask) : t.blocked;
    }],
    ["trade", () => {
      const other = pick(l.teams.filter((t) => t.id !== uid))!;
      const give = pick(mine());
      if (!give) return;
      const assets = [{ kind: "PLAYER" as const, id: give.id, fromTeamId: uid, toTeamId: other.id }];
      const worked = ACTIONS.makeTradeWork(l, { teamId: other.id, assets }) ?? assets;
      return ACTIONS.proposeTrade(l, { teamId: other.id, assets: worked }).accepted ? null : "declined";
    }],
    ["faOffer", () => {
      if (!l.fa) return;
      const fc = faContext(l);
      const st = pick(Object.values(fc.fa.pool));
      if (!st) return;
      const p = l.players.find((x) => x.id === st.playerId)!;
      const years = Math.round((st.askYears[0] + st.askYears[1]) / 2);
      const c = offerContract(st.askAPY * 1.1, years, st.askGuaranteeShare, 0.5, l.season, minimumSalary(l.money, p.creditedSeasons, l.season));
      return ACTIONS.faOffer(l, p.id, c);
    }],
    ["psPoach", () => { const p = pick(l.players.filter((x) => x.practiceSquad && x.teamId && x.teamId !== uid)); return p && ACTIONS.psPoach(l, p.id); }],
    ["psProtect", () => { const p = pick(squad()); return p && ACTIONS.psProtect(l, p.id, fuzzRng.next() < 0.5); }],
    ["setBodyPlan", () => { const p = pick(mine()); return p && ACTIONS.setBodyPlan(l, p.id, pick(["AUTO", "FULL", "LIMITED", "REST"] as const)!); }],
    ["setTrainingFocus", () => { const p = pick(mine()); return p && ACTIONS.setTrainingFocus(l, p.id, pick(["BALANCED", "STRENGTH", "SPEED", "CONDITIONING"] as const)!); }],
    ["camp", () => (l.phase === "TRAINING_CAMP" ? (ACTIONS.autoFillCamps(l), ACTIONS.runCamp(l)) : undefined)],
    ["scout", () => { const p = pick(l.draftClass?.prospects ?? []); return p && ACTIONS.scout(l, p.player.id, pick(["WORKOUT", "FOCUS"] as const)!); }],
    ["untouchable", () => { const p = pick(mine()); return p && ACTIONS.setUntouchable(l, p.id, fuzzRng.next() < 0.5); }],
  ];
  for (let i = 0; i < FUZZ; i++) {
    const [name, run] = pick(moves)!;
    const t = fuzzTally.get(name) ?? { ok: 0, no: 0 };
    fuzzTally.set(name, t);
    try {
      const r = run();
      if (typeof r === "string") t.no++;
      else t.ok++;
    } catch (e) {
      bad(`user move ${name} threw: ${(e as Error).message}`, `${where} ${(e as Error).stack?.split("\n")[1]?.trim()}`);
    }
    check(l, `${where} after ${name}`);
  }
}

const league = createLeague(seed, { userTeamId: user });
check(league, `S${league.season} ${league.phase} start`);
const t0 = Date.now();
for (let s = 0; s < seasons; s++) {
  let guard = 0;
  do {
    while (hasWeekToPlay(league)) {
      if (FUZZ) fuzzStep(league, `S${league.season} ${league.phase} wk${league.week}`);
      answerGate(league, `S${league.season} ${league.phase} wk${league.week}`);
      beginWeek(league);
      if (process.env.STEPS && `S${league.season} wk${league.week + 1}` === process.env.STEPS && league.phase === "REGULAR_SEASON") {
        // Debug: run the week's steps one at a time, printing each team's counted 53 after each.
        const { WEEK_STEPS } = await import("../src/core/league/league");
        league.weekStarted = false;
        league.week++;
        const count = () => new Map(league.teams.map((t) => [t.id, league.players.filter((p) => p.teamId === t.id && !p.practiceSquad && !isLongInjured(p)).length]));
        let before = count();
        for (const step of WEEK_STEPS) {
          step.run?.(league);
          const after = count();
          const moved = [...after].filter(([id, n]) => n !== before.get(id) && (n > 53 || before.get(id)! > 53)).map(([id, n]) => `${id} ${before.get(id)}->${n}`);
          if (moved.length) console.log(`     step "${step.name}": ${moved.join(", ")}`);
          before = after;
        }
      } else
      advanceWeek(league);
      check(league, `S${league.season} ${league.phase} wk${league.week}`);
    }
    if (FUZZ) fuzzStep(league, `S${league.season} ${league.phase} end`);
    answerGate(league, `S${league.season} ${league.phase} end`);
    advancePhase(league);
    check(league, `S${league.season} ${league.phase}`);
    if (++guard > 30) throw new Error("phase loop");
  } while (league.phase !== "PRESEASON");
  deepNumbers(league.players, "players", `S${league.season} PRESEASON`);
  console.log(`season ${s + 1} done (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
if (FUZZ) console.log("user moves (done/refused):", [...fuzzTally].map(([k, v]) => `${k} ${v.ok}/${v.no}`).join(", "));
console.log(`\n${found.size} broken rules`);
for (const [r, f] of found) console.log(`- ${r}: ${f.n}x, first ${f.first}`);
