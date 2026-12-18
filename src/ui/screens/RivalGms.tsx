// The Rival GMs screen (specs/16-rival-gms.md section 10): the league's 31 general managers as a wall of
// cards, coldest first, with how each feels about you; one GM's file (career, memories of you, calls);
// GMs out of work; and your call log.
import type { CSSProperties } from "react";
import type { ScreenProps } from ".";
import type { CallView, GmCard, GmsView } from "../../worker/views/gms";
import { useView } from "../client";
import { Portrait } from "../components/Cards";
import { Loading } from "../components/Controls";
import { A } from "../components/Link";
import { Monogram, idOf } from "../components/Monogram";
import { RelationMeter } from "../components/RelationMeter";
import { href } from "../router";

const TONES = ["feud", "cold", "neutral", "friendly", "ally"] as const;
const TONE_NAMES = { feud: "Feud", cold: "Cold", neutral: "Neutral", friendly: "Friendly", ally: "Ally" };

export function RivalGms({ route }: ScreenProps) {
  const id = route.query.get("id") ?? undefined;
  const { data: v, error } = useView("gms", id ? { id } : {});
  if (!v) return <Loading error={error} />;
  return (
    <main className="page gms-page">
      <div className="eyebrow">League · Front offices</div>
      <h1 className="page-title">Rival GMs</h1>
      <Landscape v={v} />
      {v.selected && <GmFile gm={v.selected} calls={v.calls} />}
      <div className="gm-wall">
        {v.employed.map((g) => <GmTile key={g.key} gm={g} on={g.key === v.selected?.key} />)}
      </div>
      {v.outOfWork.length > 0 && (
        <section className="panel" style={{ marginTop: 16 }}>
          <h2>Out of work</h2>
          <div className="gm-out">
            {v.outOfWork.map((g) => (
              <a key={g.key} className="gm-out-row" href={href("/gms", { id: g.key })}>
                <Portrait face={g.face} className="gm-out-face" />
                <div className="who">
                  <strong>{g.name}</strong>
                  <span className="dim">{g.personality} · last job {g.career[0] ? `${g.career[0].team.label}${g.career[0].fired ? ", fired" : ""}` : "none"}</span>
                </div>
                <span className={`gm-chip tone-${g.tone}`}>{g.label}</span>
              </a>
            ))}
          </div>
        </section>
      )}
      {!v.selected && <CallLog calls={v.calls} />}
    </main>
  );
}

/** The league's feelings about you at a glance: one bar split by Feud to Ally. */
function Landscape({ v }: { v: GmsView }) {
  const total = Object.values(v.counts).reduce((a, b) => a + b, 0) || 1;
  return (
    <section className="gm-land">
      <div className="gm-land-bar">
        {TONES.map((t) => v.counts[t] > 0 && (
          <span key={t} className={`seg-${t}`} style={{ flex: v.counts[t] / total }} title={`${TONE_NAMES[t]}: ${v.counts[t]}`}>
            {v.counts[t]}
          </span>
        ))}
      </div>
      <div className="gm-land-key">
        {TONES.map((t) => (
          <span key={t}><i className={`dot seg-${t}`} />{TONE_NAMES[t]} {v.counts[t]}</span>
        ))}
      </div>
    </section>
  );
}

function GmTile({ gm, on }: { gm: GmCard; on: boolean }) {
  const style = { "--gm1": gm.colors[0], "--gm2": gm.colors[1] } as CSSProperties;
  return (
    <a className={`gm-tile tone-${gm.tone}${on ? " on" : ""}${gm.frozen ? " frozen" : ""}`} style={style} href={href("/gms", { id: gm.key })}>
      <div className="gm-tile-head">
        <Portrait face={gm.face} className="gm-tile-face" />
        <Monogram abbrev={idOf(gm.team) ?? ""} teamId={idOf(gm.team)} size={30} className="gm-tile-logo" />
      </div>
      <div className="gm-tile-name">{gm.name}</div>
      <div className="gm-tile-team">{gm.team?.label}</div>
      <div className="gm-tile-pers">{gm.personality}</div>
      <RelationMeter value={gm.relation} tone={gm.tone} compact />
      <div className="gm-tile-foot">
        <span className={`tone-text-${gm.tone}`}>{gm.label}</span>
        <span className="dim">{gm.frozen ? "Not taking calls" : gm.price}</span>
      </div>
      {gm.hotSeat && <span className="gm-hot">Hot seat</span>}
    </a>
  );
}

