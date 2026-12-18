// The press room (specs/15-ai-writer.md section 2): after every game, three reporters ask questions
// and you type your answers. Each is judged for tone (by the AI writer when it's on, the built-in
// rules otherwise) and lands on the player asked about, the locker room and the owner.
import { useEffect, useRef, useState } from "react";
import type { ScreenProps } from ".";
import type { PressAnswer, PressQuestion, PressTone } from "../../core/press/types";
import { PRESS } from "../../config/config";
import { judgeAnswer } from "../ai/tasks";
import { warmWriter, writerOn } from "../ai/writer";
import { sfx } from "../audio";
import { run } from "../actions";
import { act, useView } from "../client";
import { AiBadge } from "../components/AiBadge";
import { Loading } from "../components/Controls";
import { A } from "../components/Link";
import { Monogram } from "../components/Monogram";

export const TONE_COLOR: Record<PressTone, string> = {
  ACCOUNTABLE: "#5FD38A", CONFIDENT: "#4FB6D6", PRAISING: "#F5B83D", MEASURED: "#AEB8C9", EVASIVE: "#8C96A8",
  FIERY: "#FF9F4A", BLAMING: "#FF7A6A", COCKY: "#C08CFF", HOSTILE: "#FF4D5E",
};
const TONE_LABEL: Record<PressTone, string> = {
  ACCOUNTABLE: "Accountable", CONFIDENT: "Confident", PRAISING: "Praising", MEASURED: "Measured", EVASIVE: "Evasive",
  FIERY: "Fiery", BLAMING: "Blaming", COCKY: "Cocky", HOSTILE: "Hostile",
};

function suggestions(q: PressQuestion): { label: string; text: string }[] {
  const first = q.playerName?.split(" ")[0];
  const out = [{ label: "Take the blame", text: "That's on me. I have to put our guys in better spots, and I will." }];
  if (first) out.push({ label: `Back ${first}`, text: `${first} is a special player and a great leader. I believe in him completely.` });
  else out.push({ label: "Credit the players", text: "I'm proud of our guys. They fought for four quarters and they deserve the credit." });
  out.push({ label: "Keep it short", text: "We'll watch the film and get better." });
  return out;
}

function Initials({ name, size = 44 }: { name: string; size?: number }) {
  const i = name.split(/\s+/).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase();
  return <span className="press-avatar" style={{ width: size, height: size, fontSize: size * 0.38 }}>{i}</span>;
}

/** The question typed out letter by letter, like it's being asked. */
function Typed({ text }: { text: string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    const id = setInterval(() => setN((x) => (x >= text.length ? (clearInterval(id), x) : x + 2)), 16);
    return () => clearInterval(id);
  }, [text]);
  return <>{text.slice(0, n)}<span className="caret" style={{ opacity: n >= text.length ? 0 : 1 }}>▍</span></>;
}

function Fx({ a, q }: { a: PressAnswer; q: PressQuestion }) {
  const chip = (n: number, what: string) => n !== 0 && (
    <span className={`fx-chip ${n > 0 ? "up" : "down"}`} key={what}>{n > 0 ? "+" : ""}{n} {what}</span>
  );
  const any = a.effects.player || a.effects.team || a.effects.owner;
  return (
    <div className="fx-row">
      {chip(a.effects.player, `mood · ${q.playerName ?? "player"}`)}
      {chip(a.effects.team, "mood · locker room")}
      {chip(a.effects.owner, "owner approval")}
      {!any && <span className="fx-chip">No effect</span>}
    </div>
  );
}

