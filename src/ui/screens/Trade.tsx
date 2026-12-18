// Trades (specs/11-ui.md section 5.15; mockup specs/mockups/Trade.dc.html): both sides with the cap
// after the trade, + Add pickers, the approval bar with the GM's quote, Trade Finder, "What would
// make this work?", Propose, the trading block and offers received. Grayed out after the deadline.
import { sfx } from "../audio";
import { useState, type CSSProperties } from "react";
import type { ScreenProps } from ".";
import type { FinderQuery } from "../../core/trades/finder";
import type { TradeAsset } from "../../core/trades/types";
import type { DealView, TradeSide, TradeView } from "../../worker/views/trade";
import { run, toast } from "../actions";
import { act, useView } from "../client";
import { AssetRow } from "../components/Assets";
import { ApprovalBar, Portrait } from "../components/Cards";
import { RelationMeter } from "../components/RelationMeter";
import type { GmChip } from "../../worker/views/gms";
import { Dialog, FilterBar, Loading, Pills } from "../components/Controls";
import { A, hrefOf } from "../components/Link";
import { FitBadge } from "../components/Badges";
import { go, href } from "../router";

type Tab = "trade" | "block" | "offers" | "history";
// Spec 08 section 7: red under 50%, yellow to 89%, orange to 99%, green at 100%. The bar runs to 110%.
const ZONES = [50, 40, 10, 10];
const POSITIONS = ["QB", "HB", "WR", "TE", "OL", "DL", "EDGE", "LB", "CB", "S", "K", "P"];

