// Team logos: a badge shape with an emblem in the team's colors, drawn in code (spec 12 section 7 started
// with abbreviation monograms; New Ideas v1 gave every team its own logo). A team that relocated or
// redesigned its logo is listed in the shell view; the rest use their default from config/teams.ts.
import { LOGOS, TEAMS } from "../../config/teams";
import type { TeamLogo } from "../../core/model/types";
import { LogoArt } from "./logos";

export interface CustomLogo {
  logo: TeamLogo;
  abbrev: string;
  colors: [string, string];
}

/** Custom logos by team id and by current abbreviation; refreshed from every shell view. */
let custom: Record<string, CustomLogo> = {};
export function setCustomLogos(list: Record<string, CustomLogo>): void {
  custom = {};
  for (const [id, c] of Object.entries(list)) {
    custom[id] = c;
    custom[c.abbrev] = c;
  }
}

export function Monogram({ abbrev, colors, size = 48, className, logo, teamId, inline }: { inline?: boolean; abbrev: string; colors?: [string, string]; size?: number; className?: string; logo?: TeamLogo | null; teamId?: string }) {
  const c = custom[teamId ?? ""] ?? custom[abbrev];
  const l = logo ?? c?.logo ?? LOGOS[teamId ?? abbrev] ?? LOGOS[abbrev] ?? { shape: "shield", emblem: "letters" };
  const cols = colors ?? c?.colors ?? TEAMS.find((t) => t.id === (teamId ?? abbrev))?.colors ?? ["#3A4C6E", "#F0EDE6"];
  return (
    <svg className={className} width={size} height={size} style={inline ? { verticalAlign: "middle", marginRight: 8, flexShrink: 0 } : undefined} viewBox="-2 -2 104 104" role="img" aria-label={`${c?.abbrev ?? abbrev} logo`}>
      <LogoArt shape={l.shape} emblem={l.emblem} colors={cols} abbrev={c?.abbrev ?? abbrev} />
    </svg>
  );
}

/** The team id inside a team link (for the logo lookup). */
export function idOf(link: { kind: string } | null | undefined): string | undefined {
  return link && link.kind === "team" && "id" in link ? String((link as { id: string }).id) : undefined;
}
