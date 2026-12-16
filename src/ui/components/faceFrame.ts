// Portrait framing: which part of the facesjs drawing a portrait box shows (specs/11-ui.md section 6).
import { FACE_FRAME_MIN_HEIGHT, FACE_FRAME_TOP } from "../../config/config";

const ART_W = 400;
const ART_H = 600;

/**
 * The SVG viewBox for a portrait box `width` x `height`: the same shape as the box, so nothing is
 * squashed or pushed to one side. Square and wide boxes centre the head; a 2:3 card shows the whole
 * drawing; taller boxes stand the bust on the bottom edge.
 */
export function faceViewBox(width: number, height: number): [number, number, number, number] {
  if (!(width > 0) || !(height > 0)) return [0, 0, ART_W, ART_H];
  const aspect = width / height;
  const h = Math.max(FACE_FRAME_MIN_HEIGHT, ART_W / aspect);
  const w = h * aspect;
  const x = (ART_W - w) / 2;
  const y = Math.min(FACE_FRAME_TOP, ART_H - h);
  return [x, y, w, h].map((n) => Math.round(n * 10) / 10) as [number, number, number, number];
}

/** Re-frame the facesjs <svg> inside `box` to fit the box's current size. */
export function frameFace(box: HTMLElement): void {
  const svg = box.querySelector("svg");
  if (!svg) return;
  const { width, height } = box.getBoundingClientRect();
  if (!width || !height) return;
  svg.setAttribute("viewBox", faceViewBox(width, height).join(" "));
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", "100%");
  svg.style.display = "block";
}
