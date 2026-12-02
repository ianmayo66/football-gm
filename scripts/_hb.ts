import { advanceToPhase, createLeague } from "../src/core/league/league";
import { shownOvr } from "../src/core/ratings/ovr";
const L = createLeague("seed5");
const med = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y); return a[Math.floor(a.length / 2)] ?? 0; };
const keys = ["CAR","BCV","BTK","JKM","CTH","TRK","SPM","SFA","AWR","SRR","RLS","SPD"];
const rep = () => { const st = L.teams.map(t => L.players.find(p => p.id === t.depthChart.HB1?.[0])!).filter(p => p && p.position === "HB");
  console.log(L.season, "n", st.length, "OVR", med(st.map(p => shownOvr(p.ovr))), "age", med(st.map(p=>p.age)), keys.map(k => `${k} ${med(st.map(p => (p.ratings as any)[k]))}`).join(" ")); };
rep();
for (let s = 0; s < 10; s++) { advanceToPhase(L, "PRE_OFFSEASON"); advanceToPhase(L, "REGULAR_SEASON"); if (s % 2 === 1) rep(); }
