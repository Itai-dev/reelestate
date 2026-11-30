// A walk through one apartment in 3D. The model (walls, openings, furniture volumes) is read from
// models/<id>.json, drawn in plan pixels; here it is raised to metres. Drag to look, tap the floor
// or the plan to walk there (the route goes through the doors), or use the keys / the pad.
import * as THREE from "./vendor/three.module.min.js";

const $ = (id) => document.getElementById(id);
const id = (new URLSearchParams(location.search).get("m") || "M11").toUpperCase().replace(/[^A-Z0-9]/g, "");
const M = await (await fetch(`models/${id}.json`)).json();
const S = 1 / M.ppm, H = M.height, EYE = 1.55, R = 0.24;

$("apt").textContent = `Mieszkanie ${M.id}`;
$("plan").src = M.plan;
$("back").href = `index.html?m=${M.id}&in=1`;
$("home").href = `index.html?m=${M.id}`;

/* ------------------------------------------------------------------ scene */
const canvas = $("gl");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfd6ea);
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 200);

new THREE.TextureLoader().load(M.sky, (t) => {
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  scene.background = t; scene.backgroundRotation = new THREE.Euler(0, Math.PI * 0.25, 0);
});

// light: soft sky light everywhere, and a sun that only gets in through the windows
scene.add(new THREE.HemisphereLight(0xffffff, 0xb9a88c, 1.15));
scene.add(new THREE.AmbientLight(0xfff4e6, 0.3));
// two soft side lights without shadows, so walls facing different ways read differently
[[1, 0.25, 0.35, 0.55], [-0.4, 0.2, -1, 0.3]].forEach(([x, y, z, k]) => { const l = new THREE.DirectionalLight(0xfff6ea, k); l.position.set(x, y, z); scene.add(l); });
const sun = new THREE.DirectionalLight(0xfff0d8, 4.2);
const cx = (M.w / 2) * S, cz = (M.h / 2) * S;
sun.position.set(cx + 5, 7, cz + 9); sun.target.position.set(cx, 0, cz);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.5, far: 30 });
scene.add(sun, sun.target);

function planks() { // oak floor, drawn once
  const c = document.createElement("canvas"); c.width = 1024; c.height = 1024;
  const g = c.getContext("2d"), rows = 8, ph = 1024 / rows;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let r = 0; r < rows; r++) {
    let x = -rnd() * 400;
    while (x < 1024) {
      const w = 420 + rnd() * 260, l = 62 + rnd() * 9;
      g.fillStyle = `hsl(${31 + rnd() * 4}, ${38 + rnd() * 8}%, ${l}%)`; g.fillRect(x, r * ph, w, ph);
      for (let k = 0; k < 26; k++) { g.fillStyle = `rgba(110, 72, 30, ${0.02 + rnd() * 0.05})`; g.fillRect(x, r * ph + rnd() * ph, w, 1 + rnd() * 2); }
      g.fillStyle = "rgba(70, 45, 20, .35)"; g.fillRect(x + w - 1.5, r * ph, 1.5, ph);
      x += w;
    }
    g.fillStyle = "rgba(70, 45, 20, .3)"; g.fillRect(0, r * ph, 1024, 1.5);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.repeat.set(1 / 3.4, 1 / 1.5);
  return t;
}
function tiles(base, line, size) {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  g.fillStyle = base; g.fillRect(0, 0, 256, 256); g.strokeStyle = line; g.lineWidth = 3; g.strokeRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1 / size, 1 / size);
  return t;
}
function shade() { // walls are a touch darker where they meet the floor and the ceiling
  const c = document.createElement("canvas"); c.width = 4; c.height = 256; const g = c.getContext("2d"), gr = g.createLinearGradient(0, 0, 0, 256);
  [[0, 205], [0.07, 240], [0.3, 255], [0.8, 252], [0.94, 236], [1, 196]].forEach(([p, v]) => gr.addColorStop(p, `rgb(${v},${v},${v})`));
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const mat = {
  wall: new THREE.MeshStandardMaterial({ color: 0xf5f2ec, roughness: 0.95, map: shade() }),
  skirt: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }),
  ceil: new THREE.MeshBasicMaterial({ color: 0xf1ede6 }), // lit from below in reality; here simply bright
  floor: new THREE.MeshStandardMaterial({ map: planks(), roughness: 0.62 }),
  bath: new THREE.MeshStandardMaterial({ map: tiles("#ddd2c1", "#c9bca8", 0.6), roughness: 0.5 }),
  deck: new THREE.MeshStandardMaterial({ map: tiles("#b9b9b6", "#9d9d9a", 0.6), roughness: 0.8 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf2f0eb, roughness: 0.7 }),
  oak: new THREE.MeshStandardMaterial({ color: 0xc79a62, roughness: 0.6 }),
  linen: new THREE.MeshStandardMaterial({ color: 0xe9e3d6, roughness: 1 }),
  sage: new THREE.MeshStandardMaterial({ color: 0x9aa58a, roughness: 1 }),
  fabric: new THREE.MeshStandardMaterial({ color: 0xcfc6b6, roughness: 1 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x3b3d40, roughness: 0.6, metalness: 0.3 }),
  frame: new THREE.MeshStandardMaterial({ color: 0xc9a06c, roughness: 0.55 }),
  glass: new THREE.MeshStandardMaterial({ color: 0xdfeef5, roughness: 0.05, transparent: true, opacity: 0.16 }),
};
// a box given in plan pixels and metres of height; planar-mapped floors use world UVs
function box(x0, y0, x1, y1, z0, z1, m, o = {}) {
  const w = (x1 - x0) * S, d = (y1 - y0) * S, h = z1 - z0;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(((x0 + x1) / 2) * S, (z0 + z1) / 2, ((y0 + y1) / 2) * S);
  mesh.castShadow = o.cast !== false; mesh.receiveShadow = true;
  scene.add(mesh); return mesh;
}
function slab(x0, y0, x1, y1, y, m, up = true) {
  const w = (x1 - x0) * S, d = (y1 - y0) * S, g = new THREE.PlaneGeometry(w, d);
  const uv = g.attributes.uv; // metres, so textures keep their real size
  for (let i = 0; i < uv.count; i++) uv.setXY(i, x0 * S + uv.getX(i) * w, y0 * S + (1 - uv.getY(i)) * d);
  const mesh = new THREE.Mesh(g, m); mesh.rotation.x = up ? -Math.PI / 2 : Math.PI / 2;
  mesh.position.set(((x0 + x1) / 2) * S, y, ((y0 + y1) / 2) * S); mesh.receiveShadow = true;
  scene.add(mesh); return mesh;
}

