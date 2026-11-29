// Can this device draw the light show? Checked without loading three.js (spec 11 section 3c).
let ok: boolean | null = null;
export function canShow(): boolean {
  if (ok === null) {
    try {
      const c = document.createElement("canvas");
      ok = !!(c.getContext("webgl2") ?? c.getContext("webgl"));
    } catch {
      ok = false;
    }
  }
  return ok;
}