export function Trade({ route }: ScreenProps) {
  const tab = (route.query.get("tab") as Tab | null) ?? "trade";
  const team = route.query.get("team") ?? undefined;
  const [assets, setAssets] = useState<TradeAsset[]>(() => {
    // The Player Card's Trade button: a player to get or to give (the worker fills in the teams).
    const id = route.query.get("get") ?? route.query.get("give");
    return id ? [{ kind: "PLAYER", id, fromTeamId: "", toTeamId: "" }] : [];
  });
  // The Player Card's "Get offers" (playtest 3): open straight onto the Trade Finder's offers for him.
  const [finder, setFinder] = useState<FinderQuery | null>(() => {
    const id = route.query.get("offers");
    return id ? { offersFor: id } : null;
  });
  const [finding, setFinding] = useState(false);
  const hTeam = route.query.get("hteam") ?? undefined;
  const hSeason = route.query.get("hseason");
  const { data: v, error } = useView("trade", { team, tab, assets, finder: finder ?? undefined, historyTeam: hTeam, historySeason: hSeason ? Number(hSeason) : undefined });
  const [adding, setAdding] = useState<TradeSide | null>(null);
  if (!v) return <Loading error={error} />;
  const [me, them] = v.sides;
  // The worker fills in missing teams the same way for the bar and for Propose (playtest 1, bug 1).
  const draft = { teamId: v.value, assets };
  const nav = (p: { team?: string; tab?: Tab }) => {
    if (p.team && p.team !== v.value) setAssets([]);
    go(href("/trade", { team: p.team ?? v.value, tab: p.tab ?? tab }));
  };
  const load = (d: DealView) => {
    setAssets(d.args.assets);
    setFinder(null);
    go(href("/trade", { team: d.args.teamId, tab: "trade" }));
  };
  return (
    <main className="page" style={{ opacity: v.open ? 1 : 0.85 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">Trade center · {v.banner}</div>
          <h1 className="page-title">
            {me.nickname} ⇄ {them.nickname}
          </h1>
        </div>
        <FilterBar filters={[{ key: "team", label: "Trade with", value: v.value, options: v.teams }]} onChange={(_, val) => nav({ team: val })}>
          <Pills label="Trade tabs" value={tab} options={[{ value: "trade", label: "Trade" }, { value: "block", label: "Trading block" }, { value: "offers", label: `Offers (${v.offers.length})` }, { value: "history", label: "Trade history" }]} onChange={(t) => nav({ tab: t })} />
        </FilterBar>
      </div>
      {!v.open && <div className="note" style={{ marginBottom: 18, borderLeft: "4px solid var(--bad)" }}>{v.banner}</div>}
      {tab === "offers" && <Deals deals={v.offers} empty="No offers right now." onLoad={load} answer />}
      {tab === "history" && v.history && (
        <section>
          <FilterBar
            filters={[{ key: "hteam", label: "Team", value: v.history.selected.team.value, options: v.history.teams }, { key: "hseason", label: "Season", value: v.history.selected.season.value, options: v.history.seasons }]}
            onChange={(k, val) => go(href("/trade", { team: v.value, tab: "history", hteam: k === "hteam" ? val || undefined : hTeam, hseason: k === "hseason" ? val || undefined : hSeason ?? undefined }))}
          />
          {v.history.rows.length === 0 && <div className="panel mute" style={{ marginTop: 14 }}>No trades yet.</div>}
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 14 }}>
            {v.history.rows.map((r) => (
              <div key={r.key} className="panel" style={{ padding: "12px 16px" }}>
                <div className="dim" style={{ fontSize: 13, marginBottom: 6 }}><A link={r.season} /> · {r.when}{r.kind ? ` · ${r.kind}` : ""}</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(260px, 100%), 1fr))", gap: 12 }}>
                  {r.sides.map((s) => (
                    <div key={s.team.label}>
                      <strong><A link={s.team} /></strong> get{" "}
                      {s.got.length === 0 ? <span className="dim">nothing</span> : s.got.map((g, i) => (
                        <span key={i}>{i > 0 && ", "}<A link={g.link} />{g.detail && <span className="dim"> ({g.detail})</span>}</span>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      {tab === "block" && (
        <section>
          <div className="note" style={{ marginBottom: 14 }}>
            {v.block && v.block.assets.length > 0 ? <>On the block: {v.block.assets.map((a) => a.link.label).join(", ")}</> : "Add players with ★ in the + Add list."}
          </div>
          <Deals deals={v.block?.offers ?? []} empty="Nobody is on your block yet, or no team has an offer." onLoad={load} />
          <h2 style={{ margin: "26px 0 10px" }}>Around the league <span className="dim" style={{ fontSize: 15 }}>· players other teams are shopping</span></h2>
          {(v.block?.league.length ?? 0) === 0 && <div className="panel mute">No team is shopping anyone right now.</div>}
          <div className="panel flush">
            {v.block?.league.map((r) => (
              <div key={r.key} style={{ display: "grid", gridTemplateColumns: "minmax(0,1.4fr) 50px 44px 44px minmax(0,1fr) minmax(0,1.4fr) auto", gap: 10, alignItems: "center", padding: "9px 16px", borderBottom: "1px solid var(--border)" }}>
                <strong style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}><A link={r.player} /></strong>
                <span>{r.pos} <FitBadge fit={r.fit} /></span>
                <span className="num" style={{ fontSize: 18 }}>{r.ovr}</span>
                <span className="dim">{r.age}</span>
                <span style={{ minWidth: 0 }}><A link={r.team} /><br /><span className="dim" style={{ fontSize: 12 }}>{r.contract}</span></span>
                <span className="dim" style={{ fontSize: 13 }}>{r.reason}</span>
                <button className="btn small gold" disabled={!v.open} onClick={() => load({ args: r.args } as DealView)}>Make offer</button>
              </div>
            ))}
          </div>
        </section>
      )}
      {tab === "trade" && (
        <>
          {v.gm && <GmStrip gm={v.gm} />}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 20 }}>
            {v.sides.map((s) => (
              <section key={s.key} className="panel" style={{ flex: "1 1 480px", borderTop: `5px solid ${s.color}` }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
                  <h2 style={{ margin: 0 }}>{s.nickname} give</h2>
                  <span className="dim" style={{ fontSize: 14 }}>
                    Cap after: <strong style={{ color: s.capAfterValue < 0 ? "var(--bad)" : "var(--text)" }}>{s.capAfter}</strong>
                  </span>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8, margin: "14px 0" }}>
                  {s.assets.map((a) => (
                    <AssetRow key={a.key} a={a} onRemove={() => setAssets((cur) => cur.filter((x) => x.id !== a.key))} />
                  ))}
                </div>
                <button disabled={!v.open} onClick={() => setAdding(s)} style={{ width: "100%", minHeight: 44, borderRadius: 6, border: "1px dashed var(--dashed)", background: "transparent", color: "var(--text-soft)", fontWeight: 600, fontSize: 15 }}>
                  + Add player or pick
                </button>
              </section>
            ))}
          </div>
          <section className="panel" style={{ marginTop: 22, padding: "20px 24px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
              <h2 style={{ margin: 0 }}>{them.nickname} approval</h2>
              <span className="num" style={{ fontSize: 34, color: v.approval?.color ?? "var(--text-mute)" }}>{v.approval ? (v.approval.blockers.length ? v.approval.label : `${v.approval.pct}% · ${v.approval.label}`) : "Add assets"}</span>
            </div>
            <ApprovalBar pct={v.approval?.blockers.length ? 0 : ((v.approval?.pct ?? 0) / 110) * 100} zones={ZONES} />
            <div className="note" style={{ marginTop: 14 }}>
              {v.approval?.blockers.length ? `Can't happen: ${v.approval.blockers.join("; ")}.` : v.approval?.hint ? `${v.gm?.name ?? `${them.nickname} GM`}: “${v.approval.hint}”` : `${v.gm?.name ?? `${them.nickname} GM`}: “Show me what you have in mind.”`}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 16 }}>
              <button className="btn big" disabled={!v.open} onClick={() => setFinding(true)} style={{ flex: "1 1 200px" }}>Trade finder</button>
              <button className="btn big outline-gold" disabled={!v.open || !assets.length} style={{ flex: "1 1 200px" }}
                onClick={() => run(async () => {
                  const out = await act("makeTradeWork", draft);
                  if (!out) throw new Error("No deal found with your available assets.");
                  // Playtest 4: only ever add to the deal; never drop what's already on the table.
                  setAssets((cur) => [...cur, ...out.filter((o) => !cur.some((a) => a.id === o.id))]);
                })}>
                What would make this work?
              </button>
              <button className="btn big gold" disabled={!v.open || !assets.length} style={{ flex: "1 1 200px" }}
                onClick={() => run(async () => {
                  const r = await act("proposeTrade", draft);
                  sfx(r.accepted ? "trade" : "rejected");
                  if (!r.accepted) throw new Error(`${them.nickname} said no${r.reason ? `: ${r.reason}` : "."}`);
                  setAssets([]);
                  toast("Trade done!", "good");
                })}>
                Propose trade
              </button>
            </div>
          </section>
          {v.finder && (
            <section style={{ marginTop: 22 }}>
              <h2>{finder && "offersFor" in finder ? `Trade finder · offers for ${v.finderFor ?? "your player"}` : "Trade finder"}</h2>
              <Deals deals={v.finder} empty={finder && "offersFor" in finder ? "No team will give anything for him right now." : "No team would make that deal right now."} onLoad={load} />
            </section>
          )}
        </>
      )}
      {adding && <AddDialog side={adding} v={v} onClose={() => setAdding(null)} onAdd={(a) => setAssets((cur) => (cur.some((x) => x.id === a.id) ? cur : [...cur, a]))} />}
      {finding && <FinderDialog mine={me} onClose={() => setFinding(false)} onFind={(q) => (setFinder(q), setFinding(false))} />}
    </main>
  );
}

function AddDialog({ side, v, onClose, onAdd }: { side: TradeSide; v: TradeView; onClose: () => void; onAdd: (a: TradeAsset) => void }) {
  const [q, setQ] = useState("");
  const [fitsOnly, setFitsOnly] = useState(false);
  // Playtest 5: players and picks are separate tabs. Before, one list cut at 60 rows held the whole
  // roster first (53, or 90 in camp), so the picks never showed up.
  const [kind, setKind] = useState<"players" | "picks">("players");
  const mineSide = side.key === v.sides[0].key;
  const picks = side.options.filter((o) => o.isPick).length;
  const list = side.options
    .filter((o) => (kind === "picks") === !!o.isPick)
    .filter((o) => o.link.label.toLowerCase().includes(q.toLowerCase()))
    .filter((o) => kind === "picks" || !fitsOnly || o.fit === "GREAT" || o.fit === "GOOD")
    .slice(0, kind === "picks" ? 100 : 60);
  return (
    <Dialog title={`Add from the ${side.nickname}`} onClose={onClose} wide>
      <div style={{ marginBottom: 10 }}>
        <Pills label="Add" value={kind} options={[{ value: "players", label: `Players (${side.options.length - picks})` }, { value: "picks", label: `Draft picks (${picks})` }]} onChange={setKind} />
      </div>
      <input placeholder={kind === "picks" ? "Search by year or round" : "Search by name or position"} value={q} onChange={(e) => setQ(e.target.value)} style={{ width: "100%", marginBottom: 8 }} />
      {kind === "picks" && list.length === 0 && <div className="dim">The {side.nickname} have no draft picks to trade.</div>}
      {!mineSide && kind === "players" && (
        <label style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 12 }}>
          <input type="checkbox" checked={fitsOnly} onChange={(e) => setFitsOnly(e.target.checked)} /> Fits my scheme
        </label>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: "60vh", overflow: "auto" }}>
        {list.map((o) => (
          <div key={o.key} style={{ display: "flex", gap: 8, alignItems: "center", opacity: o.untouchable ? 0.5 : 1 }}>
            <div role="button" tabIndex={0} style={{ flex: 1, cursor: "pointer" }} onClick={() => (onAdd(o.args), onClose())} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onAdd(o.args), onClose())}>
              <AssetRow a={o} plain />
            </div>
            {mineSide && !o.isPick && (
              <>
                <button className="btn" title="Put him on the trading block" onClick={() => run(() => act("setTradingBlock", [o.args]), `${o.link.label} is on the block`)}>★</button>
                <button className="btn" title={o.untouchable ? "Untouchable: AI teams won't ask for him" : "Mark untouchable"} onClick={() => run(() => act("setUntouchable", o.key, !o.untouchable))}>{o.untouchable ? "🔒" : "🔓"}</button>
              </>
            )}
          </div>
        ))}
      </div>
    </Dialog>
  );
}

/**
 * Trade Finder (Ian, playtest 3): pick one of your players and get every team's best offer for him.
 * "Look for a player instead" keeps the old search for a player to get.
 */
function FinderDialog({ mine, onClose, onFind }: { mine: TradeSide; onClose: () => void; onFind: (q: FinderQuery) => void }) {
  const [mode, setMode] = useState<"shop" | "find">("shop");
  const [q, setQ] = useState("");
  const [pos, setPos] = useState("WR");
  const [minOvr, setMin] = useState(75);
  const [maxAge, setAge] = useState(30);
  const players = mine.options.filter((o) => !o.isPick && o.link.label.toLowerCase().includes(q.toLowerCase())).slice(0, 60);
  return (
    <Dialog title="Trade finder" onClose={onClose} wide={mode === "shop"}>
      {mode === "shop" ? (
        <>
          <p className="dim">Best offer from every team, best first.</p>
          <input placeholder="Search your roster by name or position" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: "100%", marginBottom: 12 }} autoFocus />
          <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: "55vh", overflow: "auto" }}>
            {players.map((o) => (
              <div key={o.key} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <div style={{ flex: 1 }}><AssetRow a={o} /></div>
                <button className="btn gold" onClick={() => onFind({ offersFor: o.key })}>Get offers</button>
              </div>
            ))}
          </div>
          <div className="actions">
            <button className="btn" onClick={() => setMode("find")}>Look for a player to get instead</button>
            <button className="btn" onClick={onClose}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          <p className="dim">Up to 10 acceptable deals, cheapest first.</p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <label className="field">Position<select value={pos} onChange={(e) => setPos(e.target.value)}>{POSITIONS.map((p) => <option key={p}>{p}</option>)}</select></label>
            <label className="field">Min OVR<input type="number" value={minOvr} onChange={(e) => setMin(Number(e.target.value))} /></label>
            <label className="field">Max age<input type="number" value={maxAge} onChange={(e) => setAge(Number(e.target.value))} /></label>
          </div>
          <div className="actions">
            <button className="btn" onClick={() => setMode("shop")}>Back: offers for my player</button>
            <button className="btn gold" onClick={() => onFind({ position: pos as never, minOvr, maxAge })}>Find deals</button>
          </div>
        </>
      )}
    </Dialog>
  );
}

