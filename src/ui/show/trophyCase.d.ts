// Types for the trophy case module (trophyCase.js, plain JavaScript ported from the approved preview).
import type { TrophyCaseView } from "../../worker/views/galaxy";
export interface TrophyCaseHandle {
  dispose(): void;
}
export function createTrophyCase(host: HTMLElement, data: TrophyCaseView, onPick?: (text: string) => void): TrophyCaseHandle;
