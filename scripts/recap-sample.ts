// Builds one week's recap from a real simmed league and writes it as JSON for the recap show preview.
// Usage: npx tsx scripts/recap-sample.ts [seed] [week] [out.json]
import { writeFileSync } from "node:fs";
import { faceToSvgString } from "facesjs";
import { advanceToPhase, advanceWeek, createLeague } from "../src/core/league/league";
import { ViewContext } from "../src/worker/views/context";
import { recapView } from "../src/worker/views/recap";

const seed = process.argv[2] ?? "recap";
const weeks = Number(process.argv[3] ?? 9);
const out = process.argv[4] ?? "recap-sample.json";
const league = createLeague(seed, { userTeamId: null });
advanceToPhase(league, "REGULAR_SEASON");
advanceToPhase(league, "REGULAR_SEASON");
advanceToPhase(league, "REGULAR_SEASON");
for (let i = 0; i < weeks; i++) advanceWeek(league);
league.userTeamId = "CHI";
const view = recapView(new ViewContext(league));
const svg = (f: unknown) => (f ? faceToSvgString(f as never) : null);
const data = {
  ...view,
  performers: view.performers.map((p) => ({ ...p, face: svg(p.face) })),
  milestones: view.milestones.map((p) => ({ ...p, face: svg(p.face) })),
  draft: { ...view.draft, picks: view.draft.picks.map((p) => ({ ...p, face: svg(p.face) })) },
};
writeFileSync(out, JSON.stringify(data, null, 1));
console.log(`Wrote ${out}: season ${view.season} ${view.label}, ${view.scores.length} games`);
