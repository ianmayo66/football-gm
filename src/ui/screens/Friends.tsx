// Play a friend (Ian 2026-12-17, "Your league in a link"; QUESTIONS "Share links"): challenge someone with
// your team as it is today, see the head-to-head games this browser is part of, and open a pasted link.
import { useState } from "react";
import { client, useView } from "../client";
import { toast } from "../actions";
import { Loading } from "../components/Controls";
import { Monogram } from "../components/Monogram";
import { duelRoute, forgetDuel, localDuels, moveRoute, routeFromPaste, saveDuel, sendAndSay, shareUrl } from "../share/links";
import type { ScreenProps } from ".";

const STATUS: Record<string, string> = {
  waiting: "Waiting for an opponent", "your-turn": "Your move", "their-turn": "Their move", final: "Final", open: "Open",
};

export function Friends(_: ScreenProps) {
  const shell = useView("shell");
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem("fgm-coach-name") ?? "";
    } catch {
      return "";
    }
  });
  const [made, setMade] = useState<{ code: string; id: string } | null>(null);
  const [paste, setPaste] = useState("");
  const [, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  if (!shell.data) return <Loading error={shell.error} />;
  const team = shell.data.team;
  const duels = localDuels();

  const create = async () => {
    setBusy(true);
    try {
      try {
        localStorage.setItem("fgm-coach-name", name.trim());
      } catch {
        // fine
      }
      const r = await client.call("shareChallenge", name);
      saveDuel({ id: r.id, code: r.code, me: "home", seen: 0, title: r.title, status: "waiting", sentFull: false });
      setMade(r);
      await sendAndSay(shareUrl(duelRoute(r.code)), "Football GM challenge", `${name.trim() || "I"} challenge${name.trim() ? "s" : ""} you to a game. Pick a team and play.`, "Challenge link copied. Paste it to a friend.");
    } catch (e) {
      toast((e as Error).message, "bad");
    } finally {
      setBusy(false);
    }
  };

  const openPaste = () => {
    const r = routeFromPaste(paste);
    if (!r) return toast("That doesn't look like a game link. Paste the whole link your friend sent.", "bad");
    location.hash = `#${r}`;
  };

  return (
    <main className="page share-page" style={{ maxWidth: 980 }}>
      <div className="eyebrow">Head to head</div>
      <h1 className="page-title">Play a friend</h1>
      <p className="dim" style={{ maxWidth: 640 }}>
        Your team as it is today (roster, depth chart, game plan, coaches) against theirs. You each call your own offense. No accounts and no server: you pass a link back and forth, like chess by mail.
      </p>

      <section className="panel share-hero" style={{ borderColor: team?.colors[0] }}>
        {team && <Monogram abbrev={team.abbrev} colors={team.colors} logo={team.logo} size={84} />}
        <div style={{ flex: 1, minWidth: 220 }}>
          <div className="eyebrow">Your team</div>
          <div className="share-team-name" style={{ fontSize: 30 }}>{team ? team.name : "No team"}</div>
          <label className="dim" style={{ display: "block", marginTop: 10 }}>
            Your name <input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder="Coach" style={{ marginLeft: 8 }} />
          </label>
        </div>
        <button className="btn gold share-big" disabled={busy || !team} onClick={() => void create()}>Challenge a friend</button>
      </section>
      {made && (
        <section className="panel" style={{ marginTop: 12 }}>
          <div className="eyebrow">Challenge ready</div>
          <input className="share-linkbox" readOnly value={shareUrl(duelRoute(made.code))} onFocus={(e) => e.currentTarget.select()} aria-label="Challenge link" />
          <div className="dim" style={{ marginTop: 6 }}>When your friend picks a team, they send a link back. Open it and the game starts.</div>
        </section>
      )}

      <section className="panel flush" style={{ marginTop: 18 }}>
        <div className="panel-head"><h2>Your games</h2></div>
        {duels.length === 0 && <div className="dim" style={{ padding: 16 }}>No head-to-head games yet.</div>}
        {duels.map((d) => (
          <div key={d.id} className="share-row">
            <strong>{d.title}</strong>
            <span className={`chip${d.status === "your-turn" ? " gold" : ""}`}>{STATUS[d.status]}</span>
            <span style={{ flex: 1 }} />
            <a className="btn small" href={`#${d.status === "waiting" ? duelRoute(d.code) : moveRoute(d.id, "")}`}>Open</a>
            <button className="btn small" onClick={() => (forgetDuel(d.id), setTick((t) => t + 1))} aria-label={`Forget ${d.title}`}>Forget</button>
          </div>
        ))}
      </section>

      <section className="panel" style={{ marginTop: 18 }}>
        <h2 style={{ marginTop: 0 }}>Open a link</h2>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Paste a challenge, move or replay link" style={{ flex: 1, minWidth: 240 }} />
          <button className="btn" onClick={openPaste}>Open</button>
        </div>
      </section>
    </main>
  );
}
