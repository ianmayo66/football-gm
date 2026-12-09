// Keyboard shortcuts (QA pass 2026-12-09): one key per main screen, Shift+Enter to advance, Ctrl+Z / ⌘Z to
// undo the last move, ? for the list. Keys do nothing while typing in a box or while a pop-up is open.
import { useEffect, useState } from "react";
import { Dialog } from "./Controls";
import { undoNow } from "../actions";
import { client } from "../client";
import { openSearch, SearchDialog } from "./Search";

export const SHORTCUTS: readonly (readonly [string, string, string])[] = [
  ["h", "/", "Home"], ["r", "/roster", "Roster"], ["d", "/depth", "Depth Chart"], ["p", "/practice", "Practice"],
  ["k", "/schedule", "Schedule"], ["s", "/standings", "Standings"], ["l", "/stats", "Stats (league leaders)"], ["t", "/trade", "Trades"],
  ["f", "/fa", "Free Agency"], ["c", "/cap", "Contracts & Cap"], ["u", "/upgrades", "Upgrades"], ["o", "/scouting", "Scouting"],
  ["y", "/draft", "Draft"], ["n", "/news", "News"], ["g", "/settings", "Settings"],
];

/** The key for a screen, for tooltips ("R"), or undefined. */
export function shortcutFor(path: string): string | undefined {
  return SHORTCUTS.find(([, to]) => to === path)?.[0].toUpperCase();
}

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
};
/** A pop-up, show or sim screen is up: screen keys would act behind it. */
const overlayOpen = () => !!document.querySelector(".overlay, [role='dialog'], .sim-screen, .ev-stage, .recap-show");

export function Shortcuts() {
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || typing(e.target)) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z") {
        if (overlayOpen()) return;
        e.preventDefault();
        void client.call("undoInfo").then((info) => info && undoNow());
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/" && !overlayOpen()) {
        e.preventDefault();
        openSearch();
        return;
      }
      if (e.key === "?") {
        e.preventDefault();
        setHelp((h) => !h);
        return;
      }
      if (overlayOpen()) return;
      if (e.key === "Enter" && e.shiftKey) {
        const go = document.querySelector<HTMLButtonElement>("[data-shortcut='advance']");
        if (go && !go.disabled) {
          e.preventDefault();
          go.click();
        }
        return;
      }
      if (e.shiftKey) return;
      const hit = SHORTCUTS.find(([k]) => k === e.key.toLowerCase());
      if (hit) {
        e.preventDefault();
        location.hash = `#${hit[1]}`;
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  if (!help) return <SearchDialog />;
  return (
    <Dialog title="Keyboard shortcuts" onClose={() => setHelp(false)}>
      <table className="tbl shortcut-list">
        <tbody>
          <tr><td><kbd>Shift</kbd> + <kbd>Enter</kbd></td><td>Advance (the big button at the top)</td></tr>
          <tr><td><kbd>/</kbd></td><td>Find a player or team by name</td></tr>
          <tr><td><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Z</kbd></td><td>Undo your last release, signing, trade, tag or staff change</td></tr>
          {SHORTCUTS.map(([k, , label]) => (
            <tr key={k}><td><kbd>{k.toUpperCase()}</kbd></td><td>{label}</td></tr>
          ))}
          <tr><td><kbd>Esc</kbd></td><td>Close a pop-up</td></tr>
          <tr><td><kbd>?</kbd></td><td>Show or hide this list</td></tr>
        </tbody>
      </table>
      <div className="actions"><button className="btn gold" onClick={() => setHelp(false)}>Got it</button></div>
    </Dialog>
  );
}
