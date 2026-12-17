// The Draft Board and the Draft Room (specs/11-ui.md section 5.13; spec 06 sections 3, 8-10).
// Board: drag (or ▲▼) to rank your prospects, diamond grades, the mock drafts. Room (draft day):
// the pick ticker, your board with taken players struck through, best available at your top needs,
// Trade Up / Trade Down, Auto-pick, Sim to my pick and Sim rest of draft. Every pick saves.
import { sfx } from "../audio";
import { useCallback, useEffect, useState } from "react";
import type { ScreenProps } from ".";
import type { DraftView, ProspectRow } from "../../worker/views/draft";
import { run, toast } from "../actions";
import { act, client, useView } from "../client";
import { Dialog, FilterBar, Loading } from "../components/Controls";
import { A } from "../components/Link";
import { FitBadge } from "../components/Badges";
import { SortableTable, type Column } from "../components/Table";
import { go, href } from "../router";
import { openDraftNight, useEventPrefs } from "../events/store";
import { PickShow } from "../events/PickShow";
import { DiamondDot, ProspectPanel, Star, prospectColumns } from "./Scouting";
import { BuzzTicker, DraftBuzz, DraftTabs, WarRoom, type DraftTab } from "./WarRoom";

export function Draft({ route }: ScreenProps) {
  const mock = route.query.get("mock");
  const linked = route.query.get("id");
  const { data: v, error } = useView("draft", { mock: mock === null ? undefined : Number(mock) });
  const [open, setOpen] = useState<string | null>(null);
  if (!v) return <Loading error={error} />;
  // A prospect's name links here with ?id= (playtest 4: stay on the draft, don't jump to Scouting).
  const shown = open ?? linked;
  const tab = (route.query.get("tab") ?? "board") as DraftTab;
  const close = () => (setOpen(null), linked && go(href("/draft", { mock: mock ?? undefined, tab: tab === "board" ? undefined : tab })));
  const head = (
    <div className="page-head">
      <div>
        <div className="eyebrow">{v.draftYear ? <A link={v.draftYear} gold /> : "The draft"} · {tab === "war" ? "War room" : "Draft buzz"}</div>
        <h1 className="page-title">{tab === "war" ? "War room" : "Draft buzz"}</h1>
      </div>
      <a className="btn" href="#/scouting">Scouting</a>
    </div>
  );
  return (
    <main className="page">
      {v.mode !== "none" && <DraftTabs tab={tab} v={v} mock={mock} />}
      {tab === "war" && v.mode !== "none" ? <>{head}<WarRoom v={v} onOpen={setOpen} /></>
        : tab === "buzz" && v.mode !== "none" ? <>{head}<DraftBuzz v={v} /></>
        : v.mode === "room" && v.room ? <Room v={v} onOpen={setOpen} /> : <Board v={v} onOpen={setOpen} mock={mock} />}
      {shown && <PanelFor id={shown} onClose={close} />}
    </main>
  );
}

function PanelFor({ id, onClose }: { id: string; onClose: () => void }) {
  const { data } = useView("scouting", { id, detailOnly: true });
  if (!data?.detail) return null;
  return <ProspectPanel d={data.detail} onClose={onClose} />;
}

// --- Board ----------------------------------------------------------------------------------------

