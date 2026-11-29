// The Player Card (specs/11-ui.md section 5.4; mockup specs/mockups/PlayerCard.dc.html).
import { useState, type ReactNode } from "react";
import type { ScreenProps } from ".";
import type { PlayerView } from "../../worker/views/player";
import { act, useView } from "../client";
import { run } from "../actions";
import { DevBadge, Meter, RatingBar } from "../components/Badges";
import { Portrait } from "../components/Cards";
import { Dialog, Loading, Pills } from "../components/Controls";
import { A, hrefOf } from "../components/Link";
import { go, href } from "../router";
import { shade } from "../theme";
import { PlayerScan, ReadinessRing, readinessColor } from "../components/PlayerScan";
import { HoloReveal, type UpgradeReveal } from "../components/HoloReveal";

type Tab = "overview" | "scan" | "ratings" | "stats" | "contract" | "log";
const TABS: { value: Tab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "scan", label: "Scan" },
  { value: "ratings", label: "Ratings" },
  { value: "stats", label: "Stats" },
  { value: "contract", label: "Contract" },
  { value: "log", label: "Game log" },
];

export function Player({ route }: ScreenProps) {
  const id = route.parts[1]!;
  const { data: v, error } = useView("player", { id });
  const tab = (route.query.get("tab") as Tab | null) ?? "overview";
  const [dialog, setDialog] = useState<"upgrade" | "face" | "release" | null>(route.query.get("release") ? "release" : null);
  if (!v) return <Loading error={error} />;
  const [c1, c2] = v.colors;
  return (
    <div style={{ minHeight: "calc(100vh - 120px)", background: `radial-gradient(circle at 20% 10%, ${shade(c1, -0.55)} 0%, var(--bg) 55%)` }}>
      <main className="page" style={{ display: "flex", flexWrap: "wrap", gap: 32, alignItems: "flex-start" }}>
        <div style={{ flex: "0 1 380px", minWidth: 300 }}>
          <div style={{ borderRadius: 22, padding: 6, background: `linear-gradient(160deg, ${c2}, ${c1} 45%, ${c2})` }}>
            <div style={{ borderRadius: 18, overflow: "hidden", background: c1 }}>
              <div className={`tier tier-${v.dev}`} style={{ height: 330, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
                <div style={{ position: "absolute", top: 16, left: 18, fontFamily: "var(--cond)", textAlign: "center", color: "#fff" }}>
                  <div className="ovr-big" style={{ fontSize: 64, fontWeight: 800, lineHeight: 0.9, textShadow: "0 1px 3px rgba(0,0,0,0.5)" }}>{v.ovr}</div>
                  <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: 1, marginTop: 4, padding: "2px 10px", borderRadius: 6, background: c1, border: `1px solid ${c2}` }}>{v.position}</div>
                </div>
                <div className="dev-lg" style={{ position: "absolute", top: 18, right: 18 }}>
                  <DevBadge dev={v.dev} long />
                </div>
                <Portrait face={v.face} className="face" style={{ width: 250, height: 330 }} />
              </div>
              <div style={{ padding: "18px 22px 22px", background: `linear-gradient(180deg, ${shade(c1, -0.35)} 0%, var(--panel) 55%)`, borderTop: `4px solid ${c2}` }}>
                <div style={{ fontSize: 14, fontWeight: 600, letterSpacing: 2, textTransform: "uppercase", color: "var(--accent)" }}>
                  {v.team ? <A link={v.team} gold /> : null}
                  {v.team ? " · " : ""}
                  {v.roleLine}
                </div>
                <div style={{ fontFamily: "var(--cond)", fontWeight: 800, fontSize: 40, lineHeight: 1, color: "#fff", textTransform: "uppercase" }}>{v.name}</div>
                {v.injury && <div className="bad" style={{ marginTop: 4, fontWeight: 600 }}>Injured: {v.injury}</div>}
                {v.scan && v.scan.inSeason && !v.scan.out && (
                  <a href={href(`/player/${id}`, { tab: "scan" })} className="lnk" style={{ display: "inline-flex", alignItems: "center", gap: 8, marginTop: 6, fontWeight: 600, color: readinessColor(v.scan.readiness) }} title="Open the Player Scan">
                    <ReadinessRing value={v.scan.readiness} out={false} size={30} /> Readiness {v.scan.readiness} · {v.scan.verdict}
                  </a>
                )}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8, marginTop: 16, textAlign: "center" }}>
                  {v.facts.map((f) => (
                    <div key={f.label}>
                      <div style={{ fontSize: 12, color: "var(--text-dim)" }}>{f.label}</div>
                      <div style={{ fontWeight: 700, fontSize: 18 }}>{f.value}</div>
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: 14, fontSize: 14, color: "var(--text-soft)" }}>
                  Archetype:{" "}
                  {v.archetypes.map((a, i) => (
                    <span key={a.value}>
                      {i > 0 && " · "}
                      {a.main ? <strong style={{ color: "#fff" }}>{`${a.name} ${a.score}`}</strong> : `${a.name} ${a.score}`}
                    </span>
                  ))}
                </div>
                {v.trend && (
                  <div style={{ marginTop: 6, fontSize: 14, fontWeight: 600, color: v.trend === "UP" ? "var(--good)" : "var(--bad)" }}>
                    Pro Scout: {v.trend === "UP" ? "▲ trending up" : "▼ trending down"} at his next dev update
                  </div>
                )}
                <div style={{ marginTop: 6, fontSize: 14, color: "var(--text-soft)" }} className="prose">
                  {v.draftLine.map((part, i) => (typeof part === "string" ? <span key={i}>{part}</span> : <A key={i} link={part} />))}
                </div>
              </div>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8, marginTop: 16 }}>
            {v.isUser && !v.autoUpgrade && (
              <button className="btn gold" disabled={v.skillPoints === 0} onClick={() => setDialog("upgrade")} title={v.skillPoints ? "" : "He earns a point each time his XP bar fills"}>
                Upgrade ({v.skillPoints} pt{v.skillPoints === 1 ? "" : "s"})
              </button>
            )}
            {v.isUser && (
              <button className="btn" onClick={() => setDialog("face")}>
                Edit face
              </button>
            )}
            {v.trade && (
              <a className="btn" href={hrefOf(v.trade)}>
                Trade
              </a>
            )}
            {v.release && (
              <button className="btn danger" onClick={() => setDialog("release")}>
                Release
              </button>
            )}
          </div>
        </div>

        <div style={{ flex: "999 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: 20 }}>
          <Pills label="Player sections" value={tab} options={TABS} onChange={(t) => go(href(`/player/${id}`, { tab: t === "overview" ? undefined : t }))} />
          {tab === "overview" && <Overview v={v} />}
          {tab === "scan" && (v.scan ? <PlayerScan key={v.id} id={v.id} s={v.scan} name={v.name} /> : <div className="dim">Retired: no scan.</div>)}
          {tab === "ratings" && <Ratings v={v} />}
          {tab === "stats" && <Stats v={v} />}
          {tab === "contract" && <Contract v={v} />}
          {tab === "log" && <GameLog v={v} />}
        </div>
      </main>
      {dialog === "upgrade" && <UpgradeDialog v={v} onClose={() => setDialog(null)} />}
      {dialog === "face" && <FaceDialog v={v} onClose={() => setDialog(null)} />}
      {dialog === "release" && <ReleaseDialog v={v} onClose={() => setDialog(null)} />}
    </div>
  );
}

