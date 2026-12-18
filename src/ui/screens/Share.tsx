// Share links (Ian 2026-12-17, "Your league in a link"; QUESTIONS "Share links"). Three addresses work with
// or without a league open: /replay/<code> plays a game exactly as it happened, /duel/<code> is a
// head-to-head game (a challenge, or a game under way), and /move/<id>/<calls> is the short link for the
// next move in a game this browser already has. No server: the link is the game.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { LeagueMeta } from "../../storage/schema";
import type { LeagueView } from "../../worker/api";
import type { ChallengeView, ShareInfo, ShareTeamCard, ShareView } from "../../worker/share";
import type { LiveView } from "../../worker/views/live";
import { client } from "../client";
import { toast } from "../actions";
import { Loading } from "../components/Controls";
import { LinksOff } from "../components/Link";
import { Monogram } from "../components/Monogram";
import type { Route } from "../router";
import { LiveGame, type LiveSource } from "./LiveGame";
import { duelRoute, localDuel, moveRoute, replayRoute, saveDuel, sendAndSay, shareUrl, type LocalDuel } from "../share/links";

const NAME_KEY = "fgm-coach-name";
const savedName = () => {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
};
const keepName = (n: string) => {
  try {
    localStorage.setItem(NAME_KEY, n);
  } catch {
    // blocked storage: ask again next time
  }
};

const started = (v: ShareView | ChallengeView): v is ShareView => "plays" in v;

/** Every share address, with its own slim header (a friend opening a link may have no league at all). */
export function ShareApp({ route, open, onOpen }: { route: Route; open: LeagueView | null; onOpen: (v: LeagueView) => void }) {
  const [p0, p1, p2, p3] = route.parts;
  let body: ReactNode;
  if (p0 === "replay" && p1) body = <Replay key={p1} code={p1} />;
  else if (p0 === "duel" && p1) body = <Duel key={p1} code={p1} moves={null} open={open} onOpen={onOpen} />;
  else if (p0 === "move" && p1 && p2) {
    const local = localDuel(p1);
    body = local
      ? <Duel key={`${p1}/${p2}`} code={local.code} moves={p2 === "-" ? "" : p2} open={open} onOpen={onOpen} />
      : <Problem text="This move is from a head-to-head game this browser hasn't seen yet. Ask your friend for the full game link (the long one) and open that first." />;
  } else body = <Problem text="That link is incomplete. Ask for it again, and copy the whole thing." />;
  void p3;
  return (
    <div className="share-app">
      <header className="share-top">
        <a href="#/" className="share-brand">Football GM</a>
        <a className="btn small" href="#/">{open ? "Back to your league" : "Your leagues"}</a>
      </header>
      <LinksOff.Provider value={true}>{body}</LinksOff.Provider>
    </div>
  );
}

function Problem({ text }: { text: string }) {
  return (
    <main className="page">
      <h1 className="page-title">Can't open this link</h1>
      <p className="dim" style={{ maxWidth: 560 }}>{text}</p>
      <a className="btn gold" href="#/">Go to your leagues</a>
    </main>
  );
}

// --- Replays -------------------------------------------------------------------------------------------

function Replay({ code }: { code: string }) {
  const src = useMemo<LiveSource>(() => ({
    mode: "replay",
    open: () => client.call("shareOpen", code, {}) as Promise<ShareView>,
    call: () => client.call("shareGet") as Promise<ShareView>,
    skip: () => client.call("shareGet") as Promise<ShareView>,
    stats: (n) => client.call("shareStats", n),
    panel: (v, s) => (s.final ? <ReplayFinal v={v as ShareView} code={code} /> : null),
  }), [code]);
  return <LiveGame id={`replay-${code.slice(0, 16)}`} coach={false} src={src} />;
}

function ReplayFinal({ v, code }: { v: ShareView; code: string }) {
  const url = shareUrl(replayRoute(code));
  return (
    <section className="panel share-final">
      <div>
        <div className="eyebrow">Final · {v.label}</div>
        <h2 style={{ margin: "2px 0 0" }}>{v.away.abbrev} {v.final!.away} · {v.home.abbrev} {v.final!.home}</h2>
        <div className="dim" style={{ marginTop: 6 }}>Every play replayed from the link: same seed, same calls, same game.</div>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="btn gold" onClick={() => void sendAndSay(url, `${v.away.abbrev} at ${v.home.abbrev}`, `Watch ${v.away.abbrev} ${v.final!.away}, ${v.home.abbrev} ${v.final!.home}, play by play`)}>Share this replay</button>
        <button className="btn" onClick={() => location.reload()}>Watch again</button>
      </div>
    </section>
  );
}

