// Settings → Sound (specs/11-ui.md section 5.23). These belong to this device, not the league, and
// change at once with no save step.
import type { ReactNode } from "react";
import { setSoundPrefs, sfx, useSoundPrefs, type SoundEvent, type SoundPrefs } from "../audio";
import { Seg } from "./Controls";

function Row({ title, help, children }: { title: string; help: ReactNode; children: ReactNode }) {
  return (
    <div className="vol-row" style={{ padding: "16px 0", borderTop: "1px solid var(--row-line)" }}>
      <div>
        <strong style={{ color: "var(--text)", fontSize: 16 }}>{title}</strong>
        <div className="dim" style={{ marginTop: 4, lineHeight: 1.5, fontSize: 14 }}>{help}</div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>{children}</div>
    </div>
  );
}

function Level({ k, label, test, disabled }: { k: "master" | "music" | "effects"; label: string; test?: SoundEvent; disabled: boolean }) {
  const p = useSoundPrefs();
  return (
    <>
      <input id={`vol-${k}`} type="range" min={0} max={100} step={5} value={p[k]} disabled={disabled} aria-label={`${label} volume`} onChange={(e) => setSoundPrefs({ [k]: Number(e.target.value) } as Partial<SoundPrefs>)} />
      <output htmlFor={`vol-${k}`}>{p[k]}</output>
      {!test && <span aria-hidden="true" style={{ width: 40 }} />}
      {test && (
        <button className="btn small" type="button" style={{ width: 40, padding: 0 }} disabled={disabled} aria-label={`Play a test sound at this ${label.toLowerCase()} level`} onClick={() => sfx(test)}>
          ▶
        </button>
      )}
    </>
  );
}

const onOff = (label: string, on: boolean, set: (on: boolean) => void) => (
  <Seg label={label} value={on ? "on" : "off"} options={[{ value: "on", label: "On" }, { value: "off", label: "Off" }]} onChange={(v) => set(v === "on")} />
);

export function SoundSettings() {
  const p = useSoundPrefs();
  return (
    <section className="panel" style={{ marginBottom: 20 }}>
      <h2 style={{ marginBottom: 4 }}>Sound</h2>
      <p className="dim" style={{ marginTop: 0, fontSize: 14 }}>
        Stadium sounds, with calm Front office music in menus and the Game day drumline during sims, live games and the draft. Levels belong to this device, so every league uses them.
      </p>
      <Row title="Sound" help="Off silences everything. The speaker button in the top bar does the same.">
        {onOff("", !p.mute, (on) => setSoundPrefs({ mute: !on }))}
      </Row>
      <Row title="Master" help="Everything at once.">
        <Level k="master" label="Master" test="draftPick" disabled={p.mute} />
      </Row>
      <Row title="Music" help="0 turns the music off.">
        <Level k="music" label="Music" disabled={p.mute} />
      </Row>
      <Row title="Effects" help="Crowd, whistle, air horn and organ for wins, signings, trades, picks and injuries.">
        <Level k="effects" label="Effects" test="win" disabled={p.mute} />
      </Row>
      <Row title="Button taps" help="A soft tick when you press a button.">
        {onOff("", p.taps, (on) => setSoundPrefs({ taps: on }))}
      </Row>
      <Row title="Quiet in the background" help="Sound stops while you're in another tab or app, and comes back when you return.">
        {onOff("", p.quietHidden, (on) => setSoundPrefs({ quietHidden: on }))}
      </Row>
    </section>
  );
}