const panel = { background: "var(--panel)", border: "1px solid var(--border)", borderRadius: 14, padding: "18px 20px" } as const;
const h2 = { margin: "0 0 14px" } as const;
const big = { fontFamily: "var(--cond)", fontWeight: 800, fontSize: 30 } as const;

function Overview({ v }: { v: PlayerView }) {
  const o = v.overview;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
      <section style={panel}>
        <h2 style={h2}>Key ratings</h2>
        {o.ratings.map((r) => (
          <RatingBar key={r.name} name={r.name} value={r.value} gold={r.key} />
        ))}
        <div style={{ fontSize: 13, color: "var(--text-mute)", marginTop: 4 }}>
          XP {o.xp.have.toLocaleString()} / {o.xp.need.toLocaleString()} to next upgrade
        </div>
        <div style={{ marginTop: 6 }}>
          <Meter pct={(o.xp.have / o.xp.need) * 100} color="var(--accent)" height={6} />
        </div>
      </section>

      <section style={panel}>
        {o.mood ? (
          <>
            <h2 style={{ ...h2, marginBottom: 4 }}>
              Mood · {o.mood.label}
              {o.mood.trait && <span style={{ fontSize: 15, color: "var(--text-dim)", fontWeight: 600 }}> ({o.mood.trait})</span>}
            </h2>
            {o.mood.willing !== null && (
              <div style={{ fontSize: 14, color: "var(--text-dim)", marginBottom: 12 }}>
                Willing to re-sign: <strong style={{ color: o.mood.willing >= 50 ? "var(--good)" : "var(--bad)" }}>{o.mood.willing}%</strong>
              </div>
            )}
            {o.mood.factors.map((m) => (
              <div key={m.text} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "7px 0", borderTop: "1px solid var(--row-line)", fontSize: 14 }}>
                <span>{m.text}</span>
                <strong style={{ color: m.points > 0 ? "var(--good)" : "var(--bad)" }}>{m.points > 0 ? `+${m.points}` : `−${-m.points}`}</strong>
              </div>
            ))}
          </>
        ) : (
          <>
            <h2 style={h2}>Mood</h2>
            <div className="dim">No mood yet: it's set once he's on a team for a few weeks.</div>
          </>
        )}
      </section>

      <section style={panel}>
        <h2 style={h2}>Contract</h2>
        {o.contract ? (
          <>
            <div style={{ fontFamily: "var(--cond)", fontWeight: 800, fontSize: 34, color: "#fff" }}>
              {o.contract.apy} <span style={{ fontSize: 18, color: "var(--text-dim)", fontWeight: 600 }}>/ yr</span>
            </div>
            <div style={{ fontSize: 14, color: "var(--text-soft)", lineHeight: 1.6 }}>
              {o.contract.line.map((l) => (
                <div key={l}>{l}</div>
              ))}
            </div>
            {o.contract.extend && (
              <a className="btn green" style={{ marginTop: 12, width: "100%" }} href={hrefOf(o.contract.extend)}>
                Offer extension
              </a>
            )}
          </>
        ) : (
          <div className="dim">{v.retired ? "Retired." : "No contract: he's a free agent."}</div>
        )}
      </section>

      <section style={panel}>
        <h2 style={h2}>
          <A link={o.season.label} />
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10, textAlign: "center" }}>
          {o.season.stats.map((s) => (
            <div key={s.label}>
              <div style={big}>{s.value}</div>
              <div style={{ fontSize: 12, color: "var(--text-dim)" }}>{s.label}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 14 }}>
          {o.awards.map((a) => (
            <a key={a.key} href={hrefOf(a.label)} style={{ padding: "5px 10px", borderRadius: 999, background: "rgba(242, 181, 68, 0.12)", color: "var(--accent)", fontSize: 13, fontWeight: 600, textDecoration: "none" }}>
              {a.label.label}
            </a>
          ))}
          {o.awards.length === 0 && <span className="mute" style={{ fontSize: 13 }}>No awards yet.</span>}
        </div>
      </section>
    </div>
  );
}

