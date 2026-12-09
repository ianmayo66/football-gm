// Settings (specs/11-ui.md section 5.22): difficulty, coach firing, Watch speed, injuries, Frenzy, sim style,
// length, the auto-manage switches, sound (section 5.23), and the league file (export, import, delete). Every change saves
// at once.
import { useRef, useState, type ReactNode } from "react";
import type { ScreenProps } from ".";
import type { SettingsChange } from "../../worker/api";
import type { LeagueMeta } from "../../storage/schema";
import { act, client, leagueChanged, useView } from "../client";
import { run, toast } from "../actions";
import { Loading, Seg } from "../components/Controls";
import { setEventPrefs, useEventPrefs, type DraftPace, type EventMode } from "../events/store";
import { DeleteDialog, download } from "./LeagueList";
import { SoundSettings } from "../components/SoundSettings";
import { SIM_SHOW, WEEKLY_RECAP_SHOW } from "../../config/config";
import { setSimPrefs, useSimPrefs, type SimStyle } from "../simStyle";
import { LOOKS, setLook, useLook } from "../look";
import { setRecapPrefs, useRecapPrefs, type RecapHost, type RecapLength, type RecapMode } from "../recap/prefs";
import { HOST_VOICES, installVoice, removeVoice, sampleVoice, useVoiceState } from "../recap/voice";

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
        <strong style={{ color: "var(--text)", fontSize: 16 }}>{title}</strong>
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

/** The game's look (Ian, 2026-12-01): Sports Desk, Stadium or Prime Time. Saved on this device. */
function LookSettings() {
  const look = useLook();
  const cur = LOOKS.find((l) => l.value === look)!;
  return (
    <section className="panel" style={{ marginBottom: 20 }}>
      <h2 style={{ marginBottom: 4 }}>Look</h2>
      <div className="dim" style={{ fontSize: 14 }}>How every screen looks. Saved on this device, for every league.</div>
      <Row title="Game look" help={cur.help}>
        <Seg label="" value={look} options={LOOKS.map((l) => ({ value: l.value, label: l.label }))} onChange={(v) => (setLook(v), toast(`Look: ${LOOKS.find((l) => l.value === v)!.label}`))} />
      </Row>
    </section>
  );
}

