// Schedule & Results (specs/11-ui.md section 5.9): one row per week, byes included, then playoff
// games. Played games link to the box score, the next ones to the preview.
import type { ScreenProps } from ".";
import type { ScheduleRow } from "../../worker/views/season";
import { useView } from "../client";
import { FilterBar, Loading } from "../components/Controls";
import { A } from "../components/Link";
import { SortableTable, type Column } from "../components/Table";
import { go, href } from "../router";
import { WEEKLY_RECAP_SHOW } from "../../config/config";
import { openRecap } from "../recap/store";

const OUTCOME_COLOR = { W: "var(--good)", L: "var(--bad)", T: "var(--text-soft)" };

export function Schedule({ route }: ScreenProps) {
  const team = route.query.get("team") ?? undefined;
  const { data: v, error } = useView("schedule", { team });
  if (!v) return <Loading error={error} />;
  const tid = v.team.kind === "team" ? v.team.id : "";
  const cols: Column<ScheduleRow>[] = [
    { key: "week", label: "Week", render: (r) => r.week },
    { key: "opp", label: "Opponent", render: (r) => (r.opp ? <><span className="dim">{r.where}</span> <A link={r.opp} /></> : <span className="mute">Bye</span>) },
    {
      key: "result", label: "Result",
      render: (r) => (r.result ? <A link={r.result}>{r.outcome ? <strong style={{ color: OUTCOME_COLOR[r.outcome] }}>{r.result.label}</strong> : r.result.label}</A> : ""),
    },
    { key: "after", label: "Record", render: (r) => r.after, align: "r" },
  ];
  if (WEEKLY_RECAP_SHOW) cols.push(
    {
      key: "recap", label: "Recap",
      render: (r) => (r.recapWeek ? <button className="btn small" onClick={() => openRecap(r.recapWeek!)} aria-label={`Watch the week ${r.recapWeek} recap`}>▶ Recap</button> : ""),
      align: "r",
    },
  );
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">
            <A link={v.season} gold /> · Schedule &amp; Results
          </div>
          <h1 className="page-title">{v.team.label}</h1>
        </div>
        <FilterBar filters={[{ key: "team", label: "Team", value: tid, options: v.teams }]} onChange={(_, val) => go(href("/schedule", { team: val }))} />
      </div>
      <div className="panel flush">
        <SortableTable columns={cols} rows={v.rows} rowKey={(r) => r.key} />
      </div>
    </main>
  );
}
