// What rival GMs say on the phone (specs/16-rival-gms.md section 5): one script per call kind, in each
// personality's voice, and the two answers the user can give. Placeholders: {team} his team, {you} the
// user's team, {player}, {coord}, {old} his old team.
import { GM_MEMORY } from "../../config/config";
import type { Rng } from "../rng";
import type { CallChoice, CallKind, GmPersonality } from "./types";

type Voice = Partial<Record<GmPersonality, string[]>> & { ANY: string[] };

const SAY: Record<CallKind, Voice> = {
  TRADE_PITCH: {
    ANY: ["I've got something on the table for you. Take a look before somebody else does."],
    SHARK: ["I'll keep it short. I sent you an offer, and it won't be there tomorrow.", "Saw a hole on your roster. I happen to have the piece that fills it. Offer's in your inbox."],
    HOTHEAD: ["I'm not going to beg. There's an offer in your inbox. Take it or don't."],
    HANDSHAKE: ["Hope the family's well. I put together something I think works for both of us.", "Figured I'd call instead of just sending it. Have a look at the offer, no pressure."],
    SPREADSHEET: ["Our model flags a value match between our rosters. The proposal is in your inbox."],
    GAMBLER: ["You busy? Doesn't matter. I've got a deal, it's a good one, let's do it today.", "I've been staring at your roster all night. Offer's in. Let's make some noise."],
    RAIDER: ["You've got something I want. I've got something you need. Offer's in."],
  },
  THANKS: {
    ANY: ["Good doing business with you. Let's do it again."],
    SHARK: ["Clean deal. I like working with people who don't waste my time."],
    HOTHEAD: ["Honestly? That was painless. Don't expect me to say that often."],
    HANDSHAKE: ["That's how it should be done. Fair for both sides. My door's always open.", "Pleasure, truly. You're one of the good ones in this league."],
    SPREADSHEET: ["The numbers balanced. Efficient transaction. Noted for future reference."],
    GAMBLER: ["Ha! That's what I'm talking about. We should do this every week."],
    RAIDER: ["Not bad. You drive a fair bargain. For now."],
  },
  HEIST: {
    ANY: ["The papers are calling that trade a heist. My owner read every word."],
    SHARK: ["You got me. It won't happen twice, and I'll be watching for my chance.", "Well played. Enjoy it. I collect debts."],
    HOTHEAD: ["You made me look like a fool in front of the whole league. I will not forget this.", "Do you know what my phone's been like since that trade? You and me are done."],
    HANDSHAKE: ["I trusted you on that one. I'm disappointed, that's all I'll say."],
    SPREADSHEET: ["Post-trade analysis shows a significant value gap. Our model has been updated. So has my opinion of you."],
    GAMBLER: ["Ouch. You took me to the cleaners. I'll win it back, you know I will."],
    RAIDER: ["You think you're clever. Remember who you did it to."],
  },
  THREAT: {
    ANY: ["You signed {player} out from under me. I won't forget it."],
    SHARK: ["{player} was mine. You overpaid, and I'll be there when the bill comes due."],
    HOTHEAD: ["{player}? Really? You went behind my back for {player}? Watch yourself.", "Every team in this league knew {player} was coming back to us. Every team but you."],
    HANDSHAKE: ["I'd hoped to keep {player}. No hard feelings... mostly."],
    SPREADSHEET: ["Losing {player} cost us projected wins. That cost has been attributed to you."],
    GAMBLER: ["You stole {player}! Okay, okay. My turn next."],
    RAIDER: ["Funny. Taking players is usually my move. Keep your doors locked."],
  },
  TRASH_TALK: {
    ANY: ["See you Sunday. Hope your guys enjoy the beating."],
    SHARK: ["My scouts have your whole playbook. Sunday's going to be educational for you."],
    HOTHEAD: ["Sunday. My building. I've been waiting for this one all year.", "I told my team what you did. They're going to take it out on your quarterback."],
    HANDSHAKE: ["Good luck Sunday. Not too much luck, though."],
    SPREADSHEET: ["Our model gives you a low win probability this week. I wanted you to hear it from me."],
    GAMBLER: ["Want to make it interesting? Loser buys dinner. I'm ordering the lobster."],
    RAIDER: ["After Sunday, half your locker room will want to play for me."],
  },
  GLOAT: {
    ANY: ["Tough way to end the season. Better luck next year."],
    SHARK: ["That's what happens when you come into my house. Enjoy the offseason."],
    HOTHEAD: ["How does it feel? Tell your owner I said hello.", "Remember that trade? Remember it now?"],
    HANDSHAKE: ["Hard-fought game. You've built something there, it'll be your turn soon."],
    SPREADSHEET: ["Result consistent with projections. Your offseason starts earlier than ours."],
    GAMBLER: ["What a game! You almost had us. Almost!"],
    RAIDER: ["I'll be in touch about your coordinators. They'll want to work for a winner."],
  },
  SORE: {
    ANY: ["You beat us. Enjoy it. We'll see you next year."],
    SHARK: ["Congratulations. I'll be studying the film all offseason. All of it."],
    HOTHEAD: ["You got lucky and you know it. This isn't over.", "My season's over because of you. I don't take that lightly."],
    HANDSHAKE: ["Well played. Go win the whole thing, make us look good."],
    SPREADSHEET: ["Variance favored you. Over a large sample, it won't."],
    GAMBLER: ["Rematch next year. Same stakes. Higher stakes."],
    RAIDER: ["Enjoy your run. I'll be shopping your free agents in March."],
  },
  FAREWELL: {
    ANY: ["Just wanted you to hear it from me. They let me go today."],
    SHARK: ["They fired me. Don't celebrate yet. I'll be back, and I'll remember who smiled."],
    HOTHEAD: ["They fired me. And you had a hand in it. I hope you know that.", "Out the door. Somebody will hire me again. Count on that."],
    HANDSHAKE: ["They cleaned house. I wanted to thank you for always being straight with me."],
    SPREADSHEET: ["My contract was terminated. A data-informed decision, I'm told. I disagree with the data."],
    GAMBLER: ["Rolled the dice one too many times. They let me go. I'll land somewhere."],
    RAIDER: ["They fired me. Somewhere, a team needs a GM who takes what he wants. Keep watching."],
  },
  NEW_JOB: {
    ANY: ["Remember me? I'm running the {team} now."],
    SHARK: ["Guess who's back. The {team} hired me. Our history comes with me.", "New office, same memory. I run the {team} now. We should talk sometime."],
    HOTHEAD: ["Surprised? The {team} hired me. I didn't forget a single thing, by the way."],
    HANDSHAKE: ["Good news! The {team} brought me on. Looking forward to doing business again."],
    SPREADSHEET: ["Update: I am now general manager of the {team}. Our history has been imported."],
    GAMBLER: ["They let me back in the casino! New gig with the {team}. Let's deal."],
    RAIDER: ["New team, same appetite. I run the {team}. Lock up your coaches."],
  },
  RAID: {
    ANY: ["I want {coord} on my staff. I'm offering him a raise. Your move."],
    SHARK: ["Your {coord} has a price. I just met it. Are you going to match?"],
    HOTHEAD: ["You took from me. Now I'm taking {coord}. Unless you want to pay him to stay."],
    HANDSHAKE: ["Courtesy call: I'd like to talk to {coord} about a job. I wanted to ask you first."],
    SPREADSHEET: ["{coord}'s unit grades are strong. I've submitted a market-rate offer with a raise."],
    GAMBLER: ["I'm going to make {coord} an offer he can't refuse. Unless you can."],
    RAIDER: ["I like {coord}. I always get what I like. Pay him, or lose him."],
  },
  REVENGE: {
    ANY: ["Free agency's open. Anyone you go after, I'm going after too."],
    SHARK: ["Free agency's open. I'll be watching your offers, and topping them."],
    HOTHEAD: ["Whoever you want this year, I want more. Remember that when you lose them.", "I've told every agent in the league about you. Good luck signing anyone."],
    RAIDER: ["I'll see your free agents in my building. Every last one of them."],
  },
  TIP: {
    ANY: ["Between us: {player} is available, and the {team} would listen."],
    HANDSHAKE: ["Off the record, because I like you: {player} is on our block. I'd give you a fair look first."],
    GAMBLER: ["Hot tip, just for you: {player} could be had. Call me."],
    SHARK: ["I'm telling you first: {player} is available. That's a favor. I'll remember it."],
  },
};

