// The playoff bracket (playtest 4, Ian: "make the playoff bracket super cool, use the breakdown
// exploded view"). AFC on the left, NFC on the right, the Super Bowl in the middle. The matchups burst
// out from the center when the bracket opens, lines join each winner to his next game, and clicking a
// played game explodes its breakdown (grades, why it was won, stars) out of the card.
import { TrophyIcon } from "./Icons";
import { useEffect, useState, type CSSProperties } from "react";
import type { BracketGame, BracketSide, BracketStage } from "../../worker/views/season";
import { Grade } from "./Breakdown";
import { A } from "./Link";

const COL_W = 156;
const GAP = 16;
const HEAD = 40;
const STAGE_H = 600;
const CARD_H = 74;

type Col = { key: string; title: string; items: ({ game: BracketGame } | { bye: BracketSide } | { empty: string })[] };

function columns(stage: BracketStage): Col[] {
  const conf = (i: number) => {
    const c = stage.conferences[i]!;
    return c.rounds.map((r, ri) => {
      const items: Col["items"] = r.games.map((game) => ({ game }));
      if (ri === 0 && c.bye) items.unshift({ bye: c.bye });
      const want = r.slots + (ri === 0 && c.bye ? 1 : 0);
      while (items.length < want) items.push({ empty: `${c.key} ${r.title}` });
      return { key: `${c.key}-${r.key}`, title: `${c.key} ${r.title}`, items };
    });
  };
  const afc = conf(0);
  const nfc = conf(1);
  const sb: Col = { key: "SB", title: "Super Bowl", items: [stage.superBowl ? { game: stage.superBowl } : { empty: "Super Bowl" }] };
  return [...afc, sb, ...nfc.reverse()];
}

function teamsOf(item: Col["items"][number]): string[] {
  if ("game" in item) return [item.game.home.id, item.game.away.id];
  if ("bye" in item) return [item.bye.id];
  return [];
}

function winnerOf(item: Col["items"][number]): BracketSide | null {
  if ("bye" in item) return item.bye;
  if ("game" in item && item.game.winner) return item.game[item.game.winner];
  return null;
}

