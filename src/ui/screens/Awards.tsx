// Awards (specs/11-ui.md section 5.19; mockup Awards.dc.html): the in-season races with movement and
// odds, the winners once the season is over, and the All-Pro and Pro Bowl lists. Season dropdown for
// past years.
import type { ScreenProps } from ".";
import type { AwardsTab, HonorGroup, RaceCard, WinnerCard } from "../../worker/views/awards";
import { useView } from "../client";
import { FilterBar, Loading, Pills } from "../components/Controls";
import { A } from "../components/Link";
import { go, href } from "../router";
import { openShow } from "../events/store";

const cond = "var(--cond)";

export function Awards({ route }: ScreenProps) {
  const season = route.query.get("season");
  const tab = (route.query.get("tab") ?? undefined) as AwardsTab | undefined;
  const { data: v, error } = useView("awards", { season: season ? Number(season) : undefined, tab });
  if (!v) return <Loading error={error} />;
  const nav = (p: { season?: string | number; tab?: string }) => go(href("/awards", { season: p.season ?? season, tab: p.tab ?? v.tab }));
  const seasonNo = v.season.kind === "season" ? v.season.season : "";
  return (
    <main className="page" style={{ maxWidth: 1320 }}>
      <div className="page-head" style={{ alignItems: "flex-end" }}>
        <div>
          <div className="eyebrow">{v.status}</div>
          <h1 className="page-title" style={{ fontSize: 52, lineHeight: 1 }}>{v.tab === "honors" ? "Pro Bowl & All-Pro" : v.live ? "Award Races" : `${seasonNo} Awards`}</h1>
          {v.champion && (
            <div className="dim" style={{ marginTop: 8 }}>
              Super Bowl champion: <A link={v.champion} gold />
            </div>
          )}
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
          {!v.live && v.winners.some((w) => w.winner) && typeof seasonNo === "number" && (
            <button className="btn gold" onClick={() => openShow({ kind: "AWARDS", season: seasonNo })}>▶ Awards Night</button>
          )}
          <Pills label="Show" value={v.tab} options={[{ value: "races", label: v.live ? "Races" : "Winners" }, { value: "honors", label: v.live ? "Pro Bowl & All-Pro watch" : "Pro Bowl & All-Pro" }]} onChange={(t) => nav({ tab: t })} />
          <FilterBar filters={[{ key: "season", label: "Season", value: String(seasonNo), options: v.seasons.map((s) => ({ value: String(s.value), label: s.label })) }]} onChange={(_, val) => nav({ season: val })} />
        </div>
      </div>
      {v.tab === "races" ? (
        v.live ? (
          v.races.length ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(400px, 100%), 1fr))", gap: 20 }}>
              {v.races.map((c) => <Race key={c.key} c={c} />)}
            </div>
          ) : (
            <p className="dim">{v.status}.</p>
          )
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))", gap: 20 }}>
            {v.winners.map((w) => <Winner key={w.key} w={w} />)}
          </div>
        )
      ) : (
        <Honors v={v} />
      )}
    </main>
  );
}

