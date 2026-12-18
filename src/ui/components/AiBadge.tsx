// Who is writing (specs/15-ai-writer.md section 7d): the on-device AI writer, or the built-in rules,
// with a link to Settings to get the writer.
import { useWriter } from "../ai/writer";

export function AiBadge({ what }: { what: string }) {
  const w = useWriter();
  if (w.installed && w.supported !== false) {
    const label = w.status === "loading" ? `AI writer loading ${Math.round(w.progress * 100)}%` : w.status === "error" ? "AI writer couldn't start · using built-in" : w.busy ? "AI writer is writing…" : "AI writer on";
    return (
      <span className={`ai-badge on${w.busy ? " busy" : ""}${w.status === "error" ? " err" : ""}`} title={`${what} by the language model on this device. Nothing leaves your computer.`}>
        <i aria-hidden="true" />
        {label}
      </span>
    );
  }
  return (
    <a className="ai-badge" href="#/settings?section=ai" title={`${what} by the built-in rules. Download the AI writer in Settings to have a language model do it.`}>
      <i aria-hidden="true" />
      Built-in writer · Get the AI writer
    </a>
  );
}
