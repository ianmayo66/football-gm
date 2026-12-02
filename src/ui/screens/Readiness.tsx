// Team readiness list (specs/13-player-scan-and-readiness.md section 8): the roster by readiness, with
// each player's hottest body area and this week's practice plan and training focus.
import type { ScreenProps } from ".";
import type { BodyPlan, TrainingFocus } from "../../core/body";
import type { ReadinessRow } from "../../worker/views/scan";
import { act, useView } from "../client";
import { run } from "../actions";
import { Loading } from "../components/Controls";
import { A } from "../components/Link";
import { readinessColor } from "../components/PlayerScan";
import { SortableTable, type Column, posSort } from "../components/Table";
import { go, href } from "../router";

export function Readiness({ route }: ScreenProps) {
  const team = route.query.get("team") ?? undefined;
  const { data: v, error } = useView("readiness", { team });
  if (!v) return <Loading error={error} />;
  const cols: Column<ReadinessRow>[] = [
    {
      key: "name", label: "Player", sort: (r) => r.player.label, descFirst: false,
      render: (r) => (
        <>
          <A link={r.player} />
          {r.starter && <span className="chip" style={{ marginLeft: 8 }}>Starter</span>}
        </>
      ),
    },
    { key: "pos", label: "Pos", render: (r) => r.pos, sort: (r) => posSort(r.pos), descFirst: false },
    { key: "ovr", label: "OVR", render: (r) => <strong>{r.ovr}</strong>, sort: (r) => r.ovr, align: "r" },
    {
      key: "ready", label: "Game-day readiness", title: "Readiness at kickoff after this week's practice plan", sort: (r) => (r.out ? -1 : r.readiness), descFirst: false,
      render: (r) => r.out ? <span className="bad" style={{ fontWeight: 700 }}>OUT</span> : (
        <span style={{ whiteSpace: "nowrap" }}>
          <strong className="deepen" style={{ color: readinessColor(r.readiness) }}>{r.readiness}</strong>
          <span className="ready-bar"><i style={{ width: `${r.readiness}%`, background: readinessColor(r.readiness) }} /></span>
        </span>
      ),
    },
    {
      key: "trend", label: "Δ", title: "Change from his readiness at kickoff of his last game", align: "r", sort: (r) => r.trend ?? 0,
      render: (r) => (r.trend === null || r.out ? "" : <span style={{ color: r.trend >= 0 ? "var(--good)" : "var(--accent)" }}>{r.trend >= 0 ? "+" : ""}{r.trend}</span>),
    },
    { key: "after", label: "After last game", title: "Readiness right after his last game, before this week's practice", align: "r", sort: (r) => r.afterGame, render: (r) => (r.out ? "—" : <span className="dim">{r.afterGame}</span>) },
    { key: "hot", label: "Hottest area", sort: (r) => r.hottestStrain, render: (r) => (r.hottestStrain > 0 ? <span>{r.hottest} <span className="dim">{r.hottestStrain}</span></span> : <span className="dim">—</span>) },
    { key: "status", label: "This week", sort: (r) => r.status, descFirst: false, render: (r) => <span className={r.out ? "bad" : r.status === "Rest" ? "gold" : ""}>{r.status}</span> },
  ];
  if (v.editable) {
    cols.push(
      {
        key: "plan", label: "Plan", sort: (r) => r.plan, descFirst: false,
        render: (r) => (
          <select className="ready-select" aria-label={`Practice plan for ${r.player.label}`} value={r.plan} onClick={(e) => e.stopPropagation()}
            onChange={(e) => run(() => act("setBodyPlan", r.id, e.target.value as BodyPlan))}>
            {v.plans.map((p) => <option key={p.value} value={p.value} title={p.help}>{p.label}</option>)}
          </select>
        ),
      },
      {
        key: "focus", label: "Focus", sort: (r) => r.focus, descFirst: false,
        render: (r) => (
          <select className="ready-select" aria-label={`Training focus for ${r.player.label}`} value={r.focus} onClick={(e) => e.stopPropagation()}
            onChange={(e) => run(() => act("setTrainingFocus", r.id, e.target.value as TrainingFocus))}>
            {v.focuses.map((f) => <option key={f.value} value={f.value} title={f.help}>{f.label}</option>)}
          </select>
        ),
      },
    );
  }
  const s = v.summary;
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Team · Readiness</div>
          <h1 className="page-title">Readiness</h1>
          <div className="dim" style={{ marginTop: 6, maxWidth: 760 }}>
            {v.inSeason
              ? `Starters average ${s.avgStarters}. ${s.under60} starter${s.under60 === 1 ? " is" : "s are"} under 60, ${s.out} out injured, ${s.limited} on a Limited week and ${s.rest} resting.`
              : "Offseason: everyone is fully recovered. Plans and training focus you set now carry into the season."}
            {" "}Readiness under 65 costs rating points on game day and raises injury risk. Open a player for his full scan.
          </div>
        </div>
        {v.editable && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn" onClick={() => run(() => act("setAllBodyPlans", "AUTO"), "Every plan is back to Staff decides")}>All plans: Staff decides</button>
            <a className="btn" href={href("/roster")}>Roster</a>
          </div>
        )}
      </div>
      <div className="panel flush">
        <SortableTable columns={cols} rows={v.rows} rowKey={(r) => r.id} defaultSort={{ col: "ready", dir: "asc" }} onRow={(r) => go(href(`/player/${r.id}`, { tab: "scan" }))} />
      </div>
      <div className="dim" style={{ fontSize: 13, marginTop: 12, maxWidth: 820 }}>
        {v.plans.map((p) => <div key={p.value}><strong style={{ color: "var(--text-soft)" }}>{p.label}:</strong> {p.help}</div>)}
      </div>
    </main>
  );
}
