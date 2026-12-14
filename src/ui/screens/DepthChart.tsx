// Depth chart view (specs/11-ui.md section 5.5; mockup specs/mockups/DepthChart.dc.html) and the
// BBGM-style edit lists (section 5.6).
import { useEffect, useState } from "react";
import type { ScreenProps } from ".";
import type { DepthTab } from "../../core/sim/depthChart";
import type { DepthEditRow, DepthUnit } from "../../worker/views/depth";
import { act, useView } from "../client";
import { run } from "../actions";
import { MiniCard } from "../components/Cards";
import { FitBadge } from "../components/Badges";
import { FilterBar, Loading, Pills } from "../components/Controls";
import { A, hrefOf } from "../components/Link";
import { go, href } from "../router";

const UNITS: { value: DepthUnit; label: string }[] = [
  { value: "offense", label: "Offense" },
  { value: "defense", label: "Defense" },
  { value: "special", label: "Special teams" },
];
const BORDER = { fit: "var(--good)", injured: "var(--bad)" } as const;

export function DepthChart({ route }: ScreenProps) {
  if (route.parts[1] === "edit") return <DepthEdit tab={(route.query.get("tab") as DepthTab | null) ?? "QB"} />;
  const team = route.query.get("team") ?? undefined;
  const unit = (route.query.get("unit") as DepthUnit | null) ?? "offense";
  return <DepthViewScreen team={team} unit={unit} />;
}

function DepthViewScreen({ team, unit }: { team?: string; unit: DepthUnit }) {
  const { data: v, error } = useView("depth", { team, unit });
  // Effects item 2 (Ian 2026-12-14): one position's 2nd and 3rd string fan out under its card.
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => setOpen(null), [team, unit]);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as Element).closest?.(".dfan.open")) setOpen(null);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => (document.removeEventListener("pointerdown", close), document.removeEventListener("keydown", close));
  }, [open]);
  if (!v) return <Loading error={error} />;
  const tid = v.team.kind === "team" ? v.team.id : "";
  return (
    <div style={{ minHeight: "calc(100vh - 120px)", background: "linear-gradient(180deg, var(--bg) 0%, var(--depth-turf, #10261A) 100%)" }}>
      <main className="page">
        <div className="page-head">
          <div>
            <div className="eyebrow">
              <A link={v.team} gold /> · Depth chart
            </div>
            <h1 className="page-title">{v.heading}</h1>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-end" }}>
            <Pills label="Unit" value={unit} options={UNITS} onChange={(u) => go(href("/depth", { team, unit: u === "offense" ? undefined : u }))} />
            {v.isUser ? (
              <a className="btn gold" href={href("/depth/edit")} style={{ fontFamily: "var(--cond)", fontWeight: 700, fontSize: 18, textTransform: "uppercase" }}>
                Edit depth chart
              </a>
            ) : (
              <FilterBar filters={[{ key: "team", label: "Team", value: tid, options: v.teams }]} onChange={(_, val) => go(href("/depth", { team: val, unit }))} />
            )}
          </div>
        </div>

        <div className={open ? "depth-dim" : undefined}>
          {v.rows.map((row, i) => (
            <div key={i} style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "flex-start", gap: row.length > 8 ? 8 : 14, marginBottom: 26 }}>
              {row.map((c) =>
                c.card ? (
                  <div key={c.key} title={c.note ?? undefined} style={c.offset ? { marginTop: 95, marginRight: c.key === "WR1" ? 18 : 0, marginLeft: c.key === "WR2" ? 18 : 0 } : undefined}>
                    <div className={`dfan${open === c.key ? " open" : ""}`} style={{ zIndex: open === c.key ? 16 : undefined }}>
                      <MiniCard card={c.card} role={c.role} width={row.length > 8 ? 118 : 138} border={c.border ? BORDER[c.border] : undefined} />
                      <button type="button" className="dfan-btn" aria-expanded={open === c.key} aria-label={`${c.role} depth: ${c.backups.length ? c.backups.map((b) => `${b.name} ${b.ovr}`).join(", ") : "no backups"}`} onClick={() => setOpen(open === c.key ? null : c.key)}>
                        Depth {c.backups.length ? `+${c.backups.length}` : ""}
                      </button>
                      <div className="dfan-stack" aria-hidden={open !== c.key}>
                        {c.backups.length ? (
                          c.backups.map((b, n) => (
                            <a key={b.key} className={`dfan-card${b.injured ? " inj" : ""}`} href={hrefOf(b.link)} tabIndex={open === c.key ? 0 : -1}>
                              <span className="ord">{n ? "3rd" : "2nd"}</span>
                              <span className="nm">{b.name}{b.injured ? " (inj)" : ""}</span>
                              <span className="o">{b.ovr}</span>
                            </a>
                          ))
                        ) : (
                          <div className="dfan-none">No backup listed</div>
                        )}
                      </div>
                    </div>
                    {c.note && <div style={{ fontSize: 12, color: "var(--bad)", textAlign: "center", marginTop: 4 }}>{c.note}</div>}
                    {!c.note && c.fit !== "NEUTRAL" && <div style={{ textAlign: "center", marginTop: 4 }}><FitBadge fit={c.fit} long /></div>}
                  </div>
                ) : (
                  <div key={c.key} style={{ marginTop: c.offset ? 95 : 0, width: row.length > 8 ? 118 : 138, height: 190, borderRadius: 12, border: "2px dashed var(--dashed)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-mute)" }}>
                    {c.role}: empty
                  </div>
                ),
              )}
            </div>
          ))}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 18, justifyContent: "center", fontSize: 14, color: "var(--text-dim)" }}>
          {v.fitLabel && (
            <span>
              <Swatch color="var(--good)" /> {v.fitLabel} · <a href="#/staff">Staff &amp; Schemes</a>
            </span>
          )}
          <span>
            <Swatch color="var(--bad)" /> Injured starter replaced
          </span>
          <span>
            {v.unitOvr.label} <strong style={{ color: "var(--text)" }}>{v.unitOvr.value}</strong> · Team OVR <strong style={{ color: "var(--text)" }}>{v.teamOvr}</strong>
          </span>
        </div>
      </main>
    </div>
  );
}

