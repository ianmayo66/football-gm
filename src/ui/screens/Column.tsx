// The weekly column (specs/15-ai-writer.md section 5): one of three columnists writes up the week in
// a newspaper layout. With the AI writer on, the model writes it live on this device from the week's
// facts; otherwise the built-in column is shown.
import { useEffect, useState } from "react";
import type { ScreenProps } from ".";
import { readColumn } from "../ai/prompts";
import { aiColumn } from "../ai/tasks";
import { useWriter, writerOn } from "../ai/writer";
import { useView } from "../client";
import { AiBadge } from "../components/AiBadge";
import { FilterBar, Loading } from "../components/Controls";
import { go, href } from "../router";

type Shown = { headline: string; paragraphs: string[]; by: "ai" | "built-in"; live: boolean };

export function Column({ route }: ScreenProps) {
  const w = route.query.get("week");
  const { data: v, error } = useView("column", { week: w ? Number(w) : undefined });
  const writer = useWriter();
  const [shown, setShown] = useState<Shown | null>(null);
  const [nonce, setNonce] = useState(0);

  const on = writer.installed !== null && writer.supported !== false;
  useEffect(() => {
    if (!v) return;
    let stop = false;
    const builtIn: Shown = { headline: v.headline, paragraphs: v.paragraphs, by: "built-in", live: false };
    if (!on) {
      setShown(builtIn);
      return;
    }
    setShown({ headline: "", paragraphs: [], by: "ai", live: true });
    void aiColumn(v, (soFar) => {
      if (stop) return;
      const [head, ...rest] = soFar.replace(/\r/g, "").split("\n");
      const body = rest.join("\n").split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
      setShown({ headline: (head ?? "").replace(/^#+\s*|\*\*/g, "").replace(/^(headline|title)\s*:\s*/i, ""), paragraphs: body, by: "ai", live: true });
    }, nonce > 0).then((c) => {
      if (stop) return;
      setShown(c ? { ...c, by: "ai", live: false } : builtIn);
    });
    return () => void (stop = true);
  }, [v?.key, on, nonce]);

  if (v === null) {
    return (
      <main className="page" style={{ maxWidth: 860 }}>
        <div className="eyebrow">The column</div>
        <h1 className="page-title">No column yet</h1>
        <p className="dim">The columnists write after each week of the regular season.</p>
      </main>
    );
  }
  if (!v || !shown) return <Loading error={error} />;
  const c = v.columnist;
  const initials = c.name.split(" ").map((x) => x[0]).join("");
  const valid = shown.by === "ai" && !shown.live ? readColumn([shown.headline, "", ...shown.paragraphs].join("\n\n")) !== null || shown.paragraphs.length > 0 : true;

  return (
    <main className="page column-page" style={{ maxWidth: 920 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">League columns · {v.season}</div>
          <h1 className="page-title">The column</h1>
        </div>
        <FilterBar
          filters={[{ key: "week", label: "Week", value: String(v.week), options: v.weeks.map((x) => ({ value: String(x), label: `Week ${x}` })) }]}
          onChange={(_, val) => go(href("/column", { week: val }))}
        >
          <AiBadge what="Columns are written" />
        </FilterBar>
      </div>
      <article className="paper-sheet">
        <header className="ledger-mast">
          <span>The League Ledger</span>
          <span className="dim">Week {v.week} · {v.season}</span>
        </header>
        <div className="kicker">{c.column}</div>
        <div className="paper-hl" role="heading" aria-level={2}>{shown.headline || <span className="dim">Writing…</span>}{shown.live && !shown.paragraphs.length && <span className="caret">▍</span>}</div>
        <div className="byline">
          <span className="byline-avatar">{initials}</span>
          <span><b>By {c.name}</b><br /><span className="dim">{shown.by === "ai" ? "Written on your device by the AI writer from this week's results" : "Columnist"}</span></span>
        </div>
        <div className="paper-body">
          {shown.paragraphs.map((p, i) => (
            <p key={i} className={i === 0 ? "dropcap" : undefined}>
              {p}
              {shown.live && i === shown.paragraphs.length - 1 && <span className="caret">▍</span>}
            </p>
          ))}
        </div>
        {!valid && <p className="dim">The AI writer's draft didn't come out right, so here's the built-in column.</p>}
      </article>
      {writerOn() && !shown.live && (
        <div style={{ marginTop: 14, display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button className="btn" onClick={() => setNonce((x) => x + 1)}>Have {c.name.split(" ")[0]} write it again</button>
        </div>
      )}
    </main>
  );
}
