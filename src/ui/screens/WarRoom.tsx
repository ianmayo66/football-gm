// The draft war room and the draft buzz wire (spec 06 sections 4d, 4e; Ian 2026-12-16 picked ideas 7
// and 8). War room: your scouts' round grades on the prospects they know well (70%+), placed on a
// wall by the room's consensus, split rooms marked, and one click to set your board from it. Buzz:
// the combine's risers and fallers, mock picks, and rumors your best scout calls real or smoke.
import { useRef, useState } from "react";
import type { BuzzRow, DraftView, WarRoomRow } from "../../worker/views/draft";
import { run } from "../actions";
import { act } from "../client";
import { A } from "../components/Link";
import { href } from "../router";

export type DraftTab = "board" | "war" | "buzz";

export function DraftTabs({ tab, v, mock }: { tab: DraftTab; v: DraftView; mock: string | null }) {
  const to = (t: DraftTab) => href("/draft", { tab: t === "board" ? undefined : t, mock: mock ?? undefined });
  const splits = v.warRoom.splits;
  return (
    <nav className="dtabs" aria-label="Draft screens">
      <a className={tab === "board" ? "on" : ""} href={to("board")}>{v.mode === "room" ? "Draft room" : "Your board"}</a>
      <a className={tab === "war" ? "on" : ""} href={to("war")}>War room{splits > 0 && <span className="n">{splits} split</span>}</a>
      <a className={tab === "buzz" ? "on" : ""} href={to("buzz")}>Draft buzz{v.buzz.length > 0 && <span className="n">{v.buzz.length}</span>}</a>
    </nav>
  );
}

function Magnet({ r, sel, onPick }: { r: WarRoomRow; sel: boolean; onPick: () => void }) {
  return (
    <button className={`wr-mag${r.split ? " split" : ""}${sel ? " sel" : ""}${r.taken ? " taken" : ""}`} onClick={onPick} aria-pressed={sel}>
      <b>{r.name.label}</b>
      <small>{r.pos} · {r.college}{r.split ? " · split room" : ""}{r.onBoard ? " · on your board" : ""}</small>
    </button>
  );
}