const xs = M.walls.flatMap((w) => [w[0], w[2]]), ys = M.walls.flatMap((w) => [w[1], w[3]]);
const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
slab(bx0, by0, bx1, by1, 0, mat.floor);
M.rooms.filter((r) => /azienka|WC|Toaleta/i.test(r[0])).forEach((r) => slab(r[1], r[2], r[3], r[4], 0.004, mat.bath));
const roof = box(bx0 - 20, by0 - 20, bx1 + 20, by1 + 20, H, H + 0.25, mat.ceil); // keeps the sun out except through the windows
roof.receiveShadow = false;
slab(bx0, by0, bx1, by1, H - 0.001, mat.ceil, false);
M.walls.forEach((w) => { box(w[0], w[1], w[2], w[3], 0, H, mat.wall); box(w[0] - 1, w[1] - 1, w[2] + 1, w[3] + 1, 0, 0.08, mat.skirt, { cast: false }); });
M.lintels.forEach((w) => box(w[0], w[1], w[2], w[3], 2.05, H, mat.wall));
const blocks = M.walls.map((w) => w.slice(0, 4)); // what you cannot walk through
M.glass.forEach(([x0, y0, x1, y1, sill, head]) => {
  if (sill > 0) box(x0, y0, x1, y1, 0, sill, mat.wall);
  box(x0, y0, x1, y1, head, H, mat.wall);
  const thin = x1 - x0 < y1 - y0, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, t = 2.5, f = 5;
  const pane = thin ? box(mx - t / 2, y0, mx + t / 2, y1, sill, head, mat.glass, { cast: false }) : box(x0, my - t / 2, x1, my + t / 2, sill, head, mat.glass, { cast: false });
  pane.receiveShadow = false;
  // oak frame: two posts, a mullion and the top and bottom rails
  const bar = (a0, b0, a1, b1, z0, z1) => box(a0, b0, a1, b1, z0, z1, mat.frame, { cast: true });
  if (thin) { [y0, my - f / 2, y1 - f].forEach((y) => bar(mx - f / 2, y, mx + f / 2, y + f, sill, head)); bar(mx - f / 2, y0, mx + f / 2, y1, sill, sill + 0.06); bar(mx - f / 2, y0, mx + f / 2, y1, head - 0.06, head); }
  else { [x0, mx - f / 2, x1 - f].forEach((x) => bar(x, my - f / 2, x + f, my + f / 2, sill, head)); bar(x0, my - f / 2, x1, my + f / 2, sill, sill + 0.06); bar(x0, my - f / 2, x1, my + f / 2, head - 0.06, head); }
  if (sill > 0) blocks.push([x0, y0, x1, y1]); // a glazed door (no sill) stands open
});
if (M.deck) {
  const [x0, y0, x1, y1] = M.deck, t = 3;
  box(x0, y0, x1, y1, -0.2, -0.002, mat.deck, { cast: false });
  [[x0, y0, x1, y0 + t], [x1 - t, y0, x1, y1], [x0, y1 - t, x1, y1]].forEach((r) => {
    box(r[0], r[1], r[2], r[3], 1.02, 1.08, mat.dark); box(r[0], r[1], r[2], r[3], 0, 0.05, mat.dark); blocks.push(r);
    const along = r[2] - r[0] > r[3] - r[1], n = Math.round(((along ? r[2] - r[0] : r[3] - r[1]) * S) / 0.11);
    for (let i = 0; i <= n; i++) { const p = i / n; const bx = along ? r[0] + p * (r[2] - r[0] - 1.6) : r[0] + 0.7, by = along ? r[1] + 0.7 : r[1] + p * (r[3] - r[1] - 1.6); box(bx, by, bx + 1.6, by + 1.6, 0.05, 1.02, mat.dark, { cast: i % 2 === 0 }); }
  });
}
M.items.forEach(([kind, x0, y0, x1, y1, h, m]) => {
  const mm = mat[m] || mat.white, w = x1 - x0, d = y1 - y0;
  if (kind === "table") {
    box(x0, y0, x1, y1, h - 0.04, h, mm);
    [[x0 + 3, y0 + 3], [x1 - 7, y0 + 3], [x0 + 3, y1 - 7], [x1 - 7, y1 - 7]].forEach(([a, b]) => box(a, b, a + 4, b + 4, 0, h - 0.04, mm));
  } else if (kind === "bed") {
    box(x0, y0, x1, y1, 0.08, 0.3, mat.oak); box(x0 + 2, y0 + 2, x1 - 2, y1 - 2, 0.3, h, mm);
    const head = w > d ? "x" : "y"; // pillows and a throw
    if (head === "y") { box(x0 + 8, y0 + 6, x1 - 8, y0 + 40, h, h + 0.12, mat.white); box(x0 + 2, y1 - d * 0.45, x1 - 2, y1 - 2, h, h + 0.03, mat.sage); box(x0, y0 - 5, x1, y0 + 2, 0.08, 1.0, mat.fabric); }
    else { box(x0 + 6, y0 + 8, x0 + 40, y1 - 8, h, h + 0.12, mat.white); box(x1 - w * 0.45, y0 + 2, x1 - 2, y1 - 2, h, h + 0.03, mat.sage); box(x0 - 5, y0, x0 + 2, y1, 0.08, 1.0, mat.fabric); }
  } else if (kind === "sofa") {
    box(x0, y0, x1, y1, 0.1, h, mm);
    const back = 22; if (w < d) box(x1 - back, y0, x1, y1, h, h + 0.4, mm); else box(x0, y1 - back, x1, y1, h, h + 0.4, mm);
    if (w < d) { box(x0, y0, x1, y0 + 14, h, h + 0.2, mm); box(x0, y1 - 14, x1, y1, h, h + 0.2, mm); }
  } else if (kind === "top") box(x0, y0, x1, y1, h, h + 0.04, mm);
  else if (kind === "upper") box(x0, y0, x1, y1, h, h + 0.75, mm);
  else box(x0, y0, x1, y1, kind === "wardrobe" ? 0 : 0.02, h, mm);
  if (kind !== "top" && kind !== "upper") blocks.push([x0, y0, x1, y1]);
});
renderer.shadowMap.needsUpdate = true;

