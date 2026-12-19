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
import { checkWebGpu, installWriter, removeWriter, useWriter, WRITER_MODELS, type WriterModel } from "../ai/writer";
import { HOST_VOICES, installVoice, removeVoice, sampleVoice, useVoiceState } from "../recap/voice";

async function change(c: SettingsChange, msg: string) {
  await run(async () => {
    await client.call("updateSettings", c);
    leagueChanged();
  }, msg);
}

function Row({ title, help, children }: { title: string; help: ReactNode; children: ReactNode }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: 24, alignItems: "center", padding: "11px 0", borderTop: "1px solid var(--row-line)" }}>
      <div>
        <strong style={{ color: "var(--text)", fontSize: 15 }}>{title}</strong>
        {help && <div className="dim" style={{ marginTop: 2, lineHeight: 1.4, fontSize: 13 }}>{help}</div>}
      </div>
      <div>{children}</div>
    </div>
  );
}

function Toggle({ on, onChange, disabled, label }: { on: boolean; onChange: (on: boolean) => void; disabled?: boolean; label: string }) {
  return <Seg label={label} value={on ? "on" : "off"} options={[{ value: "on", label: "On" }, { value: "off", label: "Off" }]} onChange={(v) => !disabled && onChange(v === "on")} />;
}

const STYLE_HELP: Record<SimStyle, string> = {
  cinematic: "Full stadium light show, then Week Complete.",
  board: "Week board over the stadium. No intro.",
  classic: "Plain sim screen with every score.",
};

