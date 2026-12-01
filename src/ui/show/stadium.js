// The sim light show (Ian, 2026-11-29): a ball of light races around a night stadium while the week
// sims. Ported from the approved preview (previews/sim-week-cinematic). Pure visuals: it never touches
// league data and never delays the sim; the sim screen calls begin / score / weekDone / finish.
// Visual randomness uses its own seeded generator (no Math.random).
/* eslint-disable */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export function createShow(opts = {}) {
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOBILE = Math.min(innerWidth, innerHeight) < 700 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
const S = { on: false, mode: 'idle', T: 0, F: 0, style: 'cinematic' };
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let rng = mulberry32(20261128);
const rr = (a, b) => a + (b - a) * rng();
/* ================= renderer ================= */
const canvas = document.createElement('canvas'); canvas.className = 'show-canvas';
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
let PR = Math.min(devicePixelRatio || 1, MOBILE ? 1.25 : 1.5);
renderer.setPixelRatio(PR);
renderer.setClearColor(0x020304, 1);
const scene = new THREE.Scene();
const FOG = { color: { value: new THREE.Color(0x05070a) }, density: { value: 0.0068 } };
scene.fog = new THREE.FogExp2(0x05070a, 0.0068);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 800);
const U = { light: { value: 0 }, time: { value: 0 }, glowPos: { value: new THREE.Vector3(0, -50, 0) }, glowStr: { value: 0 }, flashPos: { value: new THREE.Vector3(0, -50, 0) }, flashStr: { value: 0 }, crowdFlash: { value: 0 } };

