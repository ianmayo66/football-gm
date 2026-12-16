// The after-pick show (Ian 2026-12-16; specs/11-ui.md section 5.13b). After each of your picks: the
// rookie card flips (your scouts' range closes on his real OVR, with a Steal or Reach stamp), then the
// grade desk. A Round 1 pick opens with the phone call and ends with the fan reaction. Tap or Next moves
// on; Skip or Esc closes. Settings > Big events > After your pick switches it off.
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { DRAFT_PICK_SHOW } from "../../config/config";
import { scenesFor, type PickShow as PickShowData } from "../../worker/views/pickShow";
import { sfx } from "../audio";
import { getView } from "../client";
import { Portrait } from "../components/Cards";
import { Monogram } from "../components/Monogram";
import { TIER_COLORS, ratingTier } from "../theme";
import { lift } from "./SuperBowlShow";
import "../styles/pickshow.css";


const money = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`);
const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
const DEV: Record<string, string> = { BRONZE: "Bronze", SILVER: "Silver", GOLD: "Gold", DIAMOND: "Diamond" };

export function PickShow({ id, onClose }: { id: string | null; onClose: () => void }) {
  const [d, setD] = useState<PickShowData | null | undefined>(undefined);
  const [i, setI] = useState(0);
  useEffect(() => {
    let live = true;
    void getView("pickShow", id ? { id } : {}).then((v) => live && setD(v), () => live && setD(null));
    return () => { live = false; };
  }, [id]);
  useEffect(() => {
    if (d === null) onClose();
  }, [d, onClose]);
  const scenes = d ? scenesFor(d.firstRound) : [];
  const scene = scenes[i];
  const last = i >= scenes.length - 1;
  const next = useCallback(() => (last ? onClose() : setI((x) => x + 1)), [last, onClose]);
  // Each scene but the last moves on by itself.
  useEffect(() => {
    if (!scene || last) return;
    const t = window.setTimeout(next, DRAFT_PICK_SHOW.seconds[scene] * 1000);
    return () => window.clearTimeout(t);
  }, [scene, last, next]);
  useEffect(() => {
    if (scene === "card") sfx("draftPick");
  }, [scene]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") (e.preventDefault(), next());
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [next, onClose]);
  if (!d || !scene) return null;
  const style = { ["--tc" as string]: d.team.colors[0], ["--tc2" as string]: d.team.colors[1], ["--tcl" as string]: lift(d.team.colors[0]), ["--tier" as string]: TIER_COLORS[ratingTier(d.ovr)] } as CSSProperties;
  return (
    <div className="pks" style={style} role="dialog" aria-modal="true" aria-label={`Your pick: ${d.name}`} onClick={next}>
      <div className="pks-bug">
        <b>Rd {d.round} · Pick {d.inRound}</b>
        <span>{scene === "call" ? "War room" : scene === "desk" ? "Pick grade" : scene === "fans" ? "Reaction" : `${d.team.city} ${d.team.name}`}</span>
      </div>
      <div className="pks-dots" aria-hidden="true">{scenes.map((s, n) => <i key={s} className={n === i ? "on" : n < i ? "done" : ""} />)}</div>
      <div className="pks-body" key={scene}>
        {scene === "call" && <Call d={d} />}
        {scene === "card" && <Card d={d} />}
        {scene === "desk" && <Desk d={d} />}
        {scene === "fans" && <Fans d={d} />}
      </div>
      <div className="pks-ctl" onClick={(e) => e.stopPropagation()}>
        {!last && <button type="button" className="btn" onClick={onClose}>Skip</button>}
        <button type="button" className="btn gold" onClick={next} autoFocus>{last ? "Continue" : "Next"}</button>
      </div>
    </div>
  );
}

function Call({ d }: { d: PickShowData }) {
  return (
    <div className="pks-call">
      <div className="ring">
        <div className="who">Calling</div>
        <div className="av"><Portrait face={d.face} /></div>
        <b>{d.name}</b>
        <div className="st"><span className="c1">Ringing…</span><span className="c2">Connected</span></div>
      </div>
      <div className="room">
        <div className="big"><Portrait face={d.face} /></div>
        <div className="talk">
          <div className="bub"><small>{d.name}</small>{d.quote}</div>
          <div className="welcome">Welcome to <span>{d.team.city}</span></div>
          <div className="sub">{d.pos} · {d.college} · {d.contract.years} yrs, {money(d.contract.total)}</div>
        </div>
      </div>
    </div>
  );
}

function Card({ d }: { d: PickShowData }) {
  const lo = 40, hi = 99;
  const pct = (v: number) => `${((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * 100}%`;
  const r = d.range;
  return (
    <div className="pks-card">
      <div className="table">
        <div className="card">
          <div className="side back"><Monogram abbrev={d.team.abbrev} teamId={d.team.id} colors={d.team.colors} size={96} /></div>
          <div className="side front">
            <div className="top"><span className="o num">{d.ovr}</span><span>{d.pos}</span></div>
            <div className="pic"><Portrait face={d.face} /></div>
            <div className="nm">{d.name}<small>{d.college} · {d.build} · Dev {d.dev ? DEV[d.dev] : "?"}</small></div>
          </div>
        </div>
      </div>
      <div className="info">
        {d.tag && <div className={`stamp ${d.tag === "Steal" ? "good" : "bad"}`}>{d.tag}<small>Board #{d.board} at #{d.overall}</small></div>}
        <div className="k">Your scouts said</div>
        {r ? (
          <>
            <div className="bar" style={{ ["--a" as string]: pct(r.lo), ["--b" as string]: pct(r.hi), ["--t" as string]: pct(d.ovr) } as CSSProperties}><div className="band" /></div>
            <div className="ticks num"><span>40</span><span>60</span><span>80</span><span>99</span></div>
            <div className="truth num">{r.lo === r.hi ? r.lo : `${r.lo}–${r.hi}`} · he's <em>{d.ovr}</em></div>
            <div className="dim">{d.progress}% scouted</div>
          </>
        ) : (
          <div className="truth">Not scouted · he's <em className="num">{d.ovr}</em></div>
        )}
      </div>
    </div>
  );
}

const NEED_TONE: Record<string, string> = { CRITICAL: "good", HIGH: "good", NORMAL: "gold", FILLED: "bad" };
const FIT_TONE: Record<string, string> = { GREAT: "good", GOOD: "good", NEUTRAL: "gold", POOR: "bad" };

function Desk({ d }: { d: PickShowData }) {
  const valueLine = d.board === null ? `Taken ${ord(d.overall)}` : `Board #${d.board} taken at #${d.overall}`;
  return (
    <div className="pks-desk">
      <div className="left">
        <div className="face"><Portrait face={d.face} /></div>
        <b>{d.name}</b>
        <span>{d.pos} · {d.college} · {d.ovr} OVR</span>
        <div className="grade">{d.grade.grade}<small>Grade</small></div>
      </div>
      <div className="rows">
        <div className="row">
          <span className="k">Value</span>
          <div><div className="v">{valueLine}</div><div className="meter"><i style={{ ["--n" as string]: `${50 + d.needle * 45}%` } as CSSProperties} /></div></div>
          <span className={`r ${d.tag === "Steal" ? "good" : d.tag === "Reach" ? "bad" : "gold"}`}>{d.tag ?? "Fair"}</span>
        </div>
        <div className="row">
          <span className="k">Need</span>
          <div className="v">{d.need ? `${d.pos} was ${d.need.level === "CRITICAL" ? "a big need" : d.need.level === "HIGH" ? "a need" : d.need.level === "NORMAL" ? "a depth spot" : "already set"}` : "—"}</div>
          <span className={`r ${d.need ? NEED_TONE[d.need.level] : "gold"}`}>{d.need ? (d.need.level === "CRITICAL" || d.need.level === "HIGH" ? "Filled" : d.need.group) : "—"}</span>
        </div>
        <div className="row">
          <span className="k">Scheme fit</span>
          <div className="v">{d.fit ? d.fit.detail : "Archetype not scouted"}</div>
          <span className={`r ${d.fit ? FIT_TONE[d.fit.level] : "gold"}`}>{d.fit ? d.fit.label : "Unknown"}</span>
        </div>
        <div className="quotes">
          <div className="q"><small>Draft analyst</small>{d.take}</div>
          <div className="q"><small>Scout's note</small>{d.scoutNote}</div>
        </div>
        <div className="deal num">Rookie deal: {d.contract.years} yrs · {money(d.contract.total)} · {money(d.contract.bonus)} signing bonus</div>
      </div>
    </div>
  );
}

function Fans({ d }: { d: PickShowData }) {
  return (
    <div className="pks-fans">
      <div className="gauge">
        <div className="k">Fan buzz</div>
        <div className="gv num">{d.buzz}</div>
        <div className="gbar"><i style={{ ["--w" as string]: `${d.buzz}%` } as CSSProperties} /></div>
        <div className="k">{d.buzz >= 75 ? "The city is fired up" : d.buzz >= 50 ? "Fans like it" : d.buzz >= 35 ? "Fans are split" : "Fans aren't happy"}</div>
      </div>
      <div className="feed">
        {d.posts.map((p, n) => (
          <div key={n} className={`post ${p.kind} t-${p.tone}`} style={{ animationDelay: `${0.5 + n * 0.9}s` }}>
            <div className="av">{p.who.replace(/[^A-Za-z ]/g, "").split(" ").filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}</div>
            <div><b>{p.who}<span>{p.kind === "teammate" ? `${d.pos} · teammate` : p.kind}</span></b><p>{p.text}</p></div>
          </div>
        ))}
      </div>
    </div>
  );
}
