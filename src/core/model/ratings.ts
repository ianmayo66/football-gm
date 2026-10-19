// specs/01-data-model-and-ratings.md section 2.

export const RATING_GROUP_OF = {
  SPD: "PHYSICAL", ACC: "PHYSICAL", AGI: "PHYSICAL", COD: "PHYSICAL", STR: "PHYSICAL",
  JMP: "PHYSICAL", STA: "PHYSICAL", INJ: "PHYSICAL", TGH: "PHYSICAL",
  AWR: "MENTAL", PRC: "MENTAL",
  THP: "PASSING", SAC: "PASSING", MAC: "PASSING", DAC: "PASSING", RUN: "PASSING",
  TUP: "PASSING", PAC: "PASSING", BSK: "PASSING",
  CAR: "BALL_CARRYING", BCV: "BALL_CARRYING", BTK: "BALL_CARRYING", TRK: "BALL_CARRYING",
  SFA: "BALL_CARRYING", JKM: "BALL_CARRYING", SPM: "BALL_CARRYING",
  CTH: "RECEIVING", CIT: "RECEIVING", SPC: "RECEIVING", SRR: "RECEIVING",
  MRR: "RECEIVING", DRR: "RECEIVING", RLS: "RECEIVING",
  PBK: "BLOCKING", PBP: "BLOCKING", PBF: "BLOCKING", RBK: "BLOCKING", RBP: "BLOCKING",
  RBF: "BLOCKING", LBK: "BLOCKING", IBL: "BLOCKING",
  TAK: "DEFENSE", HTP: "DEFENSE", PUR: "DEFENSE", BSH: "DEFENSE", PMV: "DEFENSE",
  FMV: "DEFENSE", MCV: "DEFENSE", ZCV: "DEFENSE", PRS: "DEFENSE",
  KPW: "KICKING", KAC: "KICKING", RET: "KICKING",
} as const;

export type RatingKey = keyof typeof RATING_GROUP_OF;
export type RatingGroup = (typeof RATING_GROUP_OF)[RatingKey];
export type Ratings = Record<RatingKey, number>;

export const RATING_KEYS = Object.keys(RATING_GROUP_OF) as RatingKey[];

export const RATING_MIN = 0;
export const RATING_MAX = 99;

export function clampRating(value: number): number {
  return Math.min(RATING_MAX, Math.max(RATING_MIN, Math.round(value)));
}

/** Every rating set to the same value. Handy for tests and as a starting point. */
export function uniformRatings(value: number): Ratings {
  const ratings = {} as Ratings;
  for (const key of RATING_KEYS) ratings[key] = value;
  return ratings;
}
