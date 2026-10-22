// Settings (specs/11-ui.md section 5.22). Auto-manage comes first (Ian's M11 step 3 review); the
// rest of the section is built in step 6.
import type { ScreenProps } from ".";
import { act, useView } from "../client";
import { run } from "../actions";
import { Loading } from "../components/Controls";

export function Settings(_: ScreenProps) {
  const { data: v, error } = useView("settings");
  if (!v) return <Loading error={error} />;
  return (
    <main className="page" style={{ maxWidth: 860 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">League &amp; sim options</div>
          <h1 className="page-title">Settings</h1>
        </div>
      </div>
      <section className="panel">
        <h2 style={{ fontSize: 22, marginBottom: 12 }}>Auto-manage</h2>
        <label style={{ display: "flex", gap: 14, alignItems: "flex-start", cursor: "pointer" }}>
          <input
            type="checkbox"
            style={{ width: 22, height: 22, marginTop: 2 }}
            checked={v.autoUpgrade}
            disabled={!v.hasTeam}
            onChange={(e) => run(() => act("setAutoUpgrade", e.target.checked), e.target.checked ? "The game now spends your players' upgrade points" : "Your players now save their upgrade points for you")}
          />
          <span>
            <strong style={{ color: "#fff", fontSize: 16 }}>Auto-spend my players' upgrade points</strong>
            <div className="dim" style={{ marginTop: 4, lineHeight: 1.5 }}>
              On: each point is spent as soon as it's earned, the way AI teams spend theirs (main archetype most of the time). Off: points wait for you; the Roster marks players with points and the Player Card's Upgrade button spends them.
            </div>
          </span>
        </label>
      </section>
    </main>
  );
}