function Board({ v, onOpen, mock }: { v: DraftView; onOpen: (id: string) => void; mock: string | null }) {
  const [drag, setDrag] = useState<string | null>(null);
  const move = (id: string, to: number) => run(() => act("editBoard", id, { to }));
  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{v.draftYear ? <A link={v.draftYear} gold /> : "The draft"} · Draft Board</div>
          <h1 className="page-title">Your board</h1>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <a className="btn" href="#/draft/results">Draft recap</a>
          <a className="btn" href="#/scouting">Scouting</a>
        </div>
      </div>
      {v.buzz.length > 0 && <div style={{ marginBottom: 16 }}><BuzzTicker rows={v.buzz} /></div>}
      {v.mode === "none" ? (
        <p className="dim">Class arrives Week 1.</p>
      ) : (
        <div className="split-32" style={{ display: "grid", gridTemplateColumns: "minmax(0, 3fr) minmax(280px, 2fr)", gap: 20, alignItems: "start" }}>
          <section className="panel flush">
            <div className="panel-head"><h2>Ranked by you</h2><span className="dim" style={{ fontSize: 13 }}>Drag to reorder. Auto-pick takes the top player left here.</span></div>
            {v.board.length === 0 && <p className="dim" style={{ padding: 20 }}>Star prospects on the Scouting screen to add them.</p>}
            {v.board.map((r, i) => (
              <div key={r.key} draggable onDragStart={() => setDrag(r.key)} onDragOver={(e) => e.preventDefault()} onDrop={() => drag && drag !== r.key && move(drag, i)}
                onClick={() => onOpen(r.key)} className="board-row"
                style={{ display: "grid", gridTemplateColumns: "34px minmax(0,1fr) 44px 140px 28px auto", gap: 10, alignItems: "center", padding: "8px 16px", borderBottom: "1px solid var(--border)", cursor: "grab", background: drag === r.key ? "var(--panel-alt)" : undefined }}>
                <strong className="num" style={{ fontSize: 20 }}>{i + 1}</strong>
                <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><A link={r.name} /> <span className="dim">· {r.college} · board #{r.rank}</span></span>
                <span>{r.pos} <FitBadge fit={r.fit} /></span>
                <strong title="Scout grade vs his position in this class">{r.letter}</strong>
                <DiamondDot g={r.diamond} />
                <span style={{ display: "flex", gap: 4 }} onClick={(e) => e.stopPropagation()}>
                  <button className="btn small" disabled={i === 0} onClick={() => move(r.key, i - 1)} aria-label="Move up">▲</button>
                  <button className="btn small" disabled={i === v.board.length - 1} onClick={() => move(r.key, i + 1)} aria-label="Move down">▼</button>
                  <Star row={r} />
                </span>
              </div>
            ))}
          </section>
          <section className="panel flush">
            <div className="panel-head">
              <h2>Mock draft</h2>
              {v.mocks.length > 0 && (
                <FilterBar filters={[{ key: "mock", label: "", value: mock ?? String(v.mocks.length - 1), options: v.mocks }]} onChange={(_, val) => go(href("/draft", { mock: val }))} />
              )}
            </div>
            {v.mock.length === 0 && <p className="dim" style={{ padding: 20 }}>The first mock draft comes out in week 4.</p>}
            {v.mock.map((m) => (
              <div key={m.key} style={{ display: "grid", gridTemplateColumns: "34px 110px minmax(0,1fr) 40px", gap: 8, padding: "7px 16px", borderBottom: "1px solid var(--border)", background: m.mine ? "var(--panel-alt)" : undefined }}>
                <span className="num dim">{m.pick}</span>
                <A link={m.team} />
                <A link={m.player} />
                <span>{m.pos}</span>
              </div>
            ))}
          </section>
        </div>
      )}
      {v.last && v.last.picks.length > 0 && (
        <section style={{ marginTop: 24 }}>
          <h2>Your <A link={v.last.year} /> picks</h2>
          <div className="panel flush">
            {v.last.picks.map((p) => (
              <div key={p.key} style={{ display: "grid", gridTemplateColumns: "120px minmax(0,1fr) 40px", padding: "8px 16px", borderBottom: "1px solid var(--border)" }}>
                <span className="dim">Rd {p.round} · #{p.pick}</span>
                <A link={p.player} />
                <span>{p.pos}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

// --- Room -----------------------------------------------------------------------------------------

function sim(target: "draftPick" | "myPick" | "roundEnd" | "draftEnd") {
  return run(() => client.call("advanceTo", target));
}

/**
 * The whole class, like the Scouting list (playtest 4: "why can I not view the entire draft board?"):
 * every prospect by board rank, a position filter, and drafted players shown struck through or hidden.
 */
function ClassBoard({ r, pickCol, onOpen }: { r: NonNullable<DraftView["room"]>; pickCol: Column<ProspectRow>; onOpen: (id: string) => void }) {
  const [pos, setPos] = useState("All");
  const [showTaken, setShowTaken] = useState(false);
  const rows = r.all.filter((x) => (pos === "All" || x.pos === pos) && (showTaken || !x.taken));
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, margin: "20px 0 10px" }}>
        <h2 style={{ margin: 0 }}>Draft board <span className="dim" style={{ fontSize: 15 }}>· {rows.length} prospects</span></h2>
        <label className="dim" style={{ fontSize: 14, display: "flex", gap: 6, alignItems: "center" }}>
          <input type="checkbox" checked={showTaken} onChange={(e) => setShowTaken(e.target.checked)} /> Show drafted
        </label>
      </div>
      <div className="chips" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
        {["All", ...r.positions].map((p) => (
          <button key={p} className={`btn small${pos === p ? " gold" : ""}`} onClick={() => setPos(p)}>{p}</button>
        ))}
      </div>
      <div className="panel flush" style={{ maxHeight: 640, overflow: "auto" }}>
        <SortableTable columns={[...prospectColumns().filter((c) => !["region", "focus"].includes(c.key)), pickCol]} rows={rows} rowKey={(x) => x.key} onRow={(x) => onOpen(x.key)} empty="No one left at this position." />
      </div>
    </>
  );
}

function Room({ v, onOpen }: { v: DraftView; onOpen: (id: string) => void }) {
  const r = v.room!;
  const [tradeDown, setTradeDown] = useState(false);
  const [tradeUp, setTradeUp] = useState(false);
  const mine = !!r.onClock?.mine;
  const prefs = useEventPrefs();
  /** The after-pick show (section 5.13b): the pick's player id, "" for your latest pick (Auto-pick). */
  const [show, setShow] = useState<string | null>(null);
  const closeShow = useCallback(() => setShow(null), []);
  const clockKey = mine ? `${r.onClock?.round}-${r.onClock?.pick}` : null;
  useEffect(() => {
    if (clockKey) sfx("onClock");
  }, [clockKey]);
  const pick = (id: string) =>
    run(async () => {
      const why = await act("draftPick", id);
      if (why) throw new Error(why);
      if (prefs.pickShow) setShow(id);
      else sfx("draftPick");
    }, prefs.pickShow ? undefined : "Pick is in.");
  const pickCol: Column<ProspectRow> = {
    key: "pick", label: "", render: (row) => (mine && !row.taken ? <button className="btn small gold" onClick={(e) => (e.stopPropagation(), pick(row.key))}>Draft</button> : row.taken ? <span className="dim" style={{ fontSize: 13 }}>#{row.taken.pick} <A link={row.taken.team} /></span> : null),
  };
  return (
    <>
      {v.buzz.length > 0 && <div style={{ marginBottom: 12 }}><BuzzTicker rows={v.buzz} /></div>}
      <div className="ticker" style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 6, marginBottom: 16 }}>
        {r.ticker.map((t) => (
          <div key={t.key} className="panel" style={{ flex: "0 0 150px", padding: "8px 12px", borderColor: t.now ? "var(--accent)" : t.mine ? "var(--team2)" : undefined, opacity: t.player ? 0.8 : 1 }}>
            <div className="dim" style={{ fontSize: 12 }}>Rd {t.round} · #{t.pick} · <A link={t.team} /></div>
            <div style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.player ? <><A link={t.player} /> <span className="dim">{t.pos}</span></> : t.now ? <span className="gold">On the clock</span> : "—"}</div>
          </div>
        ))}
      </div>
      <div className="page-head">
        <div>
          <div className="eyebrow">{v.draftYear && <A link={v.draftYear} gold />} · Draft Room</div>
          <h1 className="page-title">{r.onClock ? <>On the clock: <A link={r.onClock.team} />, Rd {r.onClock.round} Pick {r.onClock.pick}</> : "The draft is over"}</h1>
          <div className="dim" style={{ fontSize: 14 }}>Your picks left: {r.yourPicks.length ? r.yourPicks.map((p, i) => <span key={i}>{i > 0 && ", "}<A link={p} /></span>) : "none"}</div>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <button className="btn outline-gold" onClick={openDraftNight}>▶ Draft Night</button>
          <a className="btn" href="#/draft/results">Draft recap</a>
          {mine ? (
            <>
              <button className="btn" onClick={() => setTradeDown(true)}>Trade Down{r.tradeDown.length ? ` (${r.tradeDown.length})` : ""}</button>
              <button className="btn gold" onClick={() => run(async () => { const why = await act("draftPick", null); if (why) throw new Error(why); if (prefs.pickShow) setShow(""); }, prefs.pickShow ? undefined : "Pick is in.")}>Auto-pick</button>
            </>
          ) : (
            <>
              <button className="btn" onClick={() => setTradeUp(true)}>Trade Up</button>
              <button className="btn" onClick={() => sim("draftPick")}>Sim next pick</button>
              <button className="btn gold" onClick={() => sim("myPick")}>Sim to my next pick</button>
            </>
          )}
          <button className="btn" title="Your picks in this round are made for you (best on your board)" onClick={() => sim("roundEnd")}>Sim to end of round</button>
          <button className="btn outline-gold" title="Your picks are made for you (best on your board)" onClick={() => sim("draftEnd")}>Sim to end of draft</button>
        </div>
      </div>
      <div className="split-32" style={{ display: "grid", gridTemplateColumns: "minmax(0, 3fr) minmax(300px, 2fr)", gap: 20, alignItems: "start" }}>
        <section>
          <h2>Your board</h2>
          <div className="panel flush">
            <SortableTable columns={[...prospectColumns().filter((c) => !["college", "region", "feel", "med", "focus", "star"].includes(c.key)), pickCol]} rows={v.board} rowKey={(x) => x.key} onRow={(x) => onOpen(x.key)} empty="Your board is empty: star prospects on the Scouting screen." />
          </div>
          <ClassBoard r={r} pickCol={pickCol} onOpen={onOpen} />
        </section>
        <section style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {r.needs.map((n) => (
            <div key={n.group} className="panel">
              <h2 style={{ display: "flex", justifyContent: "space-between" }}>{n.group}<span className={n.level === "Big need" ? "bad" : "gold"} style={{ fontSize: 15 }}>{n.level}</span></h2>
              {n.best.map((b) => (
                <div key={b.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 0", gap: 8 }}>
                  <span style={{ minWidth: 0 }}><A link={b.name} /> <span className="dim">#{b.rank}</span></span>
                  <strong>{b.letter}</strong>
                  {mine && <button className="btn small gold" onClick={() => pick(b.key)}>Draft</button>}
                </div>
              ))}
              {n.best.length === 0 && <div className="dim">No one left.</div>}
            </div>
          ))}
          <div className="panel">
            <h2>Your class</h2>
            {r.drafted.length === 0 && <div className="dim">No picks yet.</div>}
            {r.drafted.map((d) => (
              <div key={d.key} style={{ padding: "4px 0" }}>#{d.taken?.pick} <A link={d.name} /> <span className="dim">{d.pos}</span></div>
            ))}
          </div>
        </section>
      </div>
      {show !== null && <PickShow id={show || null} onClose={closeShow} />}
      {tradeDown && (
        <Dialog title="Trade down" onClose={() => setTradeDown(false)}>
          {r.tradeDown.length === 0 && <p className="dim">No one is calling about this pick right now.</p>}
          {r.tradeDown.map((o) => (
            <div key={o.key} className="note" style={{ marginBottom: 10 }}>
              <div><A link={o.team} gold /> want this pick for <A link={o.target} /></div>
              <div style={{ margin: "6px 0" }}>They give: {o.gives.map((g, i) => <span key={i}>{i > 0 && " + "}<A link={g} /></span>)}</div>
              <button className="btn small gold" onClick={() => (setTradeDown(false), run(async () => { const why = await act("acceptTradeDown", o.key); if (why) throw new Error(why); sfx("trade"); }, "Traded down."))}>Accept</button>
            </div>
          ))}
        </Dialog>
      )}
      {tradeUp && (
        <Dialog title={`Trade up to #${r.onClock?.pick ?? ""}`} onClose={() => setTradeUp(false)}>
          {"reason" in r.tradeUp ? (
            <p className="dim">{r.tradeUp.reason}.</p>
          ) : (
            <>
              <p>They'd take: {r.tradeUp.gives.map((g, i) => <span key={i}>{i > 0 && " + "}<A link={g} /></span>)}</p>
              <div className="actions">
                <button className="btn" onClick={() => setTradeUp(false)}>Cancel</button>
                <button className="btn gold" onClick={() => (setTradeUp(false), run(async () => { const why = await act("tradeUp"); if (why) { sfx("rejected"); toast(`No deal: ${why}.`, "bad"); return; } sfx("trade"); toast("You traded up. You're on the clock.", "good"); }))}>Make the trade</button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
