// New League / Team Select (specs/11-ui.md section 5.1 → specs/12-opening-rosters.md section 6;
// QUESTIONS spec 11 item 20 for what waits on the opening packs).
import { useEffect, useRef, useState } from "react";
import type { LeagueView } from "../../worker/api";
import type { NewLeagueView, TeamCardView } from "../../worker/views/newLeague";
import { run } from "../actions";
import { client } from "../client";
import { Loading, Seg } from "../components/Controls";
import { Monogram } from "../components/Monogram";
import { askToKeepData } from "./LeagueList";

type Difficulty = "EASY" | "NORMAL" | "HARD" | "INSANE";
type Aggr = "CONSERVATIVE" | "NORMAL" | "AGGRESSIVE";

export function NewLeague({ onOpen }: { onOpen: (v: LeagueView) => void }) {
  const [view, setView] = useState<NewLeagueView | null>(null);
  const [team, setTeam] = useState("CHI");
  const [name, setName] = useState("My League");
  const [coach, setCoach] = useState("");
  const [style, setStyle] = useState("TACTICIAN");
  const [aggr, setAggr] = useState<Aggr>("NORMAL");
  const [difficulty, setDifficulty] = useState<Difficulty>("NORMAL");
  const [firing, setFiring] = useState<"on" | "off">("on");
  const [advanced, setAdvanced] = useState(false);
  const [seed, setSeed] = useState("");
  const strip = useRef<HTMLDivElement>(null);

  async function load(s?: string) {
    const v = await client.call("previewNewLeague", s);
    setView(v);
    setSeed(v.seed);
  }
  useEffect(() => void load(), []);
  if (!view) return <Loading />;
  const all = view.divisions.flatMap((d) => d.teams);
  const chosen = all.find((t) => t.key === team) ?? all[0]!;

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">New league · 2026</div>
          <h1 className="page-title">Pick your team</h1>
        </div>
        <a className="btn" href="#/">
          Back to leagues
        </a>
      </div>

      <div className="pills" style={{ marginBottom: 12, fontSize: 16 }}>
        {view.divisions.map((d) => (
          <button
            key={d.name}
            className="pill"
            style={{ minHeight: 36, padding: "0 14px" }}
            onClick={() => strip.current?.querySelector(`[data-div="${d.name}"]`)?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" })}
          >
            {d.name}
          </button>
        ))}
      </div>
      <div ref={strip} style={{ display: "flex", gap: 28, overflowX: "auto", paddingBottom: 14, scrollSnapType: "x proximity" }}>
        {view.divisions.map((d) => (
          <section key={d.name} data-div={d.name} style={{ flex: "0 0 auto", scrollSnapAlign: "start" }}>
            <h2 style={{ fontSize: 18, color: "var(--text-dim)", marginBottom: 8 }}>{d.name}</h2>
            <div style={{ display: "flex", gap: 12 }}>
              {d.teams.map((t) => (
                <TeamCard key={t.key} t={t} on={t.key === team} onPick={() => setTeam(t.key)} />
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="row" style={{ marginTop: 20 }}>
        <section className="panel col-main" style={{ borderTop: `5px solid ${chosen.colors[0]}` }}>
          <h2>Your coach</h2>
          <label className="field">
            Coach name
            <input value={coach} onChange={(e) => setCoach(e.target.value)} placeholder="Leave blank for a random name" />
          </label>
          <div className="dim" style={{ fontSize: 13, letterSpacing: 1, textTransform: "uppercase" }}>Coaching style</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 }}>
            {view.styles.map((s) => (
              <button
                key={s.value}
                onClick={() => setStyle(s.value)}
                style={{
                  textAlign: "left", padding: "12px 14px", borderRadius: 12, minHeight: 84,
                  border: `2px solid ${s.value === style ? "var(--accent)" : "var(--btn-border)"}`,
                  background: s.value === style ? "rgba(245,184,61,0.08)" : "transparent", color: "var(--text)",
                }}
              >
                <div style={{ fontFamily: "var(--cond)", fontWeight: 800, fontSize: 20, textTransform: "uppercase", color: "#fff" }}>{s.label}</div>
                <div className="dim" style={{ fontSize: 13, lineHeight: 1.35 }}>{s.blurb}</div>
              </button>
            ))}
          </div>
          <Seg label="Aggressiveness" value={aggr} onChange={setAggr} options={[{ value: "CONSERVATIVE", label: "Conservative" }, { value: "NORMAL", label: "Normal" }, { value: "AGGRESSIVE", label: "Aggressive" }]} />
        </section>

        <section className="panel col-side">
          <h2>Options</h2>
          <label className="field">
            League name
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <Seg label="Difficulty" value={difficulty} onChange={setDifficulty} options={[{ value: "EASY", label: "Easy" }, { value: "NORMAL", label: "Normal" }, { value: "HARD", label: "Hard" }, { value: "INSANE", label: "Insane" }]} />
          <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
            <legend style={{ fontSize: 13, letterSpacing: 1, textTransform: "uppercase", color: "var(--text-dim)", marginBottom: 6 }}>Start point</legend>
            <div className="seg">
              <button className="on">Preseason</button>
              <button disabled title="Coming with opening rosters (Milestone 12)">
                Offseason · soon
              </button>
            </div>
          </fieldset>
          <Seg label="Coach firing" value={firing} onChange={setFiring} options={[{ value: "on", label: "On" }, { value: "off", label: "Off" }]} />
          <button className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => setAdvanced((a) => !a)}>
            {advanced ? "▾" : "▸"} Advanced
          </button>
          {advanced && (
            <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
              <label className="field" style={{ flex: 1 }}>
                Random seed
                <input value={seed} onChange={(e) => setSeed(e.target.value)} />
              </label>
              <button className="btn" onClick={() => void run(() => load(seed))}>
                Use seed
              </button>
            </div>
          )}
          <button
            className="btn gold big"
            style={{ marginTop: "auto" }}
            onClick={() =>
              void run(async () => {
                const { view: v, firstLeague } = await client.call("createLeague", {
                  name, userTeamId: chosen.key, seed: view.seed, difficulty, firing: firing === "on",
                  coach: { name: coach || undefined, style: style as never, aggressiveness: aggr },
                });
                if (firstLeague) await askToKeepData();
                location.hash = "#/";
                onOpen(v);
              })
            }
          >
            Start as the {chosen.name.split(" ").slice(-1)[0]}
          </button>
        </section>
      </div>
    </main>
  );
}

const TAG_COLORS: Record<string, string> = { Contender: "#5FD38A", "Playoff hopeful": "#4FB6D6", Middle: "#C9D2E1", Rebuilding: "#FF8A7A" };

function TeamCard({ t, on, onPick }: { t: TeamCardView; on: boolean; onPick: () => void }) {
  return (
    <button
      onClick={onPick}
      aria-pressed={on}
      style={{
        width: 230, textAlign: "left", padding: 0, borderRadius: 14, overflow: "hidden", color: "var(--text)",
        background: "var(--panel)", border: `2px solid ${on ? "var(--accent)" : "var(--border)"}`, boxShadow: on ? "0 0 0 3px rgba(245,184,61,0.25)" : "none",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", background: `linear-gradient(115deg, ${t.colors[0]}, ${t.colors[0]} 70%, ${t.colors[1]})` }}>
        <Monogram abbrev={t.abbrev} colors={t.colors} size={44} />
        <div style={{ fontFamily: "var(--cond)", fontWeight: 800, fontSize: 20, lineHeight: 1.05, textTransform: "uppercase", color: "#fff", textShadow: "0 1px 2px rgba(0,0,0,0.5)" }}>{t.name}</div>
      </div>
      <div style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
          <span className="num" style={{ fontSize: 40, lineHeight: 1, color: "#fff" }}>{t.ovr}</span>
          <span className="dim">OFF {t.offense} · DEF {t.defense}</span>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <span className="dev" style={{ background: TAG_COLORS[t.situation] ?? "#C9D2E1" }}>{t.situation}</span>
          <span className="dev" style={{ background: "#2C3D5C", color: "#E8ECF3" }}>{t.difficulty}</span>
        </div>
        <div><span className="mute">Best</span> {t.best}</div>
        <div><span className="mute">QB</span> {t.qb}</div>
        <div><span className="mute">Cap space</span> {t.capSpace} · <span className="mute">2025</span> {t.lastRecord}</div>
      </div>
    </button>
  );
}
