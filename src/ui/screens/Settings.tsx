// Settings (specs/11-ui.md section 5.22): difficulty, coach firing, Watch speed, injuries, Frenzy, sim style,
// length, the auto-manage switches, and the league file (export, import, delete). Every change saves
// at once.
import { useRef, useState, type ReactNode } from "react";
import type { ScreenProps } from ".";
import type { SettingsChange } from "../../worker/api";
import type { LeagueMeta } from "../../storage/schema";
import { act, client, leagueChanged, useView } from "../client";
import { run, toast } from "../actions";
import { Loading, Seg } from "../components/Controls";
import { DeleteDialog, download } from "./LeagueList";
import { SIM_SHOW } from "../../config/config";
import { setSimPrefs, useSimPrefs, type SimStyle } from "../simStyle";

async function change(c: SettingsChange, msg: string) {
  await run(async () => {
    await client.call("updateSettings", c);
    leagueChanged();
  }, msg);
}

function Row({ title, help, children }: { title: string; help: ReactNode; children: ReactNode }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: 24, alignItems: "center", padding: "16px 0", borderTop: "1px solid var(--row-line)" }}>
      <div>
        <strong style={{ color: "#fff", fontSize: 16 }}>{title}</strong>
        <div className="dim" style={{ marginTop: 4, lineHeight: 1.5, fontSize: 14 }}>{help}</div>
      </div>
      <div>{children}</div>
    </div>
  );
}

function Toggle({ on, onChange, disabled, label }: { on: boolean; onChange: (on: boolean) => void; disabled?: boolean; label: string }) {
  return <Seg label={label} value={on ? "on" : "off"} options={[{ value: "on", label: "On" }, { value: "off", label: "Off" }]} onChange={(v) => !disabled && onChange(v === "on")} />;
}

const STYLE_HELP: Record<SimStyle, string> = {
  cinematic: "The full light show: the stadium lights come up around a ball of light that races around the stadium, every final score sets off a burst, the week board fills in, then Week Complete.",
  board: "The week board over the stadium at night, with the light show in the background. No opening.",
  classic: "No light show: the sim screen with every score, your game's breakdown, the headlines and the week-by-week strip.",
};

/** How a sim is shown (spec 11 section 3c). Saved on this device, not in the league. */
function SimStyleSettings() {
  const p = useSimPrefs();
  return (
    <section className="panel" style={{ marginBottom: 20 }}>
      <h2 style={{ marginBottom: 4 }}>Sim screen</h2>
      <div className="dim" style={{ fontSize: 14 }}>Saved on this device, for every league. The show never slows the sim: when the last game is final it goes straight to the result.</div>
      <Row title="Sim style" help={STYLE_HELP[p.style]}>
        <Seg label="" value={p.style} options={[{ value: "cinematic", label: "Cinematic" }, { value: "board", label: "Scoreboard" }, { value: "classic", label: "Classic" }]} onChange={(style) => (setSimPrefs({ style }), toast(`Sim style: ${style === "board" ? "Scoreboard" : style.charAt(0).toUpperCase() + style.slice(1)}`))} />
      </Row>
      <Row title="Play the opening every time" help="Cinematic only. Off: the opening (the stadium lights coming up) plays on your first sim after opening the game, and later sims start straight on the light show.">
        <Toggle label="" on={p.intro} disabled={p.style !== "cinematic"} onChange={(intro) => setSimPrefs({ intro })} />
      </Row>
      <Row title="Return automatically" help={`After Week Complete, go back after ${SIM_SHOW.autoReturnSeconds} seconds (tapping the card stops it). Off: it waits for Continue.`}>
        <Toggle label="" on={p.auto} disabled={p.style === "classic"} onChange={(auto) => setSimPrefs({ auto })} />
      </Row>
    </section>
  );
}

