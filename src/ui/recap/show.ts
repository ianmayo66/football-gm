// The weekly recap show (specs/11-ui.md section 3c): one regular-season week told as a short broadcast.
// Ten segments play in order over a light-beam stage; the viewer can skip, pause, jump to any segment
// and change the sound. Plain DOM and canvas rather than React, because nearly everything here is
// timed animation driven by one clock.
import { display, type FaceConfig } from "facesjs";
import type { RecapView } from "../../worker/views/recap";
import { recapPrefs, setRecapPrefs, type RecapPrefs } from "./prefs";
import { createRecapAudio } from "./audio";
import { voiceClip, voiceReady, type VoiceClip } from "./voice";

interface Segment {
  id: string;
  name: string;
  dur: number;
  quick?: boolean;
  quickDur?: number;
  tint: string;
  last?: boolean;
  line: () => string;
  render: () => string;
  enter?: () => void;
  tick?: (t: number) => void;
}

export interface RecapHandle {
  destroy(): void;
}

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen"];
const say = (n: number) => WORDS[n] ?? String(n);
const POS_NAME: Record<string, string> = {
  QB: "quarterback", HB: "running back", FB: "fullback", WR: "receiver", TE: "tight end", LT: "left tackle", LG: "guard", C: "center", RG: "guard", RT: "right tackle",
  LE: "edge rusher", RE: "edge rusher", DT: "defensive tackle", MIKE: "linebacker", WILL: "linebacker", SAM: "linebacker", CB: "cornerback", FS: "safety", SS: "safety", K: "kicker", P: "punter",
};

const ICON_PAUSE = '<path d="M3 2h4v12H3zM9 2h4v12H9z"/>';
const ICON_PLAY = '<path d="M3 1.5v13l11-6.5z"/>';
const ICON_SOUND = '<path d="M2 6h3l4-3v10l-4-3H2z"/><path d="M11 5.5a3.5 3.5 0 010 5M12.5 3.5a6 6 0 010 9" stroke="currentColor" fill="none" stroke-width="1.4"/>';
const ICON_MUTED = '<path d="M2 6h3l4-3v10l-4-3H2z"/><path d="M11 6l4 4M15 6l-4 4" stroke="currentColor" stroke-width="1.4"/>';