let reflectOn = !MOBILE;
const rt = new THREE.WebGLRenderTarget(16, 16);
const mirrorCam = new THREE.PerspectiveCamera();
const texMatrix = new THREE.Matrix4();

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const after = { uniforms: { damp: { value: 0 } } };
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.9, 0.6, 0.74);
composer.addPass(bloom);
const finalPass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uFade: { value: 1 }, uExposure: { value: 1.05 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uFade, uExposure; uniform vec2 uRes; varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
    void main(){
      vec2 c = vUv - 0.5; float r = dot(c, c);
      vec2 off = c * r * 0.014;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col = aces(col * uExposure);
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col * vec3(0.9, 0.97, 1.1), col * vec3(1.05, 1.0, 0.9), smoothstep(0.04, 0.55, l));
      col *= 1.0 - 0.72 * smoothstep(0.08, 0.62, r * 1.7);
      float n = fract(sin(dot(vUv * uRes + fract(uTime) * 91.0, vec2(12.9898, 78.233))) * 43758.5453);
      col += (n - 0.5) * 0.035;
      gl_FragColor = vec4(col * uFade, 1.0);
    }`,
});
composer.addPass(finalPass);

/* ================= textures ================= */
function glowTex(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
const TEX_GLOW = glowTex([[0, 'rgba(255,255,255,1)'], [0.12, 'rgba(255,240,205,0.85)'], [0.35, 'rgba(255,205,130,0.25)'], [1, 'rgba(255,190,110,0)']]);
const TEX_SOFT = glowTex([[0, 'rgba(255,255,255,0.55)'], [0.5, 'rgba(255,255,255,0.18)'], [1, 'rgba(255,255,255,0)']]);

// Ground: 150 x 96 yards, the field (120 x 53.3) in the middle.
const GW = 150, GD = 96;
function turfTexture() {
  const W = 2048, H = Math.round(2048 * GD / GW), c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), sx = W / GW, sz = H / GD;
  const X = (x) => (x + GW / 2) * sx, Z = (z) => (z + GD / 2) * sz;
  g.fillStyle = '#0a1a0f'; g.fillRect(0, 0, W, H);
  for (let yd = -60; yd < 60; yd += 5) {
    const ez = yd < -50 || yd >= 50;
    g.fillStyle = ez ? '#0a1810' : (((yd + 60) / 5) % 2 ? '#0e2015' : '#0c1c12');
    g.fillRect(X(yd), Z(-26.65), 5 * sx + 1, 53.3 * sz);
  }
  for (let i = 0; i < 26000; i++) { g.fillStyle = `rgba(${rng() < 0.5 ? '0,0,0' : '60,110,70'},${0.05 + rng() * 0.08})`; g.fillRect(rng() * W, rng() * H, 2, 2); }
  g.strokeStyle = 'rgba(214,226,214,0.42)'; g.lineWidth = 2;
  for (let yd = -60; yd < -50; yd += 1.6) { g.beginPath(); g.moveTo(X(yd), Z(-26.6)); g.lineTo(X(yd + 10), Z(26.6)); g.stroke(); }
  g.strokeStyle = 'rgba(214,226,214,0.10)'; g.lineWidth = 6;
  for (let yd = -60; yd < -50; yd += 1.6) { g.beginPath(); g.moveTo(X(yd), Z(-26.6)); g.lineTo(X(yd + 10), Z(26.6)); g.stroke(); g.beginPath(); g.moveTo(X(-yd - 10), Z(-26.6)); g.lineTo(X(-yd), Z(26.6)); g.stroke(); }
  g.fillStyle = 'rgba(226,234,224,0.42)';
  const lw = 0.11 * sx;
  g.fillRect(X(-60), Z(-26.65), 120 * sx, lw * 1.6); g.fillRect(X(-60), Z(26.65) - lw * 1.6, 120 * sx, lw * 1.6);
  g.fillRect(X(-60), Z(-26.65), lw * 1.6, 53.3 * sz); g.fillRect(X(60) - lw * 1.6, Z(-26.65), lw * 1.6, 53.3 * sz);
  for (let yd = -50; yd <= 50; yd += 5) g.fillRect(X(yd) - lw / 2, Z(-26.65), lw, 53.3 * sz);
  for (let yd = -49; yd < 50; yd++) {
    if (yd % 5 === 0) continue;
    [[-26.4, -25.7], [-3.4, -2.8], [2.8, 3.4], [25.7, 26.4]].forEach(([a, b]) => g.fillRect(X(yd) - lw / 2, Z(a), lw, (b - a) * sz));
  }
  g.font = `500 ${1.75 * sz}px "Barlow Condensed", "Arial Narrow", "Helvetica Neue", sans-serif`; g.fillStyle = 'rgba(226,234,224,0.34)'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let yd = -40; yd <= 40; yd += 10) {
    const n = String(50 - Math.abs(yd));
    g.save(); g.translate(X(yd), Z(14.5)); g.fillText(n, 0, 0); g.restore();
    g.save(); g.translate(X(yd), Z(-14.5)); g.rotate(Math.PI); g.fillText(n, 0, 0); g.restore();
  }
  g.strokeStyle = 'rgba(241,211,154,0.22)'; g.lineWidth = 0.25 * sx;
  g.beginPath(); g.arc(X(0), Z(0), 4.6 * sx, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(X(0), Z(0), 3.9 * sx, 0, Math.PI * 2); g.stroke();
  return c;
}
function turfTex() { const t = new THREE.CanvasTexture(turfTexture()); t.anisotropy = renderer.capabilities.getMaxAnisotropy(); if (document.fonts) document.fonts.load('500 40px "Barlow Condensed"').then(() => { const keep = rng; t.image = turfTexture(); t.needsUpdate = true; rng = keep; }).catch(() => {}); return t; }

/* ================= shaders ================= */
const FOG_GLSL = 'uniform vec3 fogColor; uniform float fogDensity;';
const fogMix = 'float fogF = 1.0 - exp(-fogDensity * fogDensity * vDist * vDist);';

const fieldMat = new THREE.ShaderMaterial({
  uniforms: { tTurf: { value: turfTex() }, tRef: { value: rt.texture }, uTexM: { value: texMatrix }, uRefl: { value: reflectOn ? 1 : 0 }, uLight: U.light, uGlowPos: U.glowPos, uGlowStr: U.glowStr, uFlashPos: U.flashPos, uFlashStr: U.flashStr, fogColor: FOG.color, fogDensity: FOG.density },
  vertexShader: `uniform mat4 uTexM; varying vec2 vUv; varying vec3 vW; varying vec4 vR; varying float vDist;
    void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vR = uTexM * w; vec4 mv = viewMatrix * w; vDist = length(mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform sampler2D tTurf, tRef; uniform float uLight, uRefl, uGlowStr, uFlashStr; uniform vec3 uGlowPos, uFlashPos; ${FOG_GLSL}
    varying vec2 vUv; varying vec3 vW; varying vec4 vR; varying float vDist;
    void main(){
      vec3 turf = texture2D(tTurf, vUv).rgb;
      float pool = 0.35 + 0.65 * (1.0 - smoothstep(18.0, 78.0, length(vW.xz * vec2(0.85, 1.45))));
      vec3 c = turf * (0.05 + uLight * 0.85 * pool * pool);
      float gd = length(vW - uGlowPos); c += vec3(1.0, 0.8, 0.52) * uGlowStr * exp(-gd * gd * 0.06) * (turf * 3.0 + 0.04);
      float fd = length(vW - uFlashPos); c += vec3(1.0, 0.9, 0.7) * uFlashStr * exp(-fd * fd * 0.012) * (turf * 2.0 + 0.05);
      if (uRefl > 0.5) {
        vec2 ruv = vR.xy / vR.w; vec3 r = vec3(0.0);
        r += texture2D(tRef, ruv).rgb * 0.30; r += texture2D(tRef, ruv + vec2(0.0, 0.006)).rgb * 0.22; r += texture2D(tRef, ruv - vec2(0.0, 0.006)).rgb * 0.22;
        r += texture2D(tRef, ruv + vec2(0.0, 0.014)).rgb * 0.13; r += texture2D(tRef, ruv - vec2(0.0, 0.014)).rgb * 0.13;
        c += r * 0.30;
      }
      ${fogMix} c = mix(c, fogColor, fogF);
      gl_FragColor = vec4(c, 1.0);
    }`,
});
const ground = new THREE.Mesh(new THREE.PlaneGeometry(GW, GD), fieldMat);
ground.rotation.x = -Math.PI / 2; scene.add(ground);

function playerMat(base, rim) {
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uBase: { value: new THREE.Color(base) }, uRim: { value: new THREE.Color(rim) }, uOpacity: { value: 0 }, uLight: U.light, uGlowPos: U.glowPos, uGlowStr: U.glowStr, fogColor: FOG.color, fogDensity: FOG.density },
    vertexShader: `varying vec3 vN, vV, vW; varying float vDist;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); vec4 mv = viewMatrix * w; vDist = length(mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uBase, uRim, uGlowPos; uniform float uOpacity, uLight, uGlowStr; ${FOG_GLSL}
      varying vec3 vN, vV, vW; varying float vDist;
      void main(){
        vec3 n = normalize(vN); float f = 1.0 - max(dot(n, normalize(vV)), 0.0);
        vec3 v = normalize(vV);
        vec3 c = uBase * (0.35 + 0.9 * uLight) * (0.75 + 0.25 * n.y);
        vec3 L = normalize(vec3(0.35, 1.0, 0.25)); float spec = pow(max(dot(reflect(-L, n), v), 0.0), 28.0);
        c += vec3(1.0, 0.93, 0.82) * spec * 0.22 * uLight;
        c += uRim * pow(f, 4.0) * (0.25 + 1.0 * uLight) + uRim * pow(f, 1.6) * 0.05 * uLight;
        vec3 tl = uGlowPos - vW; float d = length(tl); c += vec3(1.0, 0.82, 0.55) * uGlowStr * max(dot(n, tl / d), 0.0) * 1.6 / (1.0 + d * d * 0.35);
        ${fogMix} c = mix(c, fogColor, fogF);
        gl_FragColor = vec4(c, uOpacity);
      }`,
  });
}

const TRAIL_VS = `varying float vU; varying vec3 vN, vV; varying float vDist;
  void main(){ vU = uv.x; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vDist = length(mv.xyz); gl_Position = projectionMatrix * mv; }`;
const TRAIL_FS = `uniform float uHead, uOpacity, uLen, uGlow, uDecay, uFloor; uniform vec3 uColor; ${FOG_GLSL}
  varying float vU; varying vec3 vN, vV; varying float vDist;
  void main(){
    if (vU > uHead) discard;
    float age = (uHead - vU) * uLen;
    float persist = uFloor + (1.0 - uFloor) * exp(-age * uDecay);
    float facing = abs(dot(normalize(vN), normalize(vV)));
    float a = uGlow > 0.5 ? pow(facing, 2.2) * 0.32 : 1.0;
    float hot = uGlow > 0.5 ? 0.0 : exp(-age * 1.4) * 1.8;
    float fog = exp(-fogDensity * fogDensity * vDist * vDist);
    gl_FragColor = vec4(uColor * (1.0 + hot), a * persist * uOpacity * fog);
  }`;
function trailMat(color, glow, decay, floor) {
  return new THREE.ShaderMaterial({
    uniforms: { uHead: { value: 0 }, uOpacity: { value: 1 }, uLen: { value: 1 }, uGlow: { value: glow ? 1 : 0 }, uDecay: { value: decay }, uFloor: { value: floor }, uColor: { value: new THREE.Color(color) }, fogColor: FOG.color, fogDensity: FOG.density },
    vertexShader: TRAIL_VS, fragmentShader: TRAIL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}
/** A glowing tube along a spline that "draws" itself as head goes 0 → 1. */
class Trail {
  constructor(points, o = {}) {
    this.curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    this.len = Math.max(0.01, this.curve.getLength());
    const seg = Math.min(260, Math.max(16, Math.ceil(this.len * (o.density || 3))));
    const color = o.color || 0xffe7b8;
    this.core = new THREE.Mesh(new THREE.TubeGeometry(this.curve, seg, (o.r || 0.045) * 0.7, 8, false), trailMat(color, false, o.decay ?? 0.1, o.floor ?? 0.35));
    this.glow = new THREE.Mesh(new THREE.TubeGeometry(this.curve, seg, (o.r || 0.045) * (o.glowMul || 7), 10, false), trailMat(color, true, o.decay ?? 0.1, o.floor ?? 0.35));
    [this.core, this.glow].forEach((m) => { m.material.uniforms.uLen.value = this.len; m.frustumCulled = false; m.renderOrder = 2; scene.add(m); });
    this.opacity = o.opacity ?? 1; this.setOpacity(this.opacity);
  }
  set head(v) { this.core.material.uniforms.uHead.value = this.glow.material.uniforms.uHead.value = v; }
  setOpacity(v) { this.opacity = v; this.core.material.uniforms.uOpacity.value = this.glow.material.uniforms.uOpacity.value = v; }
  dispose() { [this.core, this.glow].forEach((m) => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }); }
}

/* ================= stadium ================= */
const sgn = (v) => (v < 0 ? -1 : 1);
function bowlPoint(th, d) { // superellipse ring, d = depth up the stands (0..46)
  const c = Math.cos(th), s = Math.sin(th), n = 4.2;
  return new THREE.Vector3(sgn(c) * Math.pow(Math.abs(c), 2 / n) * (68 + d * 1.05), 2.2 + d * 0.66, sgn(s) * Math.pow(Math.abs(s), 2 / n) * (38 + d));
}
const ribbonU = { uLight: U.light, uTime: U.time, fogColor: FOG.color, fogDensity: FOG.density, uPulseP: { value: 2 }, uPulseI: { value: 0 }, uStrobe: { value: 0 } };
const bowl = (() => {
  const C = 220, R = 26, pos = [], dd = [], idx = [];
  for (let j = 0; j <= R; j++) for (let i = 0; i <= C; i++) { const p = bowlPoint(i / C * Math.PI * 2, j / R * 46); pos.push(p.x, p.y, p.z); dd.push(j / R * 46, i / C); }
  for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) { const a = j * (C + 1) + i, b = a + 1, c2 = a + C + 1, d2 = c2 + 1; idx.push(a, c2, b, b, c2, d2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(dd, 2)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: ribbonU,
    vertexShader: 'attribute vec2 aD; varying vec2 vD; varying float vDist; void main(){ vD = aD; vec4 mv = modelViewMatrix * vec4(position,1.0); vDist = length(mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform float uLight, uTime, uPulseP, uPulseI, uStrobe; ${FOG_GLSL} varying vec2 vD; varying float vDist;
      void main(){
        float row = step(0.45, fract(vD.x * 0.95));
        vec3 c = vec3(0.028, 0.032, 0.04) * (0.6 + 0.4 * row) * (0.35 + uLight * 1.5);
        float rib = smoothstep(14.0, 14.3, vD.x) * (1.0 - smoothstep(15.6, 15.9, vD.x));
        float run = 0.45 + 0.55 * smoothstep(0.6, 1.0, sin(vD.y * 6.2831 * 18.0 - uTime * 1.6));
        c += vec3(1.0, 0.78, 0.45) * rib * run * 0.55 * uLight;
        float ang = abs(fract(vD.y - 0.25) - 0.5) * 2.0;
        float wave = exp(-pow((ang - min(uPulseP, 1.2)) * 9.0, 2.0)) * uPulseI;
        c += vec3(1.0, 0.9, 0.7) * rib * wave * 2.2 + vec3(0.6, 0.75, 1.0) * wave * 0.08;
        c += vec3(1.0, 0.95, 0.85) * rib * uStrobe * step(0.5, fract(uTime * 7.0 + vD.y * 10.0)) * 1.6;
        float lip = smoothstep(0.0, 0.6, vD.x) * (1.0 - smoothstep(0.6, 1.4, vD.x));
        c += vec3(0.5, 0.65, 0.9) * lip * 0.25 * uLight;
        ${fogMix} c = mix(c, fogColor, fogF * 0.92);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(g, m); scene.add(mesh); return mesh;
})();
// crowd: tiny glints in the stands, with camera flashes at big moments
const crowd = (() => {
  const N = MOBILE ? 2600 : 6500, pos = [], col = [], seed = [];
  for (let i = 0; i < N; i++) {
    let d = rr(1, 45); if (d > 13.6 && d < 16.2) d += 3;
    const p = bowlPoint(rng() * Math.PI * 2, d); pos.push(p.x, p.y + 0.4, p.z);
    const pick = rng(); const c = pick < 0.5 ? [0.9, 0.82, 0.7] : pick < 0.75 ? [0.55, 0.65, 0.9] : [0.85, 0.4, 0.35];
    col.push(...c); seed.push(rng());
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uOrb: { value: new THREE.Vector3(0, -99, 0) }, uLight: U.light, uTime: U.time, uFlash: U.crowdFlash, uPR: { value: PR }, tGlow: { value: TEX_GLOW }, fogDensity: FOG.density, fogColor: FOG.color },
    vertexShader: `attribute float aSeed; attribute vec3 color; uniform vec3 uOrb; uniform float uTime, uFlash, uLight, uPR; varying vec3 vC; varying float vA; varying float vDist;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vDist = length(mv.xyz);
        float blink = step(0.992 - uFlash * 0.03, fract(sin(aSeed * 911.3 + floor(uTime * 9.0 + aSeed * 7.0) * 13.17) * 43758.5));
        vC = mix(color * (0.12 + 0.3 * uLight), vec3(1.6, 1.55, 1.45), blink * (0.25 + uFlash));
        float od = distance(position, uOrb); float near = exp(-od * od / 260.0); vC += vec3(1.0, 0.82, 0.55) * near * 1.4; vA = 1.0; gl_PointSize = (0.9 + near * 1.6 + blink * 2.5 * (0.4 + uFlash)) * uPR * (220.0 / -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D tGlow; ${FOG_GLSL} varying vec3 vC; varying float vA; varying float vDist;
      void main(){ float t = texture2D(tGlow, gl_PointCoord).a; float fog = exp(-fogDensity * fogDensity * vDist * vDist * 0.6); gl_FragColor = vec4(vC * fog, t * vA); }`,
  });
  const p = new THREE.Points(g, m); scene.add(p); return p;
})();

// light banks on the rim, each with a beam through the haze
const BANKS = [30, 68, 112, 150, 210, 248, 292, 330].map((deg, i) => {
  const th = deg * Math.PI / 180; const top = bowlPoint(th, 50); top.y += 6;
  return { i, pos: top, aim: new THREE.Vector3(top.x * 0.3, 0, top.z * 0.25), on: 0 };
});
const lamps = (() => {
  const pos = [], bank = [];
  BANKS.forEach((b) => {
    const toC = new THREE.Vector3(-b.pos.x, 0, -b.pos.z).normalize(); const side = new THREE.Vector3(-toC.z, 0, toC.x);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 7; c++) { const p = b.pos.clone().addScaledVector(side, (c - 3) * 1.7); p.y += r * 1.5; pos.push(p.x, p.y, p.z); bank.push(b.i); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aBank', new THREE.Float32BufferAttribute(bank, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uBank: { value: new Array(8).fill(0) }, uPR: { value: PR }, tGlow: { value: TEX_GLOW } },
    vertexShader: 'attribute float aBank; uniform float uBank[8]; uniform float uPR; varying float vB; void main(){ vB = uBank[int(aBank + 0.5)]; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = uPR * 5.2 * (300.0 / -mv.z) * (0.5 + 0.5 * vB); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D tGlow; varying float vB; void main(){ float t = texture2D(tGlow, gl_PointCoord).a; gl_FragColor = vec4(vec3(1.0, 0.95, 0.85) * 1.7 * vB, t); }',
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p); return p;
})();
const beamMat = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { uI: { value: 0 }, uH: { value: 1 } },
  vertexShader: 'uniform float uH; varying float vA; varying vec3 vN, vV; void main(){ vA = position.y / uH + 0.5; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
  fragmentShader: 'uniform float uI; varying float vA; varying vec3 vN, vV; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); float a = uI * e * (0.12 + 0.88 * pow(vA, 1.8)) * 0.085; gl_FragColor = vec4(vec3(1.0, 0.9, 0.75), a); }',
});
BANKS.forEach((b) => {
  const dir = b.pos.clone().sub(b.aim); const h = dir.length(); dir.normalize();
  const m = new THREE.Mesh(new THREE.ConeGeometry(17, h, 24, 1, true), beamMat()); m.material.uniforms.uH.value = h;
  m.position.copy(b.aim).addScaledVector(dir, h / 2); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  m.renderOrder = 5; scene.add(m); b.beam = m;
});
// haze: drifting motes and low fog banks
const dust = (() => {
  const N = MOBILE ? 700 : 1800, pos = [], seed = [];
  for (let i = 0; i < N; i++) { pos.push(rr(-75, 75), rr(0.2, 26), rr(-48, 48)); seed.push(rng()); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uLight: U.light, uTime: U.time, uPR: { value: PR }, tGlow: { value: TEX_SOFT } },
    vertexShader: `attribute float aSeed; uniform float uTime, uLight, uPR; varying float vA;
      void main(){ vec3 p = position; p.x += sin(uTime * 0.11 + aSeed * 40.0) * 2.0; p.y += sin(uTime * 0.17 + aSeed * 13.0) * 0.8; p.z += cos(uTime * 0.09 + aSeed * 21.0) * 2.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vA = uLight * (0.25 + 0.75 * aSeed) * smoothstep(0.5, 6.0, -mv.z) * 0.5;
        gl_PointSize = uPR * (0.6 + aSeed * 1.6) * (40.0 / -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'uniform sampler2D tGlow; varying float vA; void main(){ gl_FragColor = vec4(vec3(1.0, 0.92, 0.8), texture2D(tGlow, gl_PointCoord).a * vA); }',
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p); return p;
})();
const hazes = [];
for (let i = 0; i < 9; i++) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX_SOFT, color: 0xbfb6a6, transparent: true, depthWrite: false, opacity: 0, blending: THREE.AdditiveBlending, fog: true }));
  s.position.set(rr(-55, 55), rr(1.5, 7), rr(-30, 30)); s.scale.set(rr(40, 70), rr(10, 18), 1); s.userData.seed = rng(); scene.add(s); hazes.push(s);
}