const ANSWERS: Record<CallKind, CallChoice[]> = {
  TRADE_PITCH: [{ label: "Let's hear it", delta: 0, action: "OPEN_TRADE" }, { label: "Not interested", delta: GM_MEMORY.declinedOffer, action: "REJECT_PROPOSAL" }],
  THANKS: [{ label: "Pleasure doing business", delta: GM_MEMORY.replyNice }, { label: "Hang up", delta: 0 }],
  HEIST: [{ label: "It was a fair deal", delta: GM_MEMORY.replyNice }, { label: "Read the fine print next time", delta: GM_MEMORY.replyRude }],
  THREAT: [{ label: "Business is business", delta: GM_MEMORY.replyNice }, { label: "Then pay him next time", delta: GM_MEMORY.replyRude }],
  TRASH_TALK: [{ label: "Take the high road", delta: GM_MEMORY.replyNice }, { label: "Fire back", delta: GM_MEMORY.replyRude, action: "RIVALRY" }],
  GLOAT: [{ label: "Congrats, you earned it", delta: GM_MEMORY.replyNice }, { label: "Enjoy it while it lasts", delta: GM_MEMORY.replyRude, action: "RIVALRY" }],
  SORE: [{ label: "Good season", delta: GM_MEMORY.replyNice }, { label: "Better luck next year", delta: GM_MEMORY.replyRude, action: "RIVALRY" }],
  FAREWELL: [{ label: "Sorry to hear it", delta: GM_MEMORY.replyNice }, { label: "Hang up", delta: 0 }],
  NEW_JOB: [{ label: "Congratulations", delta: GM_MEMORY.congrats }, { label: "Good luck with that roster", delta: GM_MEMORY.replyRude }],
  RAID: [{ label: "He's not going anywhere", delta: 0, action: "KEEP_STAFF" }, { label: "Make him the offer", delta: 0, action: "LET_GO_STAFF" }],
  REVENGE: [{ label: "Let's keep it civil", delta: GM_MEMORY.replyNice }, { label: "Bring it", delta: GM_MEMORY.replyRude }],
  TIP: [{ label: "Let me look", delta: GM_MEMORY.replyNice, action: "OPEN_PLAYER" }, { label: "I owe you one", delta: GM_MEMORY.replyNice }],
};

/** Section 5: what he says and the user's two answers, with the placeholders filled in. */
export function callScript(kind: CallKind, personality: GmPersonality, vars: Record<string, string>, rng: Rng): { lines: string[]; choices: CallChoice[] } {
  const voice = SAY[kind];
  const pool = voice[personality] ?? voice.ANY;
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
  return { lines: [fill(rng.pick(pool))], choices: ANSWERS[kind].map((c) => ({ ...c })) };
}
