// Super Bowl week (Ian, 2026-12-03: "when you sim to super bowl week there should be a way of having some
// skipable presenting going over the two teams seasons to get you hype"; specs/11-ui.md section 3f).
// Open, each team's road (its whole season game by game, its moments, its playoff path), its stars,
// the tale of the tape, the matchups to watch and the line. Every number is from the sim.
import { useMemo, type CSSProperties } from "react";
import type { SbStar, SbTeam, SuperBowlShow as SbData } from "../../worker/views/events";
import { Monogram } from "../components/Monogram";
import { Portrait } from "../components/Cards";
import { countUp, type Segment } from "./Broadcast";

export function ord(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}

const tc = (t: SbTeam): CSSProperties => ({ ["--tc" as string]: t.colors[0], ["--tc2" as string]: t.colors[1], ["--tcl" as string]: lift(t.colors[0]) });

function Title({ kick, h }: { kick: string; h: string }) {
  return <div className="seg-title"><h2>{h}</h2><span className="rule" /><span className="kick">{kick}</span></div>;
}

function Star({ s, i, team }: { s: SbStar; i: number; team: SbTeam }) {
  return (
    <div className="ev-star" style={{ ...tc(team), animationDelay: `${0.4 + i * 0.5}s` }}>
      <div className="ev-face"><Portrait face={s.face} /></div>
      <div className="ev-star-t">
        <span className="pos">{s.pos} · {s.ovr} OVR</span>
        <b>{s.name}</b>
        <span className="line">{s.line}</span>
      </div>
    </div>
  );
}

function Road({ team, t, user }: { team: SbTeam; t: number; user: string | null }) {
  const shown = Math.floor(Math.max(0, t - 0.8) / 0.22);
  return (
    <div className="ev-road" style={tc(team)}>
      <div className="ev-road-head">
        <Monogram abbrev={team.abbrev} teamId={team.id} size={120} />
        <div>
          <span className="city">{team.city}{team.id === user ? " · your team" : ""}</span>
          <span className="nick">{team.name}</span>
          <span className="meta">{team.conf} champions · {ord(team.seed)} seed · {team.record} · {team.finish}</span>
          <span className="meta">Head coach {team.coach} · Team OVR {team.ovr}{team.titles ? ` · ${team.titles} title${team.titles === 1 ? "" : "s"}, last in ${team.lastTitle}` : " · chasing a first title"}</span>
        </div>
      </div>
      <div className="ev-games" aria-label="Every game this season">
        {team.games.map((g, i) => (
          <div key={i} className={`g ${g.result}${g.playoff ? " po" : ""}${i < shown ? " in" : ""}`} title={`${g.label}: ${g.result} ${g.us}-${g.them} ${g.home ? "vs" : "at"} ${g.opp}`}>
            <span className="wk">{g.playoff ? SHORT_ROUND[g.label] ?? g.label.slice(0, 4) : g.week}</span>
            <b>{g.result}</b>
            <span className="sc num">{g.us}-{g.them}</span>
            <span className="op">{g.home ? "" : "@"}{g.opp}</span>
          </div>
        ))}
      </div>
      <div className="ev-story a" style={{ animationDelay: "4.5s" }}>{team.story}</div>
      <div className="ev-moments">
        {team.moments.map((m, i) => (
          <div key={m.label} className="a" style={{ animationDelay: `${5.4 + i * 0.7}s` }}><b>{m.label}</b><span>{m.text}</span></div>
        ))}
      </div>
      <div className="ev-ranks a" style={{ animationDelay: "8s" }}>
        <span><b className="num">{countUp(team.pf, t, 8)}</b> points scored · {ord(team.offRank)} in the league</span>
        <span><b className="num">{countUp(team.pa, t, 8)}</b> allowed · {ord(team.defRank)}</span>
      </div>
    </div>
  );
}

const SHORT_ROUND: Record<string, string> = { "Wild Card": "WC", Divisional: "DIV", "Conference title": "CONF", "Super Bowl": "SB" };

