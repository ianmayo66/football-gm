// Words for written scout reports, interviews, the war room and draft buzz (spec 06 sections 4b-4e;
// Ian 2026-12-16 picked ideas 1, 5, 7 and 8). Plain game text, no numbers that would leak a rating.
import type { RatingKey } from "../model/ratings";
import type { MedicalGrade } from "../draft/types";
import type { PlayerTrait } from "../model/types";
import type { DevFeel } from "./scouting";

/** What a scout writes when a rating is a strength, and when it's a concern. Skill ratings only. */
export const RATING_PHRASES: Partial<Record<RatingKey, [strength: string, concern: string]>> = {
  AWR: ["Sees the whole field and is rarely fooled", "Late to diagnose, bites on misdirection"],
  PRC: ["Plays fast because he reads it fast", "Hesitates before he trusts what he sees"],
  THP: ["Arm talent to make every throw", "Ball dies on deep outs and the far hash"],
  SAC: ["Puts quick game throws right on the numbers", "Misses easy throws underneath"],
  MAC: ["Drives the ball into tight windows over the middle", "Intermediate throws sail on him"],
  DAC: ["Drops the deep ball in the bucket", "Overthrows open receivers deep"],
  RUN: ["Keeps his eyes downfield and throws well on the move", "Accuracy falls apart once he's flushed"],
  TUP: ["Stands in and delivers with a rush in his face", "Panics and drifts when the pocket closes"],
  PAC: ["Sells play action with a smooth fake", "Play fakes don't move the linebackers"],
  BSK: ["Ball security and smart throwaways under pressure", "Holds the ball too long and takes sacks"],
  CAR: ["Never puts the ball on the ground", "Fumbles in traffic, loose with the ball"],
  BCV: ["Patient runner who finds the cutback lane", "Runs into the backs of his blockers"],
  BTK: ["Breaks arm tackles and falls forward", "Goes down on first contact"],
  TRK: ["Runs through linebackers, punishing finisher", "Avoids contact instead of finishing runs"],
  SFA: ["Stiff arm keeps defenders off his legs", "Doesn't use his free hand to create room"],
  JKM: ["Makes people miss in a phone booth", "Stiff hips, can't make a man miss"],
  SPM: ["Spin move gets him out of trouble", "Predictable in the open field"],
  CTH: ["Strong, reliable hands", "Concentration drops, body catches"],
  CIT: ["Wins contested catches over the middle", "Hears footsteps and lets the ball go"],
  SPC: ["Highlight catches on the sideline", "Can't win 50-50 balls"],
  SRR: ["Sharp out of his breaks on short routes", "Rounds off short routes"],
  MRR: ["Gets open on the dig and the comeback", "Can't separate at the intermediate level"],
  DRR: ["Stacks corners and gets on top deep", "Doesn't threaten deep, lets corners sit"],
  RLS: ["Beats press at the line with his hands", "Gets jammed and thrown off his route"],
  PBK: ["Smooth pass setter, rarely beaten clean", "Gives up pressure in his kick slide"],
  PBP: ["Anchors against bull rushers", "Gets walked back into the quarterback"],
  PBF: ["Quick feet to mirror speed rushers", "Oversets and gets beaten inside"],
  RBK: ["Moves people in the run game", "Stalemates at the point of attack"],
  RBP: ["Drives defenders off the ball", "Doesn't generate push"],
  RBF: ["Reaches and seals on zone runs", "Late to reach on outside zone"],
  LBK: ["Climbs to the second level and finishes blocks", "Whiffs on linebackers in space"],
  IBL: ["Lands his punch first, strong hands", "Wide hands, defenders get into his chest"],
  TAK: ["Wraps up and drives through ballcarriers", "Misses tackles, grabs instead of wrapping"],
  HTP: ["Big hitter who changes games", "Doesn't play with violence on contact"],
  PUR: ["Runs sideline to sideline, never quits on a play", "Doesn't chase from the backside"],
  BSH: ["Sheds blocks to make the play", "Gets stuck on blocks"],
  PMV: ["Converts speed to power, bull rush collapses the pocket", "Gets stonewalled when he goes through a man"],
  FMV: ["Swim and rip moves win before the tackle sets", "Only one pass-rush move"],
  MCV: ["Sticky in man coverage, mirrors receivers", "Grabby when receivers get on him in man"],
  ZCV: ["Reads the quarterback and breaks on the ball in zone", "Loses his zone landmarks, gives up seams"],
  PRS: ["Physical at the line, reroutes receivers", "Can't get hands on receivers at the line"],
  KPW: ["Big leg", "Lacks leg strength from distance"],
  KAC: ["Consistent and accurate", "Inconsistent ball striking"],
  RET: ["Dangerous in the return game", "Indecisive in the return game"],
};

