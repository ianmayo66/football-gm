// Section 4: the screen for each address. Screens still to come show a placeholder.
import type { ComponentType } from "react";
import type { Route } from "../router";
import { DepthChart } from "./DepthChart";
import { Home } from "./Home";
import { Player } from "./Player";
import { Roster } from "./Roster";
import { Settings } from "./Settings";

export interface ScreenProps {
  route: Route;
  onCloseLeague: () => void;
}

const ROUTES: { match: (parts: string[]) => boolean; screen: ComponentType<ScreenProps> }[] = [
  { match: (p) => p.length === 0, screen: Home },
  { match: (p) => p[0] === "roster" && p.length <= 2, screen: Roster },
  { match: (p) => p[0] === "player" && p.length === 2, screen: Player },
  { match: (p) => p[0] === "settings", screen: Settings },
  { match: (p) => p[0] === "depth" && (p.length === 1 || p[1] === "edit"), screen: DepthChart },
];

export function screenFor(route: Route): ComponentType<ScreenProps> {
  return ROUTES.find((r) => r.match(route.parts))?.screen ?? ComingSoon;
}

function ComingSoon({ route }: ScreenProps) {
  return (
    <main className="page">
      <div className="eyebrow">{route.path}</div>
      <h1 className="page-title">Coming soon</h1>
      <p className="dim">This screen is built in a later step of Milestone 11.</p>
      <a className="btn gold" href="#/">
        Back to Home
      </a>
    </main>
  );
}
