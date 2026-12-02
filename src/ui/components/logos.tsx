// Team logos (New Ideas v1, Ian 2026-12-02: "logos for teams other than just the shield"). A logo is a
// badge shape in the team's primary color with an emblem in its secondary color, all drawn in code so
// there are no image files. Every emblem is drawn in a 100 × 100 box; cut-outs use the badge color.
import type { ReactElement } from "react";
import type { LogoEmblem, LogoShape } from "../../core/model/types";

type Draw = (fg: string, bg: string, abbrev: string) => ReactElement;

export const SHAPE_NAMES: Record<LogoShape, string> = {
  shield: "Shield", circle: "Roundel", hexagon: "Hexagon", diamond: "Diamond", square: "Block", pennant: "Pennant", octagon: "Octagon", crest: "Crest", none: "Emblem only",
};

/** Badge outlines (100 × 100). */
export const SHAPES: Record<Exclude<LogoShape, "none">, string> = {
  shield: "M50 3 L93 18 V50 C93 75 73 90 50 97 C27 90 7 75 7 50 V18 Z",
  circle: "M50 4 A46 46 0 1 1 49.99 4 Z",
  hexagon: "M50 3 L91 26.5 V73.5 L50 97 L9 73.5 V26.5 Z",
  diamond: "M50 2 L98 50 L50 98 L2 50 Z",
  square: "M20 6 H80 Q94 6 94 20 V80 Q94 94 80 94 H20 Q6 94 6 80 V20 Q6 6 20 6 Z",
  pennant: "M8 6 H92 V70 L50 96 L8 70 Z",
  octagon: "M31 4 H69 L96 31 V69 L69 96 H31 L4 69 V31 Z",
  crest: "M14 8 Q50 -2 86 8 L92 46 Q88 82 50 97 Q12 82 8 46 Z",
};

/** How far in the emblem sits for each shape (the diamond and pennant have less room). */
const INSET: Record<LogoShape, { scale: number; dy: number }> = {
  shield: { scale: 0.66, dy: -1 }, circle: { scale: 0.7, dy: 0 }, hexagon: { scale: 0.68, dy: 0 }, diamond: { scale: 0.64, dy: 0 },
  square: { scale: 0.74, dy: 0 }, pennant: { scale: 0.62, dy: -6 }, octagon: { scale: 0.72, dy: 0 }, crest: { scale: 0.66, dy: 0 }, none: { scale: 1, dy: 0 },
};

