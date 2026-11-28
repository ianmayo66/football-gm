// News (specs/11-ui.md section 5.21): every league news item, newest first, with filter chips.
import type { ScreenProps } from ".";
import type { NewsFilter } from "../../worker/views/news";
import { useView } from "../client";
import { FilterBar, Loading, Pills } from "../components/Controls";
import { Rich } from "../components/Rich";
import { go, href } from "../router";

const TAG: Record<string, { label: string; color: string }> = {
  TRANSACTIONS: { label: "Move", color: "var(--info)" }, COACHING: { label: "Coaching", color: "var(--purple)" }, INJURIES: { label: "Injury", color: "var(--bad)" },
  AWARDS: { label: "Award", color: "var(--accent)" }, DRAFT: { label: "Draft", color: "var(--good)" },
  STORIES: { label: "Story", color: "var(--gold, #E0A33A)" },
};
const GRADE_COLOR: Record<string, string> = { A: "var(--good)", B: "var(--good)", C: "var(--text-soft)", D: "var(--warn, #E87A2E)", F: "var(--bad)" };

export function News({ route }: ScreenProps) {
  const filter = (route.query.get("filter") ?? undefined) as NewsFilter | undefined;
  const page = route.query.get("page");
  const { data: v, error } = useView("news", { filter, page: page ? Number(page) : undefined });
  if (!v) return <Loading error={error} />;
  return (
    <main className="page" style={{ maxWidth: 980 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">League news</div>
          <h1 className="page-title">News</h1>
        </div>
        {v.pages > 1 && (
          <FilterBar
            filters={[{ key: "page", label: "Page", value: String(v.page), options: Array.from({ length: v.pages }, (_, i) => ({ value: String(i), label: `${i * 50 + 1}–${Math.min(v.total, (i + 1) * 50)}` })) }]}
            onChange={(_, p) => go(href("/news", { filter: v.filter, page: p }))}
          />
        )}
      </div>
      <div style={{ marginBottom: 20 }}>
        <Pills label="Filter" value={v.filter} options={v.chips.map((c) => ({ value: c.value as NewsFilter, label: c.label }))} onChange={(f) => go(href("/news", { filter: f }))} />
      </div>
      <section className="panel">
        {v.items.length === 0 && <div className="dim">No news here yet.</div>}
        <ul className="list">
          {v.items.map((n) => (
            <li key={n.key} style={{ display: "grid", gridTemplateColumns: "84px 1fr", gap: 12, alignItems: "baseline", background: n.mine ? "rgba(245,184,61,0.06)" : undefined }}>
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", color: TAG[n.category]?.color }}>{n.tag ?? TAG[n.category]?.label}</span>
              <span>
                <span className="mute" style={{ fontSize: 13 }}>{n.when}</span>
                <br />
                {n.grade && <span className="num" style={{ fontWeight: 800, color: GRADE_COLOR[n.grade], marginRight: 8 }}>{n.grade}</span>}
                <Rich parts={n.parts} />
                {n.detail && <div className="dim" style={{ fontSize: 14, marginTop: 2 }}>{n.detail}</div>}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
