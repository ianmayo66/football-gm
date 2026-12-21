// Section 4: the screen for each address. Screens still to come show a placeholder.
import type { ComponentType } from "react";
import type { Route } from "../router";
import { Awards } from "./Awards";
import { History } from "./History";
import { News } from "./News";
import { DraftResults, PickDetail } from "./Picks";
import { Cap } from "./Cap";
import { Coach } from "./Coach";
import { Staff } from "./Staff";
import { Draft } from "./Draft";
import { FreeAgency } from "./FreeAgency";
import { TrainingCamp } from "./TrainingCamp";
import { Scouting } from "./Scouting";
import { DepthChart } from "./DepthChart";
import { GameScreen } from "./Game";
import { Home } from "./Home";
import { Player } from "./Player";
import { Roster } from "./Roster";
import { Schedule } from "./Schedule";
import { Settings } from "./Settings";
import { Standings } from "./Standings";
import { Stats } from "./Stats";
import { Trade } from "./Trade";
import { Upgrades } from "./Upgrades";
import { Readiness } from "./Readiness";
import { Practice } from "./Practice";
import { Franchise } from "./Franchise";
import { RivalGms } from "./RivalGms";
import { WhatIf } from "./WhatIf";
import { Friends } from "./Friends";
import { Press } from "./Press";
import { Column } from "./Column";
import { Ask } from "./Ask";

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
  { match: (p) => p[0] === "game" && p.length >= 2 && p.length <= 3, screen: GameScreen },
  { match: (p) => p[0] === "schedule", screen: Schedule },
  { match: (p) => p[0] === "standings", screen: Standings },
  { match: (p) => p[0] === "stats", screen: Stats },
  { match: (p) => p[0] === "cap", screen: Cap },
  { match: (p) => p[0] === "trade", screen: Trade },
  { match: (p) => p[0] === "coach" && p.length <= 2, screen: Coach },
  { match: (p) => p[0] === "staff", screen: Staff },
  { match: (p) => p[0] === "scouting", screen: Scouting },
  { match: (p) => p[0] === "draft" && p[1] === "results", screen: DraftResults },
  { match: (p) => p[0] === "draft", screen: Draft },
  { match: (p) => p[0] === "pick" && p.length === 4, screen: PickDetail },
  { match: (p) => p[0] === "fa", screen: FreeAgency },
  { match: (p) => p[0] === "camp", screen: TrainingCamp },
  { match: (p) => p[0] === "awards", screen: Awards },
  { match: (p) => p[0] === "history", screen: History },
  { match: (p) => p[0] === "news", screen: News },
  { match: (p) => p[0] === "upgrades", screen: Upgrades },
  { match: (p) => p[0] === "readiness", screen: Readiness },
  { match: (p) => p[0] === "practice", screen: Practice },
  { match: (p) => p[0] === "franchise", screen: Franchise },
  { match: (p) => p[0] === "gms", screen: RivalGms },
  { match: (p) => p[0] === "whatif", screen: WhatIf },
  { match: (p) => p[0] === "friends", screen: Friends },
  { match: (p) => p[0] === "press", screen: Press },
  { match: (p) => p[0] === "column", screen: Column },
  { match: (p) => p[0] === "ask", screen: Ask },
];

export function screenFor(route: Route): ComponentType<ScreenProps> {
  return ROUTES.find((r) => r.match(route.parts))?.screen ?? ComingSoon;
}

function ComingSoon({ route }: ScreenProps) {
  return (
    <main className="page">
      <div className="eyebrow">{route.path}</div>
      <h1 className="page-title">Page not found</h1>
      <p className="dim">There's no screen at this address. It may be an old link.</p>
      <a className="btn gold" href="#/">
        Back to Home
      </a>
    </main>
  );
}
