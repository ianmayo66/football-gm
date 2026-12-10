// Visual checks run inside the page (passed to page.evaluate): text you can barely see against its
// background, and text cut off by its box. Used by bug-crawl and the user-play walk-through.
export type VisualProblem = { kind: "contrast" | "clipped" | "broken word" | "sideways scroll"; text: string; detail: string };

export async function visualCheckInPage(): Promise<VisualProblem[]> {
  // Let fade-ins finish first (a half-faded panel isn't a contrast bug). Endless animations are skipped.
  const finite = document.getAnimations().filter((a) => {
    const t = a.effect?.getComputedTiming();
    return t && Number.isFinite(t.endTime as number) && a.playState === "running";
  });
  await Promise.race([Promise.all(finite.map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 2000))]);
  const out: VisualProblem[] = [];
  const parse = (c: string): [number, number, number, number] | null => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1]!.split(/[ ,/]+/).filter(Boolean).map(Number);
    return [p[0]!, p[1]!, p[2]!, p.length > 3 ? p[3]! : 1];
  };
  const lum = ([r, g, b]: number[]) => {
    const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
  };
  /** The solid colour behind an element, or null when an image/gradient/video is behind it. */
  const bgOf = (el: Element | null): number[] | null => {
    let layers: number[][] = [];
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.backgroundImage !== "none" || /^(CANVAS|VIDEO|IMG|svg)$/i.test(e.tagName)) return null;
      if (cs.filter !== "none" || cs.backdropFilter && cs.backdropFilter !== "none" || cs.mixBlendMode !== "normal") return null;
      const c = parse(cs.backgroundColor);
      if (c && c[3] > 0) {
        layers.push(c);
        if (c[3] >= 0.99) break;
      }
    }
    let base = [255, 255, 255];
    for (const l of layers.reverse()) base = base.map((v, i) => v * (1 - l[3]!) + l[i]! * l[3]!);
    return base;
  };
  const seen = new Set<Element>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent?.trim();
    const el = n.parentElement;
    if (!t || !/[A-Za-z0-9]/.test(t) || !el || seen.has(el)) continue;
    seen.add(el);
    if (el.closest("[aria-hidden='true'], .sr-only, script, style, option, canvas")) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight * 3) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || Number(cs.opacity) < 0.15) continue;
    let op = 1;
    for (let e: Element | null = el; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
    if (op < 0.15) continue;
    // Contrast
    const fg = parse(cs.color);
    const bg = bgOf(el);
    if (fg && bg && (cs.webkitTextFillColor === "" || !/transparent|rgba\(0, 0, 0, 0\)/.test(cs.webkitTextFillColor)) && cs.textShadow === "none") {
      const a = fg[3] * op;
      const mixed = bg.map((v, i) => v * (1 - a) + fg[i]! * a);
      const L1 = lum(mixed), L2 = lum(bg);
      const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      if (ratio < 1.9) out.push({ kind: "contrast", text: t.slice(0, 50), detail: `ratio ${ratio.toFixed(2)} color ${cs.color} on rgb(${bg.map(Math.round).join(",")}) <${el.tagName.toLowerCase()} class="${el.className}">` });
    }
    // A big word split over two lines ("WASHINGTO / N"): headings only, where it shows.
    if (parseFloat(cs.fontSize) >= 18 && !/^(break-all|break-word)$/.test(cs.wordBreak) && cs.hyphens !== "auto") {
      const txt = n.textContent ?? "";
      for (const m of txt.matchAll(/[A-Za-z0-9'’-]{4,}/g)) {
        const rg = document.createRange();
        rg.setStart(n, m.index!);
        rg.setEnd(n, m.index! + m[0].length);
        const tops = new Set([...rg.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top)));
        if (tops.size > 1) { out.push({ kind: "broken word", text: m[0], detail: `split over ${tops.size} lines in <${el.tagName.toLowerCase()} class="${el.className}">` }); break; }
      }
    }
    // Clipped: the text's own box or a near ancestor hides overflow without an ellipsis
    for (let e: HTMLElement | null = el, d = 0; e && d < 3; e = e.parentElement, d++) {
      const s = getComputedStyle(e);
      if ((s.overflowX === "hidden" || s.overflowX === "clip") && s.textOverflow !== "ellipsis" && e.scrollWidth > e.clientWidth + 3 && e.clientWidth > 0) {
        const tr = document.createRange(); tr.selectNodeContents(n); const rr = tr.getBoundingClientRect();
        const er = e.getBoundingClientRect();
        if (rr.right > er.right + 2 || rr.left < er.left - 2) out.push({ kind: "clipped", text: t.slice(0, 50), detail: `cut by <${e.tagName.toLowerCase()} class="${e.className}"> (${Math.round(rr.right - er.right)}px)` });
        break;
      }
    }
  }
  // The page itself scrolls sideways (something wider than the screen, often on phones).
  const de = document.documentElement;
  if (de.scrollWidth > de.clientWidth) {
    let widest = "";
    for (const el of Array.from(document.body.querySelectorAll("*"))) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > de.clientWidth) {
        let a = el.parentElement, inside = false;
        while (a && a !== document.body) { if (getComputedStyle(a).overflowX !== "visible") { inside = true; break; } a = a.parentElement; }
        if (!inside) { widest = `<${el.tagName.toLowerCase()} class="${el.className}"> ends at ${Math.round(r.right)}px`; break; }
      }
    }
    out.push({ kind: "sideways scroll", text: `${de.scrollWidth}px page on ${de.clientWidth}px screen`, detail: widest });
  }
  return out;
}
