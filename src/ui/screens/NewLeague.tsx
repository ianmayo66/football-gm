// New League / Team Select (specs/11-ui.md section 5.1 → specs/12-opening-rosters.md section 6).
// Console-style rebuild (2026-12-12, Ian: "too much text"): a dense 32-team board, one selected-team
// card, and a short setup column. A choice only explains itself once it's picked, in one line.
import { useEffect, useState } from "react";
import type { LeagueView } from "../../worker/api";
import type { NewLeagueView, TeamCardView } from "../../worker/views/newLeague";
import { run } from "../actions";
import { client } from "../client";
import { Loading } from "../components/Controls";
import { Monogram } from "../components/Monogram";
import { askToKeepData } from "./LeagueList";

type Difficulty = "EASY" | "NORMAL" | "HARD" | "INSANE";
type Aggr = "CONSERVATIVE" | "NORMAL" | "AGGRESSIVE";

const DIFFS: { value: Difficulty; label: string }[] = [
  { value: "EASY", label: "Easy" },
  { value: "NORMAL", label: "Normal" },
  { value: "HARD", label: "Hard" },
  { value: "INSANE", label: "Insane" },
];
const AGGRS: { value: Aggr; label: string }[] = [
  { value: "CONSERVATIVE", label: "Conservative" },
  { value: "NORMAL", label: "Normal" },
  { value: "AGGRESSIVE", label: "Aggressive" },
];
const SITUATION_TONE: Record<string, string> = { Contender: "good", "Playoff hopeful": "info", Middle: "mid", Rebuilding: "bad" };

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
  const [more, setMore] = useState(false);
  const [seed, setSeed] = useState("");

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
  const chosenId = view.identities.find((i) => i.value === identity);

  const start = () =>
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
    });

  return (
    <main className="page nl">
      <div className="page-head nl-head">
        <div>
          <div className="eyebrow">New league · 2026</div>
          <h1 className="page-title">Choose your team</h1>
        </div>
        <a className="btn" href="#/">Back</a>
      </div>

      <div className="nl-layout">
        <section className="nl-board" aria-label="Teams">
          {(["AFC", "NFC"] as const).map((conf) => (
            <div key={conf} className="nl-conf">
              {view.divisions.filter((d) => d.name.startsWith(conf)).map((d) => (
                <div key={d.name} className="nl-div">
                  <div className="nl-div-name">{d.name}</div>
                  {d.teams.map((t) => (
                    <TeamRow key={t.key} t={t} on={t.key === team} onPick={() => setTeam(t.key)} />
                  ))}
                </div>
              ))}
            </div>
          ))}
        </section>

        <aside className="nl-side">
          <div className="nl-team" style={{ ["--c1" as string]: chosen.colors[0], ["--c2" as string]: chosen.colors[1] }}>
            <div className="nl-team-band">
              <Monogram abbrev={chosen.abbrev} colors={chosen.colors} size={60} />
              <div>
                <div className="nl-team-city">{chosen.city}</div>
                <div className="nl-team-nick">{chosen.nickname}</div>
              </div>
            </div>
            <div className="nl-team-stats">
              <Stat k="OVR" v={chosen.ovr} big />
              <Stat k="OFF" v={chosen.offense} />
              <Stat k="DEF" v={chosen.defense} />
              <Stat k="Rank" v={chosen.rankText.split(" ")[0]!} />
            </div>
            <dl className="nl-team-facts">
              <dt>Outlook</dt>
              <dd><span className={`tag ${SITUATION_TONE[chosen.situation] ?? "mid"}`}>{chosen.situation}</span></dd>
              <dt>QB</dt>
              <dd>{chosen.qb}</dd>
              <dt>Best</dt>
              <dd>{chosen.best}</dd>
              <dt>Cap space</dt>
              <dd className="num-t">{chosen.capSpace}</dd>
              <dt>Schemes</dt>
              <dd>{label(view.offenseSchemes, chosen.offenseScheme)} · {label(view.defenseSchemes, chosen.defenseScheme)}</dd>
            </dl>
          </div>

          <div className="nl-setup">
            <div className="nl-2">
              <label className="field">
                League
                <input value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label className="field">
                Coach
                <input value={coach} onChange={(e) => setCoach(e.target.value)} placeholder="Random" />
              </label>
            </div>

            <Pick label="Difficulty" value={difficulty} options={DIFFS} onChange={setDifficulty} hint={view.help.difficultyShort[difficulty]} />
            <Pick label="Coach style" value={style} options={view.styles} onChange={setStyle} hint={chosenStyle?.blurb} wrap />

            <button className="nl-more" aria-expanded={more} onClick={() => setMore((m) => !m)}>
              <span>More options</span>
              <span className="dim">{more ? "−" : "+"}</span>
            </button>
            {more && (
              <div className="nl-more-body">
                <Pick label="4th-down calls" value={aggr} options={AGGRS} onChange={setAggr} />
                <Pick label="Head coach role" value={identity} options={view.identities} onChange={setIdentity} hint={chosenId?.text} />
                <div className="nl-2">
                  <SchemePick label="Offense" value={offScheme} onChange={setOffScheme} teamScheme={chosen.offenseScheme} options={view.offenseSchemes} />
                  <SchemePick label="Defense" value={defScheme} onChange={setDefScheme} teamScheme={chosen.defenseScheme} options={view.defenseSchemes} />
                </div>
                <Pick label="Coach firing" value={firing} options={[{ value: "on", label: "On" }, { value: "off", label: "Off" }]} onChange={setFiring} />
                <div className="nl-seed">
                  <label className="field">
                    Seed
                    <input value={seed} onChange={(e) => setSeed(e.target.value)} />
                  </label>
                  <button className="btn" onClick={() => void run(() => load(seed))}>Reroll</button>
                </div>
              </div>
            )}
          </div>

          <button className="btn gold big nl-start" onClick={start}>
            Start with {chosen.abbrev}
          </button>
        </aside>
      </div>
    </main>
  );
}

