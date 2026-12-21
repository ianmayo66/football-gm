// Find any player or team (QA pass 2026-12-09): press "/" or the magnifier in the nav row, type part of
// a name, arrow keys to pick, Enter to open.
import { useEffect, useRef, useState } from "react";
import type { SearchView } from "../../worker/views/search";
import { getView } from "../client";
import { Dialog } from "./Controls";
import { hrefOf } from "./Link";

const OPEN_EVENT = "fgm-open-search";
export const openSearch = () => window.dispatchEvent(new Event(OPEN_EVENT));

export function SearchDialog() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [res, setRes] = useState<SearchView | null>(null);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const on = () => (setOpen(true), setQ(""), setRes(null), setSel(0));
    window.addEventListener(OPEN_EVENT, on);
    return () => window.removeEventListener(OPEN_EVENT, on);
  }, []);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    let live = true;
    const t = setTimeout(() => void getView("search", { q }).then((r) => live && (setRes(r), setSel(0))), 90);
    return () => ((live = false), clearTimeout(t));
  }, [q, open]);
  if (!open) return null;
  const hits = res?.hits ?? [];
  // A question rather than a name goes to Ask your front office (specs/11-ui.md section 5.27).
  const ask = () => { setOpen(false); location.hash = `#/ask?q=${encodeURIComponent(q.trim())}`; };
  const go = (i: number) => {
    const h = hits[i];
    if (!h) { if (q.trim().length >= 2) ask(); return; }
    setOpen(false);
    location.hash = hrefOf(h.link);
  };
  return (
    <Dialog title="Find a player or team" onClose={() => setOpen(false)}>
      <input
        ref={input}
        className="search-input"
        type="search"
        placeholder="Type a name: Smith, Boston, Matsuda…"
        aria-label="Player or team name"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") (e.preventDefault(), setSel((s) => Math.min(hits.length - 1, s + 1)));
          else if (e.key === "ArrowUp") (e.preventDefault(), setSel((s) => Math.max(0, s - 1)));
          else if (e.key === "Enter") (e.preventDefault(), go(sel));
        }}
      />
      <ul className="search-hits" role="listbox" aria-label="Matches">
        {q.trim().length < 2 ? (
          <li className="mute">Type at least 2 letters. Active players come first, then free agents, prospects and retired players.</li>
        ) : res && !hits.length ? (
          <li className="on" role="option" aria-selected onClick={ask}><span className="tag">Ask</span><strong>Ask your front office</strong><span className="dim">"{q.trim()}"</span></li>
        ) : (
          hits.map((h, i) => (
            <li key={h.key} role="option" aria-selected={i === sel} className={i === sel ? "on" : ""} onMouseEnter={() => setSel(i)} onClick={() => go(i)}>
              <span className="tag">{h.tag}</span>
              <strong>{h.link.label}</strong>
              <span className="dim">{h.line}</span>
            </li>
          ))
        )}
      </ul>
    </Dialog>
  );
}