/* ------------------------------------------------------------- where you can walk */
const CELL = 0.08, gx0 = Math.min(bx0, M.deck ? M.deck[0] : bx0) * S - 0.5, gz0 = Math.min(by0, M.deck ? M.deck[1] : by0) * S - 0.5;
const gw = Math.ceil((Math.max(bx1, M.deck ? M.deck[2] : bx1) * S + 0.5 - gx0) / CELL), gh = Math.ceil((Math.max(by1, M.deck ? M.deck[3] : by1) * S + 0.5 - gz0) / CELL);
const hit = (x, z, r = R) => blocks.some((b) => { const dx = Math.max(b[0] * S - x, 0, x - b[2] * S), dz = Math.max(b[1] * S - z, 0, z - b[3] * S); return dx * dx + dz * dz < r * r; });
const inside = (x, z) => M.rooms.some((r) => x >= r[1] * S && x <= r[3] * S && z >= r[2] * S && z <= r[4] * S) || (x >= bx0 * S && x <= bx1 * S && z >= by0 * S && z <= by1 * S && !hit(x, z, 0.01));
const free = new Uint8Array(gw * gh);
for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const x = gx0 + (i + 0.5) * CELL, z = gz0 + (j + 0.5) * CELL; free[j * gw + i] = !hit(x, z, R + 0.04) && inside(x, z) ? 1 : 0; }
const cellOf = (x, z) => [Math.floor((x - gx0) / CELL), Math.floor((z - gz0) / CELL)];
function nearestFree(i, j) {
  for (let r = 0; r < 40; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
    const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < gw && b < gh && free[b * gw + a]) return [a, b];
  }
  return null;
}
function route(fx, fz, tx, tz) { // A* over the grid, then the corners are cut where the way is clear
  const s = nearestFree(...cellOf(fx, fz)), e = nearestFree(...cellOf(tx, tz)); if (!s || !e) return [];
  const N = gw * gh, g = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), open = [], si = s[1] * gw + s[0], ei = e[1] * gw + e[0];
  const hgt = (k) => Math.hypot((k % gw) - e[0], Math.floor(k / gw) - e[1]);
  g[si] = 0; open.push([hgt(si), si]); const done = new Uint8Array(N);
  while (open.length) {
    let bi = 0; for (let k = 1; k < open.length; k++) if (open[k][0] < open[bi][0]) bi = k;
    const cur = open.splice(bi, 1)[0][1]; if (cur === ei) break; if (done[cur]) continue; done[cur] = 1;
    const ci = cur % gw, cj = Math.floor(cur / gw);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue; const a = ci + di, b = cj + dj; if (a < 0 || b < 0 || a >= gw || b >= gh) continue;
      const n = b * gw + a; if (!free[n] || done[n]) continue;
      if (di && dj && (!free[cj * gw + a] || !free[b * gw + ci])) continue;
      const c = g[cur] + (di && dj ? 1.414 : 1); if (c < g[n]) { g[n] = c; from[n] = cur; open.push([c + hgt(n), n]); }
    }
  }
  if (from[ei] < 0 && ei !== si) return [];
  const pts = []; for (let k = ei; k >= 0; k = from[k]) pts.push([gx0 + ((k % gw) + 0.5) * CELL, gz0 + (Math.floor(k / gw) + 0.5) * CELL]);
  pts.reverse();
  const clear = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL / 2)); for (let k = 1; k < n; k++) { const [i, j] = cellOf(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n); if (!free[j * gw + i]) return false; } return true; };
  const out = [pts[0]]; let a = 0;
  while (a < pts.length - 1) { let b = pts.length - 1; while (b > a + 1 && !clear(pts[a], pts[b])) b--; out.push(pts[b]); a = b; }
  return out.slice(1);
}

