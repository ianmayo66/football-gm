// Team logos in version 1 are monograms: the abbreviation in the team's colors on a shape, drawn in code
// (specs/12-opening-rosters.md section 7).
export function Monogram({ abbrev, colors, size = 48, className }: { abbrev: string; colors: [string, string]; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={`${abbrev} logo`}>
      <path d="M24 2 L44 10 V24 C44 36 34 43 24 46 C14 43 4 36 4 24 V10 Z" fill={colors[0]} stroke={colors[1]} strokeWidth="3" />
      <text x="24" y="31" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize={abbrev.length > 2 ? 15 : 19} fill={colors[1]}>
        {abbrev}
      </text>
    </svg>
  );
}