/** The game's look (Ian, 2026-12-01): Sports Desk, Stadium or Prime Time. Saved on this device. */
function LookSettings() {
  const look = useLook();
  const cur = LOOKS.find((l) => l.value === look)!;
  return (
    <section className="panel" style={{ marginBottom: 20 }}>
      <h2 style={{ marginBottom: 4 }}>Look</h2>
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
            <Row title="Sim style" help={STYLE_HELP[p.style]}>
        <Seg label="" value={p.style} options={[{ value: "cinematic", label: "Cinematic" }, { value: "board", label: "Scoreboard" }, { value: "classic", label: "Classic" }]} onChange={(style) => (setSimPrefs({ style }), toast(`Sim style: ${style === "board" ? "Scoreboard" : style.charAt(0).toUpperCase() + style.slice(1)}`))} />
      </Row>
      <Row title="Show my game as a broadcast" help="Kick off shows a 20-second broadcast of your game's big moments.">
        <Toggle label="" on={p.broadcast} onChange={(broadcast) => setSimPrefs({ broadcast })} />
      </Row>
      <Row title={`Play at least ${SIM_SHOW.minSeconds} seconds`} help="Hold the show even when the sim finishes sooner.">
        <Toggle label="" on={p.full} disabled={p.style === "classic"} onChange={(full) => setSimPrefs({ full })} />
      </Row>
      <Row title="Play the opening every time" help="Cinematic only. Off: the stadium intro plays once per visit.">
        <Toggle label="" on={p.intro} disabled={p.style !== "cinematic"} onChange={(intro) => setSimPrefs({ intro })} />
      </Row>
      <Row title="Return automatically" help={`Leave Week Complete after ${SIM_SHOW.autoReturnSeconds} seconds.`}>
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
        <Row title="Difficulty" help={v.difficultyShort[v.difficulty]}>
          <Seg label="" value={v.difficulty} options={[{ value: "EASY", label: "Easy" }, { value: "NORMAL", label: "Normal" }, { value: "HARD", label: "Hard" }, { value: "INSANE", label: "Insane" }]} onChange={(d) => change({ difficulty: d }, `Difficulty: ${d.toLowerCase()}`)} />
        </Row>
        <Row title="Coach firing" help="Owners can fire coaches who run out of patience, you included.">
          <Toggle label="" on={v.firing} onChange={(on) => change({ firing: on }, on ? "Coaches can be fired" : "No one gets fired")} />
        </Row>
        <Row title="Watch speed" help="Starting speed for Watch mode.">
          <Seg label="" value={v.watchSpeed} options={[{ value: "1x", label: "1×" }, { value: "4x", label: "4×" }, { value: "instant", label: "Instant" }]} onChange={(s) => change({ watchSpeed: s }, `Watch mode starts at ${s === "instant" ? "instant" : s.replace("x", "×")}`)} />
        </Row>
        <Row title="Injuries" help="Applies from the next game.">
          <Seg label="" value={v.injuries} options={[{ value: "OFF", label: "Off" }, { value: "FEWER", label: "Fewer" }, { value: "NORMAL", label: "Normal" }]} onChange={(i) => change({ injuries: i }, `Injuries: ${i.toLowerCase()}`)} />
        </Row>
        <Row title="Frenzy length" help={v.frenzyRunning ? "Real minutes. Applies from next year." : "Real minutes."}>
          <Seg label="" value={v.frenzyMinutes} options={[{ value: "10", label: "10 min" }, { value: "15", label: "15 min" }, { value: "30", label: "30 min" }]} onChange={(m) => change({ frenzyMinutes: Number(m) as 10 | 15 | 30 }, `The Frenzy lasts ${m} minutes`)} />
        </Row>
      </section>

      <LookSettings />
      <SimStyleSettings />
      {WEEKLY_RECAP_SHOW && <RecapSettings />}
      <EventSettings />
      <AiWriterSettings />

      <section className="panel" style={{ marginBottom: 20 }}>
        <h2 style={{ marginBottom: 4 }}>Auto-manage</h2>
        <Row title="Depth chart" help="Re-sort your depth chart after injuries, signings and trades.">
          <Toggle label="" on={v.depthAi} disabled={!v.hasTeam} onChange={(on) => run(() => act("setDepthAi", on), on ? "The game now manages your depth chart" : "You manage your depth chart")} />
        </Row>
        <Row title="Upgrade points" help="Spend points automatically as they're earned.">
          <Toggle label="" on={v.autoUpgrade} disabled={!v.hasTeam} onChange={(on) => run(() => act("setAutoUpgrade", on), on ? "The game now spends your players' upgrade points" : "Your players now save their upgrade points for you")} />
        </Row>
        <Row title="Offseason contracts" help="Staff handles options, tags, tenders, re-signings and cap cuts.">
          <Toggle label="" on={v.autoContracts} disabled={!v.hasTeam} onChange={(on) => run(() => act("setAutoContracts", on), on ? "The game now runs your offseason contracts" : "You run your offseason contracts")} />
        </Row>
        <Row title="Free agency" help="Staff makes your offers and Frenzy bids.">
          <Toggle label="" on={v.autoFreeAgency} disabled={!v.hasTeam} onChange={(on) => run(() => act("setAutoFreeAgency", on), on ? "Your staff now runs your free agency" : "You now make every free agency offer")} />
        </Row>
        <Row title="In-season roster" help="Staff signs and cuts for you after injuries.">
          <Toggle label="" on={v.autoRoster} disabled={!v.hasTeam} onChange={(on) => change({ autoRoster: on }, on ? "Your staff now handles injury signings and cuts" : "You now make every in-season signing and cut")} />
        </Row>
        <Row title="Weekly practice" help="Staff runs practice whenever the week is played.">
          <Toggle label="" on={v.autoPractice} disabled={!v.hasTeam} onChange={(on) => change({ autoPractice: on }, on ? "Your staff now runs weekly practice" : "You now run weekly practice yourself")} />
        </Row>
        <Row title="Contract reminders" help="Flag expiring deals and the re-sign window on Home.">
          <Toggle label="" on={v.contractReminders} onChange={(on) => change({ contractReminders: on }, on ? "Contract reminders on" : "Contract reminders off")} />
        </Row>
        <Row title="Rival GM calls" help="Rival GMs phone you after a sim. Off, calls still go to the Rival GMs call log.">
          <Toggle label="" on={v.gmCalls} disabled={!v.hasTeam} onChange={(on) => change({ gmCalls: on }, on ? "Rival GMs can call you" : "Rival GM calls go straight to the log")} />
        </Row>
      </section>

      <SoundSettings />

      <section className="panel">
        <h2 style={{ marginBottom: 4 }}>Save</h2>
        <p className="dim" style={{ marginTop: 0 }}>Autosaves every step. Export a file to back up or move a league.</p>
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
      <Row title="Draft Night, Super Bowl week, Awards Night" help="Broadcast shows for the year's big moments. Ask shows a banner first.">
        <Seg<EventMode> label="" value={p.mode} options={[{ value: "auto", label: "Automatic" }, { value: "ask", label: "Ask" }, { value: "off", label: "Off" }]} onChange={(mode) => { setEventPrefs({ mode }); toast(mode === "auto" ? "Big events start on their own" : mode === "ask" ? "A banner offers each big event" : "Big events won't start by themselves"); }} />
      </Row>
      <Row title="Draft Night pace" help="Full: about 9 seconds per first-round pick. Quick: half that.">
        <Seg<DraftPace> label="" value={p.pace} options={[{ value: "full", label: "Full" }, { value: "quick", label: "Quick" }]} onChange={(pace) => setEventPrefs({ pace })} />
      </Row>
      <Row title="After your pick" help="Card flip and pick grade after each of your picks. Round 1 adds the phone call and fan reaction.">
        <Toggle label="" on={p.pickShow} onChange={(pickShow) => setEventPrefs({ pickShow })} />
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
      <Row title="Volume" help="Big-event show audio.">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <input id="show-volume" type="range" min={0} max={100} step={5} value={p.volume} onChange={(e) => setRecapPrefs({ volume: Number(e.target.value) })} aria-label="Show volume" style={{ width: 160, accentColor: "var(--accent)" }} />
          <span className="num dim" style={{ width: 32, textAlign: "right" }}>{p.volume}</span>
        </div>
      </Row>
      <Row title="Music and sound effects" help="Music, crowd and stings in your browser.">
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
      <Row title="When it plays" help="A recap show after each regular-season week.">
        <Seg<RecapMode> label="" value={p.mode} options={[{ value: "ask", label: "Ask" }, { value: "auto", label: "Automatic" }, { value: "off", label: "Off" }]} onChange={(mode) => { setRecapPrefs({ mode }); toast(mode === "auto" ? "The recap plays after every week" : mode === "ask" ? "A recap button shows after every week" : "The recap won't play by itself"); }} />
      </Row>
      <Row title="Length" help="Full: about 2 minutes. Quick hits: about 45 seconds.">
        <Seg<RecapLength> label="" value={p.length} options={[{ value: "full", label: "Full show" }, { value: "quick", label: "Quick hits" }]} onChange={(length) => setRecapPrefs({ length })} />
      </Row>
      <Row title="Captions" help="Show the host's lines on screen.">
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
      <Row title="Host voice" help="Natural host voice. One-time 90 MB download.">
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
      <Row title="Remove voice" help="Free up the space the voice uses.">
        <button className="btn" onClick={() => void removeVoice().then(() => toast("Host voice removed"))}>Remove</button>
      </Row>
    </>
  );
}