/* --------------------------------------------------------------- moving */
const me = { x: M.start[0] * S, z: M.start[1] * S, yaw: (M.start[2] * Math.PI) / 180, pitch: 0, wantYaw: null };
let path = [], keys = {}, drag = null, moved = false, lastT = 0;
const turnTo = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
function step(dx, dz) { // slide along what is in the way
  if (!hit(me.x + dx, me.z + dz)) { me.x += dx; me.z += dz; return true; }
  if (!hit(me.x + dx, me.z)) { me.x += dx; return true; }
  if (!hit(me.x, me.z + dz)) { me.z += dz; return true; }
  return false;
}
const goTo = (x, z) => { path = route(me.x, me.z, x, z); hideHint(); };
function hideHint() { if (!moved) { moved = true; $("hint").style.opacity = 0; } }

addEventListener("keydown", (e) => { const k = { ArrowUp: "f", w: "f", ArrowDown: "b", s: "b", ArrowLeft: "l", ArrowRight: "r", a: "sl", d: "sr" }[e.key]; if (k) { keys[k] = true; path = []; hideHint(); e.preventDefault(); } });
addEventListener("keyup", (e) => { const k = { ArrowUp: "f", w: "f", ArrowDown: "b", s: "b", ArrowLeft: "l", ArrowRight: "r", a: "sl", d: "sr" }[e.key]; if (k) keys[k] = false; });
$("pad").querySelectorAll("button").forEach((b) => {
  const k = b.dataset.k, on = (e) => { e.preventDefault(); keys[k] = true; path = []; hideHint(); }, off = () => (keys[k] = false);
  b.addEventListener("pointerdown", on); b.addEventListener("pointerup", off); b.addEventListener("pointerleave", off); b.addEventListener("pointercancel", off);
});
canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const k = (camera.fov * Math.PI) / 180 / innerHeight;
  me.yaw += (e.clientX - drag.x) * k; me.pitch = Math.max(-0.9, Math.min(0.9, me.pitch - (e.clientY - drag.y) * k)); // the picture follows the finger
  drag.x = e.clientX; drag.y = e.clientY;
  if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 8) { me.wantYaw = null; hideHint(); }
});
const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), spot = new THREE.Vector3();
canvas.addEventListener("pointerup", (e) => {
  if (!drag) return;
  const tap = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 8 && performance.now() - drag.t < 500; drag = null;
  if (!tap) return;
  ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera);
  if (ray.ray.intersectPlane(ground, spot) && Math.hypot(spot.x - me.x, spot.z - me.z) < 14) goTo(spot.x, spot.z);
});
canvas.addEventListener("pointercancel", () => (drag = null));