export const strengthText = (k: RatingKey) => RATING_PHRASES[k]?.[0] ?? "Solid technique";
export const concernText = (k: RatingKey) => RATING_PHRASES[k]?.[1] ?? "Technique needs work";

/** The grade box's line under "Rd N" (8 = undrafted). */
export const ROUND_LINES: Record<number, string> = {
  1: "Starter as a rookie",
  2: "Rotation as a rookie, starter by Year 2",
  3: "Good depth with starter upside",
  4: "Developmental backup",
  5: "Backup with one NFL trait",
  6: "Camp battle for a roster spot",
  7: "Practice squad type",
  8: "Priority free agent at best",
};

export const roundLabel = (round: number) => (round >= 8 ? "UDFA" : `Rd ${round}`);

/** A first-look line, before the scout has enough tape for strengths and concerns. */
export function firstLookText(strength: RatingKey, archetype: string): string {
  return `First look: ${archetype.toLowerCase()} type. ${strengthText(strength)}. Need more tape.`;
}

/** The scout's bottom line for the war room, from his round grade and his top strength or worst concern. */
export function warRoomQuote(round: number, strength: RatingKey, concern: RatingKey, high: boolean): string {
  if (high) return round <= 1 ? `"${strengthText(strength)}. He's a Round 1 player, I'd stake my name on it."` : `"${strengthText(strength)}. I have him in Round ${Math.min(round, 7)} and I'd take him there."`;
  return round >= 8 ? `"${concernText(concern)}. I wouldn't draft him at all."` : `"${concernText(concern)}. I can't put him above Round ${round}."`;
}

/** Interview answers (section 4c), two takes on each outcome so a class doesn't read the same. */
export const WORK_ANSWERS: Record<DevFeel, [string, string]> = {
  POSITIVE: [
    "I'm in the building at six. Ask my coaches, I watched every snap of our bowl loss three times.",
    "I've got a notebook for every opponent since high school. I want to be coached hard.",
  ],
  NEUTRAL: [
    "I do what's asked. Lift, meetings, film. I'll do whatever the program is.",
    "I work hard when it counts. In season I'm locked in.",
  ],
  CONCERN: [
    "Honestly, I'll pick it up once I'm getting paid. College was a lot.",
    "Film's not really my thing. I play better when I don't think too much.",
  ],
};
export const WORK_REVEALS: Record<DevFeel, string> = { POSITIVE: "Work ethic: high. Dev feel Positive", NEUTRAL: "Work ethic: average. Dev feel Neutral", CONCERN: "Work ethic: a worry. Dev feel Concern" };

export const TRAIT_ANSWERS: Record<PlayerTrait, string> = {
  NONE: "I just want to play ball. Wherever you put me, I'll be fine.",
  WINNER: "I don't care about stats. I want rings. I can't stand losing.",
  LOYAL: "If a team believes in me, I'll be there my whole career. That matters to me.",
  MONEY: "Football's a business. I'm going to take care of my family first.",
  SPOTLIGHT: "I want the big stage. Prime time, the ball in my hands, that's me.",
};
export const TRAIT_REVEALS: Record<PlayerTrait, string> = {
  NONE: "Personality: no strong trait", WINNER: "Personality: Winner", LOYAL: "Personality: Loyal", MONEY: "Personality: Money", SPOTLIGHT: "Personality: Spotlight",
};

export const HEALTH_ANSWERS: Record<MedicalGrade, string> = {
  A: "Never missed a practice. Knock on wood.",
  B: "Rolled an ankle as a sophomore, missed a week. That's it.",
  C: "I had a shoulder thing last year. Played through most of it.",
  D: "The knee's fine now. The doctors cleared me in the spring, mostly.",
  F: "I've had a couple surgeries. I know what you've read, but I feel good.",
};

export const FOOTBALL_ANSWERS = {
  STRONG: "He drew up our whole red-zone package on the whiteboard and explained every check.",
  AVERAGE: "He knew his own job well but got lost on what the others were doing.",
};

/** The four interview questions as the panel asks them. */
export const INTERVIEW_QUESTIONS_TEXT = {
  WORK: "What does your week look like in season?",
  PERSONALITY: "What do you want out of your career?",
  HEALTH: "Walk me through your injury history.",
  FOOTBALL: "Draw up your favorite play on the whiteboard.",
} as const;

/** A scout's call on a rumor (section 4e), and why, by his call. */
export const BUZZ_REAL_REASONS = [
  "This one's real. They've been on him all fall.",
  "Real. Their area scout has been at every one of his games.",
  "I believe it. They had him in for a visit and stayed late.",
];
export const BUZZ_SMOKE_REASONS = [
  "Smoke. They want someone to trade up for him.",
  "That's a smoke screen. They're hiding who they really want.",
  "Don't buy it. That leak came from their front office on purpose.",
];
