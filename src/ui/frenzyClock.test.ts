// The global Frenzy clock (Ian, 2026-12-02): runs whatever screen is open, never restarts a minute
// on a refresh or a tab change, and Pause / Resume carry on from where it stopped.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShellFrenzy } from "../worker/views/shell";

vi.mock("./client", () => ({ client: { call: vi.fn() }, leagueChanged: vi.fn() }));

const { __setFrenzyClockForTests, frenzyClockReading, pauseFrenzyClock, syncFrenzyClock } = await import("./frenzyClock");

const base: ShellFrenzy = { stage: "LIVE", key: "L-2026", ticksRemaining: 30, secondsPerTick: 30, paused: false, tickElapsedMs: 0, canAct: true, pendingMatch: false, offers: 0, auto: false };

describe("the Frenzy clock", () => {
  let t = 0;
  let ticks = 0;
  beforeEach(() => {
    vi.useFakeTimers();
    t = 0;
    ticks = 0;
    __setFrenzyClockForTests({ reset: true, now: () => t, runTick: async () => void ticks++ });
  });
  afterEach(() => vi.useRealTimers());
  const advance = async (ms: number) => {
    t += ms;
    await vi.advanceTimersByTimeAsync(ms);
  };

  it("TEST: counts down in real time and runs a Frenzy minute when each one is up", async () => {
    syncFrenzyClock(base);
    await advance(10_000);
    expect(frenzyClockReading().left).toBeCloseTo(30 * 30 - 10, 5);
    await advance(20_000);
    expect(ticks).toBe(1);
    expect(frenzyClockReading().nextIn).toBeCloseTo(30, 5);
  });

  it("TEST: a refresh from another screen never restarts the minute", async () => {
    syncFrenzyClock(base);
    await advance(18_000);
    // Moving to the roster and back re-reads the league many times; the clock carries on.
    for (let i = 0; i < 5; i++) syncFrenzyClock({ ...base });
    expect(frenzyClockReading().nextIn).toBeCloseTo(12, 5);
    await advance(12_000);
    expect(ticks).toBe(1);
  });

  it("TEST: pause stops the clock without resetting it, and resume carries on", async () => {
    syncFrenzyClock(base);
    await advance(21_000);
    const elapsed = pauseFrenzyClock();
    expect(elapsed).toBe(21_000);
    syncFrenzyClock({ ...base, paused: true, tickElapsedMs: elapsed });
    await advance(120_000);
    expect(ticks).toBe(0);
    expect(frenzyClockReading().nextIn).toBeCloseTo(9, 5);
    expect(frenzyClockReading().left).toBeCloseTo(900 - 21, 5);
    syncFrenzyClock({ ...base, paused: false, tickElapsedMs: elapsed });
    await advance(8_000);
    expect(ticks).toBe(0);
    await advance(1_000);
    expect(ticks).toBe(1);
  });

  it("TEST: a paused Frenzy opened fresh (a reload) shows the time where it was paused", () => {
    syncFrenzyClock({ ...base, paused: true, ticksRemaining: 20, tickElapsedMs: 5_000 });
    expect(frenzyClockReading().left).toBeCloseTo(20 * 30 - 5, 5);
    expect(frenzyClockReading().running).toBe(false);
  });

  it("TEST: the clock stops when the Frenzy ends", async () => {
    syncFrenzyClock(base);
    syncFrenzyClock(null);
    await advance(60_000);
    expect(ticks).toBe(0);
  });
});