export function WarRoom({ v, onOpen }: { v: DraftView; onOpen: (id: string) => void }) {
  const w = v.warRoom;
  const all = w.columns.flatMap((c) => c.rows);
  const [selId, setSel] = useState<string | null>(null);
  const panel = useRef<HTMLElement>(null);
  // On a phone the votes sit under the wall: bring them into view on a pick.
  const pick = (id: string) => {
    setSel(id);
    if (window.innerWidth <= 760) requestAnimationFrame(() => panel.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const sel = all.find((r) => r.key === selId) ?? all.find((r) => r.split) ?? all[0] ?? null;
  if (!w.open || !all.length) {
    return <div className="panel"><h2 style={{ marginTop: 0 }}>War room</h2><p className="dim" style={{ margin: 0 }}>{w.why}</p></div>;
  }
  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
        <div className="dim" style={{ fontSize: 14 }}>Your scouts grade every prospect they know well (70%+ scouted). {w.splits ? `${w.splits} split room${w.splits === 1 ? "" : "s"}, marked in gold.` : "The room agrees on everyone."}</div>
        <button className="btn gold" onClick={() => run(() => act("boardFromWarRoom", all.filter((r) => !r.taken).map((r) => r.key)), "Board set from the war room")}>Set my board from the war room</button>
      </div>
      <div className="wr">
        <div className="wr-wall">
          {w.columns.map((c) => (
            <div key={c.key} className="wr-col">
              <h3>{c.label} <span style={{ opacity: 0.6 }}>· {c.rows.length}</span></h3>
              {c.rows.map((r) => <Magnet key={r.key} r={r} sel={sel?.key === r.key} onPick={() => pick(r.key)} />)}
            </div>
          ))}
        </div>
        {sel && (
          <section className="panel" ref={panel}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
              <h2 style={{ margin: 0 }}>{sel.name.label}</h2>
              <span className="dim" style={{ fontSize: 13 }}>{sel.pos} · board #{sel.boardRank}</span>
            </div>
            <div style={{ margin: "6px 0 8px", fontSize: 14 }}>Room's grade: <strong>{sel.consensus}</strong>{sel.split && <span className="chip" style={{ marginLeft: 8 }}>Split room</span>}</div>
            {sel.votes.map((x) => (
              <div key={x.name} className="wr-vote">
                <span>{x.name} <span style={{ color: "var(--gold-text)" }}>{"★".repeat(x.stars)}</span> <span className="dim" style={{ fontSize: 12 }}>{x.covered ? "saw him" : "from the file"}</span></span>
                <span className="r">{x.round}</span>
              </div>
            ))}
            {sel.high && <p className="wr-quote"><strong style={{ fontStyle: "normal" }}>{sel.high.scoutName}:</strong> {sel.high.quote}</p>}
            {sel.low && <p className="wr-quote"><strong style={{ fontStyle: "normal" }}>{sel.low.scoutName}:</strong> {sel.low.quote}</p>}
            <div className="row" style={{ gap: 8, marginTop: 14, flexWrap: "wrap" }}>
              <button className="btn" onClick={() => onOpen(sel.key)}>Open his file</button>
              <button className="btn outline-gold" onClick={() => run(() => act("editBoard", sel.key, sel.onBoard ? { remove: true } : { add: true }))}>{sel.onBoard ? "★ On your board" : "☆ Add to your board"}</button>
            </div>
          </section>
        )}
      </div>
    </>
  );
}

const TAG_CLASS: Record<BuzzRow["kind"], string> = { RISER: "u", FALLER: "d", RUMOR: "r", MOCK: "m" };

export function BuzzTicker({ rows }: { rows: BuzzRow[] }) {
  if (!rows.length) return null;
  const items = rows.map((r) => r.text);
  return (
    <div className="bz-ticker" aria-label="Draft wire">
      <b>Draft wire</b>
      <div style={{ overflow: "hidden", minWidth: 0 }}>
        <div className="bz-run">{[...items, ...items].map((t, i) => <span key={i}>{t}</span>)}</div>
      </div>
    </div>
  );
}

export function DraftBuzz({ v }: { v: DraftView }) {
  if (!v.buzz.length) {
    return <div className="panel"><h2 style={{ marginTop: 0 }}>Draft buzz</h2><p className="dim" style={{ margin: 0 }}>Rumors, mock drafts and combine risers start coming in when the combine opens.</p></div>;
  }
  const rumors = v.buzz.filter((b) => b.kind === "RUMOR");
  const called = rumors.filter((b) => b.outcome);
  const right = called.filter((b) => b.outcome!.right).length;
  return (
    <section className="panel flush">
      <BuzzTicker rows={v.buzz} />
      {called.length > 0 && <div className="note" style={{ margin: 12 }}>Your scout has called <strong>{right} of {called.length}</strong> rumors right so far.</div>}
      {v.buzz.map((b) => (
        <div key={b.key} className="bz-item">
          <span className={`bz-tag ${TAG_CLASS[b.kind]}`}>{b.tag}</span>
          <p>
            <strong><A link={b.prospect} /></strong> <span className="dim" style={{ fontSize: 13 }}>{b.pos}</span><br />
            {b.text}
            {b.take && <span className="bz-take"><strong style={{ color: "var(--text)" }}>{b.take.scout}:</strong> "{b.take.line}"</span>}
            {b.outcome && <span className={`bz-out ${b.outcome.right ? "tone-good" : "tone-bad"}`}>{b.outcome.text} {b.outcome.right ? "Your scout called it." : "Your scout got this one wrong."}</span>}
          </p>
        </div>
      ))}
    </section>
  );
}
