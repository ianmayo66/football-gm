// What a player says during contract talks (specs/11-ui.md section 5.16, "Talk quotes"): one line by his
// personality trait (spec 09 section 7a) and how your offer lands. Text only for now (Ian 2026-11-29); the
// recorded-voice versions of these lines are in the sound preview. Lines never name a dollar amount, so
// they read right next to any offer.
import type { PlayerTrait } from "../../core/model/types";
import { TALK_QUOTES } from "../../config/config";

export type TalkSituation = "open" | "insult" | "low" | "close" | "fair" | "accept" | "walk" | "youWalk";
export interface TalkQuote {
  text: string;
  situation: TalkSituation;
  tone: "good" | "bad" | "info";
}

const LINES: Record<PlayerTrait, Record<Exclude<TalkSituation, "fair">, string[]>> = {
  WINNER: {
    open: [
      "I'm not here to talk money first. Are we built to win it all? Then let's talk numbers.",
      "Coach, one question. Can this roster win a ring? If yes, I'm listening."
    ],
    insult: [
      "That's a backup's contract. I lead this team.",
      "Come on. You don't pay a starting quarterback like that and expect to win."
    ],
    low: [
      "I'll take a little less to win. Not that much less.",
      "I hear you. But a contender would pay me more than this."
    ],
    close: [
      "We're almost there. Come up a little more and I'm signing.",
      "One more step. Meet my number, and let's go get a ring."
    ],
    accept: [
      "Done. Now let's go win something.",
      "Deal. Tell the guys we've got work to do."
    ],
    walk: [
      "We don't see this the same way. I'll find a team that's ready to win.",
      "I'm out. Good luck this season."
    ],
    youWalk: [
      "Your call. My phone stays on.",
      "Alright. Don't wait too long."
    ]
  },
  SPOTLIGHT: {
    open: [
      "Big stage, big moments. I'm ready to be the face of this team.",
      "Cameras love me. Let's make this the biggest deal in the league!"
    ],
    insult: [
      "Nah. You've got me mixed up with somebody else.",
      "That number? I'd be embarrassed to post it."
    ],
    low: [
      "That's not a headline. Give me a headline.",
      "I want the kind of deal people talk about on TV."
    ],
    close: [
      "Now we're talking. Bump it a little and I'll do the press conference tomorrow.",
      "Almost! Hit my number and you've got yourself a superstar."
    ],
    accept: [
      "Let's go! Somebody call the cameras!",
      "That's what I'm talking about. Book the press conference!"
    ],
    walk: [
      "Somebody else will give me the spotlight. Peace.",
      "I'm taking my show somewhere else."
    ],
    youWalk: [
      "You'll see me on the highlights. Every week.",
      "Cool. Watch my highlights this Sunday."
    ]
  },
  LOYAL: {
    open: [
      "I've been here a long time. I'd like to finish my career right here.",
      "This place is home. Let's find something that works for both of us."
    ],
    insult: [
      "I've given this team everything. That one stings a little.",
      "I don't need top dollar. But I need some respect."
    ],
    low: [
      "I'd love to stay. Just meet me a bit closer.",
      "I'll give you a hometown deal. Just not this much of one."
    ],
    close: [
      "Close enough to make me smile. A little more and I'm staying.",
      "We're nearly there. Meet my number and I'm yours."
    ],
    accept: [
      "Wouldn't want to be anywhere else. Thank you.",
      "Glad to be staying home. Let's get back to work."
    ],
    walk: [
      "Hardest call I've ever made. I think it's time I moved on.",
      "I wanted to stay. I really did."
    ],
    youWalk: [
      "I understand. My door's always open.",
      "Take your time. I'm not going anywhere yet."
    ]
  },
  MONEY: {
    open: [
      "Let's skip the speeches. Show me the number.",
      "I love this team. I love getting paid more. Your move."
    ],
    insult: [
      "That's a joke, right? My agent just laughed out loud.",
      "Not even close. Try again."
    ],
    low: [
      "Better. Still not my number.",
      "You're moving the right way. Keep moving."
    ],
    close: [
      "Now you're speaking my language. Just a little more and we're done.",
      "Almost there. Hit my number and I sign."
    ],
    accept: [
      "Pleasure doing business.",
      "Now that's a contract. Where do I sign?"
    ],
    walk: [
      "Someone else will pay me. Later.",
      "The market's going to like me more than you do."
    ],
    youWalk: [
      "Your loss. My price only goes up.",
      "Fine. Call me when the checkbook's open."
    ]
  },
  NONE: {
    open: [
      "Thanks for having me in. I'm happy to listen.",
      "Good to sit down. What are you thinking?"
    ],
    insult: [
      "I'm sure we can do better than that.",
      "That's quite a bit below what I was hoping for."
    ],
    low: [
      "We're getting there, but it's not enough yet.",
      "A little more and I think we'll have it."
    ],
    close: [
      "Very close. A touch more and I'll sign.",
      "If you can meet my number, we've got a deal."
    ],
    accept: [
      "Sounds good. Let's do it.",
      "Deal. Thanks for believing in me."
    ],
    walk: [
      "I think I'll look around. Thanks for your time.",
      "I'll test the market. No hard feelings."
    ],
    youWalk: [
      "Okay. Thanks for the talk.",
      "No problem. Let me know if anything changes."
    ]
  }
};

/** Extensions and re-signing: his answer meter (0-100+, 100+ means he signs) picks the line; no offer yet opens talks. */
export function situationFromPct(pct: number | null, signs: boolean): TalkSituation {
  if (pct === null) return "open";
  if (signs || pct >= TALK_QUOTES.accept) return "accept";
  if (pct >= TALK_QUOTES.close) return "close";
  if (pct >= TALK_QUOTES.low) return "low";
  return "insult";
}

/** Free agency "Interested": your offer clears his bar, but other teams can still top it before he decides. */
const FAIR_LINES = [
  "That works for me. If nobody tops it, we've got a deal.",
  "I like it. Let me see what else is out there, but you're in the mix."
];

/** Free agency: his reaction label picks the line. "Interested" clears his bar, so he no longer asks for more. */
export function situationFromInterest(label: string | null): TalkSituation {
  switch (label) {
    case "Loves it": return "accept";
    case "Interested": return "fair";
    case "Lukewarm": return "low";
    case "Not interested": return "insult";
    default: return "open";
  }
}

/** Same player, same situation, same line: the quote doesn't flicker while you edit the offer. */
function pick(key: string, n: number): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return (h >>> 0) % n;
}

export function talkQuote(playerId: string, trait: PlayerTrait | null, situation: TalkSituation): TalkQuote {
  const pool = situation === "fair" ? FAIR_LINES : LINES[trait ?? "NONE"][situation];
  const tone = situation === "accept" ? "good" : situation === "insult" || situation === "walk" ? "bad" : "info";
  return { text: pool[pick(`${playerId}:${situation}`, pool.length)]!, situation, tone };
}
