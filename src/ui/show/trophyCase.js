// The trophy case (spec 11 section 5.20c; Ian, 2026-12-18: the trophy room "in some smaller capacity").
// One lit display wall at the top of team history: a silver cup on a pedestal for every Super Bowl, a
// pennant for every division title and framed jerseys for franchise legends. Ported from the approved
// preview (previews/showoff-trophy). Pure visuals from the worker's trophyCase view; no randomness.
/* eslint-disable */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

const MAX_CUPS = 7;
const MAX_PENNANTS = 12;
const FONT = '"Barlow Condensed", "Arial Narrow", Impact, sans-serif';

export function createTrophyCase(host, data, onPick) {
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.setAttribute('aria-label', 'Trophy case');
  host.appendChild(canvas);
  const R = new THREE.WebGLRenderer({ canvas, antialias: true });
  R.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  R.outputEncoding = THREE.sRGBEncoding;
  R.toneMapping = THREE.ACESFilmicToneMapping;
  R.toneMappingExposure = 1.1;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03050b);
  const cam = new THREE.PerspectiveCamera(38, 2, 0.1, 100);
  const comp = new EffectComposer(R);
  comp.addPass(new RenderPass(scene, cam));
  comp.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.5, 0.82));
  const C = (h) => new THREE.Color(h);
  const [c1, c2] = data.colors;
  const disposables = [];
  const keep = (x) => (disposables.push(x), x);
  function tex(w, h, fn) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h);
    const t = keep(new THREE.CanvasTexture(c)); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
  }
  // reflections: a dark box with a few bright strips
  {
    const es = new THREE.Scene(); es.background = new THREE.Color(0x2a2f3a);
    const strip = (x, y, z, w, h, c, ry = 0, rx = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); es.add(m); };
    for (let i = -2; i <= 2; i++) strip(i * 3, 8, 0, 1, 20, 0xffffff, 0, Math.PI / 2);
    strip(-10, 3, 0, 20, 2, 0xfff0d0, Math.PI / 2); strip(10, 3, 0, 20, 2, 0xd0e0ff, Math.PI / 2); strip(0, 2, 10, 10, 2, 0xffe2a0); strip(0, 4, -10, 16, 5, 0xf4f6ff); strip(0, 4, 10, 16, 4, 0xffffff);
    const pm = new THREE.PMREMGenerator(R); scene.environment = keep(pm.fromScene(es, 0.04).texture); pm.dispose();
  }
  // wall, floor, shelf light
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 12), new THREE.MeshStandardMaterial({ color: C(c1).lerp(C('#0a0e18'), 0.55), roughness: 0.75, envMapIntensity: 0.2 }));
  wall.position.set(0, 4, -3); scene.add(wall);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.25, metalness: 0.3, envMapIntensity: 0.5 }));
  floor.rotation.x = -Math.PI / 2; floor.position.z = 2; scene.add(floor);
  const ledM = new THREE.MeshBasicMaterial({ color: C(c2), toneMapped: false });
  const led = new THREE.Mesh(new THREE.BoxGeometry(30, 0.05, 0.05), ledM); led.position.set(0, 0.03, -2.95); scene.add(led);
  scene.add(new THREE.HemisphereLight(0x8a9cc8, 0x101218, 0.55));
  const title = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 0.9), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, map: tex(1536, 188, (g, w, h) => {
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#e9d9a8'; g.font = `800 120px ${FONT}`;
    const n = data.titles.length; g.fillText(n ? `${n}× CHAMPIONS` : `${data.nick.toUpperCase()} TROPHY CASE`, w / 2, h / 2 + 6);
  }) }));
  title.position.set(0, 5.05, -2.95); scene.add(title);
  // materials
  const silver = new THREE.MeshPhysicalMaterial({ color: 0xe8ecf2, metalness: 1, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.6 });
  const gold = new THREE.MeshPhysicalMaterial({ color: 0xe2b85c, metalness: 1, roughness: 0.2, clearcoat: 0.6, envMapIntensity: 1.5 });
  const marble = new THREE.MeshStandardMaterial({ color: 0x101216, roughness: 0.25, metalness: 0.2 });
  const pedM = new THREE.MeshStandardMaterial({ color: 0x15171d, roughness: 0.35, metalness: 0.3, envMapIntensity: 0.4 });
  function cup() {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.32, 40), marble); base.position.y = 0.16; g.add(base);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.06, 40), silver); band.position.y = 0.35; g.add(band);
    const prof = [[0, 0], [0.42, 0], [0.42, 0.08], [0.18, 0.16], [0.1, 0.4], [0.08, 0.75], [0.13, 0.9], [0.3, 1.05], [0.42, 1.35], [0.48, 1.7], [0.52, 1.85], [0.47, 1.86], [0, 1.8]].map(([x, y]) => new THREE.Vector2(x, y));
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), silver); body.position.y = 0.38; g.add(body);
    for (const s of [-1, 1]) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.035, 10, 28, Math.PI * 1.25), gold); h.position.set(s * 0.47, 1.92, 0); h.rotation.z = s > 0 ? -Math.PI * 0.62 : Math.PI * 1.62; g.add(h); }
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 12), silver); ball.scale.set(1, 1, 1.7); ball.position.y = 2.42; ball.rotation.x = -0.5; g.add(ball);
    return g;
  }
  function plaque(a, b) {
    const map = tex(512, 164, (g, w, h) => { g.fillStyle = '#caa24e'; g.fillRect(0, 0, w, h); g.strokeStyle = '#6b5420'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16); g.fillStyle = '#2b210c'; g.textAlign = 'center'; const fit = (txt, px, y, wt) => { let s = px; do { g.font = `${wt} ${s}px ${FONT}`; s -= 2; } while (g.measureText(txt).width > w - 56 && s > 12); g.fillText(txt, w / 2, y); }; fit(a, 60, 76, 800); fit(b, 34, 126, 700); });
    return new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.42), new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.45, metalness: 0.6, roughness: 0.35 }));
  }
  const beamMat = () => new THREE.ShaderMaterial({ uniforms: { op: { value: 0.12 } }, vertexShader: 'varying float vy;varying vec3 vN;varying vec3 vV;void main(){vy=uv.y;vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}', fragmentShader: 'uniform float op;varying float vy;varying vec3 vN;varying vec3 vV;void main(){float e=pow(abs(dot(vN,vV)),2.);float a=op*pow(vy,1.2)*e;gl_FragColor=vec4(vec3(1.,.93,.8)*a,a);}', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  function spot(x, z, ty) {
    const sp = new THREE.SpotLight(0xfff1dc, 2.1, 16, 0.34, 0.6, 1.4); sp.position.set(x, 8.5, z + 1.5); sp.target.position.set(x, ty, z); scene.add(sp, sp.target);
    const from = sp.position.clone(), to = new THREE.Vector3(x, 0, z), len = from.distanceTo(to);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.2, len, 28, 1, true), beamMat()); cone.geometry.translate(0, -len / 2, 0); cone.position.copy(from); cone.lookAt(to); cone.rotateX(-Math.PI / 2); scene.add(cone);
  }
  // cups (or one empty pedestal)
  const picks = [], cups = [];
  const shown = data.titles.slice(-MAX_CUPS);
  const slots = Math.max(1, shown.length);
  const span = Math.min(2.6, 16 / slots);
  for (let i = 0; i < slots; i++) {
    const x = (i - (slots - 1) / 2) * span, z = 0;
    const ped = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.4), pedM); ped.position.set(x, 0.55, z); scene.add(ped);
    const t = shown[i];
    const pl = t ? plaque(`${t.year} CHAMPIONS`, t.record) : plaque('YOUR FIRST TITLE', 'GOES HERE');
    pl.position.set(x, 0.62, z + 0.71); scene.add(pl);
    if (t) {
      const cp = cup(); cp.position.set(x, 1.1, z); cp.rotation.y = i; scene.add(cp); cups.push(cp);
      picks.push({ objs: [ped, cp, pl], text: `${t.year} Super Bowl champions · ${t.record}${t.star ? ` · best player: ${t.star}` : ''}` });
    } else picks.push({ objs: [ped, pl], text: 'No Super Bowl yet. Win one and the first cup goes on this pedestal.' });
    spot(x, z, 1.8);
  }
  if (data.titles.length > MAX_CUPS) {
    const more = plaque(`+${data.titles.length - MAX_CUPS} MORE`, `${data.titles[0].season}-${data.titles[data.titles.length - MAX_CUPS - 1].season}`);
    more.position.set(0, 0.2, 1.3); more.rotation.x = -0.6; scene.add(more);
  }
  // division pennants along the top of the wall
  const pens = data.divisions.slice(-MAX_PENNANTS), penM = [];
  pens.forEach((season, i) => {
    const x = (i % 2 ? 1 : -1) * (4.4 + Math.floor(i / 2) * 0.85);
    const map = tex(128, 256, (g, w, h) => { g.fillStyle = c1; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w / 2, h); g.closePath(); g.fill(); g.strokeStyle = c2; g.lineWidth = 6; g.stroke(); g.save(); g.translate(w / 2, 86); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `800 40px ${FONT}`; g.fillText(String(season), 0, 0); g.font = `700 22px ${FONT}`; g.fillStyle = c2; g.fillText('DIVISION', 0, 30); g.restore(); });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 1.2), new THREE.MeshStandardMaterial({ map, transparent: true, side: THREE.DoubleSide, roughness: 0.8, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.15 }));
    p.position.set(x, 4.95, -2.9); p.userData.sway = i; scene.add(p); penM.push(p);
    picks.push({ objs: [p], text: `${season} division champions` });
  });
  // legends: framed jerseys on the sides
  data.legends.forEach((lg, i) => {
    const side = i % 2 ? 1 : -1, row = Math.floor(i / 2);
    const x = side * (Math.max(5.2, (slots * span) / 2 + 2.2) + row * 2.4);
    const map = tex(512, 620, (g, w, h) => {
      g.fillStyle = '#090b10'; g.fillRect(0, 0, w, h); g.fillStyle = c1; g.beginPath(); g.moveTo(140, 60); g.lineTo(200, 40); g.quadraticCurveTo(256, 90, 312, 40); g.lineTo(372, 60); g.lineTo(470, 140); g.lineTo(420, 230); g.lineTo(380, 205); g.lineTo(380, 520); g.lineTo(132, 520); g.lineTo(132, 205); g.lineTo(92, 230); g.lineTo(42, 140); g.closePath(); g.fill();
      g.strokeStyle = '#d8b45a'; g.lineWidth = 8; g.stroke(); g.fillStyle = '#ffffff'; g.textAlign = 'center';
      g.font = `800 64px ${FONT}`; g.fillText(lg.name.split(' ').slice(1).join(' ').toUpperCase(), w / 2, 250);
      g.font = `800 ${lg.number != null ? 170 : 120}px ${FONT}`; g.fillStyle = c2; g.fillText(lg.number != null ? String(lg.number) : lg.pos, w / 2, lg.number != null ? 430 : 400);
      g.font = `700 38px ${FONT}`; g.fillStyle = '#d8b45a'; g.fillText(lg.number != null ? `RETIRED · ${lg.years}` : `HALL OF FAME · ${lg.years}`, w / 2, 590);
    });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.5, 0.12), new THREE.MeshStandardMaterial({ color: 0x0d0f14, roughness: 0.3, metalness: 0.6 }));
    frame.position.set(x, 2.75, -2.9); scene.add(frame);
    const j = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.3), new THREE.MeshStandardMaterial({ map, roughness: 0.6, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.2 }));
    j.position.set(x, 2.75, -2.83); scene.add(j);
    const sp = new THREE.SpotLight(0xfff1dc, 1.4, 12, 0.4, 0.55, 1.3); sp.position.set(x, 8, 1); sp.target.position.set(x, 2.75, -2.9); scene.add(sp, sp.target);
    picks.push({ objs: [frame, j], text: `${lg.name} · ${lg.pos}${lg.number != null ? ` · No. ${lg.number} retired` : ''}${lg.hof ? ' · Hall of Famer' : ''} · ${lg.seasons} seasons here (${lg.years})` });
  });
  // camera framing: wide enough for everything on the wall
  // A wide box shows pennants beside the title; a narrow one (phones) stacks them above it so the cups stay big.
  const coreW = (slots * span) / 2 + (data.legends.length ? 3.6 + Math.floor((data.legends.length - 1) / 2) * 2.4 : 1.2);
  const TAN = Math.tan((38 * Math.PI) / 360);
  let mouse = { x: 0, y: 0 }, W = 1, H = 1, camY = 3, lookY = 2.75;
  function resize() {
    W = host.clientWidth || 1; H = host.clientHeight || 1;
    R.setSize(W, H, false); comp.setSize(W, H); cam.aspect = W / H;
    const narrow = cam.aspect < 1.4 && penM.length > 0;
    penM.forEach((p, i) => {
      if (narrow) p.position.set((i - (penM.length - 1) / 2) * 0.72, 6.2, -2.9);
      else p.position.set((i % 2 ? 1 : -1) * (4.4 + Math.floor(i / 2) * 0.85), 4.95, -2.9);
    });
    const halfW = narrow ? Math.max(3.4, coreW, (penM.length * 0.72) / 2 + 0.3) : Math.max(6.5, coreW, penM.length ? 4.9 + Math.floor((penM.length - 1) / 2) * 0.85 : 0);
    const top = narrow ? 6.9 : 5.8, bottom = 0;
    lookY = (top + bottom) / 2; camY = lookY + 0.25;
    const L = Math.max(((top - bottom) / 2) / TAN, halfW / TAN / cam.aspect);
    cam.position.set(0, camY, L + 0.4); cam.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(host); resize();
  const ray = new THREE.Raycaster(), mp = new THREE.Vector2();
  const all = picks.flatMap((p) => p.objs.map((o) => ((o.userData.pick = p), o)));
  function hit(e) {
    const b = canvas.getBoundingClientRect(); mp.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(mp, cam); const h = ray.intersectObjects(all, true)[0]; let o = h && h.object; while (o && !o.userData.pick) o = o.parent; return o ? o.userData.pick : null;
  }
  const onMove = (e) => { const b = canvas.getBoundingClientRect(); mouse = { x: ((e.clientX - b.left) / b.width) * 2 - 1, y: ((e.clientY - b.top) / b.height) * 2 - 1 }; canvas.style.cursor = hit(e) ? 'pointer' : 'default'; };
  const onClick = (e) => { const p = hit(e); if (p && onPick) onPick(p.text); };
  canvas.addEventListener('pointermove', onMove); canvas.addEventListener('click', onClick);
  let raf = 0, t0 = performance.now(), visible = true;
  const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; }); io.observe(host);
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!visible) return;
    const t = (now - t0) / 1000;
    if (!REDUCED) { cups.forEach((c, i) => { c.rotation.y = t * 0.3 + i; }); scene.traverse((o) => { if (o.userData.sway != null) o.rotation.y = Math.sin(t * 0.6 + o.userData.sway) * 0.08; }); }
        cam.position.x += ((REDUCED ? 0 : mouse.x * 0.8) - cam.position.x) * 0.05;
    cam.position.y += ((REDUCED ? camY : camY - mouse.y * 0.3) - cam.position.y) * 0.05;
    cam.lookAt(0, lookY, -1);
    comp.render();
  }
  raf = requestAnimationFrame(frame);
  return {
    dispose() {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('click', onClick);
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); });
      disposables.forEach((d) => d.dispose()); comp.dispose && comp.dispose(); R.dispose(); canvas.remove();
    },
  };
}
