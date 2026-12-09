// Small shared controls: pill tabs, segmented choices, dropdown filters (the filter bar), dialogs and toasts.
import { useEffect, type ReactNode } from "react";
import { useToasts } from "../actions";

export function Pills<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="pills" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={o.value === value} className={`pill${o.value === value ? " on" : ""}`} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
      <legend style={{ fontSize: 13, letterSpacing: 1, textTransform: "uppercase", color: "var(--text-dim)", marginBottom: 6 }}>{label}</legend>
      <div className="seg">
        {options.map((o) => (
          <button key={o.value} className={o.value === value ? "on" : ""} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export interface FilterDef {
  key: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
}

/** The filter bar (section 6): scope / category / season dropdowns, reused by Stats, History, Standings and Awards. */
export function FilterBar({ filters, onChange, children }: { filters: FilterDef[]; onChange: (key: string, value: string) => void; children?: ReactNode }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
      {filters.map((f) => (
        <label key={f.key} className="field">
          {f.label}
          <select value={f.value} onChange={(e) => onChange(f.key, e.target.value)}>
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      {children}
    </div>
  );
}

export function Dialog({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose?: () => void; wide?: boolean }) {
  // QA pass 2026-12-09: Esc closes any pop-up that can be closed.
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && (e.preventDefault(), onClose());
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="overlay" onClick={onClose} role="presentation">
      <div className={`dialog${wide ? " wide" : ""}`} role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({ title, text, confirm, onConfirm, onCancel, danger }: { title: string; text: ReactNode; confirm: string; onConfirm: () => void; onCancel: () => void; danger?: boolean }) {
  return (
    <Dialog title={title} onClose={onCancel}>
      <div className="dim" style={{ lineHeight: 1.5 }}>{text}</div>
      <div className="actions">
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button className={`btn ${danger ? "danger" : "gold"}`} onClick={onConfirm}>
          {confirm}
        </button>
      </div>
    </Dialog>
  );
}

export function Toasts() {
  const toasts = useToasts();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`}>
          {t.text}
          {t.action && (
            <button className="btn small toast-action" onClick={t.action.run}>
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function Loading({ error }: { error?: string | null }) {
  return <div className="page dim">{error ? <span className="bad">{error}</span> : "Loading…"}</div>;
}