export function superBowlSegments(D: SbData): Segment[] {
  const [A, B] = D.teams;
  const userIn = D.user === A.id ? A : D.user === B.id ? B : null;
  const gold: [string, string] = ["#f1d39a", "#cfe0ff"];
  const seg: Segment[] = [
    {
      id: "open", name: "Open", dur: 8, tint: gold,
      enter: (k) => { k.audio.boom(); k.audio.roar(); k.stage.flare(1); },
      cues: [{ at: 2.2, run: (k) => { k.audio.boom(); k.stage.flare(0.8); } }],
      render: () => (
        <div className="ev-open">
          <div className="eyebrow">Super Bowl week · {D.season} season</div>
          <h1>Super Bowl <span className="rn">{D.number}</span></h1>
          <div className="ev-vs">
            <div className="side l" style={tc(A)}><Monogram abbrev={A.abbrev} teamId={A.id} size={150} /><b>{A.city} {A.name}</b><span>{A.record} · AFC</span></div>
            <span className="v">vs</span>
            <div className="side r" style={tc(B)}><Monogram abbrev={B.abbrev} teamId={B.id} size={150} /><b>{B.city} {B.name}</b><span>{B.record} · NFC</span></div>
          </div>
          {userIn && <div className="ev-you">Your {userIn.name} are one win from a championship</div>}
        </div>
      ),
    },
  ];
  for (const team of [A, B]) {
    seg.push({
      id: `road-${team.id}`, name: `${team.name}: the road`, dur: 14, tint: [team.colors[0].length === 7 ? lift(team.colors[0]) : "#f1d39a", "#cfe0ff"],
      enter: (k) => k.audio.roar(),
      cues: team.games.map((g, i) => ({ at: 0.8 + i * 0.22, run: (k) => g.playoff && k.audio.ding(true) })),
      render: (t) => <><Title kick={`${team.conf} champions`} h={`The road: ${team.name}`} /><Road team={team} t={t} user={D.user} /></>,
    });
    seg.push({
      id: `stars-${team.id}`, name: `${team.name} stars`, dur: 9, tint: [lift(team.colors[0]), "#f1d39a"],
      cues: team.stars.map((_, i) => ({ at: 0.4 + i * 0.5, run: (k) => k.audio.whoosh() })),
      render: () => <><Title kick={`${team.city} ${team.name}`} h="Stars to watch" /><div className="ev-stars">{team.stars.map((s, i) => <Star key={s.id} s={s} i={i} team={team} />)}</div></>,
    });
  }
  seg.push(
    {
      id: "tape", name: "Tale of the tape", dur: 11, tint: gold,
      render: () => (
        <>
          <Title kick={`${A.abbrev} vs ${B.abbrev}`} h="Tale of the tape" />
          <div className="ev-tape">
            <div className="hd"><span style={tc(A)}><Monogram abbrev={A.abbrev} teamId={A.id} size={44} inline />{A.name}</span><span /><span style={tc(B)}>{B.name}<Monogram abbrev={B.abbrev} teamId={B.id} size={44} inline /></span></div>
            {D.tape.map((r, i) => (
              <div key={r.label} className="row a" style={{ animationDelay: `${0.5 + i * 0.45}s` }}>
                <b className={r.better === 0 ? "lead" : ""}>{r.a}</b><span>{r.label}</span><b className={r.better === 1 ? "lead" : ""}>{r.b}</b>
              </div>
            ))}
          </div>
        </>
      ),
    },
    {
      id: "watch", name: "Matchups to watch", dur: 12, tint: gold,
      render: () => (
        <>
          <Title kick="Where it's won" h="Matchups to watch" />
          <div className="ev-watch">
            {D.watch.map((w, i) => (
              <div key={w.title} className="m a" style={{ animationDelay: `${0.4 + i * 1.4}s` }}>
                <div className="mt">{w.title}</div>
                <div className="pair">
                  {w.a ? <Star s={w.a} i={0} team={A} /> : <span />}
                  <span className="v">vs</span>
                  {w.b ? <Star s={w.b} i={0} team={B} /> : <span />}
                </div>
              </div>
            ))}
          </div>
        </>
      ),
    },
    {
      id: "kickoff", name: "Kickoff", dur: 9, tint: gold, last: true,
      enter: (k) => { k.stage.confetti(); k.audio.boom(); k.audio.roar(); },
      render: () => (
        <div className="ev-sign">
          <div className="eyebrow">The line</div>
          <div className="line">{D.line.text}</div>
          {D.meeting && <p>{D.meeting}</p>}
          <p className="dim">{userIn ? `Sixty minutes from a title. Sim or watch the Super Bowl when you're ready.` : `Sixty minutes left in the ${D.season} season.`}</p>
          <div className="row"><button className="btn gold" type="button" data-close>Let's play</button></div>
        </div>
      ),
    },
  );
  return seg;
}

/** A team color bright enough to light the stage. */
function lift(hex: string): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const max = Math.max(...ch, 1);
  const k = Math.max(1, 200 / max);
  return `#${ch.map((c) => Math.min(255, Math.round(c * k + 30)).toString(16).padStart(2, "0")).join("")}`;
}
export { lift };

export function useSuperBowlSegments(D: SbData | null): Segment[] | null {
  return useMemo(() => (D ? superBowlSegments(D) : null), [D]);
}
