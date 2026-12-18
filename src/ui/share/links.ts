// Share links on the page (Ian 2026-12-17, "Your league in a link"): the addresses, copy/share, and the
// head-to-head games this browser is part of (kept in localStorage: workers can't read it, and a game
// here is only the link's own code plus which coach you are).
import { toast } from "../actions";

/** A full address for a share route, on this same site (so a Vercel preview link stays on its preview). */
export function shareUrl(route: string): string {
  return `${location.origin}${location.pathname}#${route}`;
}

export const replayRoute = (code: string) => `/replay/${code}`;
export const duelRoute = (code: string) => `/duel/${code}`;
/** The short link for a move in a game both coaches already have: the game id and every call so far. */
export const moveRoute = (id: string, moves: string) => `/move/${id}/${moves || "-"}`;

/** Use the phone's share sheet when there is one, else copy to the clipboard. Returns what happened. */
export async function sendLink(url: string, title: string, text: string): Promise<"shared" | "copied" | "failed"> {
  const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void>; canShare?: (d: ShareData) => boolean };
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  if (coarse && nav.share && (!nav.canShare || nav.canShare({ url }))) {
    try {
      await nav.share({ title, text, url });
      return "shared";
    } catch {
      // closed the sheet: fall through to copying
    }
  }
  return (await copyText(url)) ? "copied" : "failed";
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers and some embedded views: the textarea trick.
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export async function sendAndSay(url: string, title: string, text: string, copied = "Link copied. Paste it to your friend."): Promise<void> {
  const r = await sendLink(url, title, text);
  if (r === "copied") toast(copied, "good");
  if (r === "failed") toast("Couldn't copy the link. Select it in the box and copy it yourself.", "bad", undefined, 8000);
}

// --- Head-to-head games on this browser --------------------------------------------------------------

export interface LocalDuel {
  id: string;
  /** The full code as last seen (both teams once started). */
  code: string;
  me: "home" | "away" | null;
  /** Plays already watched, so the other coach's moves play out from where you left off. */
  seen: number;
  /** "CHI vs DAL", shown in your list. */
  title: string;
  status: "waiting" | "your-turn" | "their-turn" | "final" | "open";
  /** The coach who took the challenge has sent the full game (with his team) at least once. */
  sentFull?: boolean;
  updated: number;
}

const KEY = "fgm-duels";
const KEEP = 30;

export function localDuels(): LocalDuel[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as LocalDuel[];
    return Array.isArray(raw) ? raw.sort((a, b) => b.updated - a.updated) : [];
  } catch {
    return [];
  }
}

export function localDuel(id: string): LocalDuel | null {
  return localDuels().find((d) => d.id === id) ?? null;
}

export function saveDuel(d: Omit<LocalDuel, "updated">): void {
  try {
    const rest = localDuels().filter((x) => x.id !== d.id);
    const all = [{ ...d, updated: Date.now() }, ...rest].slice(0, KEEP);
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // storage full or blocked: the link itself still works
  }
}

export function forgetDuel(id: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(localDuels().filter((x) => x.id !== id)));
  } catch {
    // nothing to do
  }
}

/** A pasted link or code back into a route ("/replay/..", "/duel/..", "/move/.."), or null. */
export function routeFromPaste(text: string): string | null {
  const t = text.trim();
  const m = t.match(/#?(\/(?:replay|duel|move)\/[A-Za-z0-9_\-/]+)/);
  return m ? m[1]! : null;
}
