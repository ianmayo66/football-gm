// The What-If Machine (Ian, 2026-12-17: "fork any past decision with the seeded engine and show the
// alternate timeline side by side"). Pick a trade or draft pick you made, pick the other path, and the
// league is replayed from that moment twice with the same dice: once with your move, once without.
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { ScreenProps } from ".";
import type { PlayoffResult } from "../../core/history/types";
import type { PlayerOutcome } from "../../core/whatif";
import type { ForkListItem, ForkPiece, LaneView, PivotView, WhatIfProgress, WhatIfResult } from "../../worker/whatIf";
import { client } from "../client";
import { Loading } from "../components/Controls";
import { Portrait } from "../components/Cards";
import { go, href } from "../router";

type ListData = Awaited<ReturnType<typeof client.call<"whatIfList">>>;
type Teams = WhatIfResult["teams"];

const PLAYOFF_SHORT: Record<PlayoffResult, string> = {
  MISSED: "Missed playoffs", WILD_CARD: "Lost Wild Card", DIVISIONAL: "Lost Divisional", CONFERENCE: "Lost Conf. title", SUPER_BOWL: "Lost Super Bowl", CHAMPION: "Super Bowl champs",
};

export function WhatIf({ route }: ScreenProps) {
  const [data, setData] = useState<ListData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<WhatIfProgress | null>(null);
  const [result, setResult] = useState<WhatIfResult | null>(null);
  const [running, setRunning] = useState(false);
  const selected = route.query.get("fork");

  const load = () => client.call("whatIfList").then(setData, (e: Error) => setError(e.message));
  useEffect(() => void load(), []);
  useEffect(() => {
    client.onWhatIf = (p) => setProgress(p);
    return () => {
      client.onWhatIf = null;
    };
  }, []);

  const fork = data?.forks.find((f) => f.id === selected) ?? null;
  useEffect(() => setResult(fork?.last ?? null), [fork?.id]);

  if (!data) return <Loading error={error} />;

  const run = async (f: ForkListItem, choiceId: string, horizon: number) => {
    setRunning(true);
    setResult(null);
    setProgress(null);
    setError(null);
    try {
      const r = await client.call("whatIfRun", f.id, choiceId, horizon);
      setResult(r);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  };

  return (
    <main className="page wi">
      <div className="wi-hero">
        <div className="wi-hero-lines" aria-hidden />
        <div className="eyebrow">Same league. Same dice. One decision changed.</div>
        <h1 className="page-title wi-title">
          What-If <span>Machine</span>
        </h1>
      </div>
      {error && <div className="note bad" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
      {!data.forks.length ? (
        <Empty />
      ) : (
        <div className="wi-layout">
          <aside className="wi-forks" aria-label="Your big moves">
            <div className="label">Your big moves</div>
            {data.forks.map((f) => (
              <ForkCard key={f.id} f={f} on={f.id === selected} onPick={() => go(href("/whatif", { fork: f.id }))} />
            ))}
          </aside>
          <section className="wi-main">
            {!fork ? (
              <div className="panel wi-pick">
                <div className="headline">Pick a move to replay</div>
                <p className="dim">Each trade and draft pick you make is saved here with a copy of the league from just before it. Replay it and see where the other path leads.</p>
              </div>
            ) : running ? (
              <SplitStage fork={fork} p={progress} />
            ) : result && result.forkId === fork.id ? (
              <>
                <Result r={result} fork={fork} />
                <Setup key={`again-${fork.id}`} fork={fork} horizons={data.horizons} onRun={run} again lastChoice={result.choiceId} />
              </>
            ) : (
              <Setup key={fork.id} fork={fork} horizons={data.horizons} onRun={run} />
            )}
          </section>
        </div>
      )}
    </main>
  );
}

function Empty() {
  return (
    <div className="panel wi-empty">
      <svg viewBox="0 0 400 120" className="wi-empty-art" aria-hidden>
        <path d="M0 60 H160 C200 60 200 22 240 22 H400" className="a" />
        <path d="M160 60 C200 60 200 98 240 98 H400" className="b" />
        <circle cx="160" cy="60" r="6" />
      </svg>
      <div className="headline">No forks in the road yet</div>
      <p className="dim">Make a trade or a draft pick. The moment you do, the game keeps a copy of the league from just before it, so you can come back and replay the other path.</p>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <a className="btn gold" href="#/trade">Trades</a>
        <a className="btn" href="#/draft">Draft</a>
      </div>
    </div>
  );
}

function pieceText(x: ForkPiece): string {
  return x.kind === "PLAYER" ? `${x.label}${x.pos ? ` ${x.pos}` : ""}${x.ovr ? ` ${x.ovr}` : ""}` : x.label;
}

function ForkCard({ f, on, onPick }: { f: ForkListItem; on: boolean; onPick: () => void }) {
  const tone = f.last?.verdict.tone;
  return (
    <button className={`wi-fork${on ? " on" : ""}`} onClick={onPick} aria-pressed={on}>
      <div className="wi-fork-top">
        <span className={`wi-tag ${f.kind === "DRAFT" ? "draft" : "trade"}`}>{f.kind === "DRAFT" ? "Draft" : "Trade"}</span>
        <span className="mute">{f.when}</span>
      </div>
      <div className="wi-fork-title">{f.title}</div>
      {f.kind === "TRADE" && (
        <div className="wi-fork-swap">
          <span className="out">{f.gave.map(pieceText).join(", ") || "Nothing"}</span>
          <span className="arrow" aria-label="for">⇄</span>
          <span className="in">{f.got.map(pieceText).join(", ") || "Nothing"}</span>
        </div>
      )}
      {f.last && <div className={`wi-fork-verdict ${tone === "MOVE" ? "good" : tone === "OTHER" ? "bad" : "dim"}`}>{f.last.verdict.headline}</div>}
    </button>
  );
}

function Setup({ fork, horizons, onRun, again, lastChoice }: { fork: ForkListItem; horizons: ListData["horizons"]; onRun: (f: ForkListItem, choice: string, horizon: number) => void; again?: boolean; lastChoice?: string }) {
  const [choice, setChoice] = useState(lastChoice ?? fork.choices[0]?.id ?? "none");
  const [horizon, setHorizon] = useState(horizons[0]!.value);
  const draft = fork.kind === "DRAFT";
  const seasons = horizons.find((h) => h.value === horizon)!.season - fork.season + 1;
  return (
    <div className={`panel wi-setup${again ? " again" : ""}`}>
      {!again && (
        <div className="wi-setup-head">
          <div className="eyebrow">{fork.when}</div>
          <div className="headline">{fork.title}</div>
        </div>
      )}
      {draft ? (
        <>
          <div className="label">{again ? "Try another pick" : "Instead, draft"}</div>
          <div className="wi-choices" role="radiogroup" aria-label="The other pick">
            {fork.choices.map((c) => (
              <button key={c.id} role="radio" aria-checked={choice === c.id} className={`wi-choice${choice === c.id ? " on" : ""}`} onClick={() => setChoice(c.id)}>
                <span className="pos">{c.pos}</span>
                <span className="nm">{c.label}</span>
                <span className="sub">{c.sub}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        !again && (
          <div className="wi-swap-big">
            <Side label="You gave" items={fork.gave} />
            <div className="wi-swap-x" aria-hidden>⇄</div>
            <Side label="You got" items={fork.got} />
          </div>
        )
      )}
      <div className="wi-run-row">
        <div>
          <div className="label">Play it out through</div>
          <div className="wi-horizons" role="radiogroup" aria-label="How far to replay">
            {horizons.map((h) => (
              <button key={h.value} role="radio" aria-checked={horizon === h.value} className={`wi-hz${horizon === h.value ? " on" : ""}`} onClick={() => setHorizon(h.value)}>
                {h.season}
              </button>
            ))}
          </div>
          <div className="mute wi-hint">{seasons} season{seasons === 1 ? "" : "s"} from the fork, both paths. About {Math.max(1, Math.round(seasons * 0.7))} min.</div>
        </div>
        <button className="btn gold big wi-go" onClick={() => onRun(fork, choice, horizon)}>
          {again ? "Replay again" : "Split the timeline"}
        </button>
      </div>
      {!again && <p className="mute wi-fine">From the fork on, your staff makes every call in both timelines, so this one move is the only difference.</p>}
    </div>
  );
}

function Side({ label, items }: { label: string; items: ForkPiece[] }) {
  return (
    <div className="wi-side">
      <div className="label">{label}</div>
      {items.length ? items.map((x) => (
        <div key={x.id} className="wi-piece">
          {x.kind === "PLAYER" ? <Portrait face={x.face ?? null} className="wi-face" /> : <div className="wi-face pick">PICK</div>}
          <div>
            <div className="nm">{x.label}</div>
            <div className="mute">{x.kind === "PLAYER" ? `${x.pos} · ${x.ovr} OVR · Age ${x.age}` : "Draft pick"}</div>
          </div>
        </div>
      )) : <div className="mute">Nothing</div>}
    </div>
  );
}

// --- The run: one line splitting into two, each tip carrying its timeline's scoreboard ----------------

function SplitStage({ fork, p }: { fork: ForkListItem; p: WhatIfProgress | null }) {
  const pct = p ? Math.min(0.99, p.step / Math.max(1, p.estimate)) : 0;
  const tipX = 330 + pct * 640;
  return (
    <div className="panel wi-stage" aria-live="polite">
      <div className="wi-stage-head">
        <div>
          <div className="eyebrow">Replaying from {fork.when}</div>
          <div className="headline">Splitting the timeline</div>
        </div>
        <div className="wi-pct num">{Math.round(pct * 100)}%</div>
      </div>
      <div className="wi-split">
        <svg viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden>
          <defs>
            <filter id="wi-glow" x="-20%" y="-50%" width="140%" height="200%">
              <feGaussianBlur stdDeviation="5" result="b" />
              <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          <path className="trunk" d="M0 150 H260" />
          <path className="flow" d="M0 150 H260" />
          <path className="br a" d={`M260 150 C300 150 300 70 340 70 H${tipX}`} filter="url(#wi-glow)" />
          <path className="br b" d={`M260 150 C300 150 300 230 340 230 H${tipX}`} filter="url(#wi-glow)" />
          <circle className="node" cx="260" cy="150" r="9" />
          <circle className="tip a" cx={tipX} cy="70" r="7" />
          <circle className="tip b" cx={tipX} cy="230" r="7" />
        </svg>
        <div className="wi-lanecards">
          <LaneCard which="a" title={fork.kind === "DRAFT" ? "Your pick" : "With the trade"} lp={p?.lanes[0] ?? null} />
          <LaneCard which="b" title={fork.kind === "DRAFT" ? "The other pick" : "Without it"} lp={p?.lanes[1] ?? null} />
        </div>
        <div className="wi-forknote">{fork.title}</div>
      </div>
      <div className="wi-bar"><i style={{ width: `${pct * 100}%` }} /></div>
      <div className="wi-stage-foot">
        <span className="mute">Both timelines run week by week with the same seed.</span>
        <button className="btn small" onClick={() => void client.call("stop")}>Stop</button>
      </div>
    </div>
  );
}

function LaneCard({ which, title, lp }: { which: "a" | "b"; title: string; lp: WhatIfProgress["lanes"][0] | null }) {
  return (
    <div className={`wi-lanecard ${which}`}>
      <div className="t">{title}</div>
      <div className="spot">{lp?.spot ?? "Loading the copy"}</div>
      <div className="rec num">{lp?.record ?? "0-0"}</div>
      <div className={`last ${lp?.last?.win ? "good" : lp?.last?.win === false ? "bad" : "mute"}`} key={lp?.last?.text}>{lp?.last?.text ?? " "}</div>
      <div className="ovr mute">Team OVR <b className="num">{lp?.ovr || "—"}</b></div>
    </div>
  );
}

// --- The result -------------------------------------------------------------------------------------

function Result({ r, fork }: { r: WhatIfResult; fork: ForkListItem }) {
  const [a, b] = r.lanes;
  return (
    <div className="wi-result">
      <Verdict r={r} />
      <div className="wi-duel-head">
        <div className="lane a"><span className="dot" />{a.title}</div>
        <div className="mid mute">{fork.when}</div>
        <div className="lane b">{b.title}<span className="dot" /></div>
      </div>
      <Duel r={r} />
      <div className="wi-grid2">
        <div className="panel">
          <div className="label">Team OVR, both timelines</div>
          <OvrChart a={a} b={b} />
        </div>
        <Ripple r={r} />
      </div>
      {r.pivots.length > 0 && (
        <div className="panel">
          <div className="label">{fork.kind === "DRAFT" ? "The two picks" : "The players in the deal"}</div>
          <div className="wi-pivots">{r.pivots.map((p, i) => <Pivot key={i} p={p} teams={r.teams} lanes={r.lanes} />)}</div>
        </div>
      )}
    </div>
  );
}

function Verdict({ r }: { r: WhatIfResult }) {
  const [a, b] = r.lanes;
  const ovrA = a.ovr.at(-1)?.ovr ?? 0;
  const ovrB = b.ovr.at(-1)?.ovr ?? 0;
  const rows: [string, number, number][] = [["Wins", a.wins, b.wins], ["Playoff trips", a.playoffTrips, b.playoffTrips], ["Titles", a.titles, b.titles], ["Team OVR at the end", ovrA, ovrB]];
  return (
    <div className={`panel wi-verdict ${r.verdict.tone.toLowerCase()}`}>
      <div className="wi-verdict-text">
        <div className="eyebrow">The verdict · through {r.horizonSeason}</div>
        <div className="wi-headline">{r.verdict.headline}</div>
        <div className="dim">{r.verdict.sub}</div>
      </div>
      <div className="wi-scores">
        {rows.map(([k, x, y], i) => (
          <div key={k} className="wi-score" style={{ "--i": i } as CSSProperties}>
            <span className={`v a num${x > y ? " win" : ""}`}>{x}</span>
            <span className="k">{k}</span>
            <span className={`v b num${y > x ? " win" : ""}`}>{y}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SeasonCard({ s, other, teams, side }: { s: LaneView["seasons"][0] | undefined; other: LaneView["seasons"][0] | undefined; teams: Teams; side: "a" | "b" }) {
  if (!s) return <div className={`wi-sc ${side} empty`}><span className="mute">Not played</span></div>;
  const better = other ? s.w - other.w + (rank(s.playoffs) - rank(other.playoffs)) * 3 > 0 : false;
  const champ = s.playoffs === "CHAMPION";
  return (
    <div className={`wi-sc ${side}${better ? " better" : ""}${champ ? " champ" : ""}`}>
      <div className="rec num">{s.w}-{s.l}{s.t ? `-${s.t}` : ""}</div>
      <div className="po">{champ ? <Trophy /> : null}{PLAYOFF_SHORT[s.playoffs]}</div>
      <div className="mute small">OVR {s.ovr}{s.championId && !champ ? ` · Champs: ${teams[s.championId]?.abbrev ?? s.championId}` : ""}</div>
    </div>
  );
}

const rank = (p: PlayoffResult) => ["MISSED", "WILD_CARD", "DIVISIONAL", "CONFERENCE", "SUPER_BOWL", "CHAMPION"].indexOf(p);

function Duel({ r }: { r: WhatIfResult }) {
  const [a, b] = r.lanes;
  const seasons = [...new Set([...a.seasons, ...b.seasons].map((s) => s.season))].sort();
  return (
    <div className="wi-duel">
      <div className="wi-spine" aria-hidden />
      {seasons.map((season, i) => {
        const sa = a.seasons.find((s) => s.season === season);
        const sb = b.seasons.find((s) => s.season === season);
        const real = r.real.find((x) => x.season === season);
        return (
          <div className="wi-row" key={season} style={{ "--i": i } as CSSProperties}>
            <SeasonCard s={sa} other={sb} teams={r.teams} side="a" />
            <div className="wi-node">
              <div className="yr num">{season}</div>
              {real && <div className="real" title="What really happened">Real {real.w}-{real.l}{real.t ? `-${real.t}` : ""}{real.playoffs ? ` · ${PLAYOFF_SHORT[real.playoffs]}` : " so far"}</div>}
            </div>
            <SeasonCard s={sb} other={sa} teams={r.teams} side="b" />
          </div>
        );
      })}
    </div>
  );
}

function Trophy() {
  return (
    <svg viewBox="0 0 24 24" className="wi-trophy" aria-label="Champions">
      <path d="M7 3h10v3h3v2a4 4 0 0 1-4 4 5 5 0 0 1-3 2.6V17h3v3H8v-3h3v-2.4A5 5 0 0 1 8 12a4 4 0 0 1-4-4V6h3V3Zm-1 5a2 2 0 0 0 1.2 1.8A9 9 0 0 1 7 8H6Zm11 0v.1a9 9 0 0 1-.2 1.7A2 2 0 0 0 18 8Z" />
    </svg>
  );
}

function OvrChart({ a, b }: { a: LaneView; b: LaneView }) {
  const W = 600;
  const H = 200;
  const pad = 26;
  const { pa, pb, min, max, ticks } = useMemo(() => {
    const all = [...a.ovr, ...b.ovr].map((x) => x.ovr).filter((x) => x > 0);
    const min = Math.min(...all, 99) - 2;
    const max = Math.max(...all, 0) + 2;
    const n = Math.max(a.ovr.length, b.ovr.length, 2);
    const x = (i: number) => pad + (i / (n - 1)) * (W - pad * 2);
    const y = (v: number) => H - pad - ((v - min) / Math.max(1, max - min)) * (H - pad * 2);
    const line = (pts: LaneView["ovr"]) => pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.ovr).toFixed(1)}`).join(" ");
    const src = a.ovr.length >= b.ovr.length ? a.ovr : b.ovr;
    const ticks = src.map((p, i) => ({ i, season: p.season })).filter((t, i) => i === 0 || src[i - 1]!.season !== t.season).map((t) => ({ x: x(t.i), season: t.season }));
    return { pa: line(a.ovr), pb: line(b.ovr), min, max, ticks };
  }, [a, b]);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="wi-chart" role="img" aria-label="Team OVR in both timelines">
      {ticks.map((t) => (
        <g key={t.season}>
          <line x1={t.x} x2={t.x} y1={pad / 2} y2={H - pad} className="grid" />
          {t.x < W - 48 && <text x={t.x + 4} y={H - 8} className="tick">{t.season}</text>}
        </g>
      ))}
      <text x={4} y={pad} className="tick">{Math.round(max)}</text>
      <text x={4} y={H - pad} className="tick">{Math.round(min)}</text>
      <path d={pb} className="ln b" pathLength={1} />
      <path d={pa} className="ln a" pathLength={1} />
    </svg>
  );
}

function Ripple({ r }: { r: WhatIfResult }) {
  const pct = r.ripple.total ? Math.round((r.ripple.changed / r.ripple.total) * 100) : 0;
  return (
    <div className="panel wi-ripple">
      <div className="label">The ripple</div>
      <div className="wi-ripple-big">
        <span className="num">{pct}%</span>
        <span className="dim">of games finished differently</span>
      </div>
      <div className="mute">{r.ripple.changed.toLocaleString()} of {r.ripple.total.toLocaleString()} games league-wide changed score; {r.ripple.flipped.toLocaleString()} changed winner.</div>
      <div className="label" style={{ marginTop: 16 }}>Super Bowl winners</div>
      <ul className="wi-champs">
        {r.champions.map((c) => (
          <li key={c.season}>
            <span className="num yr">{c.season}</span>
            <TeamChip id={c.a} teams={r.teams} mine={c.a === r.teamId} />
            <span className={c.a === c.b ? "mute" : "wi-diff"}>{c.a === c.b ? "same" : "vs"}</span>
            <TeamChip id={c.b} teams={r.teams} mine={c.b === r.teamId} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function TeamChip({ id, teams, mine }: { id: string | null; teams: Teams; mine?: boolean }) {
  const t = id ? teams[id] : undefined;
  if (!t) return <span className="mute">—</span>;
  return (
    <span className={`wi-team${mine ? " mine" : ""}`} style={{ "--c1": t.colors[0], "--c2": t.colors[1] } as CSSProperties} title={`${t.city} ${t.nickname}`}>
      <i />{t.abbrev}
    </span>
  );
}

function Pivot({ p, teams, lanes }: { p: PivotView; teams: Teams; lanes: WhatIfResult["lanes"] }) {
  const role = { GAVE: "You traded him away", GOT: "You traded for him", PICK: "Draft pick", DRAFTED: "Your pick", OTHER: "The other pick" }[p.role];
  return (
    <div className="wi-pivot">
      <div className="wi-pivot-who">
        {p.role === "PICK" ? <div className="wi-face pick">PICK</div> : <Portrait face={p.face} className="wi-face" />}
        <div>
          <div className="mute small">{role}</div>
          <div className="nm">{p.a || p.b ? <a className="lnk" href={href(`/player/${(p.a ?? p.b)!.id}`)}>{p.label}</a> : p.label}</div>
        </div>
      </div>
      <div className="wi-pivot-split">
        <Outcome o={p.a} via={p.viaA} teams={teams} side="a" title={lanes[0].title} />
        <Outcome o={p.b} via={p.viaB} teams={teams} side="b" title={lanes[1].title} />
      </div>
    </div>
  );
}

function Outcome({ o, via, teams, side, title }: { o: PlayerOutcome | null; via?: string; teams: Teams; side: "a" | "b"; title: string }) {
  return (
    <div className={`wi-out ${side}`}>
      <div className="t">{title}</div>
      {via && <div className="via">{via}</div>}
      {o ? (
        <>
          <div className="wi-out-row">
            <TeamChip id={o.teamId} teams={teams} />
            {!o.teamId && <span className="mute">{o.retired ? "Retired" : "Free agent"}</span>}
            <span className="wi-ovr num">{o.ovrThen ? <>{o.ovrThen} <span className="mute">›</span> </> : null}{o.ovrNow}<span className="mute small"> OVR</span></span>
          </div>
          <div className="small">{o.line}</div>
          {o.honors > 0 && <div className="small gold-text">{o.honors} honor{o.honors === 1 ? "" : "s"} (Pro Bowl, All-Pro, awards)</div>}
        </>
      ) : !via ? (
        <div className="mute small">Not in this timeline</div>
      ) : null}
    </div>
  );
}