function GmFile({ gm, calls }: { gm: GmCard; calls: CallView[] }) {
  const style = { "--gm1": gm.colors[0], "--gm2": gm.colors[1] } as CSSProperties;
  return (
    <section className={`gm-file tone-${gm.tone}`} style={style}>
      <div className="gm-file-hero">
        <Portrait face={gm.face} className="gm-file-face" />
        <div className="gm-file-id">
          <div className="eyebrow">{gm.team ? <A link={gm.team} /> : "Out of work"}{gm.tenure ? ` · Year ${gm.tenure}` : ""} · Age {gm.age}</div>
          <div className="gm-file-name">{gm.name}</div>
          <div className="gm-file-pers"><strong>{gm.personality}</strong> <span className="dim">{gm.blurb}</span></div>
          <div className="phone-chips" style={{ justifyContent: "flex-start" }}>
            <span className={`gm-chip tone-${gm.tone}`}>{gm.label}</span>
            <span className="gm-chip">{gm.frozen ? "Not taking your calls" : gm.price}</span>
            {gm.hotSeat && <span className="gm-chip hot">Hot seat</span>}
          </div>
          <RelationMeter value={gm.relation} tone={gm.tone} />
        </div>
        <a className="btn gm-file-close" href="#/gms" aria-label="Close">Close</a>
      </div>
      <div className="gm-file-cols">
        <div>
          <div className="label">What he remembers</div>
          {gm.memories.length === 0 && <div className="dim">Nothing yet. Every deal, signing and playoff game with him goes here.</div>}
          <div className="gm-mem">
            {gm.memories.map((m) => (
              <div key={m.key} className="gm-mem-row">
                <span className={`gm-delta ${m.delta > 0 ? "pos" : m.delta < 0 ? "neg" : ""}`}>{m.delta > 0 ? "+" : ""}{m.delta}</span>
                <span>{m.text}</span>
                <span className="mute">{m.when}</span>
              </div>
            ))}
          </div>
        </div>
        <div>
          <div className="label">Career</div>
          <div className="gm-career">
            {gm.career.map((c) => (
              <div key={c.key} className="gm-career-row">
                <Monogram abbrev={idOf(c.team) ?? ""} teamId={idOf(c.team)} size={26} />
                <A link={c.team} />
                <span className="dim">{c.years}</span>
                {c.fired && <span className="gm-chip bad">Fired</span>}
              </div>
            ))}
          </div>
          <CallLog calls={calls} small />
        </div>
      </div>
    </section>
  );
}

function CallLog({ calls, small }: { calls: CallView[]; small?: boolean }) {
  if (!calls.length) return small ? null : <section className="panel" style={{ marginTop: 16 }}><h2>Call log</h2><div className="dim">No calls yet.</div></section>;
  const body = (
    <div className="gm-calls">
      {calls.map((c) => (
        <div key={c.id} className="gm-call">
          {!small && <Portrait face={c.gm.face} className="gm-call-face" />}
          <div className="gm-call-body">
            <div className="gm-call-top">
              {!small && <strong>{c.gm.name}</strong>}
              <span className="gm-chip ghost">{c.title}</span>
              <span className="mute">{c.when}</span>
            </div>
            <div className="gm-call-line">"{c.lines.join(" ")}"</div>
            <div className="dim">{c.missed ? "Missed call" : c.answered ? `You: ${c.answered}` : "No answer"}</div>
          </div>
        </div>
      ))}
    </div>
  );
  return small ? <><div className="label" style={{ marginTop: 18 }}>Calls</div>{body}</> : <section className="panel" style={{ marginTop: 16 }}><h2>Call log</h2>{body}</section>;
}
