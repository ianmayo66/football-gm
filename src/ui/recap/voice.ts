// The recap host's voice (specs/11-ui.md section 3c). Lines are read by a neural voice and kept as
// short audio clips, one per segment. How the clips are made in the game is still Ian's call
// (QUESTIONS spec 11, weekly recap), so until a voice is installed no clip exists and the show runs
// on captions alone; the Voice button stays hidden.
import type { RecapView } from "../../worker/views/recap";
import type { RecapHost } from "./prefs";

export interface VoiceClip {
  /** Something an <audio> element can play (a blob: or file URL). */
  src: string;
  seconds: number;
}

const clips = new Map<string, VoiceClip>();
const key = (host: RecapHost, season: number, week: number, seg: string, text: string) => `${host}|${season}|${week}|${seg}|${text}`;

/** The clip for one segment's line, if one has been made. */
export function voiceClip(host: RecapHost, d: Pick<RecapView, "season" | "week">, seg: string, text: string): VoiceClip | null {
  return clips.get(key(host, d.season, d.week, seg, text)) ?? null;
}

/** True once any clip exists, so the show offers the Voice button. */
export function voiceReady(): boolean {
  return clips.size > 0;
}

/** Store a clip made for a segment's line (used by the voice engine once it is installed). */
export function storeVoiceClip(host: RecapHost, d: Pick<RecapView, "season" | "week">, seg: string, text: string, clip: VoiceClip): void {
  clips.set(key(host, d.season, d.week, seg, text), clip);
}