/* ------------------------------------------------------------------ plan */
const map = $("map"); map.setAttribute("viewBox", `0 0 ${M.w} ${M.h}`);
const rr = M.w * 0.2, aa = (32 * Math.PI) / 180;
map.innerHTML = `<defs><radialGradient id="cg" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${rr}"><stop offset="0" stop-color="#a8905f" stop-opacity=".8"/><stop offset="1" stop-color="#a8905f" stop-opacity="0"/></radialGradient></defs>
  <polyline id="way" fill="none" stroke="#a8905f" stroke-width="${M.w * 0.006}" stroke-dasharray="${M.w * 0.012}" stroke-linecap="round"/>
  <g id="you"><path fill="url(#cg)" d="M0 0 L${rr * Math.cos(aa)} ${-rr * Math.sin(aa)} A${rr} ${rr} 0 0 1 ${rr * Math.cos(aa)} ${rr * Math.sin(aa)} Z"/><circle r="${M.w * 0.02}" fill="#a8905f" stroke="#fff" stroke-width="${M.w * 0.006}"/></g>`;
map.addEventListener("click", (e) => { const r = map.getBoundingClientRect(); goTo((((e.clientX - r.left) / r.width) * M.w) * S, (((e.clientY - r.top) / r.height) * M.h) * S); });
const you = map.querySelector("#you"), way = map.querySelector("#way");

function size() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = innerWidth < innerHeight ? 82 : 68; camera.updateProjectionMatrix(); }
addEventListener("resize", size); size();

let lastRoom = "";
function frame(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016); lastT = t;
  const sp = 1.5 * dt, fx = Math.cos(me.yaw), fz = -Math.sin(me.yaw); // yaw is counter-clockwise seen from above
  if (keys.l) me.yaw += 1.7 * dt; if (keys.r) me.yaw -= 1.7 * dt;
  if (keys.f) step(fx * sp, fz * sp); if (keys.b) step(-fx * sp, -fz * sp);
  if (keys.sl) step(fz * sp, -fx * sp); if (keys.sr) step(-fz * sp, fx * sp);
  if (path.length) {
    const [tx, tz] = path[0], d = Math.hypot(tx - me.x, tz - me.z);
    if (d < 0.06) path.shift();
    else {
      const m = Math.min(d, 1.7 * dt); if (!step(((tx - me.x) / d) * m, ((tz - me.z) / d) * m)) path = [];
      if (!drag && d > 0.3) { me.yaw = turnTo(me.yaw, Math.atan2(-(tz - me.z), tx - me.x), Math.min(1, 3.2 * dt)); me.pitch += (0 - me.pitch) * Math.min(1, 2 * dt); }
    }
  }
  const bob = path.length || keys.f || keys.b ? Math.sin(t / 130) * 0.012 : 0;
  camera.position.set(me.x, EYE + bob, me.z);
  const cp = Math.cos(me.pitch);
  camera.lookAt(me.x + Math.cos(me.yaw) * cp, EYE + bob - Math.sin(me.pitch), me.z - Math.sin(me.yaw) * cp);
  renderer.render(scene, camera);
  you.setAttribute("transform", `translate(${me.x / S} ${me.z / S}) rotate(${(-me.yaw * 180) / Math.PI})`);
  way.setAttribute("points", path.length ? [[me.x, me.z], ...path].map((p) => `${p[0] / S},${p[1] / S}`).join(" ") : "");
  const r = M.rooms.find((q) => me.x >= q[1] * S && me.x <= q[3] * S && me.z >= q[2] * S && me.z <= q[4] * S);
  if (r && r[0] !== lastRoom) $("room").textContent = lastRoom = r[0];
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__walk = { me, goTo, M, S };
