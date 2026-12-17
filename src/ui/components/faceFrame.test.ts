// Portrait framing (specs/11-ui.md section 6; Ian 2026-12-16: faces sat too low in round and square boxes).
import { describe, expect, it } from "vitest";
import { faceViewBox } from "./faceFrame";

// facesjs's drawing: head from about y 40 (hair) to y 505 (chin), x 20 to 380 (ears).
const HEAD = { top: 40, bottom: 505, left: 20, right: 380 };
const showsHead = ([x, y, w, h]: number[]) => x! <= HEAD.left && x! + w! >= HEAD.right && y! <= HEAD.top && y! + h! >= HEAD.bottom;

describe("faceViewBox", () => {
  it("a round or square headshot shows the whole head, chin included, centred", () => {
    const vb = faceViewBox(96, 96);
    expect(showsHead(vb)).toBe(true);
    expect(vb[2]).toBe(vb[3]); // same shape as the box
    expect(vb[0] + vb[2] / 2).toBe(200); // centred left to right
    // the head's middle sits near the middle of the circle, not in its lower half
    const headMid = (HEAD.top + HEAD.bottom) / 2;
    expect(Math.abs(headMid - (vb[1] + vb[3] / 2))).toBeLessThan(10);
  });

  it("every box shape shows the whole head", () => {
    for (const [w, h] of [[44, 52], [72, 90], [96, 116], [84, 126], [250, 330], [200, 260], [300, 120], [40, 120]]) {
      expect(showsHead(faceViewBox(w!, h!)), `${w}x${h}`).toBe(true);
    }
  });

  it("a 2:3 card shows the full drawing, jersey included", () => {
    expect(faceViewBox(200, 300)).toEqual([0, 0, 400, 600]);
  });

  it("the window always has the box's shape", () => {
    for (const [w, h] of [[44, 52], [72, 90], [300, 120], [40, 120]]) {
      const vb = faceViewBox(w!, h!);
      expect(vb[2] / vb[3]).toBeCloseTo(w! / h!, 2);
    }
  });

  it("an unmeasured box falls back to the whole drawing", () => {
    expect(faceViewBox(0, 0)).toEqual([0, 0, 400, 600]);
  });
});
