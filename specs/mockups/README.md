# UI mockups (approved by Ian, 2026-10-22)

The 9 screens Ian approved on the design canvas, exported as HTML. The Milestone 11 screens match their look: colors, layout, team-color bands and card styles (spec 11).

The files use the design tool's wrapper (`<x-dc>`, `<sc-for>` loops and a `renderVals()` script with sample data), so they don't run on their own. Read the markup for layout and styles and the script for the sample data.

| File | Screen (spec 11) |
| --- | --- |
| Home.dc.html | 5.2 Home Hub, with the team-colored top bar |
| DepthChart.dc.html | 5.5 Depth Chart (view) |
| PlayerCard.dc.html | 5.4 Player Card |
| GamePreview.dc.html | 5.7 Game Preview + Game Plan |
| Trade.dc.html | 5.15 Trades |
| Frenzy.dc.html | 5.14 Free Agency (Frenzy) |
| TrainingCamp.dc.html | 5.18 Training Camp |
| Main.dc.html | 5.11 Stats (League Leaders) |
| Awards.dc.html | 5.19 Awards (in-season races) |

Colors used beyond spec 11 section 2's tokens: info blue #4FB6D6 (picks, scouting, health camp), purple #C08CFF (coach, reveal camp), button border #2C3D5C, row divider #1C2942, dashed border #3A4C6E, dark header #0F1A2E, select background #15223A, bar track #22304A. They live in `src/ui/theme.ts`. Where a mockup and spec 11 differ, see QUESTIONS spec 11 items 19 onward.