function Race({ c }: { c: RaceCard }) {
  return (
    <section className="panel flush" style={{ overflow: "hidden" }}>
      <div style={{ padding: "16px 20px 12px", borderBottom: "1px solid var(--border)" }}>
        <h2 style={{ margin: 0, fontFamily: cond, fontWeight: 700, fontSize: 24, textTransform: "uppercase", letterSpacing: 0.5, color: "var(--text)" }}>{c.title}</h2>
        <div style={{ fontSize: 13, color: "var(--text-mute)", marginTop: 2 }}>{c.basis}</div>
      </div>
      {c.empty && <p className="mute" style={{ padding: "16px 20px", margin: 0 }}>{c.empty}</p>}
      <ol style={{ listStyle: "none", margin: 0, padding: "4px 0 8px" }}>
        {c.rows.map((r, i) => {
          const move = r.move === null ? { text: "NEW", color: "var(--good)" } : r.move > 0 ? { text: `▲ ${r.move}`, color: "var(--good)" } : r.move < 0 ? { text: `▼ ${-r.move}`, color: "var(--bad)" } : { text: "—", color: "var(--text-mute)" };
          return (
            <li key={r.key} style={{ display: "grid", gridTemplateColumns: "28px 1fr auto 56px", alignItems: "center", gap: 12, padding: "11px 20px", background: i === 0 ? "rgba(245,184,61,0.10)" : r.mine ? "rgba(79,182,214,0.08)" : "transparent" }}>
              <span className="deepen" style={{ fontFamily: cond, fontWeight: 800, fontSize: 22, color: i === 0 ? "#F5B83D" : "var(--text-mute)" }}>{r.rank}</span>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontWeight: 600, fontSize: 16 }}>
                  <A link={r.name} />
                </span>
                <span style={{ display: "block", fontSize: 13, color: "var(--text-mute)" }}>
                  {r.sub} · {r.line}
                </span>
              </span>
              <span style={{ fontSize: 13, fontWeight: 700, color: move.color, whiteSpace: "nowrap" }} title={r.move === null ? "New to the top 10 this week" : "Places moved since last week"}>
                {move.text}
              </span>
              <span style={{ textAlign: "right" }}>
                <span style={{ display: "block", fontFamily: cond, fontWeight: 700, fontSize: 20, color: "var(--text)" }}>{r.odds}</span>
                <span style={{ display: "block", fontSize: 11, color: "var(--text-mute)", textTransform: "uppercase", letterSpacing: 0.5 }}>odds</span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Winner({ w }: { w: WinnerCard }) {
  return (
    <section className="panel" style={{ background: w.mine ? "linear-gradient(135deg, rgba(242, 181, 68, 0.1), var(--panel) 70%)" : undefined, borderColor: w.mine ? "rgba(242, 181, 68, 0.55)" : undefined }}>
      <div className="eyebrow deepen" style={{ color: "#F5B83D" }}>{w.title}</div>
      <div style={{ fontFamily: cond, fontWeight: 800, fontSize: 30, marginTop: 6, color: "var(--text)" }}>{w.winner ? <A link={w.winner} /> : "—"}</div>
      <div className="dim" style={{ fontSize: 14, marginTop: 2 }}>
        {w.team ? <A link={w.team} /> : null}
        {w.team ? " · " : ""}
        {w.sub}
      </div>
      {w.line && <div style={{ marginTop: 10, fontSize: 15 }}>{w.line}</div>}
    </section>
  );
}

function HonorList({ title, groups, two }: { title: string; groups: HonorGroup[]; two: boolean }) {
  const names = (rows: HonorGroup["first"]) =>
    rows.length ? (
      rows.map((r, i) => (
        <span key={r.key} className={r.mine ? "deepen" : undefined} style={{ color: r.mine ? "#F5B83D" : undefined }}>
          {i ? ", " : ""}
          <A link={r.player} /> <span className="mute" style={{ fontSize: 13 }}>{r.team ? <A link={r.team} /> : "FA"}</span>
        </span>
      ))
    ) : (
      <span className="mute">—</span>
    );
  return (
    <section className="panel flush">
      <h2 style={{ padding: "16px 20px 8px", margin: 0 }}>{title}</h2>
      <table className="tbl">
        <thead>
          <tr>
            <th>Position</th>
            <th>{two ? "1st team" : "Players"}</th>
            {two && <th>2nd team</th>}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <tr key={g.key}>
              <td style={{ whiteSpace: "nowrap", color: "var(--text-mute)" }}>{g.label}</td>
              <td style={{ whiteSpace: "normal" }}>{names(g.first)}</td>
              {two && <td style={{ whiteSpace: "normal" }}>{names(g.second)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Honors({ v }: { v: { allPro: HonorGroup[]; proBowl: { key: string; label: string; groups: HonorGroup[] }[]; honorsNote: string } }) {
  if (!v.allPro.length && !v.proBowl.length) return <p className="dim">Nothing named yet: the lists fill in after Week 1.</p>;
  return (
    <div style={{ display: "grid", gap: 20 }}>
      <p className="mute" style={{ margin: 0 }}>{v.honorsNote}</p>
      <HonorList title="All-Pro" groups={v.allPro} two />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(520px, 100%), 1fr))", gap: 20 }}>
        {v.proBowl.map((c) => (
          <HonorList key={c.key} title={`${c.label} Pro Bowl`} groups={c.groups} two={false} />
        ))}
      </div>
    </div>
  );
}
