// The Player Card (specs/11-ui.md section 5.4; mockup specs/mockups/PlayerCard.dc.html).
import { sfx } from "../audio";
import { useState } from "react";
import type { ScreenProps } from ".";
import type { PlayerView } from "../../worker/views/player";
import { act, useView } from "../client";
import { run } from "../actions";
import { DevBadge, FitBadge } from "../components/Badges";
import { Portrait } from "../components/Cards";
import { Dialog, Loading, Pills } from "../components/Controls";
import { A, hrefOf } from "../components/Link";
import { go, href } from "../router";
import { shade } from "../theme";
import { PlayerScan, ReadinessRing, readinessColor } from "../components/PlayerScan";
import { HoloReveal, type UpgradeReveal } from "../components/HoloReveal";
import { OverviewTab } from "../components/profile/OverviewTab";
import { RatingsTab } from "../components/profile/RatingsTab";
import { GameLogTab, StatsTab } from "../components/profile/StatsTabs";
import { XpTab } from "../components/profile/XpTab";
import { ContractTab } from "../components/profile/ContractTab";
import { Sparkles } from "../components/profile/parts";

type Tab = "overview" | "scan" | "ratings" | "stats" | "contract" | "log" | "xp";
const TABS: { value: Tab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "scan", label: "Scan" },
  { value: "ratings", label: "Ratings" },
  { value: "stats", label: "Stats" },
  { value: "contract", label: "Contract" },
  { value: "log", label: "Game log" },
  { value: "xp", label: "XP" },
];

export function Player({ route }: ScreenProps) {
  const id = route.parts[1]!;
  const { data: v, error } = useView("player", { id });
  const tab = (route.query.get("tab") as Tab | null) ?? "overview";
  const [dialog, setDialog] = useState<"upgrade" | "face" | "release" | null>(route.query.get("release") ? "release" : route.query.get("upgrade") ? "upgrade" : null);
  if (!v) return <Loading error={error} />;
  const [c1, c2] = v.colors;
  return (
    <div style={{ minHeight: "calc(100vh - 120px)", background: `radial-gradient(circle at 20% 10%, ${shade(c1, -0.55)} 0%, var(--bg) 55%)` }}>
      <main className="page" style={{ display: "flex", flexWrap: "wrap", gap: 32, alignItems: "flex-start" }}>
        <div style={{ flex: "0 1 380px", minWidth: 300 }}>
          <div style={{ borderRadius: 6, padding: 6, background: `linear-gradient(160deg, ${c2}, ${c1} 45%, ${c2})` }}>
            <div style={{ borderRadius: 6, overflow: "hidden", background: c1 }}>
              <div className={`tier tier-${v.dev}`} style={{ height: 330, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
                <div style={{ position: "absolute", top: 16, left: 18, fontFamily: "var(--cond)", textAlign: "center", color: "#fff" }}>
                  <div className="ovr-big" style={{ position: "relative", fontSize: 64, fontWeight: 800, lineHeight: 0.9, textShadow: "0 1px 3px rgba(0,0,0,0.5)" }}>{v.ovr}{v.ovr >= 90 && <Sparkles />}</div>
                  <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: 1, marginTop: 4, padding: "2px 10px", borderRadius: 6, background: c1, border: `1px solid ${c2}` }}>{v.position}</div>
                </div>
                <div className="dev-lg" style={{ position: "absolute", top: 18, right: 18 }}>
                  <DevBadge dev={v.dev} long />
                </div>
                <Portrait face={v.face} className="face" style={{ width: 250, height: 330 }} />
              </div>
              <div className="pcard-band" style={{ padding: "18px 22px 22px", color: "var(--text)", background: `linear-gradient(180deg, ${shade(c1, -0.35)} 0%, ${shade(c1, -0.72)} 70%)`, borderTop: `4px solid ${c2}` }}>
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
                      {a.main ? <strong style={{ color: "var(--text)" }}>{`${a.name} ${a.score}`}</strong> : `${a.name} ${a.score}`}
                    </span>
                  ))}
                </div>
                {v.fit && (
                  <div style={{ marginTop: 6, fontSize: 14, color: "var(--text-soft)" }}>
                    {v.fit.level === "NEUTRAL" ? `Neutral fit for your ${v.fit.scheme}` : <><FitBadge fit={v.fit.level} long /> for your {v.fit.scheme}</>}
                  </div>
                )}
                {v.trend && (
                  <div style={{ marginTop: 6, fontSize: 14, fontWeight: 600, color: v.trend === "UP" ? "var(--good)" : "var(--bad)" }}>
                    Pro Scout: {v.trend === "UP" ? "▲ trending up" : "▼ trending down"} at his next dev update
                  </div>
                )}
                <div style={{ marginTop: 6, fontSize: 14, color: "var(--text-soft)" }} className="prose">
                  {v.draftLine.map((part, i) => (typeof part === "string" ? <span key={i}>{part}</span> : <A key={i} link={part} />))}
                </div>
                {v.legacy.map((line, j) => (
                  <div key={j} className="prose legacy-line" style={{ marginTop: 4, fontSize: 14, color: "var(--text-soft)" }}>
                    <span className="chip" style={{ marginRight: 6, fontSize: 11, textTransform: "uppercase", letterSpacing: ".08em" }}>{typeof line[0] === "string" && line[0].startsWith("Ring") ? "Honor" : "Family"}</span>
                    {line.map((part, i) => (typeof part === "string" ? <span key={i}>{part}</span> : <A key={i} link={part} />))}
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(150px, 100%), 1fr))", gap: 8, marginTop: 16 }}>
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
          {tab === "overview" && <OverviewTab key={v.id} v={v} />}
          {tab === "scan" && (v.scan ? <PlayerScan key={v.id} id={v.id} s={v.scan} name={v.name} /> : <div className="dim">Retired: no scan.</div>)}
          {tab === "ratings" && <RatingsTab key={v.id} v={v} />}
          {tab === "stats" && <StatsTab key={v.id} v={v} />}
          {tab === "contract" && <ContractTab key={v.id} v={v} />}
          {tab === "log" && <GameLogTab key={v.id} v={v} />}
          {tab === "xp" && <XpTab key={v.id} v={v} />}
        </div>
      </main>
      {dialog === "upgrade" && <UpgradeDialog v={v} onClose={() => setDialog(null)} />}
      {dialog === "face" && <FaceDialog v={v} onClose={() => setDialog(null)} />}
      {dialog === "release" && <ReleaseDialog v={v} onClose={() => setDialog(null)} />}
    </div>
  );
}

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
        +1 archetype OVR per point.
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
        <button className="btn" onClick={() => run(async () => { await act("autoUpgradePlayer", v.id); sfx("upgrade"); }, "Points spent").then(onClose)} disabled={v.skillPoints === 0}>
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
      <div className={`tier tier-${v.dev}`} style={{ display: "flex", justifyContent: "center", borderRadius: 6 }}>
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
        His dead money stays on your cap: <strong style={{ color: "var(--text)" }}>{r.deadNow}</strong> this year
        {r.deadNext !== "$0" ? `, ${r.deadNext} next year` : ""}.
        {r.june1Allowed && (
          <>
            <br />
            As a post-June 1 cut: <strong style={{ color: "var(--text)" }}>{r.deadJune1Now}</strong> this year and {r.deadJune1Next} next year, but his full cap hit stays until the draft. You have {r.june1Left} post-June 1 cut{r.june1Left === 1 ? "" : "s"} left.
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
