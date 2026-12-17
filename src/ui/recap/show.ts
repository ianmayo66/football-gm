// The weekly recap show (specs/11-ui.md section 3c): one regular-season week told as a short broadcast.
// Ten segments play in order over a light-beam stage; the viewer can skip, pause, jump to any segment
// and change the sound. Plain DOM and canvas rather than React, because nearly everything here is
// timed animation driven by one clock.
import { masterLevel } from "../audio";
import { display, type FaceConfig } from "facesjs";
import { frameFace } from "../components/faceFrame";
import type { RecapView } from "../../worker/views/recap";
import { recapPrefs, setRecapPrefs, type RecapPrefs } from "./prefs";
import { createRecapAudio } from "./audio";
import { installVoice, onVoiceClip, onVoiceState, pauseSystem, prepareVoice, primeSystemVoice, speakSystem, stopSystem, systemVoiceAvailable, systemVoiceSeconds, voiceClip, voiceKey, voiceReady, voiceState, type VoiceClip } from "./voice";
import { recapLines } from "./lines";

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
      if (f) { try { display(n, f); frameFace(n); } catch { /* a face that can't draw stays blank */ } }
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
        <button class="ib rc-getvoice" type="button" title="A more natural recorded host voice: a one-time download of about 90 MB, kept by your browser. Until then your browser's own voice reads the lines.">Get HD voice</button>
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
  const tagCount = (t: string) => D.scores.filter((s) => s.tag === t).length;
  const gowScore = D.gameOfWeek ? D.scores.find((s) => s.id === D.gameOfWeek!.id) ?? null : null;
  const LINES = recapLines(D);
  const q = <E extends Element = HTMLElement>(s: string) => screen.querySelector(s) as E | null;

  // --- the segments ---
  const scoreOrder = [...D.scores].sort((a, b) => Number(b.user) - Number(a.user));
  let shownScore = -1, dings = 0, curPerf = -1, curMs = -1, picksShown = 0;
  const ALL: Segment[] = [
    {
      id: "open", name: "Open", dur: 5.5, quick: true, quickDur: 4, tint: "#f1d39a",
      line: () => LINES.open,
      render: () => `<div class="open"><div class="eyebrow">Around the league</div><h1>The Weekly</h1><div class="wkline">Week ${D.week} · ${D.season} season</div><div class="meta">${plural(D.scores.length, "game")}${tagCount("Overtime") ? " · " + plural(tagCount("Overtime"), "overtime game") : ""} · ${plural(tagCount("Blowout"), "blowout")}</div></div>`,
      enter: () => { audio.boom(); audio.roar(); flare = 1; },
    },
    {
      id: "scores", name: "Scores", dur: 15, quick: true, quickDur: 11, tint: "#cfe0ff",
      line: () => LINES.scores,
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
      line: () => LINES.gow,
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
      line: () => LINES.performers,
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
      line: () => LINES.leaders,
      render: () => title(`Through week ${D.week}`, "League leaders") + `<div class="boards">${D.leaders.map((b, bi) => {
        const max = b.rows[0]?.value || 1;
        return `<div class="board" style="animation-delay:${0.3 + bi * 0.35}s"><h3>${esc(b.title)}</h3>${b.rows.map((r, i) => `<div class="brow"><span class="rk num">${r.rank}</span><span class="bar"><i style="width:${Math.max(18, (r.value / max) * 100)}%;--tc:${T(r.team).colors[0]};animation-delay:${0.5 + bi * 0.35 + i * 0.12}s"></i><span>${esc(r.name)}<small>${r.team}</small></span></span><span class="v num">${fmt(r.value)}</span>${move(r.rank, r.prev)}</div>`).join("")}</div>`;
      }).join("")}</div>`,
    },
    {
      id: "milestones", name: "Milestones", dur: 15, tint: "#f1d39a",
      line: () => LINES.milestones,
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
      line: () => LINES.stories,
      render: () => title("Around the league", "Storylines") + `<div class="stories">${D.storylines.slice(0, 4).map((s, i) => `<div class="story" style="animation-delay:${0.4 + i * 1.6}s"><span class="k">${esc(s.kind.toLowerCase())}</span><div><p>${esc(s.text)}</p>${s.detail ? `<small>${esc(s.detail)}</small>` : ""}</div></div>`).join("")}</div>`,
    },
    {
      id: "power", name: "Power rankings", dur: 12, tint: "#f1d39a",
      line: () => LINES.power,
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
      line: () => LINES.draft,
      render: () => title("If the season ended today", "Draft preview") + `<div class="draft-heads">${D.draft.headlines.map((h, i) => `<span style="animation-delay:${0.4 + i * 0.25}s">${esc(h)}</span>`).join("")}</div><div class="picks">${D.draft.picks.map((p, i) => `<div class="pick" style="--tc:${T(p.team).colors[0]};animation-delay:${1 + i * 0.9}s"><div class="top"><span class="no num">${p.pick}</span><span class="tm">${p.team}<small>${p.record}</small></span></div>${face(p.face)}<div class="pi"><span class="pos">${p.pos}</span><b>${esc(p.name)}</b><span>${esc(p.college)}</span><span class="num">${esc(p.build)} · 40: ${p.forty}</span></div></div>`).join("")}</div>`,
      enter: () => { picksShown = 0; },
      tick: (t) => {
        const n = Math.floor((t - 1) / 0.9) + 1;
        while (picksShown < Math.min(n, D.draft.picks.length)) { picksShown++; audio.ding(picksShown === 1); }
      },
    },
    {
      id: "signoff", name: "Your next game", dur: 8, quick: true, quickDur: 6, tint: "#f1d39a", last: true,
      line: () => LINES.signoff,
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
  // With no recorded line ready, the browser's own voice reads it (Ian's UI notes v1: the voice made no sound).
  const builtIn = (s: Segment) => P.voice && !muted && P.volume > 0 && !clip(s) && systemVoiceAvailable() && !!s.line();
  const durOf = (s: Segment) => {
    const base = P.length === "quick" ? s.quickDur ?? s.dur : s.dur;
    const c = clip(s);
    if (c) return Math.max(base, c.seconds + 1);
    return builtIn(s) ? Math.max(base, systemVoiceSeconds(s.line()) + 0.8) : base;
  };
  const stopVoice = () => { if (voiceEl) { voiceEl.pause(); voiceEl = null; } stopSystem(); audio.duck(false); };
  const speak = (s: Segment) => {
    stopVoice();
    const c = clip(s);
    if (P.volume === 0 || muted || !P.voice) return;
    if (!c) {
      if (builtIn(s)) speakSystem(s.line(), P.host, Math.min(1, P.volume / 60) * masterLevel(), () => audio.duck(true), () => audio.duck(false));
      return;
    }
    const el = new Audio(c.src);
    el.volume = Math.min(1, P.volume / 60) * masterLevel();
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
    if (voiceEl) voiceEl.volume = Math.min(1, P.volume / 60) * masterLevel();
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
    if (voiceReady() && P.voice) prepareVoice(D, P.host);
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
    if (playing) { audio.resume(); voiceEl?.play().catch(() => undefined); pauseSystem(false); } else { audio.pause(); voiceEl?.pause(); pauseSystem(true); }
  };
  const setP = (c: Partial<RecapPrefs>) => { setRecapPrefs(c); P = recapPrefs(); paintSound(); };

  $(".rc-skip").addEventListener("click", close);
  $(".rc-play").addEventListener("click", togglePlay);
  $(".rc-prev").addEventListener("click", () => go(segT > 2 ? idx : idx - 1));
  $(".rc-next").addEventListener("click", () => go(idx + 1));
  $(".rc-mute").addEventListener("click", () => { muted = !muted; if (muted) stopVoice(); paintSound(); });
  $(".rc-vol").addEventListener("input", (e) => { muted = false; setP({ volume: Number((e.target as HTMLInputElement).value) }); });
  $(".rc-voice").addEventListener("click", () => {
    primeSystemVoice();
    setP({ voice: !P.voice });
    paintVoice();
    if (P.voice) prepareVoice(D, P.host);
    if (P.voice && playing) speak(list[idx]!); else stopVoice();
  });
  // A line recorded just after its segment began still plays.
  const offClip = onVoiceClip((k) => {
    const s = list[idx];
    if (s && playing && segT < 2.5 && k === voiceKey(P.host, D, s.id, s.line())) speak(s);
  });
  $(".rc-caps").addEventListener("click", () => setP({ captions: !P.captions }));
  // Hidden when no voice can play on this device yet. Playtest 4 (Ian: "no voice right now"): the
  // voice was a download hidden in Settings, so the show now offers it right here.
  // Ian's UI notes v1: the Voice switch is always there (the built-in voice needs no download); "HD voice"
  // offers the recorded host on top.
  const paintVoice = () => {
    const v = voiceState();
    $(".rc-voice").hidden = !voiceReady() && !systemVoiceAvailable();
    $(".rc-voice").textContent = P.voice ? "Voice on" : "Voice off";
    const get = $(".rc-getvoice");
    get.hidden = v.installed && v.status !== "error";
    get.textContent = v.status === "error" ? "HD voice failed: try again" : "Get HD voice";
    if (v.installed && v.status === "loading") {
      get.hidden = false;
      get.textContent = `HD voice ${Math.round(v.progress * 100)}%`;
    }
  };
  paintVoice();
  const offVoiceState = onVoiceState(() => {
    const wasReady = !$(".rc-voice").hidden;
    paintVoice();
    if (!wasReady && voiceReady() && P.voice) prepareVoice(D, P.host);
  });
  $(".rc-getvoice").addEventListener("click", () => {
    installVoice();
    setP({ voice: true });
    prepareVoice(D, P.host);
  });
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
      offClip();
      offVoiceState();
      stopVoice();
      audio.stop();
      root.innerHTML = "";
    },
  };
}
