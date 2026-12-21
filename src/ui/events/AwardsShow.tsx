// Awards Night (Ian, 2026-12-03: the yearly awards get the same skippable presentation; specs/11-ui.md
// section 3f). The finalists for each award come up one by one, then "and the winner is…" and the
// winner steps forward under confetti. Comeback first, MVP last, then the first-team All-Pros.
import type { CSSProperties } from "react";
import type { AwardsNominee, AwardsShow as AwData, ShowTeam } from "../../worker/views/events";
import { Monogram } from "../components/Monogram";
import { Portrait } from "../components/Cards";
import type { Segment } from "./Broadcast";
import { lift } from "./SuperBowlShow";

/** When the winner is revealed in each award's segment (seconds), and how long the segment runs. */
const REVEAL_AT = 6.2;
const AWARD_SECONDS = 12;
const AP_GROUP: Record<string, string> = { QB: "QB", HB: "HB", FB: "FB", WR: "WR", TE: "TE", OT: "Tackle", G: "Guard", C: "Center", EDGE: "Edge", DT: "DT", LB: "LB", CB: "CB", S: "Safety", K: "K", P: "P" };

function Nominee({ n, team, state, i }: { n: AwardsNominee; team: ShowTeam | undefined; state: "in" | "win" | "out"; i: number }) {
  const style = { ["--tc" as string]: team?.colors[0] ?? "#555", animationDelay: `${0.9 + i * 0.9}s` } as CSSProperties;
  return (
    <div className={`ev-nom ${state}`} style={style}>
      <div className="ev-face">{n.face ? <Portrait face={n.face} /> : team ? <Monogram abbrev={team.abbrev} teamId={team.id} size={110} /> : null}</div>
      <b>{n.name}</b>
      <span className="meta">{n.pos} · {team ? `${team.city} ${team.name}` : ""}</span>
      <span className="line">{n.line}</span>
    </div>
  );
}

