// Placeholder Home Hub until step 2 (specs/11-ui.md section 5.2).
import type { ScreenProps } from ".";

export function Home({ onCloseLeague }: ScreenProps) {
  return (
    <main className="page">
      <div className="eyebrow">Home</div>
      <h1 className="page-title">Home Hub</h1>
      <p className="dim">The full Home Hub arrives in step 2.</p>
      <button className="btn" onClick={onCloseLeague}>
        Back to leagues
      </button>
    </main>
  );
}