/** The button that shares a played game's replay (box score, live game final). */
export function ShareReplayButton({ code, title }: { code: string; title: string }) {
  return (
    <button className="btn outline-gold" onClick={() => void sendAndSay(shareUrl(replayRoute(code)), title, `Watch ${title} play by play`, "Replay link copied. Anyone can watch it, no league needed.")}>
      Share replay
    </button>
  );
}

// --- Head to head --------------------------------------------------------------------------------------

function statusOf(i: ShareInfo): LocalDuel["status"] {
  if (i.kind === "challenge") return "waiting";
  if (i.done) return "final";
  if (!i.me) return "open";
  return i.turn === i.me ? "your-turn" : "their-turn";
}

function remember(i: ShareInfo, seen?: number, sentFull?: boolean): void {
  const old = localDuel(i.id);
  const t = i.teams;
  saveDuel({
    id: i.id, code: i.code, me: i.me ?? old?.me ?? null, seen: seen ?? old?.seen ?? 0,
    title: `${t[1]?.abbrev ?? "?"} at ${t[0]!.abbrev}`, status: statusOf(i), sentFull: sentFull ?? old?.sentFull ?? false,
  });
}

function Duel({ code, moves, open, onOpen }: { code: string; moves: string | null; open: LeagueView | null; onOpen: (v: LeagueView) => void }) {
  const [v, setV] = useState<ShareView | ChallengeView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [startAt, setStartAt] = useState(0);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        // Peek at the link for its game id, then open it with what this browser already has of that game.
        const first = await client.call("shareOpen", code, { moves });
        const local = localDuel(first.share.id);
        const view = local ? await client.call("shareOpen", code, { moves, alt: local.code, me: local.me }) : first;
        if (!live) return;
        setStartAt(local?.seen ?? 0);
        remember(view.share);
        setV(view);
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    })();
    return () => {
      live = false;
    };
  }, [code, moves, round]);

  if (error) return <Problem text={error} />;
  if (!v) return <Loading />;
  const take = (next: ShareView | ChallengeView) => {
    remember(next.share);
    setV(next);
  };
  if (!started(v)) return <Challenge v={v} open={open} onOpen={onOpen} onStart={(next) => (setStartAt(0), take(next))} />;
  if (!v.share.me) return <PickSide v={v} onPick={async (side) => take(await client.call("shareSide", side))} />;
  return <DuelGame key={`${v.share.id}-${round}`} v={v} startAt={startAt} onReload={() => setRound((r) => r + 1)} />;
}

function TeamCard({ t, big, label }: { t: ShareTeamCard; big?: boolean; label?: string }) {
  return (
    <div className={`share-team${big ? " big" : ""}`} style={{ borderColor: t.colors[0], background: `linear-gradient(135deg, ${t.colors[0]}33, transparent 70%)` }}>
      <Monogram abbrev={t.abbrev} teamId={t.teamId} colors={t.colors} size={big ? 72 : 44} />
      <div style={{ minWidth: 0 }}>
        {label && <div className="eyebrow">{label}</div>}
        <div className="share-team-name">{t.name}</div>
        <div className="dim" style={{ fontSize: 13 }}>{t.coach ? `Coach ${t.coach} · ` : ""}OVR {t.ovr} · OFF {t.offense} · DEF {t.defense}</div>
      </div>
    </div>
  );
}