const S = (fg: string, w = 6) => ({ stroke: fg, strokeWidth: w, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" });

export const EMBLEMS: Record<LogoEmblem, { name: string; draw: Draw }> = {
  wing: {
    name: "Wing",
    draw: (fg) => (
      <g fill={fg}>
        <path d="M14 70 C22 42 48 24 88 20 C82 30 74 35 64 38 C74 38 80 40 84 44 C74 50 64 52 56 52 C64 54 69 57 72 62 C60 68 44 70 30 68 C38 72 42 76 44 80 C32 80 22 76 14 70 Z" />
      </g>
    ),
  },
  flamingo: {
    name: "Flamingo",
    draw: (fg, bg) => (
      <g>
        <path d="M24 56 C24 44 38 40 52 44 C60 46 62 52 60 58 C56 68 38 70 24 56 Z" fill={fg} />
        <path {...S(fg, 6)} d="M56 50 C66 44 66 34 60 28 C54 22 56 14 64 14" />
        <circle cx="66" cy="16" r="6" fill={fg} />
        <path d="M70 14 L80 18 L72 24 Z" fill={fg} />
        <circle cx="67" cy="15" r="1.6" fill={bg} />
        <path {...S(fg, 3.5)} d="M42 66 L44 88 M44 76 L36 70" />
      </g>
    ),
  },
  bowl: {
    name: "Chowder bowl",
    draw: (fg) => (
      <g>
        <path d="M12 50 H88 C88 70 72 82 50 82 C28 82 12 70 12 50 Z" fill={fg} />
        <rect x="36" y="82" width="28" height="6" rx="3" fill={fg} />
        <path {...S(fg, 5)} d="M34 42 C28 34 40 30 34 20 M50 42 C44 34 56 30 50 18 M66 42 C60 34 72 30 66 20" />
      </g>
    ),
  },
  awning: {
    name: "Corner store",
    draw: (fg, bg) => (
      <g>
        <rect x="20" y="44" width="60" height="42" fill={fg} />
        <path d="M14 24 H86 L82 44 H18 Z" fill={fg} />
        {[22, 38, 54, 70].map((x) => <path key={x} d={`M${x + 2} 26 H${x + 9} L${x + 8} 42 H${x + 1} Z`} fill={bg} />)}
        {[26, 42, 58, 74].map((x) => <circle key={x} cx={x} cy="45" r="7" fill={fg} />)}
        <rect x="28" y="58" width="18" height="28" fill={bg} />
        <rect x="54" y="58" width="18" height="14" fill={bg} />
      </g>
    ),
  },
  crab: {
    name: "Crab",
    draw: (fg, bg) => (
      <g>
        <ellipse cx="50" cy="60" rx="24" ry="15" fill={fg} />
        <path {...S(fg, 4)} d="M30 66 L16 74 M30 72 L20 82 M70 66 L84 74 M70 72 L80 82 M34 54 L24 40 M66 54 L76 40" />
        <path d="M14 34 C10 22 22 14 30 22 L24 30 L32 32 C30 40 18 42 14 34 Z" fill={fg} />
        <path d="M86 34 C90 22 78 14 70 22 L76 30 L68 32 C70 40 82 42 86 34 Z" fill={fg} />
        <path {...S(fg, 3)} d="M44 46 V36 M56 46 V36" />
        <circle cx="44" cy="34" r="4" fill={fg} />
        <circle cx="56" cy="34" r="4" fill={fg} />
        <path {...S(bg, 3)} d="M40 62 Q50 68 60 62" />
      </g>
    ),
  },
  chili: {
    name: "Chili pepper",
    draw: (fg, bg) => (
      <g>
        <path d="M26 32 C52 26 80 44 88 88 C70 68 46 58 26 54 C14 52 12 34 26 32 Z" fill={fg} />
        <path {...S(fg, 5)} d="M26 36 C22 28 24 20 32 16" />
        <path d="M20 36 C24 28 34 28 38 36 Z" fill={fg} />
        <path {...S(bg, 3)} d="M34 42 C48 42 62 50 70 64" />
      </g>
    ),
  },
  guitar: {
    name: "Guitar",
    draw: (fg, bg) => (
      <g transform="rotate(40 50 50) translate(50 50) scale(1.12) translate(-50 -50)">
        <rect x="46" y="8" width="8" height="46" fill={fg} />
        <rect x="42" y="4" width="16" height="10" rx="2" fill={fg} />
        <path d="M50 46 C62 46 66 54 62 62 C72 64 74 78 66 86 C58 94 42 94 34 86 C26 78 28 64 38 62 C34 54 38 46 50 46 Z" fill={fg} />
        <circle cx="50" cy="68" r="5" fill={bg} />
        <rect x="42" y="78" width="16" height="3" fill={bg} />
      </g>
    ),
  },
  dumpling: {
    name: "Pierogi",
    draw: (fg, bg) => (
      <g>
        <path d="M12 68 C12 40 30 26 50 26 C70 26 88 40 88 68 Z" fill={fg} />
        {Array.from({ length: 9 }, (_, i) => {
          const a = Math.PI - (i * Math.PI) / 8;
          return <circle key={i} cx={50 + 38 * Math.cos(a)} cy={68 - 38 * Math.sin(a) * 1.0} r="4" fill={bg} />;
        })}
        <path {...S(bg, 3)} d="M24 60 Q50 50 76 60" />
      </g>
    ),
  },
  rocket: {
    name: "Rocket",
    draw: (fg, bg) => (
      <g>
        <path d="M50 8 C64 22 66 44 62 68 H38 C34 44 36 22 50 8 Z" fill={fg} />
        <path d="M38 50 L24 66 V76 L38 68 Z M62 50 L76 66 V76 L62 68 Z" fill={fg} />
        <circle cx="50" cy="38" r="7" fill={bg} />
        <path d="M42 72 H58 L54 84 L50 94 L46 84 Z" fill={fg} />
        <path d="M46 72 H54 L50 84 Z" fill={bg} />
      </g>
    ),
  },
  wrench: {
    name: "Wrench",
    draw: (fg, bg) => (
      <g transform="rotate(45 50 50)">
        <rect x="44" y="30" width="12" height="54" rx="4" fill={fg} />
        <circle cx="50" cy="24" r="18" fill={fg} />
        <rect x="44" y="2" width="12" height="20" fill={bg} />
        <circle cx="50" cy="84" r="9" fill={fg} />
        <circle cx="50" cy="84" r="4" fill={bg} />
      </g>
    ),
  },
  wave: {
    name: "Wave",
    draw: (fg, bg) => (
      <g>
        <path d="M10 70 C24 70 28 42 50 34 C66 28 80 38 80 52 C72 44 60 46 58 56 C56 66 70 72 90 68 V84 H10 Z" fill={fg} />
        <path {...S(bg, 3)} d="M14 80 C30 76 44 80 60 76 C72 74 80 78 88 76" />
      </g>
    ),
  },
  flame: {
    name: "Flame",
    draw: (fg, bg) => (
      <g>
        <path d="M50 8 C58 26 76 36 74 60 C72 78 62 88 50 88 C38 88 26 78 26 60 C26 46 34 40 38 28 C42 40 46 44 50 46 C54 34 54 22 50 8 Z" fill={fg} />
        <path d="M50 52 C56 60 62 66 60 74 C58 82 54 84 50 84 C46 84 40 80 40 72 C40 66 46 64 50 52 Z" fill={bg} />
      </g>
    ),
  },
  mountain: {
    name: "Mountains",
    draw: (fg, bg) => (
      <g>
        <path d="M6 80 L38 28 L54 52 L66 36 L94 80 Z" fill={fg} />
        <path d="M38 28 L47 42 L41 40 L36 46 L31 40 Z M66 36 L73 47 L68 45 L64 49 L60 45 Z" fill={bg} />
      </g>
    ),
  },
  grill: {
    name: "Barbecue",
    draw: (fg, bg) => (
      <g>
        <path {...S(fg, 4)} d="M40 28 C34 20 44 16 38 8 M54 28 C48 20 58 16 52 8" />
        <path d="M12 38 H88 C88 60 72 72 50 72 C28 72 12 60 12 38 Z" fill={fg} />
        <path {...S(bg, 3)} d="M22 46 H78 M28 54 H72" />
        <path {...S(fg, 5)} d="M34 70 L26 90 M66 70 L74 90 M50 72 V90" />
      </g>
    ),
  },
  dice: {
    name: "Dice",
    draw: (fg, bg) => (
      <g>
        <g transform="rotate(-14 34 58)">
          <rect x="12" y="36" width="44" height="44" rx="8" fill={fg} />
          {[[24, 48], [44, 48], [34, 58], [24, 68], [44, 68]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="4.5" fill={bg} />)}
        </g>
        <g transform="rotate(16 66 40)">
          <rect x="46" y="18" width="40" height="40" rx="8" fill={fg} stroke={bg} strokeWidth="3" />
          {[[57, 29], [75, 47], [66, 38]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="4.2" fill={bg} />)}
        </g>
      </g>
    ),
  },
  road: {
    name: "Freeway",
    draw: (fg, bg) => (
      <g>
        <path d="M40 10 H60 L88 90 H12 Z" fill={fg} />
        {([[49, 16, 51, 26], [48.5, 34, 51.5, 48], [48, 56, 52, 74]] as const).map(([a, b, c, d]) => <path key={b} d={`M${a} ${b} H${c} L${c + 0.5} ${d} H${a - 0.5} Z`} fill={bg} />)}
        <path d="M14 88 L41 12 M86 88 L59 12" {...S(bg, 2)} />
      </g>
    ),
  },
  derrick: {
    name: "Oil derrick",
    draw: (fg) => (
      <g>
        <path {...S(fg, 7)} d="M34 86 L50 10 L66 86 M39 66 H61 M43 46 H57 M39 66 L57 46 M61 66 L43 46" />
        <rect x="26" y="84" width="48" height="6" rx="2" fill={fg} />
        <path d="M78 22 C84 32 86 36 86 40 C86 45 82 48 78 48 C74 48 70 45 70 40 C70 36 72 32 78 22 Z" fill={fg} />
      </g>
    ),
  },
  skyline: {
    name: "Skyline",
    draw: (fg, bg) => (
      <g>
        <path d="M8 86 V54 H20 V40 H30 V60 H38 V22 L44 14 L50 22 V46 H58 V30 H70 V52 H78 V44 H92 V86 Z" fill={fg} />
        {[[42, 30], [42, 40], [62, 38], [62, 48], [12, 62], [22, 50], [82, 54]].map(([x, y]) => <rect key={`${x}${y}`} x={x} y={y} width="4" height="5" fill={bg} />)}
      </g>
    ),
  },
  hoagie: {
    name: "Hoagie",
    draw: (fg, bg) => (
      <g>
        <path d="M10 52 C10 34 30 28 50 28 C70 28 90 34 90 52 Z" fill={fg} />
        <path d="M10 60 H90 C90 72 72 76 50 76 C28 76 10 72 10 60 Z" fill={fg} />
        <path d="M12 54 C20 50 24 58 32 54 C40 50 44 58 52 54 C60 50 64 58 72 54 C80 50 84 58 88 54" {...S(fg, 4)} />
        <path {...S(bg, 3)} d="M30 38 L36 34 M46 36 L52 32 M62 38 L68 34" />
      </g>
    ),
  },
  obelisk: {
    name: "Monument",
    draw: (fg) => (
      <g fill={fg}>
        <path d="M50 6 L58 18 L62 80 H38 L42 18 Z" />
        <rect x="26" y="80" width="48" height="6" rx="1" />
        <rect x="18" y="88" width="64" height="5" rx="1" />
      </g>
    ),
  },
  bull: {
    name: "Bull",
    draw: (fg, bg) => (
      <g>
        <path d="M6 26 C12 40 24 44 36 38 L40 46 C26 52 10 44 6 26 Z M94 26 C88 40 76 44 64 38 L60 46 C74 52 90 44 94 26 Z" fill={fg} />
        <path d="M34 36 C40 32 60 32 66 36 C68 52 64 70 58 82 C54 88 46 88 42 82 C36 70 32 52 34 36 Z" fill={fg} />
        <circle cx="42" cy="50" r="3.5" fill={bg} />
        <circle cx="58" cy="50" r="3.5" fill={bg} />
        <path {...S(bg, 3)} d="M44 76 C47 79 53 79 56 76" />
      </g>
    ),
  },
  gear: {
    name: "Gear",
    draw: (fg, bg) => (
      <g>
        {Array.from({ length: 10 }, (_, i) => <rect key={i} x="44" y="6" width="12" height="20" rx="2" fill={fg} transform={`rotate(${i * 36} 50 50)`} />)}
        <circle cx="50" cy="50" r="32" fill={fg} />
        <circle cx="50" cy="50" r="13" fill={bg} />
      </g>
    ),
  },
  cheese: {
    name: "Cheese wedge",
    draw: (fg, bg) => (
      <g>
        <path d="M10 72 L82 30 L90 40 V78 H10 Z" fill={fg} />
        <path d="M10 72 L82 30 L90 40 L18 74 Z" fill={bg} opacity="0.35" />
        {[[34, 64, 5], [56, 58, 6], [76, 64, 4], [70, 48, 3.5], [48, 70, 3]].map(([x, y, r]) => <circle key={`${x}${y}`} cx={x} cy={y} r={r} fill={bg} />)}
      </g>
    ),
  },
  axe: {
    name: "Axe",
    draw: (fg, bg) => (
      <g transform="rotate(-28 50 50)">
        <rect x="45" y="10" width="10" height="86" rx="4" fill={fg} />
        <path d="M55 14 H64 C72 8 86 8 92 14 C96 26 96 42 92 54 C86 60 72 60 64 54 H55 Z" fill={fg} />
        <path d="M45 18 H36 L30 22 V34 L36 38 H45 Z" fill={fg} />
        <path {...S(bg, 3)} d="M88 18 C92 28 92 42 88 50" />
      </g>
    ),
  },
  peach: {
    name: "Peach",
    draw: (fg, bg) => (
      <g>
        <path d="M50 30 C66 20 88 30 86 54 C84 76 66 88 50 88 C34 88 16 76 14 54 C12 30 34 20 50 30 Z" fill={fg} />
        <path {...S(bg, 3)} d="M50 32 C42 46 42 68 48 84" />
        <path d="M52 28 C56 14 70 8 82 12 C76 24 64 30 52 28 Z" fill={fg} />
        <path {...S(fg, 4)} d="M50 30 L48 18" />
      </g>
    ),
  },
  flag: {
    name: "Checkered flag",
    draw: (fg, bg) => (
      <g>
        <path {...S(fg, 5)} d="M18 10 V92" />
        <path d="M20 12 C40 4 56 20 86 12 V56 C56 64 40 48 20 56 Z" fill={fg} />
        <clipPath id="flag-clip"><path d="M20 12 C40 4 56 20 86 12 V56 C56 64 40 48 20 56 Z" /></clipPath>
        <g clipPath="url(#flag-clip)" fill={bg}>
          {Array.from({ length: 24 }, (_, i) => {
            const c = i % 6;
            const r = Math.floor(i / 6);
            return (c + r) % 2 === 0 ? <rect key={i} x={20 + c * 11} y={6 + r * 13} width="11" height="13" transform={`skewY(${c % 2 ? 4 : -4})`} /> : null;
          })}
        </g>
      </g>
    ),
  },
  mask: {
    name: "Carnival mask",
    draw: (fg, bg) => (
      <g>
        <path d="M8 46 C20 38 36 40 50 48 C64 40 80 38 92 46 C92 64 80 74 64 70 C58 68 54 62 50 62 C46 62 42 68 36 70 C20 74 8 64 8 46 Z" fill={fg} />
        <path d="M24 52 C28 48 36 48 40 54 C34 58 28 58 24 52 Z M60 54 C64 48 72 48 76 52 C72 58 66 58 60 54 Z" fill={bg} />
        <path d="M66 38 C62 24 66 12 76 6 C76 20 74 30 70 40 Z M72 40 C74 28 82 18 92 16 C88 28 82 36 76 42 Z" fill={fg} />
      </g>
    ),
  },
  cigar: {
    name: "Cigar",
    draw: (fg, bg) => (
      <g>
        <g transform="rotate(-24 50 60)">
          <rect x="10" y="54" width="76" height="16" rx="8" fill={fg} />
          <rect x="26" y="54" width="10" height="16" fill={bg} />
          <rect x="80" y="54" width="8" height="16" rx="4" fill={bg} opacity="0.5" />
        </g>
        <path {...S(fg, 4)} d="M80 30 C74 22 84 18 78 8 M90 32 C86 26 92 22 88 14" />
      </g>
    ),
  },
  cactus: {
    name: "Saguaro",
    draw: (fg) => (
      <g fill={fg}>
        <rect x="40" y="10" width="20" height="82" rx="10" />
        <path d="M40 58 H28 C20 58 16 52 16 44 V30 C16 24 28 24 28 30 V46 H40 Z" />
        <path d="M60 48 H72 V26 C72 20 84 20 84 26 V40 C84 48 80 58 72 58 H60 Z" />
        <rect x="24" y="88" width="52" height="5" rx="2" />
      </g>
    ),
  },
  star: {
    name: "Star",
    draw: (fg, bg) => (
      <g>
        <path d="M50 6 L61 37 L94 38 L68 58 L77 90 L50 71 L23 90 L32 58 L6 38 L39 37 Z" fill={fg} />
        <path d="M50 26 L55 42 L72 42 L58 52 L63 68 L50 58 L37 68 L42 52 L28 42 L45 42 Z" fill={bg} opacity="0.35" />
      </g>
    ),
  },
  cloud: {
    name: "Fog",
    draw: (fg, bg) => (
      <g>
        <path d="M24 66 C12 66 8 54 16 48 C14 36 28 30 36 36 C40 24 60 22 66 34 C78 30 90 40 86 52 C94 56 92 66 82 66 Z" fill={fg} />
        <path {...S(fg, 5)} d="M18 76 H70 M30 86 H82" />
        <path {...S(bg, 3)} d="M30 54 H70" />
      </g>
    ),
  },
  cup: {
    name: "Espresso",
    draw: (fg, bg) => (
      <g>
        <path {...S(fg, 4)} d="M38 28 C32 20 42 16 36 8 M54 28 C48 20 58 16 52 8" />
        <path d="M18 36 H74 V50 C74 68 62 78 46 78 C30 78 18 68 18 50 Z" fill={fg} />
        <path {...S(fg, 7)} d="M74 44 C88 42 88 60 72 62" />
        <path d="M8 82 H86 C84 88 78 90 72 90 H22 C16 90 10 88 8 82 Z" fill={fg} />
        <path {...S(bg, 3)} d="M28 44 H64" />
      </g>
    ),
  },
  letters: {
    name: "Letters",
    draw: (fg, _bg, abbrev) => (
      <text x="50" y="66" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize={abbrev.length > 2 ? 40 : 50} fill={fg}>{abbrev}</text>
    ),
  },
  football: {
    name: "Football",
    draw: (fg, bg) => (
      <g transform="rotate(-35 50 50)">
        <path d="M8 50 C20 26 80 26 92 50 C80 74 20 74 8 50 Z" fill={fg} />
        <path {...S(bg, 3)} d="M34 50 H66 M40 44 V56 M47 44 V56 M54 44 V56 M61 44 V56 M18 40 C22 46 22 54 18 60 M82 40 C78 46 78 54 82 60" />
      </g>
    ),
  },
  bolt: {
    name: "Lightning",
    draw: (fg) => <path d="M60 4 L22 56 H46 L38 96 L80 40 H54 Z" fill={fg} />,
  },
  anchor: {
    name: "Anchor",
    draw: (fg) => (
      <g>
        <circle cx="50" cy="16" r="8" {...S(fg, 5)} />
        <path {...S(fg, 7)} d="M50 24 V86 M32 38 H68 M16 60 C18 78 34 88 50 88 C66 88 82 78 84 60" />
        <path d="M10 64 L16 54 L24 64 Z M76 64 L84 54 L90 64 Z" fill={fg} />
      </g>
    ),
  },
  crown: {
    name: "Crown",
    draw: (fg, bg) => (
      <g>
        <path d="M12 30 L32 52 L50 20 L68 52 L88 30 L80 76 H20 Z" fill={fg} />
        <rect x="18" y="80" width="64" height="8" rx="2" fill={fg} />
        <circle cx="50" cy="60" r="5" fill={bg} />
        <circle cx="32" cy="64" r="3.5" fill={bg} />
        <circle cx="68" cy="64" r="3.5" fill={bg} />
      </g>
    ),
  },
  paw: {
    name: "Paw",
    draw: (fg) => (
      <g fill={fg}>
        <path d="M50 50 C64 50 78 64 76 76 C74 88 60 84 50 84 C40 84 26 88 24 76 C22 64 36 50 50 50 Z" />
        <ellipse cx="22" cy="44" rx="8" ry="11" transform="rotate(-20 22 44)" />
        <ellipse cx="38" cy="26" rx="8" ry="12" transform="rotate(-8 38 26)" />
        <ellipse cx="62" cy="26" rx="8" ry="12" transform="rotate(8 62 26)" />
        <ellipse cx="78" cy="44" rx="8" ry="11" transform="rotate(20 78 44)" />
      </g>
    ),
  },
  trident: {
    name: "Trident",
    draw: (fg) => (
      <g>
        <path {...S(fg, 7)} d="M50 14 V94 M24 18 V40 C24 52 36 58 50 58 C64 58 76 52 76 40 V18" />
        <path d="M50 2 L58 18 H42 Z M24 6 L31 20 H17 Z M76 6 L83 20 H69 Z" fill={fg} />
      </g>
    ),
  },
  eagle: {
    name: "Eagle",
    draw: (fg, bg) => (
      <g>
        <path d="M50 30 C40 22 22 20 4 26 C14 30 20 36 22 42 C14 42 10 46 8 50 C20 50 30 52 38 58 L42 84 L50 92 L58 84 L62 58 C70 52 80 50 92 50 C90 46 86 42 78 42 C80 36 86 30 96 26 C78 20 60 22 50 30 Z" fill={fg} />
        <circle cx="50" cy="26" r="9" fill={fg} />
        <path d="M56 24 L66 28 L56 32 Z" fill={fg} />
        <circle cx="52" cy="24" r="2" fill={bg} />
      </g>
    ),
  },
};

function lum(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0.5;
  const n = parseInt(m[1]!, 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
}

/** Contrast ratio (WCAG) between two colors. */
export function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** The emblem color: the secondary color, or white / near-black when it would vanish on the badge. */
export function emblemColor(badge: string, second: string): string {
  if (contrast(badge, second) >= 2.4) return second;
  return contrast(badge, "#FFFFFF") >= contrast(badge, "#111111") ? "#FFFFFF" : "#111111";
}

/** A team logo at any size. `logo` comes from the worker; colors are [badge, emblem]. */
export function LogoArt({ shape, emblem, colors, abbrev }: { shape: LogoShape; emblem: LogoEmblem; colors: [string, string]; abbrev: string }) {
  const c1 = colors[0];
  const c2 = emblemColor(colors[0], colors[1]);
  const e = EMBLEMS[emblem] ?? EMBLEMS.letters;
  if (shape === "none") {
    return <g style={{ filter: "drop-shadow(0 1px 1px rgba(0,0,0,0.35))" }}>{e.draw(c1, c2, abbrev)}</g>;
  }
  const { scale, dy } = INSET[shape];
  const off = 50 - 50 * scale;
  return (
    <g>
      <path d={SHAPES[shape]} fill={c1} stroke={colors[1]} strokeWidth="5" strokeLinejoin="round" />
      <path d={SHAPES[shape]} fill="none" stroke="#000" strokeOpacity="0.18" strokeWidth="1.2" transform="translate(50 50) scale(0.88) translate(-50 -50)" />
      <g transform={`translate(${off} ${off + dy}) scale(${scale})`}>{e.draw(c2, c1, abbrev)}</g>
    </g>
  );
}