export function PlayoffBracket({ stage }: { stage: BracketStage }) {
  const cols = columns(stage);
  const [open, setOpen] = useState<BracketGame | null>(null);
  const width = cols.length * COL_W + (cols.length - 1) * GAP;
  const mid = (cols.length - 1) / 2;
  const yOf = (n: number, i: number) => HEAD + ((i + 0.5) / n) * STAGE_H;

  // Lines: each game (and each bye) to the next-round slot its winner plays in, or to where it feeds.
  const lines: { key: string; d: string; color: string; done: boolean }[] = [];
  cols.forEach((col, ci) => {
    if (ci === mid) return;
    const ni = ci < mid ? ci + 1 : ci - 1;
    const next = cols[ni]!;
    col.items.forEach((item, ii) => {
      const win = winnerOf(item);
      const nj = win ? next.items.findIndex((x) => teamsOf(x).includes(win.id)) : -1;
      const target = nj >= 0 ? nj : Math.min(next.items.length - 1, Math.floor((ii * next.items.length) / col.items.length));
      const left = ci < mid;
      const x1 = ci * (COL_W + GAP) + (left ? COL_W : 0);
      const x2 = ni * (COL_W + GAP) + (left ? 0 : COL_W);
      const y1 = yOf(col.items.length, ii);
      const y2 = yOf(next.items.length, target);
      const mx = (x1 + x2) / 2;
      lines.push({ key: `${ci}-${ii}`, d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`, color: nj >= 0 && win ? win.colors[0] : "var(--text-mute)", done: nj >= 0 });
    });
  });

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);

  return (
    <div className="bracket-wrap">
      <div className="bracket-stage" style={{ width, height: STAGE_H + HEAD + 24 }}>
        <svg className="bracket-lines" width={width} height={STAGE_H + HEAD} aria-hidden>
          {lines.map((l) => (
            <path key={l.key} d={l.d} fill="none" stroke={l.color} strokeWidth={l.done ? 2.5 : 1.5} strokeDasharray={l.done ? undefined : "4 5"} opacity={l.done ? 0.9 : 0.6} />
          ))}
        </svg>
        <div className="bracket-mark" style={{ left: 0, width: mid * (COL_W + GAP) - GAP }} aria-hidden>AFC</div>
        <div className="bracket-mark" style={{ right: 0, width: mid * (COL_W + GAP) - GAP }} aria-hidden>NFC</div>
        {cols.map((col, ci) => (
          <div key={col.key} className={`bracket-col${ci === mid ? " sb" : ""}`} style={{ left: ci * (COL_W + GAP), width: COL_W }}>
            <div className="bracket-col-title">{col.title}</div>
            <div className="bracket-col-body" style={{ height: STAGE_H }}>
              {col.items.map((item, ii) => {
                const y = ((ii + 0.5) / col.items.length) * STAGE_H;
                const vars = {
                  "--dx": `${(mid - ci) * (COL_W + GAP)}px`,
                  "--dy": `${STAGE_H / 2 - y}px`,
                  "--delay": `${Math.abs(mid - ci) * 90 + ii * 35}ms`,
                } as CSSProperties;
                return (
                  <div key={ii} className="bracket-slot" style={{ top: y }}>
                    <div className="bracket-burst" style={vars}>
                      {"game" in item ? (
                        <GameCard g={item.game} big={ci === mid} onOpen={() => setOpen(item.game)} />
                      ) : "bye" in item ? (
                        <ByeCard s={item.bye} />
                      ) : (
                        <div className={`bracket-card empty${ci === mid ? " big" : ""}`}>{ci === mid ? <><TrophyIcon size={14} /> Super Bowl</> : "TBD"}</div>
                      )}
                    </div>
                  </div>
                );
              })}
              {ci === mid && stage.champion && (
                <div className="bracket-champ" style={{ "--c1": stage.champion.colors[0], "--c2": stage.champion.colors[1] } as CSSProperties}>
                  <div className="trophy" aria-hidden><TrophyIcon size={34} /></div>
                  <div className="eyebrow">Champions</div>
                  <A link={stage.champion.link} />
                </div>
              )}
            </div>
          </div>
        ))}
        {open && <Exploded g={open} onClose={() => setOpen(null)} />}
      </div>
    </div>
  );
}

function SideRow({ s, win, lose }: { s: BracketSide; win: boolean; lose: boolean }) {
  return (
    <div className={`bracket-side${win ? " win" : ""}${lose ? " lose" : ""}`} style={{ "--c1": s.colors[0] } as CSSProperties}>
      <span className="chip" />
      <span className="seed">{s.seed ?? ""}</span>
      <span className="name">
        <A link={s.link}>{s.abbrev}</A>
        {s.user && <span className="you">YOU</span>}
      </span>
      <span className="score">{s.score ?? <span className="rec">{s.record}</span>}</span>
    </div>
  );
}

function GameCard({ g, big, onOpen }: { g: BracketGame; big: boolean; onOpen: () => void }) {
  const played = !!g.winner;
  const user = g.home.user || g.away.user;
  // Higher seed (lower number) on top.
  const sides = (["home", "away"] as const).slice().sort((a, b) => (g[a].seed ?? 99) - (g[b].seed ?? 99));
  const body = (
    <>
      {sides.map((k) => (
        <SideRow key={k} s={g[k]} win={g.winner === k} lose={!!g.winner && g.winner !== k} />
      ))}
      <div className="bracket-foot">{played ? (g.breakdown ? "Open breakdown ▸" : "Box score") : <A link={g.link} gold />}</div>
    </>
  );
  const cls = `bracket-card${big ? " big" : ""}${user ? " mine" : ""}${played ? " played" : ""}`;
  if (!played) return <div className={cls} style={{ minHeight: CARD_H }}>{body}</div>;
  return (
    <button type="button" className={cls} style={{ minHeight: CARD_H }} onClick={onOpen} aria-label={`Open the ${g.away.abbrev} at ${g.home.abbrev} breakdown`}>
      {body}
    </button>
  );
}

function ByeCard({ s }: { s: BracketSide }) {
  return (
    <div className={`bracket-card bye${s.user ? " mine" : ""}`} style={{ minHeight: CARD_H * 0.6 }}>
      <SideRow s={s} win={false} lose={false} />
      <div className="bracket-foot">First-round bye</div>
    </div>
  );
}

/** A played game blown apart: the score in the middle, the breakdown's pieces flying out around it. */
function Exploded({ g, onClose }: { g: BracketGame; onClose: () => void }) {
  const b = g.breakdown;
  const w = g.winner ? g[g.winner] : null;
  const l = g.winner ? g[g.winner === "home" ? "away" : "home"] : null;
  const piece = (i: number, n: number, r = 1): CSSProperties => {
    const ang = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
    return { "--fx": `${Math.cos(ang) * -160 * r}px`, "--fy": `${Math.sin(ang) * -120 * r}px`, "--delay": `${120 + i * 45}ms` } as CSSProperties;
  };
  return (
    <div className="bracket-explode" role="dialog" aria-label="Game breakdown" onClick={onClose}>
      <div className="bracket-explode-inner" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="bracket-close" onClick={onClose} aria-label="Close">×</button>
        {w && l && (
          <div className="bx-score" style={{ "--c1": w.colors[0], "--c2": l.colors[0] } as CSSProperties}>
            <div className="bx-team win"><A link={w.link} /><strong>{w.score}</strong></div>
            <div className="bx-vs">{g.kind === "SUPER_BOWL" ? "Super Bowl" : "Final"}</div>
            <div className="bx-team"><A link={l.link} /><strong>{l.score}</strong></div>
          </div>
        )}
        {b && (
          <>
            <h3 className="bx-title">{b.title}</h3>
            <div className="bx-key">Unit grades: <A link={b.focus} /> first, <A link={b.other} /> second</div>
            <div className="bx-units">
              {b.units.map((u, i) => (
                <div key={u.label} className="bx-unit bx-piece" style={piece(i, b.units.length)}>
                  <span>{u.label}</span>
                  <Grade grade={u.focus.grade} size={20} />
                  <Grade grade={u.other.grade} size={20} />
                </div>
              ))}
            </div>
            <ul className="bx-reasons">
              {b.reasons.map((r, i) => (
                <li key={r.key} className="bx-piece" style={piece(i, b.reasons.length, 1.4)}>
                  <span className={r.good ? "good" : "bad"}>{r.good ? "+" : "–"}</span> {r.text}
                </li>
              ))}
            </ul>
            {b.stars.length > 0 && (
              <div className="bx-stars">
                <div className="eyebrow">Stars of the game</div>
                {b.stars.map((s, i) => (
                  <div key={s.key} className="bx-piece" style={piece(i, b.stars.length, 1.8)}>
                    <A link={s.link} /> <span className="mute"><A link={s.team} /></span> <span className="dim">· {s.line}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        <div style={{ marginTop: 12 }}>
          <A link={g.link} gold />
        </div>
      </div>
    </div>
  );
}