/**
 * The AI writer (specs/15-ai-writer.md section 7): an optional one-time download of a language model
 * that runs on this device's graphics chip. Saved in the browser, not the league.
 */
function AiWriterSettings() {
  const w = useWriter();
  const pickModel = (m: WriterModel) => installWriter(m);
  const status =
    w.status === "loading" ? `Downloading and starting… ${Math.round(w.progress * 100)}%` :
    w.status === "error" ? `It couldn't start: ${w.error}` :
    w.status === "ready" ? "Ready. Columns, press conferences and agents now use it." : "Downloaded. It starts when a screen needs it.";
  return (
    <section className="panel" id="ai" style={{ marginBottom: 20 }}>
      <h2 style={{ marginBottom: 4 }}>AI writer</h2>
      <p className="dim" style={{ marginTop: 0, fontSize: 14 }}>
        A language model that runs on this device. It writes the weekly columns, judges your press conference answers and speaks for player agents. Nothing you type leaves your computer. Without it, the game uses its built-in writer.
      </p>
      {w.supported === false && !w.installed && (
        <div className="note" style={{ marginBottom: 10 }}>This browser doesn't support WebGPU, which the AI writer needs. Try the latest Chrome or Edge on a computer. <button className="btn small" onClick={() => void checkWebGpu()}>Check again</button></div>
      )}
      {!w.installed ? (
        (Object.keys(WRITER_MODELS) as WriterModel[]).map((m) => (
          <Row key={m} title={`${WRITER_MODELS[m].label} writer`} help={`${WRITER_MODELS[m].note} One-time download, ${WRITER_MODELS[m].size}.`}>
            <button className={`btn${m === "quick" ? " gold" : ""}`} disabled={w.supported === false} onClick={() => pickModel(m)}>Download</button>
          </Row>
        ))
      ) : (
        <>
          <Row title={`${WRITER_MODELS[w.installed].label} writer`} help={<>{status}{w.status === "loading" && <><span style={{ display: "block", height: 4, marginTop: 8, background: "var(--track)", borderRadius: 2 }}><span style={{ display: "block", height: 4, width: `${Math.round(w.progress * 100)}%`, background: "var(--accent)", borderRadius: 2, transition: "width .3s" }} /></span><span className="mute" style={{ display: "block", fontSize: 12, marginTop: 4 }}>{w.detail}</span></>}</>}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
              {w.status === "error" && <button className="btn" onClick={() => pickModel(w.installed!)}>Try again</button>}
              <button className="btn" onClick={() => pickModel(w.installed === "quick" ? "best" : "quick")}>Switch to {WRITER_MODELS[w.installed === "quick" ? "best" : "quick"].label}</button>
            </div>
          </Row>
          <Row title="Remove AI writer" help="Go back to the built-in writer and free up the space.">
            <button className="btn" onClick={() => void removeWriter().then(() => toast("AI writer removed"))}>Remove</button>
          </Row>
        </>
      )}
    </section>
  );
}