function Challenge({ v, open, onOpen, onStart }: { v: ChallengeView; open: LeagueView | null; onOpen: (v: LeagueView) => void; onStart: (v: ShareView | ChallengeView) => void }) {
  const home = v.share.teams[0]!;
  const local = localDuel(v.share.id);
  const mine = local?.me === "home";
  const [name, setName] = useState(savedName);
  const [leagues, setLeagues] = useState<LeagueMeta[] | null>(null);
  const [stock, setStock] = useState<ShareTeamCard[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!mine) client.call("listLeagues").then(setLeagues, () => setLeagues([]));
  }, [mine]);

  if (mine) {
    const url = shareUrl(duelRoute(v.share.code));
    return (
      <main className="page share-page">
        <div className="eyebrow">Head to head · Waiting for an opponent</div>
        <h1 className="page-title">Your challenge is ready</h1>
        <TeamCard t={home} big label="Your team" />
        <p className="dim">Send this link to a friend. When they pick a team, they'll send a link back and the game starts.</p>
        <LinkBox url={url} />
        <button className="btn gold" onClick={() => void sendAndSay(url, "Football GM challenge", `${home.coach ?? "I"} challenge${home.coach ? "s" : ""} you: ${home.name}. Pick a team and play.`)}>Send challenge</button>
      </main>
    );
  }

  const run = async (work: () => Promise<ShareView | ChallengeView>) => {
    setBusy(true);
    try {
      keepName(name.trim());
      onStart(await work());
    } catch (e) {
      toast((e as Error).message, "bad");
    } finally {
      setBusy(false);
    }
  };
  const useLeague = (m: LeagueMeta) =>
    run(async () => {
      if (open?.meta.leagueId !== m.leagueId) {
        const r = await client.call("openLeague", m.leagueId, {});
        if (r.status !== "OPEN") throw new Error("That league is open in another tab. Close it there, or pick another team.");
        onOpen(r.view);
      }
      return client.call("shareAcceptLeague", name);
    });

  const playable = (leagues ?? []).filter((m) => m.userTeamId);
  return (
    <main className="page share-page">
      <div className="eyebrow">Head to head</div>
      <h1 className="page-title">{home.coach ? `${home.coach} challenges you` : "You've been challenged"}</h1>
      <TeamCard t={home} big label="Their team" />
      <section className="panel" style={{ marginTop: 16 }}>
        <h2 style={{ marginTop: 0 }}>Pick your team</h2>
        <label className="dim" style={{ display: "block", marginBottom: 12 }}>
          Your name <input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder="Coach" style={{ marginLeft: 8 }} />
        </label>
        {leagues === null ? <div className="dim">Looking for your leagues…</div> : playable.length > 0 && (
          <div className="share-choices">
            {playable.map((m) => (
              <button key={m.leagueId} className="btn outline-gold share-choice" disabled={busy} onClick={() => void useLeague(m)}>
                <strong>{m.teamName}</strong>
                <span>{m.name} · {m.season}{open?.meta.leagueId === m.leagueId ? " · open now" : ""}</span>
              </button>
            ))}
          </div>
        )}
        <div style={{ marginTop: 14 }}>
          {stock === null ? (
            <button className="btn" disabled={busy} onClick={() => void client.call("shareStockTeams").then(setStock)}>
              {playable.length ? "Or pick any team" : "Pick a team"}
            </button>
          ) : (
            <div className="share-stock">
              {stock.map((t) => (
                <button key={t.teamId} className="share-stock-team" disabled={busy} onClick={() => void run(() => client.call("shareAcceptStock", t.teamId, name))} style={{ borderLeftColor: t.colors[0] }}>
                  <Monogram abbrev={t.abbrev} teamId={t.teamId} colors={t.colors} size={30} />
                  <span>{t.name}</span>
                  <strong>{t.ovr}</strong>
                </button>
              ))}
            </div>
          )}
        </div>
        {busy && <div className="dim" style={{ marginTop: 10 }}>Setting up the game…</div>}
      </section>
    </main>
  );
}

function PickSide({ v, onPick }: { v: ShareView; onPick: (side: "home" | "away") => void }) {
  return (
    <main className="page share-page">
      <div className="eyebrow">Head to head</div>
      <h1 className="page-title">Which coach are you?</h1>
      <p className="dim">This browser hasn't seen this game before. Pick your side once and it remembers.</p>
      <div className="share-choices">
        {v.share.teams.map((t) => (
          <button key={t.side} className="btn outline-gold share-choice" onClick={() => onPick(t.side)}>
            <TeamCard t={t} />
          </button>
        ))}
      </div>
    </main>
  );
}

function LinkBox({ url }: { url: string }) {
  return <input className="share-linkbox" readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="Link" />;
}

