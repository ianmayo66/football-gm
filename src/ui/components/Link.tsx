// Section 3a: one link component for everything that has its own page. Never hand-build hrefs.
import { createContext, useContext, type ReactNode } from "react";
import type { Link } from "../../worker/views/links";
import { href } from "../router";

export function hrefOf(link: Link): string {
  switch (link.kind) {
    case "player":
      return href(`/player/${link.id}`);
    case "team":
      return href(`/roster/${link.id}`, { season: link.season });
    case "season":
      return href("/history", { season: link.season });
    case "draft":
      return href("/draft/results", { season: link.season, pick: link.pick });
    case "pick":
      return href(`/pick/${link.season}/${link.round}/${link.originalTeamId}`);
    case "game":
      return href(link.played ? `/game/${link.id}/box` : `/game/${link.id}`);
    case "award":
      return href("/awards", { season: link.season });
    case "coach":
      return href(`/coach/${link.id}`);
    case "stat":
      return href("/stats", { stat: link.stat, season: link.season, view: "table" });
    case "screen":
      return `#${link.route}`;
  }
}

/** Share links (2026-12-17): a game opened from a link has no league behind it, so its names aren't links. */
export const LinksOff = createContext(false);

/** A link from a view model. `gold` for links in prose; tables keep them plain (white, underline on hover). */
export function A({ link, gold, children, className }: { link: Link | null | undefined; gold?: boolean; children?: ReactNode; className?: string }) {
  const off = useContext(LinksOff);
  if (!link) return <>{children ?? "—"}</>;
  if (off) return <span className={className}>{children ?? link.label}</span>;
  return (
    <a className={`lnk${gold ? " gold" : ""}${className ? ` ${className}` : ""}`} href={hrefOf(link)} onClick={(e) => e.stopPropagation()}>
      {children ?? link.label}
    </a>
  );
}

// The named components from section 3a, so screens read clearly. All of them are the one link above.
export const PlayerLink = A;
export const TeamLink = A;
export const SeasonLink = A;
export const DraftPickLink = A;
export const GameLink = A;