export function awardsSegments(D: AwData): Segment[] {
  const gold: [string, string] = ["#f1d39a", "#fff0cc"];
  const T = (id: string) => D.teams[id];
  const champ = D.champion ? T(D.champion) : undefined;
  const seg: Segment[] = [
    {
      id: "open", name: "Open", dur: 6.5, tint: gold,
      enter: (k) => { k.audio.boom(); k.audio.roar(); k.stage.flare(1); },
      render: () => (
        <div className="ev-open">
          <div className="eyebrow">The {D.season} season</div>
          <h1>Awards <span className="rn">Night</span></h1>
          <div className="wkline">The league's best, one envelope at a time</div>
          {champ && <div className="ev-champ"><Monogram abbrev={champ.abbrev} teamId={champ.id} size={56} inline />Champions: {champ.city} {champ.name}</div>}
        </div>
      ),
    },
  ];
  for (const a of D.awards) {
    const win = a.nominees[a.winner]!;
    const wt = T(win.team);
    seg.push({
      id: a.key, name: a.key === "COY" ? "Coach" : a.key === "COMEBACK" ? "Comeback" : a.key, dur: AWARD_SECONDS, tint: gold,
      cues: [
        ...a.nominees.map((_, i) => ({ at: 0.9 + i * 0.9, run: (k: { audio: { whoosh(): void } }) => k.audio.whoosh() })),
        { at: REVEAL_AT - 1.6, run: (k) => k.audio.ding(false) },
        { at: REVEAL_AT, run: (k) => { k.audio.boom(); k.audio.roar(); k.stage.confetti(wt ? [lift(wt.colors[0]), "#f1d39a", "#fff0cc", lift(wt.colors[1])] : undefined); } },
      ],
      render: (t) => {
        const revealed = t >= REVEAL_AT;
        return (
          <div className={`ev-award${revealed ? " revealed" : ""}`}>
            <div className="seg-title"><h2>{a.title}</h2><span className="rule" /><span className="kick">{revealed ? "The winner" : "The finalists"}</span></div>
            <div className="ev-noms" data-n={a.nominees.length}>
              {a.nominees.map((n, i) => <Nominee key={n.id} n={n} team={T(n.team)} i={i} state={!revealed ? "in" : i === a.winner ? "win" : "out"} />)}
            </div>
            {t >= REVEAL_AT - 1.6 && !revealed && <div className="ev-envelope">And the winner is…</div>}
            {revealed && (
              <div className="ev-winner" style={{ ["--tc" as string]: wt?.colors[0] ?? "#f1d39a" } as CSSProperties}>
                <b>{win.name}</b>
                <span>{wt ? `${wt.city} ${wt.name}` : ""}{a.mine ? " · your team" : ""}</span>
              </div>
            )}
          </div>
        );
      },
    });
  }
  if (D.allPro.length) {
    seg.push({
      id: "allpro", name: "All-Pro", dur: Math.min(16, 4 + D.allPro.length * 0.4), tint: gold,
      cues: [{ at: 0.5, run: (k) => k.audio.roar() }],
      render: () => (
        <>
          <div className="seg-title"><h2>First-team All-Pro</h2><span className="rule" /><span className="kick">{D.season}</span></div>
          <div className="ev-allpro">
            {D.allPro.map((p, i) => {
              const tm = T(p.team);
              return (
                <div key={`${p.group}-${p.id}`} className={`ap${p.team === D.user ? " mine" : ""}`} style={{ ["--tc" as string]: tm?.colors[0] ?? "#555", animationDelay: `${0.3 + i * 0.28}s` } as CSSProperties}>
                  <div className="ev-face">{p.face && <Portrait face={p.face} />}</div>
                  <span className="g">{AP_GROUP[p.group] ?? p.group}</span>
                  <b>{p.name}</b>
                  <span className="tm">{tm?.abbrev}</span>
                </div>
              );
            })}
          </div>
        </>
      ),
    });
  }
  if (D.ring.length) {
    // Ring of Honor (spec 09 section 9c): each team's newest legend, with his number raised to the rafters.
    seg.push({
      id: "ring", name: "Ring of Honor", dur: Math.min(18, 6 + D.ring.length * 1.6), tint: gold,
      cues: [{ at: 0.6, run: (k) => k.audio.roar() }, ...D.ring.map((_, i) => ({ at: 1 + i * 1.2, run: (k: { audio: { whoosh(): void } }) => k.audio.whoosh() }))],
      render: () => (
        <>
          <div className="seg-title"><h2>Ring of Honor</h2><span className="rule" /><span className="kick">Class of {D.season}</span></div>
          <div className="ev-ring">
            {D.ring.map((r, i) => {
              const tm = T(r.team);
              return (
                <div key={`${r.team}-${r.id}`} className={`rg${r.team === D.user ? " mine" : ""}`} style={{ ["--tc" as string]: tm?.colors[0] ?? "#555", ["--tc2" as string]: tm?.colors[1] ?? "#ddd", animationDelay: `${0.6 + i * 1.2}s` } as CSSProperties}>
                  <div className="ev-face">{r.face && <Portrait face={r.face} />}</div>
                  <div className="who"><b>{r.name}</b><span>{r.pos} · {tm ? `${tm.city} ${tm.name}` : ""} · {r.years}</span></div>
                  {r.number !== null ? <div className="banner"><small>Retired</small>{r.number}</div> : <div className="banner plain"><small>Ring of</small>Honor</div>}
                </div>
              );
            })}
          </div>
        </>
      ),
    });
  }
  seg.push({
    id: "close", name: "Sign-off", dur: 8, tint: gold, last: true,
    enter: (k) => k.stage.flare(0.6),
    render: () => (
      <div className="ev-sign">
        <div className="eyebrow">That's Awards Night</div>
        <div className="line">{D.season} honors</div>
        {D.yourHonors.length ? <ul className="ev-yours">{D.yourHonors.map((h) => <li key={h}>{h}</li>)}</ul> : <p className="dim">No major awards for your team this year. Next season starts now.</p>}
        <div className="row"><button className="btn gold" type="button" data-close>Done</button><button className="btn ghost" type="button" data-replay>Watch again</button></div>
      </div>
    ),
  });
  return seg;
}