function Ratings({ v }: { v: PlayerView }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
      {v.ratings.map((g) => (
        <section key={g.group} style={panel}>
          <h2 style={h2}>{g.group}</h2>
          {g.rows.map((r) => (
            <RatingBar key={r.name} name={r.name} value={r.value} gold={r.key} delta={r.change ?? undefined} />
          ))}
        </section>
      ))}
    </div>
  );
}

function StatTable({ cols, rows }: { cols: string[]; rows: { key: string; first: ReactNode; second?: ReactNode; values: ReactNode[]; bold?: boolean }[] }) {
  const two = rows.some((r) => r.second !== undefined);
  return (
    <div className="panel flush">
      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th />
              {two && <th />}
              {cols.map((c, i) => (
                <th key={i} className="r">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td className="mute" colSpan={cols.length + 2}>
                  Nothing yet.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.key} style={r.bold ? { fontWeight: 700, color: "#fff" } : undefined}>
                <td>{r.first}</td>
                {two && <td>{r.second}</td>}
                {r.values.map((x, i) => (
                  <td key={i} className="r">
                    {x}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stats({ v }: { v: PlayerView }) {
  return (
    <StatTable
      cols={v.stats.cols}
      rows={v.stats.rows.map((r) => ({ key: r.key, first: r.season ? <A link={r.season} /> : r.label, second: r.team ? <A link={r.team} /> : "", values: r.values, bold: !r.season }))}
    />
  );
}

function GameLog({ v }: { v: PlayerView }) {
  return (
    <StatTable
      cols={["Result", ...v.gameLog.cols]}
      rows={v.gameLog.rows.map((r) => ({ key: r.key, first: r.week, second: <A link={r.opp} />, values: [<A key="r" link={r.result} />, ...r.values] }))}
    />
  );
}

function Contract({ v }: { v: PlayerView }) {
  const c = v.contract;
  if (!c) return <div className="panel dim">{v.retired ? "Retired." : "No contract: he's a free agent."}</div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <StatTable
        cols={["Salary", "Bonus (prorated)", "Cap hit", "Guaranteed"]}
        rows={c.years.map((y) => ({ key: y.key, first: <A link={y.season} />, values: [y.salary, y.bonus, y.capHit, y.guaranteed] }))}
      />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 }}>
        <section style={panel}>
          <h2 style={h2}>Market value</h2>
          <div style={big}>{c.market}</div>
        </section>
        {c.dead && (
          <section style={panel}>
            <h2 style={h2}>Dead money if cut</h2>
            <div style={{ fontSize: 14, lineHeight: 1.7 }}>
              Now: <strong>{c.dead.now}</strong> this year, {c.dead.next} next year
              <br />
              Post-June 1: <strong>{c.dead.june1Now}</strong> this year, {c.dead.june1Next} next year
            </div>
          </section>
        )}
        {c.extend && (
          <section style={panel}>
            <h2 style={h2}>Extension</h2>
            <a className="btn green" style={{ width: "100%" }} href={hrefOf(c.extend)}>
              Extend
            </a>
          </section>
        )}
      </div>
    </div>
  );
}

// Spend a point on an archetype (spec 04 section 4): its random rolls are shown on the holo card reveal.
function UpgradeDialog({ v, onClose }: { v: PlayerView; onClose: () => void }) {
  const [reveal, setReveal] = useState<UpgradeReveal | null>(null);
  const [last, setLast] = useState<PlayerView["archetypes"][number]["value"] | null>(null);
  const buy = async (arch: PlayerView["archetypes"][number]["value"]) => {
    const r = await run(() => act("upgradePlayer", v.id, arch));
    if (r) {
      setLast(arch);
      setReveal(r);
    }
  };
  if (reveal) {
    const again = last && v.archetypes.find((a) => a.value === last && !a.maxed) ? () => { setReveal(null); void buy(last); } : null;
    return (
      <HoloReveal player={v} dev={v.dev} reveal={reveal} pointsLeft={v.skillPoints} onAgain={again}
        onClose={() => { setReveal(null); if (v.skillPoints === 0) onClose(); }} />
    );
  }
  return (
    <Dialog title={`Upgrade ${v.name} · ${v.skillPoints} point${v.skillPoints === 1 ? "" : "s"}`} onClose={onClose}>
      <p className="dim" style={{ marginTop: 0 }}>
        Pick an archetype. Each point gives four random +1s: usually that archetype's key ratings, sometimes another rating that counts toward his OVR.
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {v.archetypes.map((a) => (
          <button
            key={a.value}
            className={`btn${a.main ? " gold" : ""}`}
            disabled={a.maxed || v.skillPoints === 0}
            style={{ display: "block", textAlign: "left", height: "auto", padding: "8px 12px" }}
            onClick={() => void buy(a.value)}
          >
            <span style={{ display: "flex", justifyContent: "space-between", gap: 8, fontWeight: 700 }}>
              <span>{a.name}{a.main ? " (main)" : ""}</span>
              <span>{a.maxed ? "Maxed" : a.score}</span>
            </span>
            <span style={{ display: "block", fontSize: 12, fontWeight: 500, opacity: 0.8 }}>{a.keys.join(", ")}</span>
          </button>
        ))}
      </div>
      <div className="actions">
        <button className="btn" onClick={() => run(() => act("autoUpgradePlayer", v.id), "Points spent").then(onClose)} disabled={v.skillPoints === 0}>
          Let the game choose
        </button>
        <button className="btn gold" onClick={onClose}>
          Done
        </button>
      </div>
    </Dialog>
  );
}

function FaceDialog({ v, onClose }: { v: PlayerView; onClose: () => void }) {
  const [original] = useState(v.face);
  const [draw, setDraw] = useState(1);
  return (
    <Dialog title={`Edit face · ${v.name}`} onClose={onClose}>
      <div className={`tier tier-${v.dev}`} style={{ display: "flex", justifyContent: "center", borderRadius: 12 }}>
        <Portrait face={v.face} className="face" style={{ width: 200, height: 260 }} />
      </div>
      <div className="actions">
        <button className="btn" onClick={() => run(() => act("setFace", v.id, original))}>
          Undo
        </button>
        <button className="btn" onClick={() => (setDraw(draw + 1), run(() => act("randomizeFace", v.id, draw)))}>
          Randomize
        </button>
        <button className="btn gold" onClick={onClose}>
          Done
        </button>
      </div>
    </Dialog>
  );
}

function ReleaseDialog({ v, onClose }: { v: PlayerView; onClose: () => void }) {
  const r = v.release!;
  const release = (june1: boolean) =>
    run(async () => {
      const why = await act("releasePlayer", v.id, june1);
      if (why) throw new Error(`Can't release him: ${why}`);
    }, `${v.name} released`).then(() => go(href("/roster")));
  return (
    <Dialog title={`Release ${v.name}?`} onClose={onClose}>
      <div className="dim" style={{ lineHeight: 1.6 }}>
        His dead money stays on your cap: <strong style={{ color: "#fff" }}>{r.deadNow}</strong> this year
        {r.deadNext !== "$0" ? `, ${r.deadNext} next year` : ""}.
        {r.june1Allowed && (
          <>
            <br />
            As a post-June 1 cut: <strong style={{ color: "#fff" }}>{r.deadJune1Now}</strong> this year and {r.deadJune1Next} next year, but his full cap hit stays until the draft. You have {r.june1Left} post-June 1 cut{r.june1Left === 1 ? "" : "s"} left.
          </>
        )}
      </div>
      <div className="actions">
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        {r.june1Allowed && (
          <button className="btn" onClick={() => release(true)}>
            Post-June 1 cut
          </button>
        )}
        <button className="btn danger" onClick={() => release(false)}>
          Release
        </button>
      </div>
    </Dialog>
  );
}