function DuelGame({ v: first, startAt, onReload }: { v: ShareView; startAt: number; onReload: () => void }) {
  const src = useMemo<LiveSource>(() => ({
    mode: "duel",
    startAt,
    open: async () => first,
    call: async (c) => {
      const next = (await client.call("shareCall", c)) as ShareView;
      remember(next.share);
      return next;
    },
    skip: async (t) => {
      const next = (await client.call("shareSkip", t)) as ShareView;
      remember(next.share);
      return next;
    },
    stats: (n) => client.call("shareStats", n),
    onShown: (n, v) => remember((v as ShareView).share, n),
    panel: (v, s) => <TurnPanel v={v as ShareView} atEnd={s.atEnd} final={s.final} onReload={onReload} />,
  }), [first, startAt, onReload]);
  return <LiveGame id={`duel-${first.share.id}`} coach={false} src={src} />;
}

function TurnPanel({ v, atEnd, final, onReload }: { v: ShareView; atEnd: boolean; final: boolean; onReload: () => void }) {
  const i = v.share;
  const me = i.me!;
  const them = me === "home" ? "away" : "home";
  const other = i.teams.find((t) => t.side === them)!;
  const mine = i.teams.find((t) => t.side === me)!;
  const local = localDuel(i.id);
  // The coach who took the challenge sends the full game once (the other coach only has his own team).
  const full = me === "away" && !local?.sentFull;
  const url = shareUrl(full ? duelRoute(i.code) : moveRoute(i.id, i.moves));
  const fullUrl = shareUrl(duelRoute(i.code));
  const who = other.coach ?? other.abbrev;
  const send = async (u: string, isFull: boolean) => {
    await sendAndSay(u, "Your move", `${mine.coach ?? mine.abbrev} made a move. Your ball: ${other.abbrev}.`, "Move link copied. Paste it to " + who + ".");
    if (isFull) remember(i, undefined, true);
  };
  const [busy, setBusy] = useState(false);

  if (final) {
    const f = v.final!;
    const myScore = f[me];
    const theirScore = f[them];
    const won = myScore > theirScore;
    return (
      <section className="panel share-final">
        <div>
          <div className="eyebrow">Final · Head to head</div>
          <h2 style={{ margin: "2px 0 0" }}>{won ? "You win" : `${who} wins`} · {v.away.abbrev} {f.away}, {v.home.abbrev} {f.home}</h2>
          <div className="dim" style={{ marginTop: 6 }}>Send the final so {who} can watch the last drives too.</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn gold" onClick={() => void send(url, full)}>Send the final</button>
          <button className="btn" disabled={busy} onClick={async () => {
            setBusy(true);
            try {
              const r = await client.call("shareRematch");
              // The rematch's home side is this game's away coach.
              saveDuel({ id: r.id, code: r.code, me: me === "away" ? "home" : "away", seen: 0, title: r.title, status: "open", sentFull: false });
              location.hash = `#${duelRoute(r.code)}`;
            } finally {
              setBusy(false);
            }
          }}>Rematch</button>
        </div>
      </section>
    );
  }
  if (!atEnd || i.turn === me || v.done) return null;
  return (
    <section className="panel share-turn">
      <div>
        <div className="eyebrow">{other.abbrev} ball · waiting on {who}</div>
        <h2 style={{ margin: "2px 0 6px" }}>Send your move</h2>
        <div className="dim">{full ? "The first link carries both teams, so it's long. After this, every move is a short link." : `${who} opens it, watches your plays, then calls theirs and sends one back.`}</div>
        <LinkBox url={url} />
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignSelf: "flex-end" }}>
        <button className="btn gold" onClick={() => void send(url, full)}>Send move</button>
        {!full && <button className="btn small" title="For a friend on a new device or browser" onClick={() => void send(fullUrl, true)}>Send full game</button>}
        <button className="btn small" onClick={onReload} title="Opened their move in another tab? Refresh here.">Refresh</button>
      </div>
    </section>
  );
}

/** For the box score and the live game's final. */
export function replayTitle(v: Pick<LiveView, "away" | "home" | "final">): string {
  return v.final ? `${v.away.abbrev} ${v.final.away}, ${v.home.abbrev} ${v.final.home}` : `${v.away.abbrev} at ${v.home.abbrev}`;
}