function Swatch({ color }: { color: string }) {
  return <span style={{ display: "inline-block", width: 12, height: 12, borderRadius: 3, background: color, verticalAlign: "middle" }} />;
}

function DepthEdit({ tab }: { tab: DepthTab }) {
  const { data: v, error } = useView("depthEdit", { tab });
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  if (!v) return <Loading error={error} />;
  const save = (rows: DepthEditRow[]) => run(() => act("setDepthOrder", tab, rows.map((r) => r.key)));
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= v.rows.length) return;
    const rows = [...v.rows];
    const [r] = rows.splice(from, 1);
    rows.splice(to, 0, r!);
    void save(rows);
  };
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">
            <a className="lnk gold" href={href("/depth")}>
              Depth chart
            </a>{" "}
            · Edit
          </div>
          <h1 className="page-title">{tab} depth</h1>
          <div className="dim" style={{ marginTop: 6 }}>
            Drag to reorder (or use the arrows). The top {v.starters === 1 ? "player starts" : `${v.starters} start`}; an injured starter sits and the next healthy player steps in. Changes save at once.
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <button className="btn" onClick={() => run(() => act("autoDepth", tab), `${tab} sorted by OVR`)}>
            Auto
          </button>
          <button className="btn" onClick={() => run(() => act("autoDepth", "ALL"), "Every position sorted by OVR")}>
            Auto all
          </button>
          <label className="btn" style={{ gap: 8 }}>
            <input type="checkbox" checked={v.ai} onChange={(e) => run(() => act("setDepthAi", e.target.checked))} />
            Let AI manage my depth chart
          </label>
        </div>
      </div>
      <div style={{ marginBottom: 16 }}>
        <Pills label="Position" value={tab} options={v.tabs} onChange={(t) => go(href("/depth/edit", { tab: t }))} />
      </div>
      {v.ai && <div className="note" style={{ marginBottom: 12 }}>The AI is managing your depth chart: it re-sorts after injuries and signings. Dragging a player turns this off.</div>}
      <div className="panel flush">
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th style={{ width: 40 }} />
                <th>Slot</th>
                <th>Name</th>
                <th>Pos</th>
                <th className="r">{v.ovrLabel}</th>
                <th>Archetype</th>
                <th>Injury</th>
                <th className="r">Move</th>
              </tr>
            </thead>
            <tbody>
              {v.rows.map((r, i) => (
                <tr
                  key={r.key}
                  draggable
                  onDragStart={() => setDragging(i)}
                  onDragOver={(e) => (e.preventDefault(), setOver(i))}
                  onDragEnd={() => (setDragging(null), setOver(null))}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragging !== null) move(dragging, i);
                    setDragging(null);
                    setOver(null);
                  }}
                  style={{
                    cursor: "grab",
                    opacity: dragging === i ? 0.4 : 1,
                    borderTop: over === i && dragging !== null && dragging !== i ? "2px solid var(--accent)" : undefined,
                    borderBottom: i === v.starters - 1 ? "3px solid var(--accent)" : undefined,
                  }}
                >
                  <td className="mute" aria-hidden>
                    ⠿
                  </td>
                  <td style={{ color: r.slot ? "var(--accent)" : "var(--text-mute)", fontWeight: 700 }}>{r.slot ?? "Backup"}</td>
                  <td>
                    <A link={r.link} />
                  </td>
                  <td>{r.pos}</td>
                  <td className="r">
                    <strong>{r.ovr}</strong>
                  </td>
                  <td>{r.arch}</td>
                  <td>{r.injury ? <span className="bad">{r.injury}</span> : ""}</td>
                  <td className="r" style={{ whiteSpace: "nowrap" }}>
                    <button className="btn small" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}>
                      ▲
                    </button>{" "}
                    <button className="btn small" aria-label="Move down" disabled={i === v.rows.length - 1} onClick={() => move(i, i + 1)}>
                      ▼
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