export function mountRecap(root: HTMLElement, D: RecapView, opts: { onClose: () => void }): RecapHandle {
  let P: RecapPrefs = recapPrefs();
  const user = D.userTeam ?? "";
  const T = (ab: string) => D.teams[ab]!;
  // Faces are drawn by facesjs into placeholders after each piece of the show is put on screen.
  const faces: FaceConfig[] = [];
  const faceSlot = (f: unknown) => {
    if (!f) return "";
    faces.push(f as FaceConfig);
    return ` data-fid="${faces.length - 1}"`;
  };
  const drawFaces = (el: Element | null) => {
    el?.querySelectorAll<HTMLElement>("[data-fid]").forEach((n) => {
      const f = faces[Number(n.dataset.fid)];
      n.removeAttribute("data-fid");
      if (f) { try { display(n, f); } catch { /* a face that can't draw stays blank */ } }
    });
  };
  const audio = createRecapAudio(() => P);
  let voiceEl: HTMLAudioElement | null = null;
  let muted = false;

  root.className = "recap-show";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", `Week ${D.week} recap`);
  root.innerHTML = `
    <canvas class="rc-stage" aria-hidden="true"></canvas>
    <div class="vignette"></div>
    <div class="bug"><span class="mark">The Weekly</span><span class="wk"><i class="live"></i><span>Week ${D.week}</span></span></div>
    <button class="skip rc-skip" type="button">Skip recap ✕</button>
    <div class="screen"><div class="screen-in rc-screen"></div></div>
    <div class="wipe rc-wipe"></div>
    <div class="lower rc-lower" aria-live="polite"></div>
    <div class="controls">
      <div class="chapters rc-chapters"></div>
      <div class="cbar">
        <button class="ib rc-prev" type="button" aria-label="Previous segment"><svg viewBox="0 0 16 16"><path d="M3 2h2v12H3zM14 2v12L6 8z"/></svg></button>
        <button class="ib rc-play" type="button" aria-label="Pause"><svg viewBox="0 0 16 16" class="rc-play-ico">${ICON_PAUSE}</svg></button>
        <button class="ib rc-next" type="button" aria-label="Next segment"><svg viewBox="0 0 16 16"><path d="M11 2h2v12h-2zM2 2v12l8-6z"/></svg></button>
        <span class="vol"><button class="ib rc-mute" type="button" aria-label="Mute"><svg viewBox="0 0 16 16" class="rc-mute-ico">${ICON_SOUND}</svg></button><input type="range" class="rc-vol" min="0" max="100" step="5" aria-label="Volume"></span>
        <button class="ib rc-voice" type="button" aria-pressed="false">Voice</button>
        <button class="ib rc-caps" type="button" aria-pressed="true">CC</button>
        <span class="spacer"></span>
        <span class="clock num rc-clock"></span>
      </div>
    </div>`;
  const $ = <E extends Element = HTMLElement>(s: string) => root.querySelector(s) as E;
  const screen = $(".rc-screen");

  // --- stage: stadium light beams through haze ---
  const cv = $<HTMLCanvasElement>(".rc-stage");
  const cx = cv.getContext("2d");
  let W = 0, H = 0, DPR = 1, tint = "#f1d39a", stageT = 0, flare = 0;
  const resize = () => {
    W = innerWidth; H = innerHeight;
    DPR = Math.min(2, devicePixelRatio || 1) * (W < 700 ? 0.75 : 1);
    cv.width = W * DPR; cv.height = H * DPR;
  };
  resize();
  addEventListener("resize", resize);
  const motes = Array.from({ length: 90 }, (_, i) => ({ x: (i * 0.6180339) % 1, y: (i * 0.3819) % 1, z: 0.3 + ((i * 7) % 10) / 14, s: 0.5 + ((i * 13) % 7) / 6 }));
  const hexA = (h: string, a: number) => { const n = parseInt(h.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
  const drawStage = (dt: number) => {
    if (!cx) return;
    stageT += dt;
    cx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const g = cx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#07080b"); g.addColorStop(0.65, "#040506"); g.addColorStop(1, "#0a0d0c");
    cx.fillStyle = g; cx.fillRect(0, 0, W, H);
    const tg = cx.createRadialGradient(W / 2, H * 1.15, 10, W / 2, H * 1.15, H * 0.9);
    tg.addColorStop(0, "rgba(46,90,59,.35)"); tg.addColorStop(1, "rgba(46,90,59,0)");
    cx.fillStyle = tg; cx.fillRect(0, 0, W, H);
    cx.globalCompositeOperation = "lighter";
    [0.08, 0.32, 0.68, 0.92].forEach((bx, i) => {
      const sx = bx * W, sy = -20;
      const ang = Math.PI / 2 + Math.sin(stageT * 0.18 + i * 1.7) * 0.28 + (bx - 0.5) * -0.6;
      const len = H * 1.35, spread = 0.11 + 0.03 * Math.sin(stageT * 0.3 + i);
      const ex1 = sx + Math.cos(ang - spread) * len, ey1 = sy + Math.sin(ang - spread) * len;
      const ex2 = sx + Math.cos(ang + spread) * len, ey2 = sy + Math.sin(ang + spread) * len;
      const bg = cx.createLinearGradient(sx, sy, (ex1 + ex2) / 2, (ey1 + ey2) / 2);
      const a = (i % 2 ? 0.07 : 0.1) + flare * 0.12;
      const c = i % 2 ? "#cfe0ff" : tint;
      bg.addColorStop(0, hexA(c, a * 1.6)); bg.addColorStop(0.5, hexA(c, a * 0.5)); bg.addColorStop(1, "rgba(0,0,0,0)");
      cx.fillStyle = bg; cx.beginPath(); cx.moveTo(sx, sy); cx.lineTo(ex1, ey1); cx.lineTo(ex2, ey2); cx.closePath(); cx.fill();
      const hg = cx.createRadialGradient(sx, 6, 0, sx, 6, 70 + flare * 60);
      hg.addColorStop(0, `rgba(255,248,230,${0.55 + flare * 0.4})`); hg.addColorStop(1, "rgba(255,248,230,0)");
      cx.fillStyle = hg; cx.fillRect(sx - 140, -60, 280, 200);
    });
    for (const m of motes) {
      const x = ((m.x + stageT * 0.006 * m.z) % 1) * W, y = ((m.y + Math.sin(stageT * 0.2 + m.x * 9) * 0.02 + 1) % 1) * H;
      cx.fillStyle = `rgba(255,240,210,${0.05 + 0.1 * m.z})`;
      cx.beginPath(); cx.arc(x, y, m.s * m.z * 1.4, 0, Math.PI * 2); cx.fill();
    }
    cx.globalCompositeOperation = "source-over";
    flare = Math.max(0, flare - dt * 1.2);
  };

  // --- helpers ---
  const sw = (ab: string) => `<i class="sw" style="background:${T(ab).colors[0]};box-shadow:inset 0 -5px 0 ${T(ab).colors[1]}"></i>`;
  const face = (f: unknown) => `<div class="face"${faceSlot(f)}></div>`;
  const move = (rank: number, prev: number | null) => (prev == null ? `<span class="mv new">NEW</span>` : prev > rank ? `<span class="mv up">▲${prev - rank}</span>` : prev < rank ? `<span class="mv down">▼${rank - prev}</span>` : `<span class="mv same">–</span>`);
  const fmt = (v: number) => (Number.isInteger(v) ? v.toLocaleString("en-US") : v.toFixed(1));
  const title = (kick: string, h: string) => `<div class="seg-title"><h2>${esc(h)}</h2><span class="rule"></span><span class="kick">${esc(kick)}</span></div>`;
  const nick = (ab: string) => T(ab).name;
  const theNick = (ab: string) => `the ${T(ab).name}`;
  type Score = RecapView["scores"][number];
  const winOf = (s: Score) => (s.homeScore >= s.awayScore ? s.home : s.away);
  const loseOf = (s: Score) => (s.homeScore >= s.awayScore ? s.away : s.home);
  // "9-0" spoken as "nine and oh"; text as the host says it: no initials, "TDs" in full, "32-26" as "32 to 26".
  const rec = (r: string) => r.split("-").map((n) => (n === "0" ? "oh" : n)).join(" and ");
  const talk = (s: string) => s.replace(/at (\d+)-(\d+)/g, (_, w: string, l: string) => `at ${rec(`${w}-${l}`)}`).replace(/\b[A-Z]\. (?=[A-Z])/g, "").replace(/\bTDs\b/g, "touchdowns").replace(/\bTD\b/g, "touchdown").replace(/(\d+)-(\d+)/g, "$1 to $2");
  const spoken = (line: string) => line.split(" · ").map((part) => {
    const m = /^(\d+)\/(\d+), (\d+) yds, (\d+) TD/.exec(part);
    if (m) return `${m[1]} of ${m[2]} for ${m[3]} yards and ${plural(+m[4]!, "touchdown")}`;
    return part.replace(/(\d+) rush, (\d+) yds/, "$2 rushing yards on $1 carries").replace(/(\d+) rec, (\d+) yds/, "$1 catches for $2 yards").replace(/, (\d+) TD/, (_, n: string) => ` and ${plural(+n, "touchdown")}`).replace(/(\d+) tkl/, "$1 tackles").replace(/(\d+) FF/, "$1 forced fumble").replace(/INT/, "interceptions");
  }).join(", plus ");
  const tagCount = (t: string) => D.scores.filter((s) => s.tag === t).length;
  const gowScore = D.gameOfWeek ? D.scores.find((s) => s.id === D.gameOfWeek!.id) ?? null : null;
  const mine = D.scores.find((s) => s.user);
  const mineLine = mine ? (() => {
    const home = mine.home === user;
    const us = home ? mine.homeScore : mine.awayScore, them = home ? mine.awayScore : mine.homeScore;
    return { res: us > them ? "W" : us < them ? "L" : "T", us, them, opp: home ? mine.away : mine.home, home };
  })() : null;
  const q = <E extends Element = HTMLElement>(s: string) => screen.querySelector(s) as E | null;

  // --- the segments ---
  const scoreOrder = [...D.scores].sort((a, b) => Number(b.user) - Number(a.user));
  let shownScore = -1, dings = 0, curPerf = -1, curMs = -1, picksShown = 0;
  const ALL: Segment[] = [
    {
      id: "open", name: "Open", dur: 5.5, quick: true, quickDur: 4, tint: "#f1d39a",
      line: () => `Welcome in to The Weekly! Week ${D.week} is in the books. ${say(D.scores.length).replace(/^./, (c) => c.toUpperCase())} games${tagCount("Overtime") ? ", overtime drama" : ""}${tagCount("Blowout") ? ", a couple of beatdowns" : ""}, and some monster performances. Let's get into it!`,
      render: () => `<div class="open"><div class="eyebrow">Around the league</div><h1>The Weekly</h1><div class="wkline">Week ${D.week} · ${D.season} season</div><div class="meta">${plural(D.scores.length, "game")}${tagCount("Overtime") ? " · " + plural(tagCount("Overtime"), "overtime game") : ""} · ${plural(tagCount("Blowout"), "blowout")}</div></div>`,
      enter: () => { audio.boom(); audio.roar(); flare = 1; },
    },
    {
      id: "scores", name: "Scores", dur: 15, quick: true, quickDur: 11, tint: "#cfe0ff",
      line: () => {
        const parts = ["Let's run through the scores!"];
        if (mineLine) parts.push(mineLine.res === "W" ? `Your ${nick(user)} handled business, ${mineLine.us} to ${mineLine.them} ${mineLine.home ? "over" : "at"} ${theNick(mineLine.opp)}.` : mineLine.res === "L" ? `Tough one for your ${nick(user)}, falling ${mineLine.them} to ${mineLine.us} ${mineLine.home ? "to" : "at"} ${theNick(mineLine.opp)}.` : `Your ${nick(user)} and ${theNick(mineLine.opp)} play to a ${mineLine.us}-all tie.`);
        const ot = D.scores.find((s) => s.tag === "Overtime");
        if (ot) parts.push(`In ${T(winOf(ot)).city}, the ${nick(winOf(ot))} survive the ${nick(loseOf(ot))} in overtime, ${Math.max(ot.homeScore, ot.awayScore)} to ${Math.min(ot.homeScore, ot.awayScore)}!`);
        const big = [...D.scores].sort((a, b) => Math.abs(b.homeScore - b.awayScore) - Math.abs(a.homeScore - a.awayScore))[0];
        if (big && big !== ot && big.homeScore !== big.awayScore) parts.push(`And the ${nick(winOf(big))} absolutely rolled the ${nick(loseOf(big))}, ${Math.max(big.homeScore, big.awayScore)} to ${Math.min(big.homeScore, big.awayScore)}. Not even close!`);
        return parts.join(" ");
      },
      render: () => title(`Week ${D.week} finals`, "Scores around the league") + `<div class="scores">${scoreOrder.map((s, i) => {
        const aw = s.awayScore > s.homeScore, hw = s.homeScore > s.awayScore;
        const chip = s.tag ? `<span class="chip ${s.tag === "Overtime" || s.tag === "Upset" || s.tag === "Comeback" ? "hot" : ""}">${esc(s.tag)}</span>` : "";
        return `<div class="tile ${s.user ? "mine" : ""}" style="animation-delay:${0.25 + i * 0.32}s">
          <div class="tline ${hw ? "lost" : ""}">${sw(s.away)}<span class="nm">${s.away}<small>${esc(T(s.away).name)} ${T(s.away).record}</small></span><span class="sc num">${s.awayScore}</span></div>
          <div class="tline ${aw ? "lost" : ""}">${sw(s.home)}<span class="nm">${s.home}<small>${esc(T(s.home).name)} ${T(s.home).record}</small></span><span class="sc num">${s.homeScore}</span></div>
          <div class="tfoot">Final${s.ot ? " / OT" : ""} ${chip}${s.user ? '<span class="chip">Your game</span>' : ""}</div></div>`;
      }).join("")}</div><div class="ticker"></div>`,
      enter: () => { shownScore = -1; dings = 0; },
      tick: (t) => {
        const i = Math.min(scoreOrder.length - 1, Math.floor(Math.max(0, t - 0.4) / 1.15));
        if (i !== shownScore && t > 0.4 && scoreOrder[i]) {
          shownScore = i;
          const s = scoreOrder[i]!;
          const tk = q(".ticker");
          if (tk) tk.innerHTML = `<b>${s.away} at ${s.home}</b><span>${esc(s.headline)}</span>`;
        }
        const n = Math.floor((t - 0.25) / 0.32) + 1;
        while (dings < Math.min(n, scoreOrder.length)) {
          const s = scoreOrder[dings]!;
          if (s.user || s.tag === "Overtime") audio.ding(true);
          dings++;
        }
      },
    },
    {
      id: "gow", name: "Game of the week", dur: 12, tint: "#f1d39a",
      line: () => (gowScore ? `Our game of the week, and what a game it was! ${talk(gowScore.headline)} The ${nick(winOf(gowScore))} move to ${rec(T(winOf(gowScore)).record)}!` : ""),
      render: () => {
        if (!gowScore || !D.gameOfWeek) return "";
        const g = D.gameOfWeek, s = gowScore;
        const bq = g.byQuarter;
        const periods = bq.away.map((_, i) => (i < 4 ? String(i + 1) : i === 4 ? "OT" : `OT${i - 3}`));
        const rows = ([["away", s.away, s.awayScore], ["home", s.home, s.homeScore]] as const)
          .map(([k, ab, tot]) => `<tr><td>${ab}</td>${bq[k].map((v, i) => `<td class="q" style="animation-delay:${0.8 + i * 0.45}s">${v}</td>`).join("")}<td class="t q" style="animation-delay:${0.8 + bq[k].length * 0.45}s">${tot}</td></tr>`).join("");
        const side = (ab: string, won: boolean, home: boolean) => `<div class="gside${home ? " home" : ""}"><span class="city">${esc(T(ab).city)}</span><span class="nick" style="color:${won ? "var(--rc-text)" : "var(--rc-dim)"}">${esc(T(ab).name)}</span><span class="rec">${T(ab).record}</span></div>`;
        return title(s.tag ?? "Final", "Game of the week") + `<div class="gow">
          <div class="gow-board">${side(s.away, s.awayScore > s.homeScore, false)}
            <div><div class="gscore num"><span class="gs-a">0</span><span class="dash">–</span><span class="gs-h">0</span></div>${s.ot ? '<span class="gscore"><span class="ot" style="width:100%">Final · Overtime</span></span>' : ""}</div>
            ${side(s.home, s.homeScore > s.awayScore, true)}</div>
          <div class="linescore"><table class="num"><thead><tr><th></th>${periods.map((p) => `<th>${p}</th>`).join("")}<th>T</th></tr></thead><tbody>${rows}</tbody></table></div>
          <div class="gow-head a" style="animation-delay:2.6s">${esc(s.headline)}</div>
          <div class="gleaders">${g.leaders.slice(0, 4).map((l, i) => `<div class="a" style="animation-delay:${3.2 + i * 0.25}s"><b>${esc(l.cat)}</b><span>${s.away}: ${esc(l.away)}</span><span>${s.home}: ${esc(l.home)}</span></div>`).join("")}</div>
        </div>`;
      },
      tick: (t) => {
        if (!gowScore) return;
        const e = 1 - Math.pow(1 - Math.min(1, t / 2.4), 3);
        const a = q(".gs-a"), h = q(".gs-h");
        if (a) a.textContent = String(Math.round(gowScore.awayScore * e));
        if (h) h.textContent = String(Math.round(gowScore.homeScore * e));
      },
    },
    {
      id: "performers", name: "Top performances", dur: 17, quick: true, quickDur: 11, tint: "#f1d39a",
      line: () => {
        const p = D.performers;
        if (!p[0]) return "";
        return `Top performances, and ${p[0].name} was on fire! ${spoken(p[0].line)}. ${p[0].game.startsWith("W") ? "Get that man a game ball!" : "In a losing effort, but wow."}${p.length > 2 ? ` Big days too for ${p.slice(1, 3).map((x) => x.name).join(" and ")}.` : ""}`;
      },
      render: () => title(`Week ${D.week}`, "Top performances") + `<div class="perf"><div class="hero"></div><div class="queue">${D.performers.map((p, i) => `<div class="qrow" data-i="${i}"><span class="r">${i + 1}</span>${face(p.face)}<div class="t"><b>${esc(p.name)}</b><span>${p.pos} · ${p.team} · ${esc(p.line)}</span></div></div>`).join("")}</div></div>`,
      enter: () => { curPerf = -1; },
      tick: (t) => {
        const n = D.performers.length;
        if (!n) return;
        const i = Math.min(n - 1, Math.floor(t / (durOf(segById("performers")) / n)));
        if (i === curPerf) return;
        curPerf = i;
        const p = D.performers[i]!;
        const res = p.game.split(" ")[0];
        const hero = q(".hero");
        if (hero) hero.innerHTML = `<div class="hero-card" style="--tc:${T(p.team).colors[0]}"><div class="facebox" data-num="${i + 1}">${face(p.face)}</div><div class="info"><span class="rankbadge">No. ${i + 1} · ${esc(T(p.team).city)} ${esc(T(p.team).name)}</span><span class="pname">${esc(p.name)}</span><span class="pmeta">${p.pos} · ${p.team}</span><span class="pline">${esc(p.line)}</span><span class="pgame"><b class="${res === "L" ? "l" : ""}">${esc(p.game)}</b></span></div></div>`;
        drawFaces(hero);
        screen.querySelectorAll<HTMLElement>(".qrow").forEach((r) => {
          const k = Number(r.dataset.i);
          r.classList.toggle("on", k === i);
          r.classList.toggle("done", k < i);
        });
        if (i > 0) audio.whoosh();
      },
    },
    {
      id: "leaders", name: "League leaders", dur: 13, quick: true, quickDur: 9, tint: "#cfe0ff",
      line: () => {
        const pa = D.leaders[0], sk = D.leaders[3];
        const top = pa?.rows[0];
        if (!top) return "";
        const parts = [`${top.name} ${top.prev === 1 ? "is still the man under center" : "takes over the top spot"}, leading the league with ${fmt(top.value)} passing yards.`];
        const riser = D.leaders.flatMap((b) => b.rows.map((r) => ({ ...r, b }))).filter((r) => r.prev && r.prev - r.rank >= 3).sort((a, b) => (b.prev! - b.rank) - (a.prev! - a.rank))[0];
        if (riser) parts.push(`Watch out for ${riser.name}, rocketing up ${riser.prev! - riser.rank} spots to number ${riser.rank} in ${riser.b.title.toLowerCase()}!`);
        if (sk?.rows[0]) parts.push(`And ${sk.rows[0].name} is wrecking games, tops in the league with ${fmt(sk.rows[0].value)} sacks.`);
        return parts.join(" ");
      },
      render: () => title(`Through week ${D.week}`, "League leaders") + `<div class="boards">${D.leaders.map((b, bi) => {
        const max = b.rows[0]?.value || 1;
        return `<div class="board" style="animation-delay:${0.3 + bi * 0.35}s"><h3>${esc(b.title)}</h3>${b.rows.map((r, i) => `<div class="brow"><span class="rk num">${r.rank}</span><span class="bar"><i style="width:${Math.max(18, (r.value / max) * 100)}%;--tc:${T(r.team).colors[0]};animation-delay:${0.5 + bi * 0.35 + i * 0.12}s"></i><span>${esc(r.name)}<small>${r.team}</small></span></span><span class="v num">${fmt(r.value)}</span>${move(r.rank, r.prev)}</div>`).join("")}</div>`;
      }).join("")}</div>`,
    },
    {
      id: "milestones", name: "Milestones", dur: 15, tint: "#f1d39a",
      line: () => (D.milestones.length ? `Milestone alert! ${D.milestones.slice(0, 3).map((m) => `${m.name}, ${m.big} ${m.text.split(/[.:]/)[0]!.replace(/,.*/, "")}!`).join(" ")} Hats off, fellas.` : ""),
      render: () => title("This week", "Milestones") + `<div class="ms-slot"></div>`,
      enter: () => { curMs = -1; },
      tick: (t) => {
        const n = D.milestones.length;
        if (!n) return;
        const each = durOf(segById("milestones")) / n, i = Math.min(n - 1, Math.floor(t / each)), local = t - i * each;
        const m = D.milestones[i]!;
        if (i !== curMs) {
          curMs = i;
          const [what = "", ...rest] = m.text.split(/(?<=\.)\s|:\s/);
          const slot = q(".ms-slot");
          if (slot) slot.innerHTML = `<div class="ms"><div class="ms-num num">0</div><div class="ms-what">${esc(what.replace(/\.$/, ""))}</div><div class="ms-who" style="--tc:${T(m.team).colors[0]}">${face(m.face)}<div><b>${esc(m.name)}</b><span>${m.pos} · ${esc(T(m.team).city)} ${esc(T(m.team).name)}</span></div></div><div class="ms-detail">${esc(rest.join(" "))}</div><div class="ms-dots">${D.milestones.map((_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("")}</div></div>`;
          drawFaces(slot);
          audio.ding(false); audio.roar(); flare = 0.6;
        }
        const target = parseInt(m.big.replace(/,/g, ""), 10) || 0;
        const e = 1 - Math.pow(1 - Math.min(1, local / 1.2), 3);
        const el = q(".ms-num");
        if (el) el.textContent = Math.round(target * e).toLocaleString("en-US");
      },
    },
    {
      id: "stories", name: "Storylines", dur: 11, tint: "#cfe0ff",
      line: () => {
        const picked = D.storylines.filter((s, i, all) => all.findIndex((x) => x.kind === s.kind) === i).slice(0, 2);
        return picked.length ? `Around the league. ${picked.map((s) => talk(s.text).replace(/^(?!The )([A-Z][a-z]+ )(beat|are|fall)/, "The $1$2")).join(" And, ").replace(/And, The/, "And, the")}` : "";
      },
      render: () => title("Around the league", "Storylines") + `<div class="stories">${D.storylines.slice(0, 4).map((s, i) => `<div class="story" style="animation-delay:${0.4 + i * 1.6}s"><span class="k">${esc(s.kind.toLowerCase())}</span><div><p>${esc(s.text)}</p>${s.detail ? `<small>${esc(s.detail)}</small>` : ""}</div></div>`).join("")}</div>`,
    },
    {
      id: "power", name: "Power rankings", dur: 12, tint: "#f1d39a",
      line: () => {
        const top = D.power[0];
        if (!top) return "";
        const climb = [...D.power].sort((a, b) => (b.prev - b.rank) - (a.prev - a.rank))[0]!;
        const fall = [...D.power].sort((a, b) => (a.prev - a.rank) - (b.prev - b.rank))[0]!;
        let s = `Power rankings! The ${nick(top.team)} ${/-0$/.test(top.record) ? `are perfect at ${rec(top.record)}, and they` : `are ${rec(top.record)} and`} ${top.prev === 1 ? "stay" : "climb to"} number one.`;
        if (climb.prev - climb.rank > 0) s += ` Biggest mover? The ${nick(climb.team)}, jumping ${climb.prev - climb.rank} spots to number ${climb.rank}!`;
        if (fall.rank - fall.prev > 0) s += ` And the ${nick(fall.team)} take a tumble, down ${fall.rank - fall.prev} to number ${fall.rank}.`;
        return s;
      },
      render: () => {
        const rows = D.power.map((p) => `<div class="prow" style="animation-delay:${0.3 + (D.power.length - p.rank) * 0.28}s"><span class="r num">${p.rank}</span>${sw(p.team)}<div class="t"><b>${esc(T(p.team).name)}<small>${p.record}</small></b><span>${esc(p.note)}</span></div>${move(p.rank, p.prev)}</div>`);
        const half = Math.ceil(rows.length / 2);
        const two: string[] = [];
        for (let i = 0; i < half; i++) two.push(rows[i]!, rows[i + half] ?? "");
        return title(`Top ${D.power.length}`, "Power rankings") + `<div class="power">${matchMedia("(max-width: 760px)").matches ? rows.join("") : two.join("")}</div>`;
      },
    },
    {
      id: "draft", name: "Draft preview", dur: 13, quick: true, quickDur: 8, tint: "#cfe0ff",
      line: () => {
        const p = D.draft.picks[0];
        if (!p || !p.name) return "";
        return `Now let's look ahead to the draft. If the season ended today, ${theNick(p.team)} would be on the clock, and the top name on the board is ${p.name}, a ${POS_NAME[p.pos] ?? p.pos} out of ${p.college}.${D.draft.headlines[0] ? ` Scouts are calling it ${D.draft.headlines[0].toLowerCase()}.` : ""}`;
      },
      render: () => title("If the season ended today", "Draft preview") + `<div class="draft-heads">${D.draft.headlines.map((h, i) => `<span style="animation-delay:${0.4 + i * 0.25}s">${esc(h)}</span>`).join("")}</div><div class="picks">${D.draft.picks.map((p, i) => `<div class="pick" style="--tc:${T(p.team).colors[0]};animation-delay:${1 + i * 0.9}s"><div class="top"><span class="no num">${p.pick}</span><span class="tm">${p.team}<small>${p.record}</small></span></div>${face(p.face)}<div class="pi"><span class="pos">${p.pos}</span><b>${esc(p.name)}</b><span>${esc(p.college)}</span><span class="num">${esc(p.build)} · 40: ${p.forty}</span></div></div>`).join("")}</div>`,
      enter: () => { picksShown = 0; },
      tick: (t) => {
        const n = Math.floor((t - 1) / 0.9) + 1;
        while (picksShown < Math.min(n, D.draft.picks.length)) { picksShown++; audio.ding(picksShown === 1); }
      },
    },
    {
      id: "signoff", name: "Your next game", dur: 8, quick: true, quickDur: 6, tint: "#f1d39a", last: true,
      line: () => (D.nextUp && user ? `Next up for your ${nick(user)}: ${D.nextUp.home === user ? `${theNick(D.nextUp.away)} come to town` : `a trip to see ${theNick(D.nextUp.home)}`} in ${D.nextUp.label.toLowerCase()}. That's your Weekly. We'll see you next week!` : "That's your Weekly. We'll see you next week!"),
      render: () => {
        const n = D.nextUp;
        const name = (ab: string) => `<span style="color:${ab === user ? "var(--rc-gold-hot)" : "var(--rc-text)"}">${esc(T(ab).name)}</span>`;
        return `<div class="signoff"><div class="kick2">${n ? `Next up · ${esc(n.label)}` : "That's the week"}</div>${n ? `<div class="vs">${name(n.away)}<small>at</small>${name(n.home)}</div><p>${esc(T(n.away).city)} ${T(n.away).record} · ${esc(T(n.home).city)} ${T(n.home).record}. ${esc(n.note)}</p>` : ""}<div class="row"><button class="btn gold" type="button" data-act="close">Done</button><button class="btn ghost" type="button" data-act="replay">Watch again</button></div></div>`;
      },
      enter: () => { flare = 0.8; },
    },
  ];
  // A segment with nothing to show this week (no milestones, no storylines) is left out.
  const hasContent: Record<string, boolean> = { gow: !!gowScore, performers: D.performers.length > 0, leaders: D.leaders.some((b) => b.rows.length), milestones: D.milestones.length > 0, stories: D.storylines.length > 0, power: D.power.length > 0, draft: D.draft.picks.some((p) => p.name) };
  const segById = (id: string) => ALL.find((s) => s.id === id)!;

  // --- player ---
  let list: Segment[] = [];
  let idx = 0, segT = 0, playing = false, raf = 0, lastFrame = 0;
  const clip = (s: Segment): VoiceClip | null => (P.voice && !muted ? voiceClip(P.host, D, s.id, s.line()) : null);
  // A segment lasts its own length, or longer if the host is still talking.
  const durOf = (s: Segment) => {
    const base = P.length === "quick" ? s.quickDur ?? s.dur : s.dur;
    const c = clip(s);
    return c ? Math.max(base, c.seconds + 1) : base;
  };
  const stopVoice = () => { if (voiceEl) { voiceEl.pause(); voiceEl = null; } audio.duck(false); };
  const speak = (s: Segment) => {
    stopVoice();
    const c = clip(s);
    if (!c || P.volume === 0) return;
    const el = new Audio(c.src);
    el.volume = Math.min(1, P.volume / 60);
    el.onplay = () => audio.duck(true);
    el.onended = () => audio.duck(false);
    voiceEl = el;
    el.play().catch(() => undefined);
  };
  const chapters = $(".rc-chapters");
  const buildChapters = () => {
    chapters.innerHTML = list.map((s, i) => `<button type="button" data-i="${i}" aria-label="Go to ${esc(s.name)}"><i><b></b></i><span>${esc(s.name)}</span></button>`).join("");
    chapters.querySelectorAll<HTMLButtonElement>("button").forEach((b) => b.addEventListener("click", () => go(Number(b.dataset.i))));
  };
  const mm = (x: number) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;
  const paintChapters = () => {
    chapters.querySelectorAll<HTMLButtonElement>("button").forEach((b, i) => {
      b.classList.toggle("on", i === idx);
      b.querySelector("b")!.style.transform = `scaleX(${i < idx ? 1 : i > idx ? 0 : Math.min(1, segT / durOf(list[i]!))})`;
    });
    const total = list.reduce((a, s) => a + durOf(s), 0);
    const done = list.slice(0, idx).reduce((a, s) => a + durOf(s), 0) + Math.min(segT, durOf(list[idx]!));
    $(".rc-clock").textContent = `${mm(done)} / ${mm(total)}`;
  };
  const paintPlay = () => {
    root.classList.toggle("paused", !playing);
    $(".rc-play").setAttribute("aria-label", playing ? "Pause" : "Play");
    $(".rc-play-ico").innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
  };
  const paintSound = () => {
    $(".rc-mute").setAttribute("aria-label", muted ? "Unmute" : "Mute");
    $(".rc-mute-ico").innerHTML = muted || P.volume === 0 ? ICON_MUTED : ICON_SOUND;
    $<HTMLInputElement>(".rc-vol").value = String(P.volume);
    $(".rc-voice").setAttribute("aria-pressed", String(P.voice));
    $(".rc-caps").setAttribute("aria-pressed", String(P.captions));
    $(".rc-lower").hidden = !P.captions;
    audio.setVolume(muted ? 0 : P.volume);
    if (voiceEl) voiceEl.volume = Math.min(1, P.volume / 60);
  };
  const go = (i: number) => {
    idx = Math.max(0, Math.min(list.length - 1, i));
    segT = 0;
    const s = list[idx]!;
    tint = s.tint;
    const w = $(".rc-wipe");
    w.classList.remove("go"); void w.offsetWidth; w.classList.add("go");
    screen.innerHTML = s.render();
    drawFaces(screen);
    screen.querySelectorAll<HTMLButtonElement>("[data-act]").forEach((b) => b.addEventListener("click", () => (b.dataset.act === "close" ? close() : start())));
    s.enter?.();
    s.tick?.(0);
    const line = s.line();
    $(".rc-lower").innerHTML = line ? `<div><b>The Weekly</b>${esc(line)}</div>` : "";
    if (playing) { speak(s); if (idx > 0) audio.whoosh(); }
    paintChapters();
  };
  const loop = (now: number) => {
    const dt = Math.min(0.1, (now - (lastFrame || now)) / 1000);
    lastFrame = now;
    drawStage(playing ? dt : dt * 0.25);
    if (playing) {
      segT += dt;
      const s = list[idx]!;
      s.tick?.(segT);
      if (segT >= durOf(s)) {
        if (s.last) { segT = durOf(s); playing = false; paintPlay(); } else go(idx + 1);
      }
      paintChapters();
    }
    raf = requestAnimationFrame(loop);
  };
  const start = () => {
    list = ALL.filter((s) => (s.id in hasContent ? hasContent[s.id] : true) && (P.length === "quick" ? s.quick : true));
    buildChapters();
    audio.start();
    playing = true;
    paintPlay(); paintSound();
    go(0);
  };
  const close = () => opts.onClose();
  const togglePlay = () => {
    const s = list[idx]!;
    if (!playing && s.last && segT >= durOf(s)) { start(); return; }
    playing = !playing;
    paintPlay();
    if (playing) { audio.resume(); voiceEl?.play().catch(() => undefined); } else { audio.pause(); voiceEl?.pause(); }
  };
  const setP = (c: Partial<RecapPrefs>) => { setRecapPrefs(c); P = recapPrefs(); paintSound(); };

  $(".rc-skip").addEventListener("click", close);
  $(".rc-play").addEventListener("click", togglePlay);
  $(".rc-prev").addEventListener("click", () => go(segT > 2 ? idx : idx - 1));
  $(".rc-next").addEventListener("click", () => go(idx + 1));
  $(".rc-mute").addEventListener("click", () => { muted = !muted; if (muted) stopVoice(); paintSound(); });
  $(".rc-vol").addEventListener("input", (e) => { muted = false; setP({ volume: Number((e.target as HTMLInputElement).value) }); });
  $(".rc-voice").addEventListener("click", () => { setP({ voice: !P.voice }); if (P.voice && playing) speak(list[idx]!); else stopVoice(); });
  $(".rc-caps").addEventListener("click", () => setP({ captions: !P.captions }));
  // Hidden when no voice can play on this device yet.
  $(".rc-voice").hidden = !voiceReady();
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowRight") go(idx + 1);
    else if (e.key === "ArrowLeft") go(idx - 1);
    else if (e.key === " " && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); togglePlay(); }
  };
  document.addEventListener("keydown", onKey);

  raf = requestAnimationFrame(loop);
  start();
  $<HTMLButtonElement>(".rc-skip").focus({ preventScroll: true });

  return {
    destroy() {
      cancelAnimationFrame(raf);
      removeEventListener("resize", resize);
      document.removeEventListener("keydown", onKey);
      stopVoice();
      audio.stop();
      root.innerHTML = "";
    },
  };
}
