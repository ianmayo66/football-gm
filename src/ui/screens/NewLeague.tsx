// New League / Team Select (specs/11-ui.md section 5.1 → specs/12-opening-rosters.md section 6;
// QUESTIONS spec 11 item 20 for what waits on the opening packs). Playtest 2 items 1-2: every
// choice explains itself, and the team cards' tag reads "Challenge", apart from the Difficulty setting.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { LeagueView } from "../../worker/api";
import type { NewLeagueHelp, NewLeagueView, TeamCardView } from "../../worker/views/newLeague";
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
  // Spec 14 section 7: blank keeps the team's own scheme.
  const [offScheme, setOffScheme] = useState("");
  const [defScheme, setDefScheme] = useState("");
  const [identity, setIdentity] = useState("CEO");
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
  const chosenStyle = view.styles.find((s) => s.value === style);

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">New league · 2026</div>
          <h1 className="page-title">Pick your team</h1>
          <p className="dim" style={{ maxWidth: 760, margin: "6px 0 0", lineHeight: 1.45 }}>{view.help.intro}</p>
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
            <h2 style={{ marginBottom: 10 }}>{d.name}</h2>
            <div style={{ display: "flex", gap: 12 }}>
              {d.teams.map((t) => (
                <TeamCard key={t.key} t={t} on={t.key === team} onPick={() => setTeam(t.key)} />
              ))}
            </div>
          </section>
        ))}
      </div>

      <TeamGuide help={view.help} chosen={chosen} />

      <div className="row" style={{ marginTop: 20 }}>
        <section className="panel col-main" style={{ borderTop: `5px solid ${chosen.colors[0]}` }}>
          <h2>Your coach</h2>
          <label className="field">
            Coach name
            <input value={coach} onChange={(e) => setCoach(e.target.value)} placeholder="Leave blank for a random name" />
          </label>
          <Help>{view.help.coachName}</Help>
          <div className="dim" style={{ fontSize: 13, letterSpacing: 1, textTransform: "uppercase" }}>Coaching style</div>
          <Help>{view.help.styleIntro}</Help>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(190px, 100%), 1fr))", gap: 10 }}>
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
                <div style={{ fontFamily: "var(--cond)", fontWeight: 800, fontSize: 20, textTransform: "uppercase", color: "var(--text)" }}>{s.label}</div>
                <div className="dim" style={{ fontSize: 13, lineHeight: 1.35 }}>{s.blurb}</div>
              </button>
            ))}
          </div>
          {chosenStyle && (
            <div className="note" style={{ fontSize: 14, lineHeight: 1.45 }}>
              <strong>{chosenStyle.label}:</strong> {chosenStyle.detail}
            </div>
          )}
          <Seg label="Aggressiveness" value={aggr} onChange={setAggr} options={[{ value: "CONSERVATIVE", label: "Conservative" }, { value: "NORMAL", label: "Normal" }, { value: "AGGRESSIVE", label: "Aggressive" }]} />
          <Help>
            {view.help.aggressivenessIntro} <strong style={{ color: "var(--text)" }}>{title(aggr)}:</strong> {view.help.aggressiveness[aggr]}
          </Help>
          <Seg label="Head coach role" value={identity} onChange={setIdentity} options={view.identities.map((i) => ({ value: i.value, label: i.label }))} />
          <Help>
            <strong style={{ color: "var(--text)" }}>{view.identities.find((i) => i.value === identity)?.label}:</strong> {view.identities.find((i) => i.value === identity)?.text} You can change this on Staff &amp; Schemes before the season.
          </Help>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
            <SchemePick label="Offensive scheme" value={offScheme} onChange={setOffScheme} teamScheme={chosen.offenseScheme} options={view.offenseSchemes} />
            <SchemePick label="Defensive scheme" value={defScheme} onChange={setDefScheme} teamScheme={chosen.defenseScheme} options={view.defenseSchemes} />
          </div>
          <Help>Players whose archetype fits your scheme get up to +2 to their skill ratings (never speed or strength) on game day. Keeping the team's own scheme means the players already know it.</Help>
        </section>

        <section className="panel col-side">
          <h2>Options</h2>
          <label className="field">
            League name
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <Help>{view.help.leagueName}</Help>
          <Seg label="Difficulty" value={difficulty} onChange={setDifficulty} options={[{ value: "EASY", label: "Easy" }, { value: "NORMAL", label: "Normal" }, { value: "HARD", label: "Hard" }, { value: "INSANE", label: "Insane" }]} />
          <Help>
            {view.help.difficultyIntro} <strong style={{ color: "var(--text)" }}>{title(difficulty)}:</strong> {view.help.difficulty[difficulty]}
          </Help>
          <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
            <legend style={{ fontSize: 13, letterSpacing: 1, textTransform: "uppercase", color: "var(--text-dim)", marginBottom: 6 }}>Start point</legend>
            <div className="seg">
              <button className="on">Preseason</button>
              <button disabled title="Coming with opening rosters (Milestone 12)">
                Offseason · soon
              </button>
            </div>
          </fieldset>
          <Help>{view.help.startPoint}</Help>
          <Seg label="Coach firing" value={firing} onChange={setFiring} options={[{ value: "on", label: "On" }, { value: "off", label: "Off" }]} />
          <Help>{view.help.firing[firing]}</Help>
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
          {advanced && <Help>{view.help.seed}</Help>}
          <button
            className="btn gold big"
            style={{ marginTop: "auto" }}
            onClick={() =>
              void run(async () => {
                const { view: v, firstLeague } = await client.call("createLeague", {
                  name, userTeamId: chosen.key, seed: view.seed, difficulty, firing: firing === "on",
                  coach: {
                    name: coach || undefined, style: style as never, aggressiveness: aggr, identity: identity as never,
                    offenseScheme: (offScheme || undefined) as never, defenseScheme: (defScheme || undefined) as never,
                  },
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
const CHALLENGE_COLORS: Record<string, string> = { Easy: "#A8E6BE", Medium: "#F5D58A", Hard: "#FFB3A8" };

const title = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

/** A short explanation under a choice (playtest 2 item 1). */
function Help({ children }: { children: ReactNode }) {
  return <div className="dim" style={{ fontSize: 13, lineHeight: 1.45, marginTop: -4 }}>{children}</div>;
}

/** What the team cards show, what the tags mean, and where the chosen team stands (playtest 2 items 1-2). */
function TeamGuide({ help, chosen }: { help: NewLeagueHelp; chosen: TeamCardView }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="panel" style={{ marginTop: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
        <div style={{ fontSize: 16 }}>
          <strong style={{ color: "var(--text)" }}>{chosen.name}:</strong> ranks {chosen.rankText} rosters by OVR. <span className="dev" style={{ background: TAG_COLORS[chosen.situation] ?? "#C9D2E1" }}>{chosen.situation}</span>{" "}
          <span className="dev" style={{ background: CHALLENGE_COLORS[chosen.challenge] ?? "#2C3D5C", color: "#0B1220" }}>{chosen.challenge} challenge</span>
        </div>
        <button className="btn small" onClick={() => setOpen((o) => !o)}>{open ? "▾ Hide the guide" : "▸ What do the cards mean?"}</button>
      </div>
      {open && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(260px, 100%), 1fr))", gap: 18, marginTop: 12, fontSize: 14, lineHeight: 1.4 }}>
          <div>
            <h3 style={{ fontSize: 14, letterSpacing: 1, textTransform: "uppercase", color: "var(--text-dim)", margin: "0 0 6px" }}>On each card</h3>
            {help.card.map((c) => (
              <div key={c.label} style={{ marginBottom: 4 }}><strong>{c.label}</strong> <span className="dim">{c.text}</span></div>
            ))}
          </div>
          <div>
            <h3 style={{ fontSize: 14, letterSpacing: 1, textTransform: "uppercase", color: "var(--text-dim)", margin: "0 0 6px" }}>Situation</h3>
            {help.situations.map((c) => (
              <div key={c.tag} style={{ marginBottom: 6 }}><span className="dev" style={{ background: TAG_COLORS[c.tag] ?? "#C9D2E1" }}>{c.tag}</span> <span className="dim">{c.text}</span></div>
            ))}
          </div>
          <div>
            <h3 style={{ fontSize: 14, letterSpacing: 1, textTransform: "uppercase", color: "var(--text-dim)", margin: "0 0 6px" }}>Challenge</h3>
            {help.challenges.map((c) => (
              <div key={c.tag} style={{ marginBottom: 6 }}><span className="dev" style={{ background: CHALLENGE_COLORS[c.tag] ?? "#2C3D5C", color: "#0B1220" }}>{c.tag}</span> <span className="dim">{c.text}</span></div>
            ))}
            <div className="dim" style={{ marginTop: 6 }}>Challenge only describes the roster. The <strong>Difficulty</strong> option below is what changes the rules.</div>
          </div>
        </div>
      )}
    </section>
  );
}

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
          <span className="dev" title={`Challenge: how hard it is to win with this roster (OVR ${t.rankText}). Not the Difficulty setting.`} style={{ background: CHALLENGE_COLORS[t.challenge] ?? "#2C3D5C", color: "#0B1220" }}>
            {t.challenge} challenge
          </span>
        </div>
        <div><span className="mute">Best</span> {t.best}</div>
        <div><span className="mute">QB</span> {t.qb}</div>
        <div><span className="mute">Cap space</span> {t.capSpace} · <span className="mute">2025</span> {t.lastRecord}</div>
      </div>
    </button>
  );
}

/** One scheme dropdown with what the picked scheme does (spec 14 section 7). */
function SchemePick({ label, value, onChange, teamScheme, options }: { label: string; value: string; onChange: (v: string) => void; teamScheme: string; options: { value: string; label: string; lines: string[] }[] }) {
  const own = options.find((o) => o.value === teamScheme);
  const shown = options.find((o) => o.value === (value || teamScheme));
  return (
    <div>
      <label className="field">
        {label}
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Keep theirs: {own?.label ?? teamScheme}</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </label>
      {shown && (
        <ul className="dim" style={{ fontSize: 13, lineHeight: 1.4, margin: "4px 0 0", paddingLeft: 18 }}>
          {shown.lines.map((l) => <li key={l}>{l}</li>)}
        </ul>
      )}
    </div>
  );
}
