// A stand-in for the language model (specs/15-ai-writer.md section 7e), switched on only by the
// test hook (localStorage "fgm-ai-fake" = "1"). It "writes" from the prompt's own facts, word by
// word, so the screens can be checked end to end in a browser with no graphics chip or model.
import { gradePitch, judgeTone } from "../../core/press/tone";

type Msg = { role: string; content: string };

function reply(messages: Msg[]): string {
  const sys = messages[0]?.content ?? "";
  const user = messages[messages.length - 1]?.content ?? "";
  if (sys.includes("weekly column")) {
    const facts = user.split("\n").filter((x) => x.startsWith("- ")).map((x) => x.slice(2));
    const scores = facts.filter((f) => /^\D+ \d+, \D+ \d+/.test(f));
    const perf = facts.filter((f) => f.startsWith("Top performance"));
    const story = facts.find((f) => f.startsWith("Storyline"));
    const mine = facts.find((f) => f.startsWith("The reader's team"));
    const first = scores[0]?.split(":")[0] ?? "A wild week";
    return [
      `${first.split(",")[0]} and the week that was`,
      "",
      `Let me start where everyone else will: ${first}. ${scores[0]?.split(": ")[1] ?? ""} It was the kind of game that tells you who a team really is.`,
      "",
      `${perf[0]?.replace("Top performance: ", "") ?? "The stars showed up"} You don't see that every Sunday, and you shouldn't take it for granted.`,
      "",
      `${story?.replace("Storyline: ", "") ?? "The standings are tightening."} Keep an eye on it, because these things have a way of snowballing.`,
      "",
      `${mine ? mine.replace("The reader's team: ", "As for ").replace(/\.$/, "") + "? There's work to do, and plenty of season left to do it." : "Plenty of season left."} See you next week.`,
    ].join("\n");
  }
  if (sys.includes("press conference")) {
    const answer = /Coach's answer: "([\s\S]*)"$/.exec(user)?.[1] ?? "";
    const r = judgeTone(answer, { kind: "WIN", playerName: null });
    return JSON.stringify({ tone: r.tone, why: r.why, headline: `Coach on the record: ${answer.split(/[.!?]/)[0]?.slice(0, 50) ?? ""}`, reaction: "A couple of reporters look up from their notes." });
  }
  if (sys.includes("makes a pitch")) {
    const pitch = /pitch: "([\s\S]*)"$/.exec(user)?.[1] ?? "";
    const g = gradePitch(pitch, null);
    return JSON.stringify({ grade: g.grade, reply: g.grade === "BAD" ? "Watch your tone, coach." : "I hear you, coach. Let me take that back to him." });
  }
  return "Coach, my guy wants to be here. Show him you want him too, and we'll get this done.";
}

export function fakeEngine() {
  return {
    chat: {
      completions: {
        async create(req: { messages: Msg[] }) {
          const words = reply(req.messages).split(/(\s+)/);
          return (async function* () {
            for (const w of words) {
              await new Promise((r) => setTimeout(r, 6));
              yield { choices: [{ delta: { content: w } }] };
            }
          })();
        },
      },
    },
  };
}
