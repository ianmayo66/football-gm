// The app frame: the league list when no league is open, otherwise the top bar, the screen links
// and the screen for the current address (specs/11-ui.md sections 3 and 4).
import { setCustomLogos } from "./components/Monogram";
import { WEEKLY_RECAP_SHOW } from "../config/config";
import { useRecapWeek } from "./recap/store";
import { useEffect, useState, type CSSProperties } from "react";
import type { LeagueView } from "../worker/api";
import { client, leagueChanged, useView } from "./client";
import { Loading, Toasts } from "./components/Controls";
import { NavRow, TopBar } from "./components/TopBar";
import { UpgradePopup } from "./components/UpgradePopup";
import { SigningPopup, signingsOpen } from "./components/SigningPopup";
import { PhoneCallPopup } from "./components/PhoneCall";
import { FrenzyBar } from "./components/FrenzyBar";
import { SimScreen } from "./components/SimScreen";
import { RecapShow } from "./components/RecapShow";
import { EventShows } from "./events/EventShows";
import { useOpenShow } from "./events/store";
import { BlockingModal } from "./components/Blocking";
import { Shortcuts } from "./components/Shortcuts";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { useBusy } from "./actions";
import { useRoute } from "./router";
import { screenFor } from "./screens";
import { LeagueList } from "./screens/LeagueList";
import { NewLeague } from "./screens/NewLeague";
import { shade, onColor } from "./theme";
import { installSound, setMusicScene } from "./audio";
import { useSimScreen } from "./simScreen";
import { ShareApp } from "./screens/Share";

const SHARE_ROUTES = new Set(["replay", "duel", "move"]);

const LAST_LEAGUE_KEY = "fgm-open-league";

export function rememberLeague(id: string | null): void {
  try {
    if (id) sessionStorage.setItem(LAST_LEAGUE_KEY, id);
    else sessionStorage.removeItem(LAST_LEAGUE_KEY);
  } catch {
    // storage blocked: a reload goes back to the league list
  }
}

export function App() {
  const [open, setOpen] = useState<LeagueView | null>(null);
  const [lost, setLost] = useState(false);
  const [starting, setStarting] = useState(true);
  const route = useRoute();

  useEffect(() => {
    installSound();
    client.onLockLost = () => setLost(true);
    // A reload in the same tab reopens the league you were in (the address keeps your screen).
    let id: string | null = null;
    try {
      id = sessionStorage.getItem(LAST_LEAGUE_KEY);
    } catch {
      id = null;
    }
    if (!id) return setStarting(false);
    const leagueId = id;
    // On a reload the old page can hold the league's lock for a moment after the new page starts:
    // retry for a few seconds instead of dropping back to the league list.
    void (async () => {
      try {
        for (let i = 0; i < 16; i++) {
          const r = await client.call("openLeague", leagueId, {});
          if (r.status === "OPEN") return setOpen(r.view);
          await new Promise((res) => setTimeout(res, 250));
        }
      } catch {
        rememberLeague(null);
      } finally {
        setStarting(false);
      }
    })();
  }, []);

  if (starting) return <Loading />;
  // Share links (2026-12-17): a replay or head-to-head link opens on its own, league or no league.
  if (SHARE_ROUTES.has(route.parts[0] ?? "")) {
    return (
      <>
        <ShareApp route={route} open={open} onOpen={(v) => (rememberLeague(v.meta.leagueId), setOpen(v), leagueChanged())} />
        <Toasts />
      </>
    );
  }
  if (lost) {
    return (
      <main className="page">
        <h1 className="page-title">This league was opened elsewhere</h1>
        <p className="dim">Another tab took it over. Close this tab, or go back to your leagues.</p>
        <button className="btn gold" onClick={() => (setLost(false), setOpen(null), rememberLeague(null), (location.hash = "#/"))}>
          Back to leagues
        </button>
      </main>
    );
  }
  if (!open) {
    const onOpen = (v: LeagueView) => {
      rememberLeague(v.meta.leagueId);
      setOpen(v);
      leagueChanged();
    };
    return (
      <>
        <PreLeague onOpen={onOpen} />
        <Toasts />
      </>
    );
  }
  return (
    <Game
      onClose={async () => {
        await client.call("closeLeague");
        rememberLeague(null);
        setOpen(null);
        location.hash = "#/";
      }}
    />
  );
}

function PreLeague({ onOpen }: { onOpen: (v: LeagueView) => void }) {
  const route = useRoute();
  return route.path === "/new" ? <NewLeague onOpen={onOpen} /> : <LeagueList onOpen={onOpen} />;
}

function Game({ onClose }: { onClose: () => void }) {
  const route = useRoute();
  const shell = useView("shell");
  const busy = useBusy();
  const simOpen = useSimScreen().open;
  // A big-event show (spec 11 section 3f) brings its own music, like the weekly recap.
  const recapWeek = useRecapWeek();
  const showOpen = useOpenShow();
  const recapOpen = recapWeek !== null || showOpen !== null;
  const [, setSignClosed] = useState(0);
  useEffect(() => setMusicScene({ path: route.path, simOpen, recapOpen }), [route.path, simOpen, recapOpen]);
  if (!shell.data) return <Loading error={shell.error} />;
  setCustomLogos(shell.data.customLogos);
  const colors = shell.data.team?.colors ?? ["#2A313D", "#F2B544"];
  const vars = {
    "--team": colors[0],
    "--team2": colors[1],
    "--team-light": shade(colors[0], 0.12),
    "--team-dark": shade(colors[0], -0.33),
    "--on-team": onColor(colors[0]),
  } as CSSProperties;
  const Screen = screenFor(route);
  return (
    <div style={vars}>
      {busy && <div className="busy-bar" />}
      <TopBar shell={shell.data} path={route.path} />
      <NavRow path={route.path} onCloseLeague={onClose} badges={{ "/upgrades": shell.data.upgradesReady?.players }} />
      <FrenzyBar frenzy={shell.data.frenzy} onFaScreen={route.path === "/fa"} />
      <ErrorBoundary resetKey={`${route.path}?${route.query.toString()}`}>
        <Screen route={route} onCloseLeague={onClose} />
      </ErrorBoundary>
      <BlockingModal event={shell.data.blocking} />
      {!shell.data.blocking && (signingsOpen(shell.data.signings) ? <SigningPopup signings={shell.data.signings} onClose={() => setSignClosed((n) => n + 1)} /> : shell.data.calls.length > 0 && !simOpen ? <PhoneCallPopup calls={shell.data.calls} /> : <UpgradePopup upgrades={shell.data.upgrades} />)}
      <SimScreen />
      {WEEKLY_RECAP_SHOW && <RecapShow />}
      <EventShows event={shell.data.bigEvent ?? null} />
      <Shortcuts />
      <Toasts />
    </div>
  );
}
