// Draft results ("2027 Rd 1 #19" links) and pick detail ("2028 2nd" in a trade), from the section 3a link table.
import { useEffect } from "react";
import type { ScreenProps } from ".";
import type { DraftResultRow } from "../../worker/views/picks";
import { useView } from "../client";
import { DevBadge } from "../components/Badges";
import { FilterBar, Loading } from "../components/Controls";
import { A } from "../components/Link";
import { SortableTable, type Column, posSort } from "../components/Table";
import { go, href } from "../router";

export function DraftResults({ route }: ScreenProps) {
  const season = route.query.get("season");
  const pick = route.query.get("pick");
  const { data: v, error } = useView("draftResults", { season: season ? Number(season) : undefined, pick: pick ? Number(pick) : undefined });
  useEffect(() => {
    if (v && pick) document.querySelector("tr.mine")?.scrollIntoView({ block: "center" });
  }, [v, pick]);
  if (!v) return <Loading error={error} />;
  const cols: Column<DraftResultRow>[] = [
    { key: "pick", label: "Pick", render: (r) => r.overall, sort: (r) => r.overall, descFirst: false },
    { key: "round", label: "Rd", render: (r) => r.round, sort: (r) => r.round, descFirst: false },
    { key: "team", label: "Team", render: (r) => <A link={r.team} />, sort: (r) => r.team.label, descFirst: false },
    { key: "player", label: "Player", render: (r) => <span style={{ fontWeight: r.picked ? 800 : undefined, color: r.picked ? "var(--accent)" : undefined }}><A link={r.player} /></span>, sort: (r) => r.player.label, descFirst: false },
    { key: "pos", label: "Pos", render: (r) => r.pos, sort: (r) => posSort(r.pos), descFirst: false },
    { key: "ovr", label: "OVR now", render: (r) => r.ovr, sort: (r) => r.ovr, align: "r" },
    { key: "dev", label: "Dev", render: (r) => <DevBadge dev={r.dev} /> },
    { key: "now", label: "Plays for", render: (r) => (r.now ? <A link={r.now} /> : <span className="mute">{r.status}</span>), sort: (r) => r.now?.label ?? "~" },
  ];
  return (
    <main className="page" style={{ maxWidth: 1100 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">Draft results</div>
          <h1 className="page-title">{v.season?.label ?? "Draft results"}</h1>
        </div>
        {v.years.length > 0 && (
          <FilterBar filters={[{ key: "season", label: "Draft", value: String(v.season?.kind === "season" ? v.season.season : ""), options: v.years.map((y) => ({ value: String(y.value), label: y.label })) }]} onChange={(_, s) => go(href("/draft/results", { season: s }))} />
        )}
      </div>
      {v.empty ? (
        <p className="dim">{v.empty}</p>
      ) : (
        <section className="panel flush">
          <div className="table-wrap">
            <SortableTable columns={cols} rows={v.rows} rowKey={(r) => r.key} defaultSort={{ col: "pick", dir: "asc" }} mine={(r) => (pick ? r.picked : r.mine)} />
          </div>
        </section>
      )}
    </main>
  );
}

export function PickDetail({ route }: ScreenProps) {
  const [, season, round, original] = route.parts;
  const { data: v, error } = useView("pick", { season: Number(season), round: Number(round), original: original ?? "" });
  if (!v) return <Loading error={error} />;
  const rows: [string, React.ReactNode][] = [
    ["Original team", <A link={v.original} />],
    ["Owned by", v.owner ? <A link={v.owner} /> : "—"],
    ["Slot", v.slot ?? "—"],
    ...(v.taken ? ([["Taken", <span><A link={v.taken.player} /> <span className="dim">({v.taken.pos}, now {v.taken.ovr} OVR{v.taken.now ? ", " : ""}{v.taken.now && <A link={v.taken.now} />})</span> · <A link={v.taken.pick} gold /></span>]] as [string, React.ReactNode][]) : []),
  ];
  return (
    <main className="page" style={{ maxWidth: 760 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">Draft pick · <A link={v.draft} gold /></div>
          <h1 className="page-title">{v.title}</h1>
        </div>
      </div>
      <section className="panel">
        {rows.map(([k, val]) => (
          <div key={k} style={{ display: "grid", gridTemplateColumns: "160px 1fr", gap: 16, padding: "10px 0", borderTop: "1px solid var(--row-line)" }}>
            <span className="dim">{k}</span>
            <span>{val}</span>
          </div>
        ))}
        {v.note && <p className="mute" style={{ marginBottom: 0 }}>{v.note}</p>}
      </section>
    </main>
  );
}
