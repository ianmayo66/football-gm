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
                title={c.title}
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