function Verdict({ a, q, reaction }: { a: PressAnswer; q: PressQuestion; reaction: string | null }) {
  const c = TONE_COLOR[a.verdict.tone];
  return (
    <div className="press-verdict">
      <div className="stamp" style={{ color: c, borderColor: c }}>{TONE_LABEL[a.verdict.tone]}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="why">{a.verdict.why}</div>
        {reaction && <div className="reaction">{reaction}</div>}
        <div className="clipping">
          <span className="paper">{q.outlet}</span>
          <span className="hl">{a.verdict.headline}</span>
        </div>
        <Fx a={a} q={q} />
        <div className="by">{a.verdict.by === "ai" ? "Judged by the AI writer on this device" : "Judged by the built-in rules"}</div>
      </div>
    </div>
  );
}

export function Press(_: ScreenProps) {
  const { data: v, error } = useView("press");
  const [text, setText] = useState("");
  const [judging, setJudging] = useState(false);
  const [flash, setFlash] = useState(0);
  const [reactions, setReactions] = useState<Record<number, string | null>>({});
  const started = useRef(false);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => warmWriter(), []);
  useEffect(() => {
    if (v?.needsStart && !started.current) {
      started.current = true;
      void run(() => act("startPress"));
    }
  }, [v?.needsStart]);

  if (!v) return <Loading error={error} />;
  const c = v.conference;
  const team = v.team;
  const idx = c ? c.answers.findIndex((a) => a === null) : -1;
  const done = !!c && idx < 0;
  const q = c && idx >= 0 ? c.questions[idx]! : null;

  const submit = async () => {
    if (!c || !q || judging) return;
    const answer = text.trim();
    setJudging(true);
    setFlash((f) => f + 1);
    sfx("news");
    try {
      const ai = await judgeAnswer(q, answer, { coach: v.coach, team: team?.name ?? "", opponent: c.opponent, score: c.score });
      const r = await run(() => act("answerPress", idx, answer, ai?.verdict ?? null));
      if (r) {
        setReactions((m) => ({ ...m, [idx]: ai?.reaction ?? null }));
        setText("");
      }
    } finally {
      setJudging(false);
    }
  };

  return (
    <main className="page press-page" style={{ maxWidth: 1180 }}>
      <section className="press-stage" style={{ ["--t1" as string]: team?.colors[0] ?? "#3a4c6e", ["--t2" as string]: team?.colors[1] ?? "#f0ede6" }}>
        <div className="backdrop" aria-hidden="true">
          {team && Array.from({ length: 24 }, (_, i) => (
            <span key={i} className="tile">{i % 2 ? <Monogram abbrev={team.abbrev} colors={team.colors} size={38} /> : <b>{team.name.toUpperCase()}</b>}</span>
          ))}
        </div>
        <div className="glow" aria-hidden="true" />
        {flash > 0 && <div key={flash} className="flashes" aria-hidden="true"><i /><i /><i /><i /><i /></div>}
        <div className="stage-head">
          <div>
            <div className="eyebrow">Postgame press conference{c ? ` · ${c.label}` : ""}</div>
            <h1 className="page-title">
              {c ? <>{c.won === null ? "T" : c.won ? "W" : "L"} {c.score} vs the {c.opponent}</> : "Press room"}
            </h1>
          </div>
          <AiBadge what="Answers are judged" />
        </div>
        <div className="podium" aria-hidden="true">
          <div className="mics"><i /><i /><i /><i /></div>
          <div className="lectern">{team && <Monogram abbrev={team.abbrev} colors={team.colors} size={54} />}</div>
        </div>
      </section>

      {v.closed && <section className="panel" style={{ marginTop: 18 }}><p className="dim" style={{ margin: 0 }}>{v.closed}</p></section>}
      {!v.closed && !c && <Loading />}

      {c && (
        <div className="press-grid">
          <div style={{ minWidth: 0 }}>
            <ol className="press-q-list">
              {c.questions.map((qq, i) => {
                const a = c.answers[i];
                const live = i === idx;
                return (
                  <li key={i} className={`press-q ${live ? "live" : a ? "answered" : "waiting"}`}>
                    <div className="reporter">
                      <Initials name={qq.reporter} />
                      <div>
                        <div className="rname">{qq.reporter}</div>
                        <div className="routlet">{qq.outlet}</div>
                      </div>
                      <span className="qnum">{i + 1}/{c.questions.length}</span>
                    </div>
                    {(a || live) && <p className="qtext">{live ? <Typed text={qq.text} /> : qq.text}</p>}
                    {!a && !live && <p className="qtext dim">Waiting for the mic…</p>}
                    {a && (
                      <>
                        <blockquote className="your-answer">“{a.text || "…"}”<cite>{v.coach}</cite></blockquote>
                        <Verdict a={a} q={qq} reaction={reactions[i] ?? null} />
                      </>
                    )}
                    {live && (
                      <div className="answer-box">
                        <textarea
                          ref={box}
                          value={text}
                          maxLength={PRESS.maxAnswer}
                          placeholder="Type your answer, in your own words…"
                          onChange={(e) => setText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submit();
                          }}
                          disabled={judging}
                          aria-label="Your answer"
                          rows={3}
                        />
                        <div className="answer-tools">
                          <div className="chips">
                            {suggestions(qq).map((s) => (
                              <button key={s.label} className="btn small" disabled={judging} onClick={() => (setText(s.text), box.current?.focus())}>{s.label}</button>
                            ))}
                          </div>
                          <span className="dim count">{text.length}/{PRESS.maxAnswer}</span>
                          <button className="btn gold" disabled={judging} onClick={() => void submit()}>
                            {judging ? (writerOn() ? "The room is reading you…" : "Answering…") : text.trim() ? "Answer" : "No comment"}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
            {done && (
              <section className="panel press-done">
                <div className="eyebrow">That's all, thank you Coach</div>
                <h2>Tomorrow's headlines</h2>
                <ul className="list">
                  {c.answers.map((a, i) => a && (
                    <li key={i}><span className="tone-dot" style={{ background: TONE_COLOR[a.verdict.tone] }} /> <b>{a.verdict.headline}</b> <span className="dim">· {c.questions[i]!.outlet}</span></li>
                  ))}
                </ul>
                <a className="btn gold" href="#/">Back to Home</a>
              </section>
            )}
          </div>
          <aside className="press-side">
            {v.owner && (
              <section className="panel">
                <h2 style={{ marginBottom: 6 }}>Owner approval</h2>
                <div className="num" style={{ fontSize: 40, lineHeight: 1 }}>{v.owner.approval}<span className="dim" style={{ fontSize: 18 }}> / 100</span></div>
                <div className="dim" style={{ fontSize: 14, marginTop: 6 }}>
                  Press this season: {v.owner.movedThisSeason > 0 ? "+" : ""}{v.owner.movedThisSeason} (the most it can move is ±{v.owner.cap} a season)
                </div>
              </section>
            )}
            <section className="panel">
              <h2 style={{ marginBottom: 6 }}>Locker room</h2>
              {v.running.length === 0 && <div className="dim" style={{ fontSize: 14 }}>Nothing you've said is affecting moods right now.</div>}
              <ul className="list">
                {v.running.slice(0, 8).map((e, i) => (
                  <li key={i} style={{ fontSize: 14 }}>
                    <span className={`fx-chip ${e.points > 0 ? "up" : "down"}`}>{e.points > 0 ? "+" : ""}{e.points}</span>{" "}
                    {e.who ? <A link={e.who} /> : "Whole roster"} <span className="dim">· {e.weeksLeft} more week{e.weeksLeft === 1 ? "" : "s"}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section className="panel">
              <h2 style={{ marginBottom: 6 }}>How it works</h2>
              <p className="dim" style={{ fontSize: 14, margin: 0 }}>
                Your tone matters. Taking the blame after a loss settles the room and the owner. Backing a player lifts his mood. Calling someone out, dodging, or snapping at reporters costs you. Mood effects last {PRESS.effectWeeks} weeks.
              </p>
            </section>
          </aside>
        </div>
      )}
    </main>
  );
}
