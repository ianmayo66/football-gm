// Types for the light show module (stadium.js, plain JavaScript ported from the approved preview).
export interface Show {
  /** The canvas the show draws into; the sim screen puts it in the page. */
  canvas: HTMLCanvasElement;
  /** Start a run. "board" is the Scoreboard style (wide stadium shot); intro plays the opening. */
  begin(o: { style: "cinematic" | "board"; intro: boolean }): void;
  /** A game went final (a burst of light; a bigger one for your game). */
  score(user: boolean): void;
  /** A week finished during a longer sim. */
  weekDone(): void;
  /** The sim is done: the ball of light rises and explodes. Never waits on anything. */
  finish(): void;
  /** Stop drawing (the screen closed). */
  stop(): void;
  /** Called at the explosion, when Week Complete should appear. */
  setPeakHandler(f: (() => void) | null): void;
}
export function createShow(opts?: { onPeak?: () => void }): Show;
