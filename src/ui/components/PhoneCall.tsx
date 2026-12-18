// A rival GM on the phone (specs/15-rival-gms.md section 5): an incoming-call screen with his face in
// rings of his team's colors, then his words typed out like a live line, and your two answers.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { CallView } from "../../worker/views/gms";
import { act } from "../client";
import { run, toast } from "../actions";
import { go } from "../router";
import { sfx } from "../audio";
import { Portrait } from "./Cards";
import { RelationMeter } from "./RelationMeter";

export function PhoneCallPopup({ calls }: { calls: CallView[] }) {
  const call = calls[0];
  if (!call) return null;
  return <Call key={call.id} call={call} waiting={calls.length - 1} />;
}

function Call({ call, waiting }: { call: CallView; waiting: number }) {
  const [stage, setStage] = useState<"ringing" | "talking" | "ended">("ringing");
  const [typed, setTyped] = useState(0);
  const [secs, setSecs] = useState(0);
  const [result, setResult] = useState<string | null>(null);
  const text = call.lines.join(" ");
  const busy = useRef(false);

  // Ring until answered (three rings at most, so it never nags).
  useEffect(() => {
    if (stage !== "ringing") return;
    sfx("phone");
    let n = 1;
    const id = setInterval(() => (n++ < 3 ? sfx("phone") : clearInterval(id)), 2600);
    return () => clearInterval(id);
  }, [stage]);
  // His words come in a few letters at a time; the call clock runs.
  useEffect(() => {
    if (stage !== "talking") return;
    const t = setInterval(() => setTyped((n) => Math.min(text.length, n + 2)), 22);
    const c = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => (clearInterval(t), clearInterval(c));
  }, [stage, text.length]);

  const finish = async (choice: number | null) => {
    if (busy.current) return;
    busy.current = true;
    const r = await run(() => act("answerCall", call.id, choice));
    busy.current = false;
    if (r?.error) return toast(r.error, "bad");
    if (choice === null) return;
    setResult(r?.note ?? `${call.gm.name} hung up.`);
    setStage("ended");
    setTimeout(() => r?.go && go(r.go), 900);
  };

  const style = { "--gm1": call.gm.colors[0], "--gm2": call.gm.colors[1] } as CSSProperties;
  const done = typed >= text.length;
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

  return (
    <div className="overlay phone-overlay" role="presentation">
      <div className={`phone ${stage}`} style={style} role="dialog" aria-label={`Call from ${call.gm.name}`}>
        <div className="phone-glow" />
        <div className="phone-top">
          <span className="phone-status">{stage === "ringing" ? "Incoming call" : stage === "talking" ? `On the line · ${clock}` : "Call ended"}</span>
          {waiting > 0 && <span className="phone-wait">+{waiting} waiting</span>}
        </div>
        <div className="phone-face">
          {stage === "ringing" && <><i className="ring r1" /><i className="ring r2" /><i className="ring r3" /></>}
          <Portrait face={call.gm.face} className="phone-portrait" />
        </div>
        <div className="phone-name">{call.gm.name}</div>
        <div className="phone-sub">GM · {call.gm.team?.label ?? "Out of work"}</div>
        <div className="phone-chips">
          <span className="gm-chip">{call.gm.personality}</span>
          <span className={`gm-chip tone-${call.gm.tone}`}>{call.gm.label}</span>
          <span className="gm-chip ghost">{call.title}</span>
        </div>
        <RelationMeter value={call.gm.relation} tone={call.gm.tone} />

        {stage === "ringing" && (
          <div className="phone-actions ring-actions">
            <button className="phone-btn decline" onClick={() => void finish(null)} aria-label="Decline">
              <PhoneIcon down />
              <span>Decline</span>
            </button>
            <button className="phone-btn accept" onClick={() => setStage("talking")} aria-label="Answer" autoFocus>
              <PhoneIcon />
              <span>Answer</span>
            </button>
          </div>
        )}

        {stage === "talking" && (
          <>
            <div className="phone-bubble" onClick={() => setTyped(text.length)}>
              {text.slice(0, typed)}
              {!done && <span className="caret" />}
            </div>
            <div className={`phone-actions talk-actions${done ? " show" : ""}`}>
              {call.choices.map((c, i) => (
                <button key={c.label} className={`phone-reply ${c.tone}`} disabled={!done} onClick={() => void finish(i)}>
                  {c.label}
                </button>
              ))}
            </div>
          </>
        )}

        {stage === "ended" && <div className="phone-bubble ended">{result}</div>}
      </div>
    </div>
  );
}

function PhoneIcon({ down }: { down?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" style={down ? { transform: "rotate(135deg)" } : undefined}>
      <path fill="currentColor" d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.6a1 1 0 0 1-.25 1z" />
    </svg>
  );
}