/* ================= light, ball, burst ================= */
function glowSprite(size, color, opacity = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX_GLOW, color, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity }));
  s.scale.set(size, size, 1); return s;
}
const lead = new THREE.Group();
const leadCore = glowSprite(0.55, 0xffffff), leadHalo = glowSprite(3.2, 0xffd9a0, 0.6);
lead.add(leadCore, leadHalo);
leadCore.scale.set(0.4, 0.4, 1); lead.visible = false; scene.add(lead);

const ball = new THREE.Group();
const ballSpin = new THREE.Group();
const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 12), playerMat(0x4a2610, 0xffd9a0)); ballMesh.scale.set(1.6, 1, 1);
ballMesh.material.uniforms.uOpacity.value = 1;
const lace = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.025, 0.05), new THREE.MeshBasicMaterial({ color: 0xf6efe0 })); lace.position.y = 0.2;
ballSpin.add(ballMesh, lace); ball.add(ballSpin);
const ballGlow = glowSprite(1.5, 0xffe2b0, 0.75); ball.add(ballGlow);
ball.visible = false; scene.add(ball);

function makeBurst() {
  const N = MOBILE ? 160 : 320, vel = [], seed = [];
  for (let i = 0; i < N; i++) { const v = new THREE.Vector3(rr(-1, 1), rr(-0.4, 1), rr(-1, 1)).normalize().multiplyScalar(rr(2, 11)); vel.push(v.x, v.y, v.z); seed.push(rng()); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Array(N * 3).fill(0), 3)); g.setAttribute('aVel', new THREE.Float32BufferAttribute(vel, 3)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uO: { value: new THREE.Vector3() }, uT: { value: 99 }, uPR: { value: PR }, tGlow: { value: TEX_GLOW } },
    vertexShader: `attribute vec3 aVel; attribute float aSeed; uniform vec3 uO; uniform float uT, uPR; varying float vA;
      void main(){ float t = uT * (0.6 + aSeed * 0.6); vec3 p = uO + aVel * (1.0 - exp(-t * 2.2)) * 0.9 + vec3(0.0, -1.6 * t * t, 0.0);
        vA = clamp(1.0 - t / 1.4, 0.0, 1.0); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = uPR * (0.6 + aSeed) * (90.0 / -mv.z) * vA; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'uniform sampler2D tGlow; varying float vA; void main(){ gl_FragColor = vec4(mix(vec3(1.0, 0.75, 0.4), vec3(1.4, 1.35, 1.25), vA), texture2D(tGlow, gl_PointCoord).a * vA); }',
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p);
  const flash = glowSprite(1, 0xfff2d6, 0); scene.add(flash);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 96), new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; scene.add(ring);
  return { p, flash, ring, t: 99, big: 1, fire(o, big = 1) { this.t = 0; this.big = big; m.uniforms.uO.value.copy(o); flash.position.copy(o); ring.position.set(o.x, 0.04, o.z); U.flashPos.value.copy(o); },
    update(dt) { this.t += dt; const t = this.t; m.uniforms.uT.value = t; const k = Math.max(0, 1 - t / 0.9);
      flash.material.opacity = Math.pow(k, 2) * 1.0; const s = (3 + 22 * (1 - k * k)) * this.big; flash.scale.set(s, s, 1);
      const rs = 1 + t * 22 * this.big; ring.scale.set(rs, rs, 1); ring.material.opacity = Math.max(0, 0.75 - t * 0.6);
      U.flashStr.value = Math.max(U.flashStr.value * 0.98, Math.max(0, 1.6 * (1 - t / 1.2)) * this.big * (this.main ? 1 : 0)); } };
}
const BURSTS = [makeBurst(), makeBurst(), makeBurst()]; const burst = BURSTS[0]; burst.main = true;

/* ================= players and plays ================= */
/* ---------- the light show: searchlights, lens streaks, ribbon pulses, strobes, rim fireworks ---------- */
const SHOW = { strobe: 0, sweep: 0, sweepT: 0, pulseP: 2, pulseI: 0, ripple: 0 };
const streakTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 32; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 256, 0); gr.addColorStop(0, 'rgba(140,180,255,0)'); gr.addColorStop(0.5, 'rgba(225,235,255,1)'); gr.addColorStop(1, 'rgba(140,180,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 32); const v = g.getImageData(0, 0, 256, 32);
  for (let y = 0; y < 32; y++) { const f = Math.exp(-Math.pow((y - 15.5) / 3.2, 2)); for (let x = 0; x < 256; x++) v.data[(y * 256 + x) * 4 + 3] *= f; }
  g.putImageData(v, 0, 0); return new THREE.CanvasTexture(c); })();
function streak(w, h, color = 0xbcd2ff) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: streakTex, color, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0 })); s.scale.set(w, h, 1); scene.add(s); return s; }
BANKS.forEach((b) => { b.streak = streak(70, 1.6); b.streak.position.copy(b.pos).add(new THREE.Vector3(0, 1.5, 0)); });
const leadStreak = streak(16, 0.35); const ballStreak = streak(9, 0.22, 0xffe2b8); const flashStreak = streak(120, 2.2);
// moving searchlights from the rim
const searchMat = (color) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { uI: { value: 0 }, uColor: { value: new THREE.Color(color) } },
  vertexShader: 'varying float vA; varying vec3 vN, vV; void main(){ vA = 1.0 + position.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
  fragmentShader: 'uniform float uI; uniform vec3 uColor; varying float vA; varying vec3 vN, vV; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(uColor, uI * e * (0.08 + 0.92 * pow(vA, 2.4)) * 0.38); }',
});
const SEARCH = [0, 1, 2, 3, 4, 5].map((i) => {
  const g = new THREE.ConeGeometry(3.2, 1, 20, 1, true); g.translate(0, -0.5, 0);
  const m = new THREE.Mesh(g, searchMat([0xffe1b0, 0xbcd2ff, 0xffffff][i % 3])); const src = bowlPoint((i / 6) * Math.PI * 2 + 0.3, 47); src.y += 4;
  m.userData = { src, ph: i * 1.7 }; m.position.copy(src); m.renderOrder = 6; m.frustumCulled = false; scene.add(m); return m;
});
const SHADOWS = [];
const shadowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.translate(128, 128);
  [[1, 0.62], [-1, 0.62], [1, -0.62], [-1, -0.62]].forEach(([x, z]) => { g.save(); g.rotate(Math.atan2(z, x)); const gr = g.createRadialGradient(30, 0, 0, 30, 0, 70); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.scale(1, 0.32); g.fillStyle = gr; g.beginPath(); g.arc(30, 0, 70, 0, Math.PI * 2); g.fill(); g.restore(); });
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 26); gr.addColorStop(0, 'rgba(0,0,0,0.7)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(-30, -30, 60, 60);
  return new THREE.CanvasTexture(c); })();
const shadowGeo = new THREE.PlaneGeometry(5.5, 5.5); shadowGeo.rotateX(-Math.PI / 2);
function updateShow(dt) {
  const t = U.time.value;
  SHOW.strobe = Math.max(0, SHOW.strobe - dt * 1.4); SHOW.ripple = Math.max(0, SHOW.ripple - dt * 0.5);
  SHOW.sweep += ((S.mode === 'finish' ? 1 : SHOW.ripple > 0 ? 0.9 : S.style === 'board' ? 0.45 : 0.65) - SHOW.sweep) * Math.min(1, dt * 1.5);
  SHOW.sweepT += dt * (0.45 + SHOW.sweep * 0.9);
  SHOW.pulseP += dt * 0.9; SHOW.pulseI = Math.max(0, SHOW.pulseI - dt * 0.7);
  // banks: strobe on big moments, a ripple around the bowl when the lights come up
  const shown = BANKS.map((b, i) => { let v = b.on + (b.kick || 0); if (SHOW.strobe > 0) v *= 0.35 + 0.65 * (Math.sin(t * 38 + i * 1.9) > 0 ? 1 : 0.2) * 1 + SHOW.strobe * 0.4; if (SHOW.ripple > 0) v += SHOW.ripple * 0.6 * Math.max(0, Math.sin(t * 6 - i * 0.8)); return v; });
  lamps.material.uniforms.uBank.value = shown;
  BANKS.forEach((b, i) => { b.beam.material.uniforms.uI.value = shown[i]; b.streak.material.opacity = Math.min(1, shown[i]) * 0.5; });
  SEARCH.forEach((m, i) => { const ph = m.userData.ph + SHOW.sweepT; const tgt = new THREE.Vector3(Math.sin(ph * 0.9) * 48, 0, Math.cos(ph * 0.63 + i) * 24); if (ORB.on && i % 3 !== 2) tgt.lerp(ORB.pos, 0.85);
    const dir = tgt.sub(m.userData.src); const L = dir.length(); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize()); m.scale.set(1 + L / 40, L, 1 + L / 40);
    m.material.uniforms.uI.value = U.light.value * SHOW.sweep * (0.55 + 0.45 * Math.sin(t * 1.3 + i * 2.1)); });
  ribbonU.uPulseP.value = SHOW.pulseP; ribbonU.uPulseI.value = SHOW.pulseI; ribbonU.uStrobe.value = SHOW.strobe;
  leadStreak.visible = lead.visible; leadStreak.position.copy(lead.position); leadStreak.material.opacity = leadCore.material.opacity * 0.6;
  ballStreak.visible = ball.visible; ballStreak.position.copy(ball.position); ballStreak.material.opacity = ballGlow.material.opacity * 0.6;
  BURSTS.forEach((b) => b.update(dt));
  flashStreak.position.copy(burst.flash.position); flashStreak.material.opacity = burst.flash.material.opacity * 0.9;
  }
function gameFinalPulse() { SHOW.pulseP = 0; SHOW.pulseI = 1; }

/* ---------- lights ---------- */
const keyA = new THREE.DirectionalLight(0xfff0dc, 0); keyA.position.set(-50, 60, 42);
const keyB = new THREE.DirectionalLight(0xffe4c4, 0); keyB.position.set(55, 52, -38);
const rimC = new THREE.DirectionalLight(0xa8c4ff, 0); rimC.position.set(10, 30, -80);
const hemi = new THREE.HemisphereLight(0x8a96ad, 0x0b140d, 0);
const glowL = new THREE.PointLight(0xffd6a0, 0, 16, 2);
scene.add(keyA, keyB, rimC, hemi, glowL);

/* ================= the orb: a ball of light with a comet tail, a light-painting ribbon and sparks ================= */
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const ORB = { pos: V3(5, 1.4, 0), last: V3(5, 1.4, 0), vel: V3(1, 0, 0), dir: V3(1, 0, 0), on: false, grow: 1, hist: [], time: 0, fade: 0, kick: 0 };
const TAILS = [];
function makeTail(n, secs, size, minSize, alpha, hot, cool) {
  const g = new THREE.BufferGeometry(); const k = new Float32Array(n); for (let i = 0; i < n; i++) k[i] = i / (n - 1);
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(k, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uScale: { value: 500 }, uSize: { value: size }, uMin: { value: minSize }, uA: { value: 0 }, tGlow: { value: TEX_GLOW }, uHot: { value: new THREE.Color(hot) }, uCool: { value: new THREE.Color(cool) } },
    vertexShader: `attribute float aK; uniform float uScale, uSize, uMin; varying float vK; void main(){ vK = aK; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = max(1.0, (uMin + (uSize - uMin) * pow(1.0 - aK, 1.6)) * uScale / -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D tGlow; uniform float uA; uniform vec3 uHot, uCool; varying float vK; void main(){ float a = texture2D(tGlow, gl_PointCoord).a * pow(1.0 - vK, 1.35) * uA; vec3 c = mix(uHot, uCool, smoothstep(0.0, 0.55, vK)); gl_FragColor = vec4(c, a); }`,
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 7; scene.add(p);
  const t = { p, n, secs }; TAILS.push(t); return t;
}
const tailMain = makeTail(MOBILE ? 140 : 240, 1.1, 1.15, 0.2, 0.55, 0xfff1d8, 0x7f9cff);
const tailPaint = makeTail(MOBILE ? 260 : 520, 3.8, 0.55, 0.1, 0.5, 0xffd9a0, 0x6f7dff);
const tailHalo = makeTail(MOBILE ? 50 : 90, 0.6, 4, 1.2, 0.1, 0xffe2b8, 0x5d7cff);
// sparks shed by the orb, and bursts of sparks on every final score
const SPK = (() => {
  const N = MOBILE ? 500 : 1400; const pos = new Float32Array(N * 3), life = new Float32Array(N), vel = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) { seed[i] = rng(); pos[i * 3 + 1] = -99; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aLife', new THREE.BufferAttribute(life, 1)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uScale: { value: 500 }, tGlow: { value: TEX_GLOW } },
    vertexShader: 'attribute float aLife, aSeed; uniform float uScale; varying float vL; void main(){ vL = aLife; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aLife <= 0.0 ? 0.0 : max(1.0, (0.12 + 0.3 * aSeed) * (0.4 + aLife) * uScale / -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D tGlow; varying float vL; void main(){ gl_FragColor = vec4(mix(vec3(1.0, 0.55, 0.25), vec3(1.5, 1.4, 1.2), clamp(vL, 0.0, 1.0)), texture2D(tGlow, gl_PointCoord).a * clamp(vL * 1.4, 0.0, 1.0)); }',
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 8; scene.add(p);
  let next = 0;
  return { N, pos, vel, life, g, m,
    emit(o, v, spread, lifeS) { const i = next; next = (next + 1) % N; pos[i * 3] = o.x; pos[i * 3 + 1] = o.y; pos[i * 3 + 2] = o.z; vel[i * 3] = v.x + rr(-1, 1) * spread; vel[i * 3 + 1] = v.y + rr(-0.6, 1) * spread; vel[i * 3 + 2] = v.z + rr(-1, 1) * spread; life[i] = lifeS * rr(0.6, 1.2); },
    update(dt) { for (let i = 0; i < N; i++) { if (life[i] <= 0) continue; life[i] -= dt; const d = Math.exp(-dt * 1.1); vel[i * 3] *= d; vel[i * 3 + 1] = vel[i * 3 + 1] * d - 9 * dt; vel[i * 3 + 2] *= d; pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt; if (pos[i * 3 + 1] < 0.05) { pos[i * 3 + 1] = 0.05; vel[i * 3 + 1] *= -0.35; } }
      g.attributes.position.needsUpdate = true; g.attributes.aLife.needsUpdate = true; },
    clear() { life.fill(0); g.attributes.aLife.needsUpdate = true; },
  };
})();
function orbSparkBurst(o, n, speed) { const v = V3(0, 0, 0); for (let i = 0; i < n; i++) { const d = V3(rr(-1, 1), rr(-0.3, 1), rr(-1, 1)).normalize().multiplyScalar(speed * rr(0.4, 1)); SPK.emit(o, d, 0.5, rr(1, 2.2)); } }
// the paths the orb flies, one after another, blended into each other
const MOVES = [
  { shot: 'low', d: 8, f: (t) => { const u = Math.min(1, t / 8); const r = 4 + u * 46, th = t * 1.5; return V3(Math.cos(th) * r * 1.25, 1.4 + u * u * 24 + Math.sin(t * 3) * 0.6, Math.sin(th) * r * 0.7); } },
  { shot: 'chase', d: 10, f: (t) => { const p = bowlPoint(0.4 + t * 0.42, 40); p.y += 4 + Math.sin(t * 1.7) * 3; return p; } },
  { shot: 'side', d: 6.5, f: (t) => { const u = Math.min(1.2, t / 6.5); return V3(-72 + u * 144, 1.6 + 11 * Math.pow(Math.cos(u * Math.PI), 2) + Math.sin(u * 15) * 1.2, Math.cos(u * 15) * 7); } },
  { shot: 'high', d: 9, f: (t) => V3(Math.sin(t * 0.55 + 1.2) * 54, 1.3 + Math.sin(t * 3.1) * 0.5, Math.sin(t * 1.1 + 2.4) * 21) },
  { shot: 'chase', d: 8, f: (t) => { const p = bowlPoint(3.6 + t * 0.62, 12 + 8 * Math.sin(t * 0.9)); p.y += 3.5; return p; } },
  { shot: 'up', d: 6, f: (t) => { const u = Math.min(1, t / 6); return V3(Math.sin(t * 2.2) * (24 - u * 18), 3 + u * 40, Math.cos(t * 2.2) * (14 - u * 10)); } },
];
const FLY = { i: 0, t: 0, prev: null, blend: 1 };
function flyReset(i = 0) { FLY.i = i; FLY.t = 0; FLY.prev = null; FLY.blend = 1; }
function flyStep(dt) {
  FLY.t += dt; let cut = false;
  if (FLY.t > MOVES[FLY.i].d) { FLY.prev = { m: MOVES[FLY.i], t: FLY.t }; FLY.i = (FLY.i + 1) % MOVES.length; FLY.t = 0; FLY.blend = 0; cut = true; }
  const p = MOVES[FLY.i].f(FLY.t);
  if (FLY.prev && FLY.blend < 1) { FLY.blend = Math.min(1, FLY.blend + dt / 1.8); FLY.prev.t += dt; p.lerpVectors(FLY.prev.m.f(FLY.prev.t), p, easeIO(FLY.blend)); }
  ORB.pos.copy(p); return cut;
}
function sampleHist(age, out) { // position of the orb `age` seconds ago
  const h = ORB.hist, tt = ORB.time - age; if (!h.length) return out.copy(ORB.pos);
  for (let i = h.length - 1; i > 0; i--) { if (h[i - 1].t <= tt) { const a = h[i - 1], b = h[i], k = (tt - a.t) / Math.max(1e-4, b.t - a.t); return out.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k); } }
  return out.set(h[0].x, h[0].y, h[0].z);
}
const _v = V3(0, 0, 0);
function orbUpdate(dt) {
  ORB.time += dt;
  if (ORB.on) { ORB.hist.push({ t: ORB.time, x: ORB.pos.x, y: ORB.pos.y, z: ORB.pos.z }); ORB.fade = Math.min(1, ORB.fade + dt * 2); }
  else ORB.fade = Math.max(0, ORB.fade - dt * 1.2);
  while (ORB.hist.length > 2 && ORB.hist[0].t < ORB.time - 4) ORB.hist.shift();
  const v = _v.copy(ORB.pos).sub(ORB.last).divideScalar(Math.max(dt, 1e-3)); ORB.last.copy(ORB.pos);
  if (v.length() < 200) ORB.vel.lerp(v, 1 - Math.exp(-dt * 6));
  const sp = ORB.vel.length(); if (sp > 0.5) ORB.dir.lerp(ORB.vel.clone().normalize(), 1 - Math.exp(-dt * 4)).normalize();
  // orb sprite: white-hot core, warm halo, flicker, swells on every score
  ORB.kick = Math.max(0, ORB.kick - dt * 1.6);
  lead.visible = ORB.fade > 0.01 && ORB.on; lead.position.copy(ORB.pos);
  const fl = 0.92 + 0.08 * Math.sin(ORB.time * 31) * Math.sin(ORB.time * 17);
  const g = ORB.grow * (1 + ORB.kick * 0.9);
  leadCore.scale.setScalar(0.75 * g * fl); leadHalo.scale.setScalar(4.2 * g); leadCore.material.opacity = ORB.fade; leadHalo.material.opacity = 0.75 * ORB.fade;
  // tails
  const scale = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
  TAILS.forEach((T) => { const a = T.p.geometry.attributes.position.array; for (let i = 0; i < T.n; i++) { sampleHist(i / (T.n - 1) * T.secs, _v); a[i * 3] = _v.x; a[i * 3 + 1] = _v.y; a[i * 3 + 2] = _v.z; } T.p.geometry.attributes.position.needsUpdate = true; T.p.material.uniforms.uScale.value = scale; T.p.material.uniforms.uA.value = ORB.fade * (T === tailHalo ? 0.12 : T === tailPaint ? 0.85 : 1.0); });
  SPK.m.uniforms.uScale.value = scale;
  { const h = (ORB.time * 0.035) % 1; const c = tailPaint.p.material.uniforms.uCool.value; c.setHSL(0.6 + 0.2 * Math.sin(h * Math.PI * 2), 0.9, 0.62); tailMain.p.material.uniforms.uCool.value.copy(c); }
  // sparks fly off the orb, more when it is fast
  if (ORB.on && ORB.fade > 0.5) { let n = dt * (MOBILE ? 50 : 110) * Math.min(2, 0.3 + sp / 30); while (n > 0) { if (n >= 1 || rng() < n) SPK.emit(ORB.pos, ORB.vel.clone().multiplyScalar(-0.08), 2.2, 1.1); n -= 1; } }
  SPK.update(dt);
  // the orb lights what it passes: turf, crowd, light banks
  U.glowPos.value.copy(ORB.pos); U.glowStr.value = ORB.fade * (0.35 + 1.6 * Math.exp(-ORB.pos.y / 10)) * (1 + ORB.kick);
  crowd.material.uniforms.uOrb.value.copy(ORB.fade > 0.05 ? ORB.pos : V3(0, -999, 0));
  BANKS.forEach((b) => { const d = ORB.pos.distanceTo(b.pos); b.kick = Math.max((b.kick || 0) - dt * 1.4, ORB.on ? Math.max(0, Math.min(1.1, 1.5 - d / 22)) : 0); });
}
function orbReset() { ORB.hist.length = 0; ORB.fade = 0; ORB.grow = 1; ORB.kick = 0; SPK.clear(); lead.visible = false; BANKS.forEach((b) => (b.kick = 0)); }
let burstN = 0;
function orbScore(user) { // a game went final
  const b = BURSTS[1 + (burstN++ % 2)]; b.fire(ORB.pos.clone(), user ? 1.2 : 0.45); ORB.kick = user ? 1.6 : 1;
  orbSparkBurst(ORB.pos, user ? 260 : 90, user ? 22 : 14); U.crowdFlash.value = Math.max(U.crowdFlash.value, user ? 1 : 0.45);
  if (user) { SHOW.strobe = 1; SHOW.ripple = 1; burst.fire(ORB.pos.clone(), 1.4); }
}
function orbBurstAll() { orbSparkBurst(V3(0, 23, 0), MOBILE ? 300 : 700, 30); }


/* ================= camera director ================= */
const cam = { pos: new THREE.Vector3(-60, 1, 6), look: new THREE.Vector3(0, 1, 0), tPos: new THREE.Vector3(), tLook: new THREE.Vector3(), k: 2, shake: 0, fov: 40, fovT: 40 };
function damp(v, target, k, dt) { v.lerp(target, 1 - Math.exp(-k * dt)); }
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const easeIO = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
/* ================= controller (the game drives this; the overlay text is React's job) ================= */
function resize() {
  const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
  renderer.setSize(w, h, false); composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  bloom.resolution.set(w / 2, h / 2);
  rt.setSize(Math.round(w * PR * 0.4), Math.round(h * PR * 0.4));
  finalPass.uniforms.uRes.value.set(w, h);
}
function lightsUp(T0, dur) { BANKS.forEach((b, i) => { const t = (S.T - T0 - i * dur / 10) / 0.35; let v = Math.max(0, Math.min(1, t)); if (t > 0 && t < 1.3) v *= 0.55 + 0.45 * Math.abs(Math.sin(t * 23 + i)); b.on = Math.max(b.on, v); }); U.light.value = BANKS.reduce((a, b) => a + b.on, 0) / BANKS.length; }

function begin(o) {
  S.style = o.style; S.T = 0; S.F = 0; S.mode = 'run'; S.on = true; S.rippled = false; S.burstDone = false; S.shot = null;
  orbReset(); flyReset(0); ORB.pos.set(5, 1.4, 0); ORB.last.copy(ORB.pos); ORB.on = true; ORB.grow = 0.2;
  cam.pos.set(-34, 1.1, 9); cam.look.set(5, 1.4, 0); cam.tPos.copy(cam.pos); cam.tLook.copy(cam.look); cam.k = 2; cam.fov = cam.fovT = 36;
  FOG.density.value = scene.fog.density = 0.0068;
  U.light.value = 0; BANKS.forEach((b) => (b.on = 0)); ball.visible = false; U.glowStr.value = 0; U.crowdFlash.value = 0; BURSTS.forEach((b) => (b.t = 99));
  S.introDone = !o.intro || S.style !== 'cinematic';
  if (S.introDone) {
    BANKS.forEach((b) => (b.on = 1)); U.light.value = 1; ORB.grow = 1;
    if (S.style === 'board') { flyReset(1); cam.pos.set(-150, 70, 120); cam.look.set(0, 0, 0); cam.fov = cam.fovT = 40; }
  }
  resize(); last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
}
function stopLoop() { S.on = false; cancelAnimationFrame(raf); ORB.on = false; orbReset(); }

let last = 0, raf = 0, perfAcc = 0, perfN = 0, degraded = MOBILE;
function frame(now) {
  if (!S.on) return;
  raf = requestAnimationFrame(frame);
  if (canvas.clientWidth !== lastW || canvas.clientHeight !== lastH) { lastW = canvas.clientWidth; lastH = canvas.clientHeight; resize(); }
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  perfAcc += dt; perfN++;
  if (perfN === 90) { if (!degraded && perfAcc / perfN > 1 / 38) { degraded = true; reflectOn = false; fieldMat.uniforms.uRefl.value = 0; PR = 1; renderer.setPixelRatio(1); resize(); } perfAcc = 0; perfN = 0; }
  S.T += dt; U.time.value += dt; finalPass.uniforms.uTime.value = U.time.value;
  if (S.mode === 'run') runFrame(dt); else finishFrame(dt);
  hazes.forEach((h, i) => { h.material.opacity = U.light.value * 0.045; h.position.x += Math.sin(U.time.value * 0.05 + i) * dt * 0.6; });
  lamps.material.uniforms.uBank.value = BANKS.map((b) => b.on);
  BANKS.forEach((b) => (b.beam.material.uniforms.uI.value = b.on));
  const Lv = U.light.value; keyA.intensity = 0.62 * Lv; keyB.intensity = 0.45 * Lv; rimC.intensity = 0.7 * Lv; hemi.intensity = 0.04 + 0.22 * Lv; glowL.position.copy(U.glowPos.value); glowL.intensity = U.glowStr.value * 2.2;
  U.crowdFlash.value = Math.max(0, U.crowdFlash.value - dt * 0.6);
  orbUpdate(dt);
  updateShow(dt);
  damp(cam.pos, cam.tPos, cam.k, dt); damp(cam.look, cam.tLook, cam.k * 1.3, dt);
  camera.position.copy(cam.pos); camera.position.y = Math.max(0.35, camera.position.y);
  cam.fov += (cam.fovT - cam.fov) * (1 - Math.exp(-dt * 1.5)); const wide = camera.aspect < 0.75 ? 1.55 : camera.aspect < 1.2 ? 1.25 : 1; camera.fov = Math.min(80, cam.fov * wide); camera.updateProjectionMatrix();
  camera.lookAt(cam.look);
  if (reflectOn) {
    const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
    mirrorCam.copy(camera); mirrorCam.position.set(camera.position.x, -camera.position.y, camera.position.z);
    const tgt = camera.position.clone().addScaledVector(dir, 20); tgt.y = -tgt.y; mirrorCam.up.set(0, 1, 0); mirrorCam.lookAt(tgt); mirrorCam.updateMatrixWorld(); mirrorCam.matrixWorldInverse.copy(mirrorCam.matrixWorld).invert();
    texMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);
    ground.visible = false; hazes.forEach((h) => (h.visible = false)); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, mirrorCam); renderer.setRenderTarget(null); ground.visible = true; hazes.forEach((h) => (h.visible = true));
  }
  composer.render(dt);
}
let lastW = 0, lastH = 0;

function runFrame(dt) {
  const T = S.T;
  if (S.style === 'board') {
    lightsUp(-10, 0.1); flyStep(dt); const a = -0.9 + T * 0.03; const port = camera.aspect < 0.9;
    cam.tPos.set(Math.sin(a) * (port ? 210 : 165), port ? 95 : 70, Math.cos(a) * (port ? 210 : 165)); cam.tLook.set(0, 0, 0); cam.k = 1; cam.fovT = 40;
    return;
  }
  // OPENING: darkness, one point of light hovering over midfield, the stadium wakes up around it
  if (!S.introDone) {
    ORB.grow = 0.2 + 0.8 * ease((T - 0.3) / 1.6); ORB.pos.set(5, 1.4 + Math.sin(T * 1.4) * 0.15, 0);
    if (T > 1.8) lightsUp(1.8, 3.2);
    if (T > 4.6 && !S.rippled) { S.rippled = true; SHOW.ripple = 1; gameFinalPulse(); orbSparkBurst(ORB.pos, 160, 12); ORB.kick = 1.2; }
    const k = easeIO(T / 5); cam.tPos.set(-34 + 16 * k, 1.1 + 0.6 * k, 9 - 4 * k); cam.tLook.copy(ORB.pos); cam.k = 2.4; cam.fovT = 36 - 4 * k;
    if (T > 5) { S.introDone = true; flyReset(0); }
    return;
  }
  lightsUp(-10, 0.1);
  const cut = flyStep(dt), shot = MOVES[FLY.i].shot;
  if (shot !== S.shot) { S.shot = shot; S.shotT = 0; S.shotBase = Math.atan2(cam.pos.z, cam.pos.x); }
  S.shotT += dt;
  const o = ORB.pos, d = ORB.dir; const port = camera.aspect < 0.9;
  if (shot === 'low') { const a = 2.6 + S.shotT * 0.12; cam.tPos.set(Math.cos(a) * 46, 1.2, Math.sin(a) * 30); cam.tLook.copy(o); cam.k = 1.6; cam.fovT = 46; }
  else if (shot === 'chase') { const inward = V3(-o.x, 0, -o.z).normalize(); cam.tPos.copy(o).addScaledVector(d, -26).add(V3(0, 9, 0)).addScaledVector(inward, 16); cam.tLook.copy(o).addScaledVector(d, 8).addScaledVector(inward, 4).setY(o.y - 4); cam.k = 3.2; cam.fovT = port ? 50 : 44; }
  else if (shot === 'side') { cam.tPos.set(o.x * 0.75 - 8, 1.0, 34); cam.tLook.copy(o); cam.k = 2.6; cam.fovT = 40; }
  else if (shot === 'high') { const a = S.shotBase + S.shotT * 0.09; cam.tPos.set(Math.cos(a) * 92, 46, Math.sin(a) * 70); cam.tLook.copy(o).multiplyScalar(0.55); cam.k = 1.2; cam.fovT = 42; }
  else { cam.tPos.set(-58, 6, 0); cam.tLook.copy(o); cam.k = 1.8; cam.fovT = 48; }
  if (cut && !REDUCED && shot !== 'chase') { cam.pos.copy(cam.tPos); cam.look.copy(cam.tLook); }
}
function finish() {
  if (S.mode !== 'run') return;
  S.mode = 'finish'; S.F = 0; ORB.on = true; S.finFrom = ORB.pos.clone();
}
function finishFrame(dt) {
  S.F += dt; const F = S.F;
  FOG.density.value = scene.fog.density = 0.0068 - 0.0042 * easeIO(F / 2.5);
  BANKS.forEach((b) => (b.on = Math.min(1.25, Math.max(b.on, F / 0.8) + (F > 1.3 && F < 1.9 ? 0.25 * Math.sin((F - 1.3) / 0.6 * Math.PI) : 0))));
  U.light.value = Math.min(1, BANKS.reduce((a, b) => a + Math.min(1, b.on), 0) / BANKS.length);
  // the ball of light rises over midfield and explodes as WEEK COMPLETE lands
  if (F < 1.3) { const k = easeIO(F / 1.3); ORB.pos.lerpVectors(S.finFrom, V3(0, 23, 0), k); ORB.pos.y += Math.sin(k * Math.PI) * 10; ORB.grow = 1 + k * 1.6; }
  else if (!S.burstDone) {
    S.burstDone = true; ORB.on = false; orbBurstAll(); burst.fire(V3(0, 23, 0), 2.2); U.crowdFlash.value = 1.2; SHOW.strobe = 1.2; SHOW.ripple = 1; gameFinalPulse();
    if (opts.onPeak) opts.onPeak();
    setTimeout(() => S.on && BURSTS[1].fire(bowlPoint(0.6, 46).setY(36), 1.3), 450); setTimeout(() => S.on && BURSTS[2].fire(bowlPoint(3.7, 46).setY(36), 1.3), 800);
  }
  if (F > 1.3 && F < 4) U.crowdFlash.value = Math.max(U.crowdFlash.value, 0.6);
  const port = camera.aspect < 0.9; const a = -0.55 + F * 0.035;
  cam.tPos.set(Math.sin(a) * (port ? 230 : 175), port ? 120 : 82, Math.cos(a) * (port ? 230 : 175)); cam.tLook.set(0, port ? -18 : 2, 0); cam.k = F < 0.2 ? 0.6 : 0.9; cam.fovT = 42;
}

return {
  canvas,
  begin,
  score(user) { if (S.on && S.mode === 'run') { gameFinalPulse(); orbScore(!!user); } },
  weekDone() { if (S.on && S.mode === 'run') { SHOW.ripple = 1; gameFinalPulse(); U.crowdFlash.value = Math.max(U.crowdFlash.value, 0.8); } },
  finish,
  stop: stopLoop,
  setPeakHandler(f) { opts.onPeak = f; },
};
}
