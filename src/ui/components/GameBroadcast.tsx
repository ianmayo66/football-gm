// The game broadcast (specs/11-ui.md section 3e; Ian, 2026-12-03, idea 1). "Kick off" plays only your
// game, so instead of the league light show it plays out as a short TV broadcast: a scorebug, the drive
// chart, a banner for every score, takeaway and big play, then your Final. Skip jumps to the Final.
// The game was already played and saved; this only replays its biggest moments.
import { useEffect, useMemo, useRef, useState } from "react";
import { BROADCAST } from "../../config/config";
import { pickMoments, type BroadcastMoment } from "../../worker/views/broadcast";
import type { BoxView, WatchView } from "../../worker/views/game";
import { getView } from "../client";
import { closeSimScreen, showFullSummary, type SimScreenState } from "../simScreen";
import { sfx } from "../audio";
import { DriveChart } from "./DriveChart";
import { A, hrefOf } from "./Link";
import { Monogram, idOf } from "./Monogram";

type Side = "home" | "away";

export function GameBroadcast({ s }: { s: SimScreenState }) {
  const week = [...s.weeks].reverse().find((w) => w.user);
  const id = !s.running ? week?.user?.id : undefined;
  const slate = s.slate.find((g) => g.user);
  const [data, setData] = useState<{ v: WatchView; box: BoxView } | null>(null);
  const [k, setK] = useState(-1); // -1: kickoff card; moments.length: Final
  const started = useRef(Date.now());
  useEffect(() => {
    if (!id) return;
    let live = true;
    Promise.all([getView("watch", { id }), getView("box", { id })]).then(([v, box]) => live && setData({ v, box }), () => live && showFullSummary());
    return () => void (live = false);
  }, [id]);
  const moments = useMemo(() => (data ? pickMoments(data.v.plays) : []), [data]);
  const done = !!data && k >= moments.length;
  // The clock: the kickoff card holds for its time (counted from the press), then each moment for its own.
  useEffect(() => {
    if (!data || done) return;
    const wait = k < 0 ? Math.max(300, BROADCAST.introSeconds * 1000 - (Date.now() - started.current)) : moments[k]!.seconds * 1000 + (k === moments.length - 1 ? BROADCAST.finalHoldSeconds * 1000 : 0);
    const t = setTimeout(() => setK((n) => n + 1), wait);
    return () => clearTimeout(t);
  }, [data, k, done, moments]);
  // The breakdown speaks for your team when you played.
  const focus = data?.box.breakdown ? idOf(data.box.breakdown.focus) : undefined;
  const userSide: Side | null = !data || !focus ? null : focus === idOf(data.v.home.link) ? "home" : focus === idOf(data.v.away.link) ? "away" : null;
  // Sounds: a big play of yours gets the crowd, the Final gets the win or loss.
  const m: BroadcastMoment | undefined = data && k >= 0 && k < moments.length ? moments[k] : undefined;
  useEffect(() => {
    if (m && userSide && m.side === userSide && m.tag !== "END OF QUARTER") sfx("bigPlay");
  }, [m, userSide]);
  useEffect(() => {
    if (done && week?.user) sfx(week.user.result === "W" ? "win" : week.user.result === "L" ? "loss" : "weekDone");
  }, [done, week?.user]);
  const skip = () => setK(moments.length);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (done) closeSimScreen();
      else if (data) skip();
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  });

  const play = data ? (done ? data.v.plays[data.v.plays.length - 1] : m ? data.v.plays[m.i] : undefined) : undefined;
  const score = done && data ? data.v.final : play ? { home: play.home, away: play.away } : { home: 0, away: 0 };
  const team = (side: Side) =>
    data ? { abbrev: data.v[side].abbrev, name: data.v[side].name, color: data.v[side].colors[0], colors: data.v[side].colors, id: idOf(data.v[side].link) }
    : slate ? { abbrev: slate[side].abbrev, name: slate[side].name, color: slate[side].color, colors: [slate[side].color, "#ffffff"] as [string, string], id: undefined }
    : null;
  const away = team("away");
  const home = team("home");
  const q = (n: number) => (n > 4 ? "OT" : `${["", "1st", "2nd", "3rd", "4th"][n]}`);
  const clockText = done ? "FINAL" : play ? `${q(play.q)} · ${play.clock}` : "KICKOFF";
  const tagColor = m ? team(m.side)?.color : undefined;

  return (
    <div className="bcast" role="dialog" aria-modal="true" aria-label={done ? "Final" : "Your game"}>
      <div className="bcast-glow" aria-hidden="true" />
      {!done && (
        <div className="bcast-live">
          <div className="bcast-top">
            <span className="bcast-on">● Live</span>
            <span className="bcast-label">{s.label}</span>
            {data && (
              <button className="btn small" onClick={skip}>
                Skip to Final <span aria-hidden="true">▸▸</span>
              </button>
            )}
          </div>
          {away && home && (
            <div className="bug" aria-live="polite">
              <div className="t" style={{ background: away.color }}>
                <Monogram abbrev={away.abbrev} teamId={away.id} colors={away.colors} size={34} />
                <b>{away.abbrev}</b>
                {play?.off === "away" && <i aria-label="has the ball">●</i>}
              </div>
              <div className="sc">{score.away}</div>
              <div className="t" style={{ background: home.color }}>
                <Monogram abbrev={home.abbrev} teamId={home.id} colors={home.colors} size={34} />
                <b>{home.abbrev}</b>
                {play?.off === "home" && <i aria-label="has the ball">●</i>}
              </div>
              <div className="sc">{score.home}</div>
              <div className="clk">{clockText}</div>
              {play?.tag && m && m.tag !== "END OF QUARTER" && <div className="dn">{play.tag}</div>}
            </div>
          )}
          <div className="bcast-field">
            {data?.v.chart && m ? <DriveChart v={data.v} n={m.i + 1} playMs={500} /> : (
              <div className="bcast-kick">
                <div className="eyebrow">{slate ? `${s.label} · your game` : "Your game"}</div>
                <div className="vs">
                  <span>{away?.name}</span>
                  <em>at</em>
                  <span>{home?.name}</span>
                </div>
                <div className="sub">{data ? "Kickoff" : "Kicking off…"}</div>
              </div>
            )}
          </div>
          {m && (
            <div className={`lower${m.tag === "TOUCHDOWN" ? " td" : ""}`} key={k}>
              <span className="tag" style={{ background: m.tag === "END OF QUARTER" ? "#2a3140" : tagColor }}>{m.tag === "BIG PLAY" ? `${team(m.side)?.abbrev} big play` : m.tag}</span>
              <span className="txt">{m.text}</span>
            </div>
          )}
          {data && (
            <div className="bcast-track" aria-hidden="true">
              <div style={{ width: `${Math.round(((k + 1) / (moments.length + 1)) * 100)}%` }} />
            </div>
          )}
        </div>
      )}
      {done && data && <Final data={data} s={s} />}
    </div>
  );
}

