// Written scout reports and the combine interview room on the prospect panel (spec 06 sections 4b,
// 4c; Ian 2026-12-16 picked ideas 1 and 5).
import type { ProspectDetail } from "../../worker/views/draft";
import { run } from "../actions";
import { act } from "../client";
import { A } from "./Link";

const STAR = (n: number) => "★".repeat(n);

export function ScoutReports({ d }: { d: ProspectDetail }) {
  return (
    <section style={{ marginTop: 18 }}>
      <h3 className="label" style={{ margin: 0 }}>Scout reports</h3>
      {d.noReport && <div className="dim" style={{ fontSize: 14, marginTop: 6 }}>{d.noReport}</div>}
      <div className="sr-list">
        {d.reports.map((r) => (
          <article key={r.scoutId} className="sr">
            <div className="sr-top">
              <div>
                {r.stage === "FIRST_LOOK" && <p className="sr-first">{r.firstLook}</p>}
                {r.strengths.length > 0 && (
                  <div className="sr-cols">
                    <div className="sr-plus"><h4>Strengths</h4><ul>{r.strengths.map((x) => <li key={x}>{x}</li>)}</ul></div>
                    <div className="sr-minus"><h4>Concerns</h4><ul>{r.concerns.map((x) => <li key={x}>{x}</li>)}</ul></div>
                  </div>
                )}
              </div>
              {r.roundLabel
                ? <div className="sr-grade"><b>{r.roundLabel}</b><span>{r.roundLine}</span></div>
                : <div className="sr-grade wait"><b>?</b><span>Round grade at 70%</span></div>}
            </div>
            {r.comp && <div className="sr-comp">Plays like <A link={r.comp} /> <span className="dim">(same style of player in your league)</span></div>}
            <div className="sr-sign">
              <span><em>{r.scoutName}</em>{" "}<span style={{ color: "var(--gold-text)", marginLeft: 6 }}>{STAR(r.stars)}</span></span>
              <span>Confidence<span className="sr-conf">{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= r.confidence ? "on" : ""} />)}</span></span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function InterviewRoom({ d }: { d: ProspectDetail }) {
  const iv = d.interview;
  const asked = iv.lines.length;
  if (!iv.open && !asked) {
    return (
      <section style={{ marginTop: 18 }}>
        <h3 className="label" style={{ margin: 0 }}>Interview</h3>
        <div className="dim" style={{ fontSize: 14, marginTop: 6 }}>{iv.why ?? "Interviews open at the combine"}. At the combine you get {iv.meetings} meetings and {iv.questionsPerMeeting} questions in each.</div>
      </section>
    );
  }
  const over = asked >= iv.questionsPerMeeting;
  return (
    <section style={{ marginTop: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <h3 className="label" style={{ margin: 0 }}>Interview room</h3>
        <span className="dim" style={{ fontSize: 13 }}>Meetings left: {iv.meetingsLeft} of {iv.meetings}</span>
      </div>
      <div className="iv">
        {iv.lines.map((l) => (
          <div key={l.topic} className="iv-a">
            <span className="q">{l.question}</span>
            "{l.answer}"
            <span className={`rv tone-${l.tone}`}>Learned: {l.reveals}</span>
          </div>
        ))}
        {iv.open && !over && (
          <>
            <div className="dim" style={{ fontSize: 13 }}>{asked ? `${iv.questionsPerMeeting - asked} question left.` : `Pick ${iv.questionsPerMeeting} of 4 questions. Starting uses one meeting.`}</div>
            {iv.questions.filter((q) => !iv.lines.some((l) => l.topic === q.topic)).map((q) => (
              <button key={q.topic} className="iv-q" disabled={!q.can} title={q.why ?? undefined}
                onClick={() => run(async () => { const why = await act("interview", d.key, q.topic); if (why) throw new Error(why); })}>
                {q.text}
              </button>
            ))}
          </>
        )}
        {over && <div className="dim" style={{ fontSize: 13 }}>Meeting over. The other answers stay unknown.</div>}
      </div>
    </section>
  );
}