export function Settings({ onCloseLeague }: ScreenProps) {
  const { data: v, error } = useView("settings");
  const [deleting, setDeleting] = useState<LeagueMeta | null>(null);
  const file = useRef<HTMLInputElement>(null);
  if (!v) return <Loading error={error} />;
  const meta = async () => (await client.call("getLeagueView"))!.meta as LeagueMeta;
  return (
    <main className="page" style={{ maxWidth: 900 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">League &amp; sim options</div>
          <h1 className="page-title">Settings</h1>
        </div>
      </div>

      <section className="panel" style={{ marginBottom: 20 }}>
        <h2 style={{ marginBottom: 4 }}>Game</h2>
        <Row title="Difficulty" help={<>How much extra value AI teams want in trades with you, and how patient your owner is. <strong>{v.difficulty.charAt(0) + v.difficulty.slice(1).toLowerCase()}:</strong> {v.difficultyHelp[v.difficulty]}</>}>
          <Seg label="" value={v.difficulty} options={[{ value: "EASY", label: "Easy" }, { value: "NORMAL", label: "Normal" }, { value: "HARD", label: "Hard" }, { value: "INSANE", label: "Insane" }]} onChange={(d) => change({ difficulty: d }, `Difficulty: ${d.toLowerCase()}`)} />
        </Row>
        <Row title="Coach firing" help="On: an owner who runs out of patience fires the coach, you included. Off: no one is fired, and patience and Owner's Favorite are hidden.">
          <Toggle label="" on={v.firing} onChange={(on) => change({ firing: on }, on ? "Coaches can be fired" : "No one gets fired")} />
        </Row>
        <Row title="Watch speed" help="How fast Watch mode starts playing a game. You can still change it during the game.">
          <Seg label="" value={v.watchSpeed} options={[{ value: "1x", label: "1×" }, { value: "4x", label: "4×" }, { value: "instant", label: "Instant" }]} onChange={(s) => change({ watchSpeed: s }, `Watch mode starts at ${s === "instant" ? "instant" : s.replace("x", "×")}`)} />
        </Row>
        <Row title="Injuries" help="Fewer halves the injury rate; Off means no one gets hurt in games. Changes apply from the next game.">
          <Seg label="" value={v.injuries} options={[{ value: "OFF", label: "Off" }, { value: "FEWER", label: "Fewer" }, { value: "NORMAL", label: "Normal" }]} onChange={(i) => change({ injuries: i }, `Injuries: ${i.toLowerCase()}`)} />
        </Row>
        <Row title="Frenzy length" help={<>Real minutes the free agency Frenzy lasts.{v.frenzyRunning ? " The Frenzy that's on now keeps its length; this applies from next year." : ""}</>}>
          <Seg label="" value={v.frenzyMinutes} options={[{ value: "10", label: "10 min" }, { value: "15", label: "15 min" }, { value: "30", label: "30 min" }]} onChange={(m) => change({ frenzyMinutes: Number(m) as 10 | 15 | 30 }, `The Frenzy lasts ${m} minutes`)} />
        </Row>
      </section>

      <SimStyleSettings />

      <section className="panel" style={{ marginBottom: 20 }}>
        <h2 style={{ marginBottom: 4 }}>Auto-manage</h2>
        <Row title="Depth chart" help="On: the game keeps your depth chart sorted after injuries, signings and trades. Off: your order stays, and new players join at the end.">
          <Toggle label="" on={v.depthAi} disabled={!v.hasTeam} onChange={(on) => run(() => act("setDepthAi", on), on ? "The game now manages your depth chart" : "You manage your depth chart")} />
        </Row>
        <Row title="Upgrade points" help="On: each point is spent as soon as it's earned, the way AI teams spend theirs. Off: points wait for you on the Player Card.">
          <Toggle label="" on={v.autoUpgrade} disabled={!v.hasTeam} onChange={(on) => run(() => act("setAutoUpgrade", on), on ? "The game now spends your players' upgrade points" : "Your players now save their upgrade points for you")} />
        </Row>
        <Row title="Offseason contracts" help="On: the game handles your fifth-year options, tag, tenders, re-signings, extensions and cap cuts when the offseason starts. Off: you do them on the Contracts screen.">
          <Toggle label="" on={v.autoContracts} disabled={!v.hasTeam} onChange={(on) => run(() => act("setAutoContracts", on), on ? "The game now runs your offseason contracts" : "You run your offseason contracts")} />
        </Row>
        <Row title="Contract reminders" help="Home shows who is in the last year of his deal, and a nudge when the re-sign and franchise tag window opens.">
          <Toggle label="" on={v.contractReminders} onChange={(on) => change({ contractReminders: on }, on ? "Contract reminders on" : "Contract reminders off")} />
        </Row>
      </section>

      <section className="panel">
        <h2 style={{ marginBottom: 4 }}>Save</h2>
        <p className="dim" style={{ marginTop: 0 }}>The game saves after every step. A league file is a backup you can keep or move to another browser.</p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            className="btn gold"
            onClick={() =>
              void run(async () => {
                const m = await meta();
                const { fileName, bytes } = await client.call("exportLeague", m.leagueId, "FULL");
                download(fileName, bytes);
              }, "League file saved")
            }
          >
            Export league file
          </button>
          <button className="btn" onClick={() => file.current?.click()}>
            Import league file
          </button>
          <button className="btn danger" onClick={() => void meta().then(setDeleting)}>
            Delete this league
          </button>
        </div>
        <input
          ref={file}
          type="file"
          accept=".fgm,.json,.gz"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f)
              void run(async () => {
                const m = await client.call("importLeague", new Uint8Array(await f.arrayBuffer()));
                toast(`Imported "${m.name}". Open it from your league list.`, "good");
              });
          }}
        />
      </section>
      {deleting && (
        <DeleteDialog
          meta={deleting}
          onDone={() => {
            setDeleting(null);
            void client.call("listLeagues").then((ls) => {
              if (!(ls as LeagueMeta[]).some((x) => x.leagueId === deleting.leagueId)) onCloseLeague();
            });
          }}
        />
      )}
    </main>
  );
}