function Final({ data, s }: { data: { v: WatchView; box: BoxView }; s: SimScreenState }) {
  const { v, box } = data;
  const week = [...s.weeks].reverse().find((w) => w.user);
  const u = week?.user;
  const others = (week?.scores ?? []).filter((x) => !x.user).slice(0, 6);
  const stars = box.breakdown?.stars.slice(0, 3) ?? [];
  const rows: { side: Side; t: BoxView["home"] }[] = [{ side: "away", t: box.away }, { side: "home", t: box.home }];
  const periods = box.periods;
  return (
    <div className="bcast-final">
      <div className="wrap">
        <div className="wc">
          <span className="wk">{`${week?.label ?? s.label} · Final`}</span>
          <span className={`cp ${u?.result === "W" ? "win" : u?.result === "L" ? "loss" : ""}`}>{u ? `${u.result === "W" ? "Win" : u.result === "L" ? "Loss" : "Tie"} ${Math.max(v.final.home, v.final.away)}-${Math.min(v.final.home, v.final.away)}` : "Final"}</span>
        </div>
        <div className="sum">
          {u && <div className="res">{u.line}</div>}
          <div className="lines" role="table" aria-label="Score by quarter" style={{ "--cols": periods.length } as React.CSSProperties}>
            <div role="row" className="hd">
              <span role="columnheader">Team</span>
              {periods.map((p) => <span role="columnheader" key={p}>{p}</span>)}
              <span role="columnheader">T</span>
            </div>
            {rows.map(({ side, t }) => (
              <div role="row" key={side} className={v.final[side] > v.final[side === "home" ? "away" : "home"] ? "won" : ""}>
                <span role="cell" className="tm">
                  <i style={{ background: t.colors[0] }} />
                  <A link={t.link} />
                </span>
                {t.byQuarter.map((n, i) => <span role="cell" key={i}>{n}</span>)}
                <span role="cell" className="tot">{t.score}</span>
              </div>
            ))}
          </div>
          {stars.length > 0 && (
            <div className="stars">
              <div className="blabel">Stars of the game</div>
              {stars.map((x, i) => (
                <div key={x.key} className="star">
                  <span className="st" aria-label={`${3 - i} star`}>{"★".repeat(3 - i)}</span>
                  <A link={x.link} /> <span className="ln">{x.line}</span>
                </div>
              ))}
            </div>
          )}
          {others.length > 0 && (
            <div className="others">
              <div className="blabel">Around the league</div>
              <div className="og">
                {others.map((x) => (
                  <A key={x.id} link={x.box}>
                    <span>{`${x.away.abbrev} ${x.away.score}, ${x.home.abbrev} ${x.home.score}`}</span>
                  </A>
                ))}
              </div>
            </div>
          )}
          <div className="acts">
            <a className="btn" href={hrefOf(box.watch)} onClick={closeSimScreen}>
              Watch full game
            </a>
            <a className="btn" href={hrefOf(v.box)} onClick={closeSimScreen}>
              Box score
            </a>
            <button className="btn" onClick={showFullSummary}>
              All scores
            </button>
            <button className="btn gold" autoFocus onClick={closeSimScreen}>
              Continue
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
