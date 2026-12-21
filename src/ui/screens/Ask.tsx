// Ask your front office (specs/11-ui.md section 5.27; Ian, 2026-12-21): type a question in plain English,
// get a table from your own league. The chips under the box say exactly how the question was read.
import { useEffect, useState } from "react";
import type { ScreenProps } from ".";
import type { AskView } from "../../worker/views/ask";
import { useView } from "../client";
import { Loading } from "../components/Controls";
import { A } from "../components/Link";
import { go, href } from "../router";
import "../styles/ask.css";

export function Ask({ route }: ScreenProps) {
  const q = route.query.get("q") ?? "";
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  const { data: v, error } = useView("ask", { q });
  const submit = (next: string) => go(href("/ask", { q: next.trim() || undefined }));
  return (
    <main className="page ask-page">
      <div className="eyebrow">League · Front office</div>
      <h1 className="page-title">Ask your front office</h1>
      <form className="ask-box" onSubmit={(e) => (e.preventDefault(), submit(text))} role="search">
        <input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ask anything about your league: best edge rusher under 27 making less than $10M"
          aria-label="Your question"
          maxLength={200}
          autoFocus
        />
        <button className="btn gold" type="submit">Ask</button>
      </form>
      {!v ? <Loading error={error} /> : <Answer v={v} onPick={(e) => (setText(e), submit(e))} />}
    </main>
  );
}

function Answer({ v, onPick }: { v: AskView; onPick: (q: string) => void }) {
  if (!v.q) {
    return (
      <section className="panel ask-examples">
        <h2>Try asking</h2>
        <div className="ask-chips">
          {v.examples.map((e) => <button key={e} type="button" className="btn small ask-ex" onClick={() => onPick(e)}>{e}</button>)}
        </div>
        <p className="dim" style={{ marginBottom: 0 }}>It understands positions, ages, OVR, money, contracts, dev tiers, injuries, teams, stats and ratings, and it shows how it read your question. Everything runs in your browser.</p>
      </section>
    );
  }
  return (
    <>
      <div className="ask-read" aria-label="How your question was read">
        <span className="dim">Reading it as:</span>
        {v.read.map((r) => <span key={r} className="chip">{r}</span>)}
      </div>
      {v.rows.length > 0 ? (
        <section className="panel flush">
          <div className="table-wrap">
            <table className="tbl ask-tbl">
              <thead>
                <tr>{v.cols.map((c, i) => <th key={c} className={v.rows[0]!.cells[i]?.num ? "num" : undefined}>{c}</th>)}</tr>
              </thead>
              <tbody>
                {v.rows.map((r) => (
                  <tr key={r.key}>
                    {r.cells.map((c, i) => (
                      <td key={i} className={c.num ? "num" : undefined}>{c.link ? <A link={c.link} /> : c.text}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="panel">
          <p style={{ marginTop: 0 }}>{v.none}</p>
          {v.names.length > 0 && (
            <>
              <h2>Did you mean</h2>
              <ul className="ask-names">
                {v.names.map((n) => <li key={n.key}><A link={n.link} /> <span className="dim">{n.line}</span></li>)}
              </ul>
            </>
          )}
          <div className="ask-chips">
            {v.examples.slice(0, 4).map((e) => <button key={e} type="button" className="btn small ask-ex" onClick={() => onPick(e)}>{e}</button>)}
          </div>
        </section>
      )}
    </>
  );
}