function Deals({ deals, empty, onLoad, answer }: { deals: DealView[]; empty: string; onLoad: (d: DealView) => void; answer?: boolean }) {
  if (!deals.length) return <div className="panel mute">{empty}</div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {deals.map((d) => (
        <section key={d.key} className="panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
            <h2 style={{ margin: 0 }}><A link={d.team} /></h2>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn" onClick={() => onLoad(d)}>Open in trade screen</button>
              {answer && d.proposalId && (
                <>
                  <button className="btn danger" onClick={() => run(() => act("respondToOffer", d.proposalId!, false), "Offer declined")}>Decline</button>
                  <button className="btn green" onClick={() => run(async () => { const r = await act("respondToOffer", d.proposalId!, true); sfx(r.accepted ? "trade" : "rejected"); if (!r.accepted) throw new Error(r.reason ?? "The deal fell through"); }, "Trade done!")}>Accept</button>
                </>
              )}
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))", gap: 14 }}>
            <div>
              <div className="eyebrow" style={{ marginBottom: 6 }}>You get</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>{d.get.map((a) => <AssetRow key={a.key} a={a} />)}</div>
            </div>
            <div>
              <div className="eyebrow" style={{ marginBottom: 6 }}>You give</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>{d.give.map((a) => <AssetRow key={a.key} a={a} />)}</div>
            </div>
          </div>
          {d.hint && <div className="dim" style={{ marginTop: 8 }}>“{d.hint}”</div>}
        </section>
      ))}
    </div>
  );
}

/** Spec 15: who you're dealing with on the other end, and what your history does to his price. */
function GmStrip({ gm }: { gm: GmChip }) {
  return (
    <a className={`gm-strip tone-${gm.tone}`} href={hrefOf(gm.link)} style={{ "--gm1": gm.colors[0] } as CSSProperties}>
      <Portrait face={gm.face} className="gm-strip-face" />
      <div className="who">
        <span className="eyebrow">Their GM</span>
        <strong>{gm.name}</strong>
        <span className="dim">{gm.personality}</span>
      </div>
      <div className="gm-strip-rel">
        <RelationMeter value={gm.relation} tone={gm.tone} compact />
        <span className={`tone-text-${gm.tone}`}>{gm.label}</span>
      </div>
      <span className={`gm-chip${gm.frozen ? " bad" : ""}`}>{gm.frozen ? "Not taking your calls" : gm.price}</span>
    </a>
  );
}