/** How a sim is shown (spec 11 section 3d). Saved on this device, not in the league. */
function SimStyleSettings() {
  const p = useSimPrefs();
  return (
    <section className="panel" style={{ marginBottom: 20 }}>
      <h2 style={{ marginBottom: 4 }}>Sim screen</h2>
      <div className="dim" style={{ fontSize: 14 }}>Saved on this device, for every league. The show never slows the sim itself: results are saved as soon as each week is played.</div>
      <Row title="Sim style" help={STYLE_HELP[p.style]}>
        <Seg label="" value={p.style} options={[{ value: "cinematic", label: "Cinematic" }, { value: "board", label: "Scoreboard" }, { value: "classic", label: "Classic" }]} onChange={(style) => (setSimPrefs({ style }), toast(`Sim style: ${style === "board" ? "Scoreboard" : style.charAt(0).toUpperCase() + style.slice(1)}`))} />
      </Row>
      <Row title="Show my game as a broadcast" help="Kick off plays just your game, shown as a short TV broadcast of its big moments (about 20 seconds; Skip goes straight to the Final). Off: your game gets the same light show as a full week.">
        <Toggle label="" on={p.broadcast} onChange={(broadcast) => setSimPrefs({ broadcast })} />
      </Row>
      <Row title={`Play at least ${SIM_SHOW.minSeconds} seconds`} help={`On: the light show always runs at least ${SIM_SHOW.minSeconds} seconds, even when the sim is done sooner (your results are saved right away either way). Off: Week Complete comes as soon as the sim ends.`}>
        <Toggle label="" on={p.full} disabled={p.style === "classic"} onChange={(full) => setSimPrefs({ full })} />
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

      <LookSettings />
      <SimStyleSettings />
      {WEEKLY_RECAP_SHOW && <RecapSettings />}
      <EventSettings />

      <section className="panel" style={{ marginBottom: 20 }}>
        <h2 style={{ marginBottom: 4 }}>Auto-manage</h2>
        <Row title="Depth chart" help="On: the game keeps your depth chart sorted after injuries, signings and trades. Off: your order stays, and new players join at the end.">
          <Toggle label="" on={v.depthAi} disabled={!v.hasTeam} onChange={(on) => run(() => act("setDepthAi", on), on ? "The game now manages your depth chart" : "You manage your depth chart")} />
        </Row>
        <Row title="Upgrade points" help="Off (the default): points wait for you, and you choose what they buy on the Player Card. On: they're spent as soon as they're earned, the way AI teams spend theirs.">
          <Toggle label="" on={v.autoUpgrade} disabled={!v.hasTeam} onChange={(on) => run(() => act("setAutoUpgrade", on), on ? "The game now spends your players' upgrade points" : "Your players now save their upgrade points for you")} />
        </Row>
        <Row title="Offseason contracts" help="On: the game handles your fifth-year options, tag, tenders, re-signings, extensions and cap cuts when the offseason starts. Off: you do them on the Contracts screen.">
          <Toggle label="" on={v.autoContracts} disabled={!v.hasTeam} onChange={(on) => run(() => act("setAutoContracts", on), on ? "The game now runs your offseason contracts" : "You run your offseason contracts")} />
        </Row>
        <Row title="Free agency" help="Off (the default): you make every free agency offer yourself; nobody bids in your name before the Frenzy starts. On: your staff makes your opening offers and bids during the Frenzy, the way AI teams do. After the Frenzy your staff still fills empty roster spots.">
          <Toggle label="" on={v.autoFreeAgency} disabled={!v.hasTeam} onChange={(on) => run(() => act("setAutoFreeAgency", on), on ? "Your staff now runs your free agency" : "You now make every free agency offer")} />
        </Row>
        <Row title="In-season roster" help="Off (the default): when a player goes on injured reserve a pop-up asks you to sign someone, and when you're over 53 it asks you to cut, before the next game. On: your staff signs and cuts for you, the way AI teams do.">
          <Toggle label="" on={v.autoRoster} disabled={!v.hasTeam} onChange={(on) => change({ autoRoster: on }, on ? "Your staff now handles injury signings and cuts" : "You now make every in-season signing and cut")} />
        </Row>
        <Row title="Weekly practice" help="Off (the default): you run each week's practice yourself on the Practice screen. If you kick off or sim before practicing, you're asked first. On: your staff runs practice with your settings whenever the week is played, without asking.">
          <Toggle label="" on={v.autoPractice} disabled={!v.hasTeam} onChange={(on) => change({ autoPractice: on }, on ? "Your staff now runs weekly practice" : "You now run weekly practice yourself")} />
        </Row>
        <Row title="Contract reminders" help="Home shows who is in the last year of his deal, and a nudge when the re-sign and franchise tag window opens.">
          <Toggle label="" on={v.contractReminders} onChange={(on) => change({ contractReminders: on }, on ? "Contract reminders on" : "Contract reminders off")} />
        </Row>
      </section>

      <SoundSettings />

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

/** The big-event shows (section 3f): Draft Night, Super Bowl week, Awards Night. Saved in the browser. */
function EventSettings() {
  const p = useEventPrefs();
  return (
    <section className="panel" style={{ marginBottom: 20 }}>
      <h2 style={{ marginBottom: 4 }}>Big events</h2>
      <Row title="Draft Night, Super Bowl week, Awards Night" help="Broadcast-style shows for the year's biggest moments: the draft live pick by pick, a preview of the two Super Bowl teams' seasons, and the awards revealed one envelope at a time. Every show can be skipped. Automatic: each starts on its own the first time. Ask: a banner offers it. Off: only from the Draft and Awards screens.">
        <Seg<EventMode> label="" value={p.mode} options={[{ value: "auto", label: "Automatic" }, { value: "ask", label: "Ask" }, { value: "off", label: "Off" }]} onChange={(mode) => { setEventPrefs({ mode }); toast(mode === "auto" ? "Big events start on their own" : mode === "ask" ? "A banner offers each big event" : "Big events won't start by themselves"); }} />
      </Row>
      <Row title="Draft Night pace" help="Full: every first-round pick gets the whole reveal (about 9 seconds), later rounds go quicker. Quick: about half as long. Sim to my pick skips ahead either way.">
        <Seg<DraftPace> label="" value={p.pace} options={[{ value: "full", label: "Full" }, { value: "quick", label: "Quick" }]} onChange={(pace) => setEventPrefs({ pace })} />
      </Row>
      <ShowSoundRows />
    </section>
  );
}

/** Volume and music for the broadcast shows (big events, and the weekly recap while it is switched on).
 *  They share one setting, so they sit with Big events now that the recap is off (Ian, 2026-12-03). */
function ShowSoundRows() {
  const p = useRecapPrefs();
  return (
    <>
      <Row title="Volume" help="Music and sound effects in the big-event shows.">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <input id="show-volume" type="range" min={0} max={100} step={5} value={p.volume} onChange={(e) => setRecapPrefs({ volume: Number(e.target.value) })} aria-label="Show volume" style={{ width: 160, accentColor: "var(--accent)" }} />
          <span className="num dim" style={{ width: 32, textAlign: "right" }}>{p.volume}</span>
        </div>
      </Row>
      <Row title="Music and sound effects" help="The music bed, crowd roars and stings, made live in your browser.">
        <Toggle label="" on={p.music} onChange={(music) => setRecapPrefs({ music })} />
      </Row>
    </>
  );
}

/** The weekly recap show (section 3c). These are this device's choices, so they save in the browser, not the league. */
function RecapSettings() {
  const p = useRecapPrefs();
  return (
    <section className="panel" style={{ marginBottom: 20 }}>
      <h2 style={{ marginBottom: 4 }}>Weekly recap</h2>
      <Row title="When it plays" help="A broadcast-style show after each regular-season week: scores, top performances, leaders, milestones, power rankings and the draft order. Ask: a Watch recap button after each sim. Automatic: it starts on its own. Off: it never plays by itself. Every week's recap stays on the Schedule.">
        <Seg<RecapMode> label="" value={p.mode} options={[{ value: "ask", label: "Ask" }, { value: "auto", label: "Automatic" }, { value: "off", label: "Off" }]} onChange={(mode) => { setRecapPrefs({ mode }); toast(mode === "auto" ? "The recap plays after every week" : mode === "ask" ? "A recap button shows after every week" : "The recap won't play by itself"); }} />
      </Row>
      <Row title="Length" help="Full show: all ten segments, about 2 minutes. Quick hits: scores, top performances, leaders, the draft order and your next game, about 45 seconds.">
        <Seg<RecapLength> label="" value={p.length} options={[{ value: "full", label: "Full show" }, { value: "quick", label: "Quick hits" }]} onChange={(length) => setRecapPrefs({ length })} />
      </Row>
      <Row title="Captions" help="The host's lines on screen.">
        <Toggle label="" on={p.captions} onChange={(captions) => setRecapPrefs({ captions })} />
      </Row>
      <VoiceRows />
    </section>
  );
}

/** The recap host's voice: an optional one-time download (Ian, 2026-11-29), then on/off and the host. */
function VoiceRows() {
  const p = useRecapPrefs();
  const v = useVoiceState();
  if (!v.installed) {
    return (
      <Row title="Host voice" help="A natural-sounding host calls the whole show: real names, scores and stats every week. It's a one-time download of about 90 MB, kept by your browser. Lines are recorded on your device while the week sims.">
        <button className="btn gold" onClick={installVoice}>Download voice</button>
      </Row>
    );
  }
  const status =
    v.status === "loading" ? `Downloading… ${Math.round(v.progress * 100)}%` :
    v.status === "error" ? `The voice couldn't load: ${v.error}. Check your connection and try again.` :
    v.status === "ready" ? "Downloaded and ready." : "Downloaded. It loads when a recap plays.";
  return (
    <>
      <Row title="Host voice" help={<>{status}{v.status === "loading" && <span style={{ display: "block", height: 4, marginTop: 8, background: "var(--track)", borderRadius: 2 }}><span style={{ display: "block", height: 4, width: `${Math.round(v.progress * 100)}%`, background: "var(--accent)", borderRadius: 2 }} /></span>}</>}>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
          {v.status === "error" && <button className="btn" onClick={installVoice}>Try again</button>}
          <Toggle label="" on={p.voice} onChange={(voice) => setRecapPrefs({ voice })} />
        </div>
      </Row>
      <Row title="Host" help={<>Who calls the show. <button className="btn small" style={{ marginLeft: 8 }} onClick={() => sampleVoice(p.host, p.volume)}>Hear {HOST_VOICES[p.host].name}</button></>}>
        <Seg<RecapHost> label="" value={p.host} options={(Object.keys(HOST_VOICES) as RecapHost[]).map((h) => ({ value: h, label: `${HOST_VOICES[h].name} (${HOST_VOICES[h].accent})` }))} onChange={(host) => setRecapPrefs({ host })} />
      </Row>
      <Row title="Remove voice" help="Frees the space the voice uses in your browser. You can download it again any time.">
        <button className="btn" onClick={() => void removeVoice().then(() => toast("Host voice removed"))}>Remove</button>
      </Row>
    </>
  );
}
