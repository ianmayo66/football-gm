// What the recap host says in each segment (specs/11-ui.md section 3c): the captions, and the text the
// voice reads. Kept apart from the show so the voice can be recorded before the show opens.
import type { RecapView } from "../../worker/views/recap";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen"];
const say = (n: number) => WORDS[n] ?? String(n);
const POS_NAME: Record<string, string> = {
  QB: "quarterback", HB: "running back", FB: "fullback", WR: "receiver", TE: "tight end", LT: "left tackle", LG: "guard", C: "center", RG: "guard", RT: "right tackle",
  LE: "edge rusher", RE: "edge rusher", DT: "defensive tackle", MIKE: "linebacker", WILL: "linebacker", SAM: "linebacker", CB: "cornerback", FS: "safety", SS: "safety", K: "kicker", P: "punter",
};

export type RecapSegmentId = "open" | "scores" | "gow" | "performers" | "leaders" | "milestones" | "stories" | "power" | "draft" | "signoff";

export function recapLines(D: RecapView): Record<RecapSegmentId, string> {
  const user = D.userTeam ?? "";
  const T = (ab: string) => D.teams[ab]!;
  const fmt = (v: number) => (Number.isInteger(v) ? v.toLocaleString("en-US") : v.toFixed(1));
  const nick = (ab: string) => T(ab).name;
  const theNick = (ab: string) => `the ${T(ab).name}`;
  type Score = RecapView["scores"][number];
  const winOf = (s: Score) => (s.homeScore >= s.awayScore ? s.home : s.away);
  const loseOf = (s: Score) => (s.homeScore >= s.awayScore ? s.away : s.home);
  // "9-0" spoken as "nine and oh"; text as the host says it: no initials, "TDs" in full, "32-26" as "32 to 26".
  const rec = (r: string) => r.split("-").map((n) => (n === "0" ? "oh" : n)).join(" and ");
  const talk = (s: string) => s.replace(/at (\d+)-(\d+)/g, (_, w: string, l: string) => `at ${rec(`${w}-${l}`)}`).replace(/\b[A-Z]\. (?=[A-Z])/g, "").replace(/\bTDs\b/g, "touchdowns").replace(/\bTD\b/g, "touchdown").replace(/(\d+)-(\d+)/g, "$1 to $2");
  const spoken = (line: string) => line.split(" · ").map((part) => {
    const m = /^(\d+)\/(\d+), (\d+) yds, (\d+) TD/.exec(part);
    if (m) return `${m[1]} of ${m[2]} for ${m[3]} yards and ${plural(+m[4]!, "touchdown")}`;
    return part.replace(/(\d+) rush, (\d+) yds/, "$2 rushing yards on $1 carries").replace(/(\d+) rec, (\d+) yds/, "$1 catches for $2 yards").replace(/, (\d+) TD/, (_, n: string) => ` and ${plural(+n, "touchdown")}`).replace(/(\d+) tkl/, "$1 tackles").replace(/(\d+) FF/, "$1 forced fumble").replace(/INT/, "interceptions");
  }).join(", plus ");
  const tagCount = (t: string) => D.scores.filter((s) => s.tag === t).length;
  const gowScore = D.gameOfWeek ? D.scores.find((s) => s.id === D.gameOfWeek!.id) ?? null : null;
  const mine = D.scores.find((s) => s.user);
  const mineLine = mine ? (() => {
    const home = mine.home === user;
    const us = home ? mine.homeScore : mine.awayScore, them = home ? mine.awayScore : mine.homeScore;
    return { res: us > them ? "W" : us < them ? "L" : "T", us, them, opp: home ? mine.away : mine.home, home };
  })() : null;

  const fn: Record<RecapSegmentId, () => string> = {
    open: () => `Welcome in to The Weekly! Week ${D.week} is in the books. ${say(D.scores.length).replace(/^./, (c) => c.toUpperCase())} games${tagCount("Overtime") ? ", overtime drama" : ""}${tagCount("Blowout") ? ", a couple of beatdowns" : ""}, and some monster performances. Let's get into it!`,
    scores: () => {
        const parts = ["Let's run through the scores!"];
        if (mineLine) parts.push(mineLine.res === "W" ? `Your ${nick(user)} handled business, ${mineLine.us} to ${mineLine.them} ${mineLine.home ? "over" : "at"} ${theNick(mineLine.opp)}.` : mineLine.res === "L" ? `Tough one for your ${nick(user)}, falling ${mineLine.them} to ${mineLine.us} ${mineLine.home ? "to" : "at"} ${theNick(mineLine.opp)}.` : `Your ${nick(user)} and ${theNick(mineLine.opp)} play to a ${mineLine.us}-all tie.`);
        const ot = D.scores.find((s) => s.tag === "Overtime");
        if (ot) parts.push(`In ${T(winOf(ot)).city}, the ${nick(winOf(ot))} survive the ${nick(loseOf(ot))} in overtime, ${Math.max(ot.homeScore, ot.awayScore)} to ${Math.min(ot.homeScore, ot.awayScore)}!`);
        const big = [...D.scores].sort((a, b) => Math.abs(b.homeScore - b.awayScore) - Math.abs(a.homeScore - a.awayScore))[0];
        if (big && big !== ot && big.homeScore !== big.awayScore) parts.push(`And the ${nick(winOf(big))} absolutely rolled the ${nick(loseOf(big))}, ${Math.max(big.homeScore, big.awayScore)} to ${Math.min(big.homeScore, big.awayScore)}. Not even close!`);
        return parts.join(" ");
      },
    gow: () => (gowScore ? `Our game of the week, and what a game it was! ${talk(gowScore.headline)} The ${nick(winOf(gowScore))} move to ${rec(T(winOf(gowScore)).record)}!` : ""),
    performers: () => {
        const p = D.performers;
        if (!p[0]) return "";
        return `Top performances, and ${p[0].name} was on fire! ${spoken(p[0].line)}. ${p[0].game.startsWith("W") ? "Get that man a game ball!" : "In a losing effort, but wow."}${p.length > 2 ? ` Big days too for ${p.slice(1, 3).map((x) => x.name).join(" and ")}.` : ""}`;
      },
    leaders: () => {
        const pa = D.leaders[0], sk = D.leaders[3];
        const top = pa?.rows[0];
        if (!top) return "";
        const parts = [`${top.name} ${top.prev === 1 ? "is still the man under center" : "takes over the top spot"}, leading the league with ${fmt(top.value)} passing yards.`];
        const riser = D.leaders.flatMap((b) => b.rows.map((r) => ({ ...r, b }))).filter((r) => r.prev && r.prev - r.rank >= 3).sort((a, b) => (b.prev! - b.rank) - (a.prev! - a.rank))[0];
        if (riser) parts.push(`Watch out for ${riser.name}, rocketing up ${riser.prev! - riser.rank} spots to number ${riser.rank} in ${riser.b.title.toLowerCase()}!`);
        if (sk?.rows[0]) parts.push(`And ${sk.rows[0].name} is wrecking games, tops in the league with ${fmt(sk.rows[0].value)} sacks.`);
        return parts.join(" ");
      },
    milestones: () => (D.milestones.length ? `Milestone alert! ${D.milestones.slice(0, 3).map((m) => `${m.name}, ${m.big} ${m.text.split(/[.:]/)[0]!.replace(/,.*/, "")}!`).join(" ")} Hats off, fellas.` : ""),
    stories: () => {
        const picked = D.storylines.filter((s, i, all) => all.findIndex((x) => x.kind === s.kind) === i).slice(0, 2);
        return picked.length ? `Around the league. ${picked.map((s) => talk(s.text).replace(/^(?!The )([A-Z][a-z]+ )(beat|are|fall)/, "The $1$2")).join(" And, ").replace(/And, The/, "And, the")}` : "";
      },
    power: () => {
        const top = D.power[0];
        if (!top) return "";
        const climb = [...D.power].sort((a, b) => (b.prev - b.rank) - (a.prev - a.rank))[0]!;
        const fall = [...D.power].sort((a, b) => (a.prev - a.rank) - (b.prev - b.rank))[0]!;
        let s = `Power rankings! The ${nick(top.team)} ${/-0$/.test(top.record) ? `are perfect at ${rec(top.record)}, and they` : `are ${rec(top.record)} and`} ${top.prev === 1 ? "stay" : "climb to"} number one.`;
        if (climb.prev - climb.rank > 0) s += ` Biggest mover? The ${nick(climb.team)}, jumping ${climb.prev - climb.rank} spots to number ${climb.rank}!`;
        if (fall.rank - fall.prev > 0) s += ` And the ${nick(fall.team)} take a tumble, down ${fall.rank - fall.prev} to number ${fall.rank}.`;
        return s;
      },
    draft: () => {
        const p = D.draft.picks[0];
        if (!p || !p.name) return "";
        return `Now let's look ahead to the draft. If the season ended today, ${theNick(p.team)} would be on the clock, and the top name on the board is ${p.name}, a ${POS_NAME[p.pos] ?? p.pos} out of ${p.college}.${D.draft.headlines[0] ? ` Scouts are calling it ${D.draft.headlines[0].toLowerCase()}.` : ""}`;
      },
    signoff: () => (D.nextUp && user ? `Next up for your ${nick(user)}: ${D.nextUp.home === user ? `${theNick(D.nextUp.away)} come to town` : `a trip to see ${theNick(D.nextUp.home)}`} in ${D.nextUp.label.toLowerCase()}. That's your Weekly. We'll see you next week!` : "That's your Weekly. We'll see you next week!"),
  };
  return Object.fromEntries(Object.entries(fn).map(([k, f]) => [k, f()])) as Record<RecapSegmentId, string>;
}