const label = (opts: { value: string; label: string }[], v: string) => opts.find((o) => o.value === v)?.label ?? v;

function Stat({ k, v, big }: { k: string; v: number | string; big?: boolean }) {
  return (
    <div className={`nl-stat${big ? " big" : ""}`}>
      <span className="v">{v}</span>
      <span className="k">{k}</span>
    </div>
  );
}

/** A segmented choice; the picked option's one-line meaning shows under it. */
function Pick<T extends string>({ label: l, value, options, onChange, hint, wrap }: { label: string; value: T; options: { value: string; label: string }[]; onChange: (v: T) => void; hint?: string; wrap?: boolean }) {
  return (
    <fieldset className="nl-pick">
      <legend>{l}</legend>
      <div className={`seg${wrap ? " wrap" : ""}`} role="radiogroup" aria-label={l}>
        {options.map((o) => (
          <button key={o.value} role="radio" aria-checked={o.value === value} className={o.value === value ? "on" : ""} onClick={() => onChange(o.value as T)}>
            {o.label}
          </button>
        ))}
      </div>
      {hint && <div className="nl-hint">{hint}</div>}
    </fieldset>
  );
}

function TeamRow({ t, on, onPick }: { t: TeamCardView; on: boolean; onPick: () => void }) {
  return (
    <button className={`nl-row${on ? " on" : ""}`} onClick={onPick} aria-pressed={on} title={`${t.name} · ${t.situation} · ${t.rankText}`} style={{ ["--c1" as string]: t.colors[0] }}>
      <Monogram abbrev={t.abbrev} colors={t.colors} size={26} />
      <span className="nm"><small>{t.city}</small>{t.nickname}</span>
      <span className={`ov tone-${SITUATION_TONE[t.situation] ?? "mid"}`}>{t.ovr}</span>
    </button>
  );
}

/** One scheme dropdown (spec 14 section 7). */
function SchemePick({ label: l, value, onChange, teamScheme, options }: { label: string; value: string; onChange: (v: string) => void; teamScheme: string; options: { value: string; label: string; lines: string[] }[] }) {
  const own = options.find((o) => o.value === teamScheme);
  const shown = options.find((o) => o.value === (value || teamScheme));
  return (
    <label className="field" title={shown?.lines.join("\n")}>
      {l}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{own?.label ?? teamScheme} (current)</option>
        {options.filter((o) => o.value !== teamScheme).map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  );
}
