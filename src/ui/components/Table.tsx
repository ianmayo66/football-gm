// The sortable table (specs/11-ui.md section 6): column defs, a default sort, click a header to sort
// (again to flip), sticky header, rows that scroll sideways inside their panel. Rows arrive already
// formatted from the worker; `sort` values are the raw numbers.
import { useEffect, useMemo, useState, type ReactNode } from "react";

/**
 * Sort key for a position column: roster order (QB, HB, FB, WR, TE, OL, DL, LB, DB, K, P), not the
 * alphabet (playtest 4: "it should be the same way it is on roster sorting"). Reads the first word, so
 * "WR · Slot" sorts as WR; ties keep the rest of the text in order.
 */
// Roster order, with the group names some screens use in the same place (UI code doesn't read core/).
const ROSTER_ORDER = [
  "QB", "HB", "FB", "WR", "TE", "OL", "LT", "LG", "C", "RG", "RT",
  "DL", "EDGE", "LE", "RE", "DT", "LB", "MIKE", "WILL", "SAM", "DB", "CB", "S", "FS", "SS", "K", "P",
];

export function posSort(pos: string): string {
  const head = pos.split(/[\s·]/)[0] ?? "";
  const i = ROSTER_ORDER.indexOf(head);
  return `${String(i < 0 ? 99 : i).padStart(2, "0")} ${pos}`;
}

/**
 * Hover help for stat and roster abbreviations (QA pass 2026-12-09), used when a column has no title of
 * its own. Exported for the plain tables that want the same words.
 */
export const COLUMN_HELP: Record<string, string> = {
  OVR: "Overall rating (0-99)", Pos: "Position", Age: "Age", AGE: "Age", Exp: "Seasons in the league", EXP: "Seasons in the league",
  HT: "Height", WT: "Weight", APY: "Average per year: total contract value ÷ years", "Cap hit": "What he counts against this season's salary cap",
  Dead: "Dead money: what stays on your cap if he's released", GP: "Games played", GS: "Games started",
  Cmp: "Completions", Att: "Attempts", Pct: "Completion percentage", "Cmp%": "Completion percentage", Yds: "Yards", TD: "Touchdowns", Int: "Interceptions",
  Rate: "Passer rating (NFL formula, 0-158.3)", Sacked: "Times sacked", "Y/A": "Yards per attempt", "Y/C": "Yards per catch", Car: "Carries",
  Avg: "Average", Long: "Longest play", "Yds/G": "Yards per game", Tgt: "Targets: passes thrown his way", Rec: "Receptions", YAC: "Yards after the catch",
  "YAC/R": "Yards after the catch per reception", "Yds/Tgt": "Yards per target", Drops: "Dropped passes", Tkl: "Tackles", TFL: "Tackles for loss",
  PD: "Passes defended", FF: "Forced fumbles", FR: "Fumbles recovered", Pres: "QB pressures", Sacks: "Sacks", Pancakes: "Pancake blocks",
  FGM: "Field goals made", FGA: "Field goals attempted", "FG%": "Field goal percentage", XPM: "Extra points made", XPA: "Extra points attempted",
  "XP%": "Extra point percentage", Net: "Net punting average", "In 20": "Punts downed inside the 20", KR: "Kick returns", PR: "Punt returns",
  "20+": "Plays of 20+ yards", "50+": "Field goals of 50+ yards", "1st": "First downs", Pen: "Penalties", TOP: "Time of possession",
  PF: "Points for", PA: "Points against", Diff: "Point differential", Strk: "Current streak", Seed: "Playoff seed",
  "TD%": "Touchdown percentage", Fit: "How well he fits the scheme", Pot: "Potential", Dev: "Development trait",
};

export interface Column<R> {
  key: string;
  label: string;
  render: (row: R) => ReactNode;
  /** Raw value to sort by; leave out for columns that don't sort. */
  sort?: (row: R) => number | string;
  align?: "r";
  /** Sort high-to-low first (numbers usually are). */
  descFirst?: boolean;
  title?: string;
}

export interface SortState {
  col: string;
  dir: "asc" | "desc";
}

export function SortableTable<R>({
  columns, rows, rowKey, defaultSort, onRow, sort: controlled, onSort, onSortChange, limit, mine, empty = "Nothing here yet.", rank, selected, onSorted,
}: {
  columns: Column<R>[];
  rows: R[];
  rowKey: (r: R) => string;
  defaultSort?: SortState;
  onRow?: (r: R) => void;
  /** When the worker sorts (big tables), pass its sort state and handle changes. */
  sort?: SortState;
  onSort?: (s: SortState) => void;
  /** Told about every local sort change (to keep it in the page address: playtest 1 bug 3). */
  onSortChange?: (s: SortState) => void;
  /** Show only the first rows after sorting (a "show more" page). */
  limit?: number;
  mine?: (r: R) => boolean;
  empty?: string;
  /** Show a "#" column with each row's place in the current sort (the stat lists). */
  rank?: boolean;
  /** The highlighted row (the stat list's spotlight). */
  selected?: string | null;
  /** Told the rows in their sorted order whenever it changes. */
  onSorted?: (rows: R[]) => void;
}) {
  const [local, setLocal] = useState<SortState | undefined>(defaultSort);
  const state = controlled ?? local;
  const sorted = useMemo(() => {
    if (controlled || !state) return rows;
    const col = columns.find((c) => c.key === state.col);
    if (!col?.sort) return rows;
    const f = col.sort;
    const m = state.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = f(a);
      const y = f(b);
      return (x < y ? -1 : x > y ? 1 : 0) * m;
    });
  }, [rows, state, columns, controlled]);
  const visible = limit === undefined ? sorted : sorted.slice(0, limit);
  // Only when the order really changes (the rows and columns are new objects on every parent render).
  const order = onSorted ? sorted.map(rowKey).join("|") : "";
  useEffect(() => { onSorted?.(sorted); }, [order]); // eslint-disable-line react-hooks/exhaustive-deps

  function click(c: Column<R>) {
    if (!c.sort && !controlled) return;
    const next: SortState =
      state?.col === c.key ? { col: c.key, dir: state.dir === "asc" ? "desc" : "asc" } : { col: c.key, dir: c.descFirst === false ? "asc" : "desc" };
    if (onSort) onSort(next);
    else {
      setLocal(next);
      onSortChange?.(next);
    }
  }

  return (
    <div className="table-wrap">
      <table className="tbl">
        <thead>
          <tr>
            {rank && <th className="r rank-col">#</th>}
            {columns.map((c) => (
              <th
                key={c.key}
                title={c.title ?? COLUMN_HELP[c.label]}
                className={`${c.sort || controlled ? "sortable" : ""} ${state?.col === c.key ? "sorted" : ""} ${c.align ?? ""}`}
                onClick={() => click(c)}
              >
                {c.label}
                {state?.col === c.key ? (state.dir === "asc" ? " ▲" : " ▼") : ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.length === 0 && (
            <tr>
              <td colSpan={columns.length + (rank ? 1 : 0)} className="mute">
                {empty}
              </td>
            </tr>
          )}
          {visible.map((r, i) => (
            <tr key={rowKey(r)} className={`${onRow ? "clickable" : ""} ${mine?.(r) ? "mine" : ""} ${selected === rowKey(r) ? "selected" : ""}`} onClick={onRow ? () => onRow(r) : undefined}>
              {rank && <td className="r rank-col">{i + 1}</td>}
              {columns.map((c) => (
                <td key={c.key} className={c.align ?? ""}>
                  {c.render(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
