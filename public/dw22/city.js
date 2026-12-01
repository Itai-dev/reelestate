// The dive from the map into the building, in 3D: the flat map becomes the ground, the buildings around
// DW22 rise from their real outlines (OpenStreetMap), get facades, roofs and shadows, and the camera
// tilts down and glides in until it faces the building, where the developer's render takes over.
// Units are metres; x points east, z south, y up. The DW22 plot is the origin.
import * as THREE from "./vendor/three.module.min.js";

const MAP_M = 488.36; // ground width of map/z3 (1280 px at zoom 18 at this latitude)
const WIDE_M = MAP_M * 4; // map/z2, the wider ground underneath

const tex = (url, loader) => new Promise((ok, no) => loader.load(url, ok, undefined, no));
const inOut = (t) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, t)))) / 2;
const span = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));

// a plaster facade with a grid of windows, one storey high and one bay wide; it repeats in world units
function facade(wall, glass, frame) {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = wall; g.fillRect(0, 0, 128, 128);
  g.fillStyle = frame; g.fillRect(34, 30, 60, 66);
  g.fillStyle = glass; g.fillRect(38, 34, 52, 58);
  g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(38, 34, 52, 10);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 3.2, 1 / 3.1); t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export async function load(base = "") {
  const L = new THREE.TextureLoader();
  const [z3, z3r, z2, z2r, data] = await Promise.all([
    // the lifelike ground near the building is drawn at twice the map's detail
    tex(base + "map/z3.webp", L), tex(base + "map/z4r.webp", L), tex(base + "map/z2.webp", L), tex(base + "map/z2r.webp", L),
    fetch(base + "map/buildings.json").then((r) => r.json()),
  ]);
  [z3, z3r, z2, z2r].forEach((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; });
  return { z3, z3r, z2, z2r, data };
}

// view: { w, h, s: screen px per metre on the map, ox, oy: where the plot sits on screen, from the centre }
export function play(host, assets, view, opts = {}) {
  const { w, h, s, ox, oy } = view;
  const T = opts.ms || 5200;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.setSize(w, h);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping; // so the first frame shows the map's own colours, exactly
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const cv = renderer.domElement; cv.className = "city3d";
  host.appendChild(cv);

  const scene = new THREE.Scene();
  const sky = new THREE.Color("#dfe6ea");
  scene.background = sky; scene.fog = new THREE.Fog(sky, 380, 900);

  // every surface starts unlit, showing its plain colour like the flat map, and takes the light as the city rises
  const U = { unlit: { value: 1 } };
  const unlitify = (m, extra) => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.unlit = U.unlit;
      if (extra) extra(sh);
      sh.fragmentShader = "uniform float unlit;\n" + sh.fragmentShader.replace("#include <opaque_fragment>",
        "#include <opaque_fragment>\n gl_FragColor.rgb = mix(gl_FragColor.rgb, diffuseColor.rgb, unlit);");
    };
    return m;
  };
  // ground: the map, blending into a lifelike version of itself
  const groundMat = (a, b) => {
    const m = new THREE.MeshStandardMaterial({ map: a, roughness: 1 });
    m.userData.mix = { value: 0 };
    return unlitify(m, (sh) => {
      sh.uniforms.realMap = { value: b }; sh.uniforms.mixReal = m.userData.mix;
      sh.fragmentShader = "uniform sampler2D realMap; uniform float mixReal;\n" + sh.fragmentShader.replace(
        "#include <map_fragment>",
        "#include <map_fragment>\n vec4 rc = texture2D(realMap, vMapUv); diffuseColor.rgb = mix(diffuseColor.rgb, rc.rgb, mixReal);");
    });
  };
  const g3 = groundMat(assets.z3, assets.z3r), g2 = groundMat(assets.z2, assets.z2r);
  const near = new THREE.Mesh(new THREE.PlaneGeometry(MAP_M, MAP_M), g3);
  near.rotation.x = -Math.PI / 2; near.receiveShadow = true; scene.add(near);
  const far = new THREE.Mesh(new THREE.PlaneGeometry(WIDE_M, WIDE_M), g2);
  far.rotation.x = -Math.PI / 2; far.position.y = -0.05; far.receiveShadow = true; scene.add(far);

  // light: soft sky plus a low morning sun for long, gentle shadows
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8a8f80, 1.6); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 0);
  sun.position.set(-160, 190, -60); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -220, right: 220, top: 220, bottom: -220, near: 10, far: 600 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.4;
  scene.add(sun);

  // buildings: extruded from their outlines; they start flat, the colour of the map, and rise
  const wallT = [facade("#efebe4", "#4d5660", "#ffffff"), facade("#e6ded2", "#55606b", "#f7f3ec"), facade("#f4f2ee", "#47515b", "#e9e4dc")];
  const roof = new THREE.MeshStandardMaterial({ color: "#8d8a86", roughness: 0.9 });
  const blocks = [];
  const add = (pts, height, wallTex, isHome) => {
    const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, -y)));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: height, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    const wall = unlitify(new THREE.MeshStandardMaterial({ map: wallTex, color: "#ffffff", roughness: 0.85 }));
    wall.userData.flat = new THREE.Color("#d9d0c9");
    const top = unlitify(roof.clone());
    const m = new THREE.Mesh(geo, [top, wall]);
    m.castShadow = m.receiveShadow = true;
    m.scale.y = 0.001;
    const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
    m.userData = { d: Math.hypot(c[0], c[1]), wall, top, home: isHome };
    scene.add(m); blocks.push(m);
  };
  assets.data.b.forEach((b, i) => {
    const c = b.p.reduce((a, p) => [a[0] + p[0] / b.p.length, a[1] + p[1] / b.p.length], [0, 0]);
    if (Math.abs(c[0]) < 26 && c[1] > -24 && c[1] < 22) return; // the plot is empty on the map: DW22 goes there
    add(b.p, b.h, wallT[i % 3], false);
  });
  // DW22 itself: three storeys along Dolnej Wsi, set back behind a front garden (a massing, until the render takes over)
  const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  const box = (cx, cy, bw, bd, a) => [[-bw / 2, -bd / 2], [bw / 2, -bd / 2], [bw / 2, bd / 2], [-bw / 2, bd / 2]].map(([x, y]) => { const [rx, ry] = rot(x, y, a); return [cx + rx, cy + ry]; });
  const A = 0.045; // the street's slant
  add(box(-3, 7, 46, 16, A), 10.6, facade("#f6f4f0", "#3e4852", "#ffffff"), true);
  add(box(14, -7, 16, 12, A), 10.6, facade("#f6f4f0", "#3e4852", "#ffffff"), true);

  // trees on the green areas: they grow with the buildings
  const trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), unlitify(new THREE.MeshStandardMaterial({ color: "#5d7a3e", roughness: 1, flatShading: true })), (assets.data.t || []).length);
  trees.castShadow = true; trees.receiveShadow = true; scene.add(trees);
  const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), tv = new THREE.Vector3(), ts = new THREE.Vector3();
  const growTrees = (k) => (assets.data.t || []).forEach(([x, y, r], i) => {
    const g = inOut(span(k, 0.18 + Math.min(0.25, Math.hypot(x, y) / 1000), 0.6));
    const q = Math.max(0.001, g); ts.set(r * q, r * 1.25 * q, r * q); tv.set(x, (r * 1.25 + 1.2) * q, y);
    trees.setMatrixAt(i, tm.compose(tv, tq, ts));
  });

  // the camera: straight down over the same spot as the map, then tilting and gliding in
  const cam = new THREE.PerspectiveCamera(30, w / h, 1, 3000);
  const V0 = (30 * Math.PI) / 180;
  const H0 = h / 2 / s / Math.tan(V0 / 2);
  const t0 = new THREE.Vector3(-ox / s, 0, -oy / s), t1 = new THREE.Vector3(opts.tx ?? -12, 4, opts.tz ?? 17);
  const D1 = opts.dist || 80, E1 = (opts.elev || 27) * Math.PI / 180, A1 = (opts.azim ?? -14) * Math.PI / 180;
  const place = (k) => {
    const e = inOut(span(k, 0.06, 0.95)), m = inOut(span(k, 0, 0.92));
    const tg = t0.clone().lerp(t1, m);
    const dist = Math.exp(Math.log(H0) + (Math.log(D1) - Math.log(H0)) * m);
    const el = (Math.PI / 2 - 0.0005) + (E1 - Math.PI / 2) * e, az = A1 * e;
    cam.fov = 30 + ((opts.fov || 40) - 30) * e;
    cam.position.set(tg.x + dist * Math.cos(el) * Math.sin(az), tg.y + dist * Math.sin(el), tg.z + dist * Math.cos(el) * Math.cos(az));
    cam.up.set(0, 1, 0); cam.lookAt(tg); cam.updateProjectionMatrix();
    scene.fog.near = dist * 2.2; scene.fog.far = dist * 6; // haze only far beyond what the camera looks at
  };

  const tmp = new THREE.Color();
  const frame = (k) => {
    place(k);
    const real = inOut(span(k, 0.18, 0.62));
    g3.userData.mix.value = g2.userData.mix.value = real;
    const lit = inOut(span(k, 0.08, 0.55));
    U.unlit.value = 1 - lit;
    sun.intensity = 2.2 * lit; hemi.intensity = 1.25;
    // the map's own look (it is shown greyed on the page) fades as the colours come in
    const flat = 1 - real;
    cv.style.filter = flat > 0.001 ? `grayscale(${0.82 * flat}) contrast(${1 - 0.06 * flat}) brightness(${1 + 0.04 * flat})` : "none";
    blocks.forEach((b) => {
      const start = 0.1 + Math.min(0.3, b.userData.d / 900) + (b.userData.home ? 0.12 : 0); // the street rises first, DW22 last
      const up = inOut(span(k, start, start + 0.36));
      b.scale.y = Math.max(0.001, up); b.visible = up > 0.004; // flat buildings are already drawn on the map
      const look = inOut(span(k, start + 0.08, start + 0.46));
      b.userData.wall.color.copy(tmp.copy(b.userData.wall.userData.flat).lerp(new THREE.Color("#ffffff"), look));
      b.userData.top.color.copy(new THREE.Color("#d9d0c9").lerp(new THREE.Color("#8d8a86"), look));
    });
    growTrees(k); trees.instanceMatrix.needsUpdate = true;
    renderer.render(scene, cam);
  };

  let raf = 0, alive = true;
  const done = new Promise((resolve) => {
    const t0ms = performance.now();
    let warned = false;
    const tick = (now) => {
      if (!alive) return resolve();
      const k = Math.min(1, (now - t0ms) / T);
      frame(k);
      if (!warned && opts.onNearEnd && k >= (opts.handover || 0.78)) { warned = true; opts.onNearEnd(); }
      if (k < 1) raf = requestAnimationFrame(tick); else resolve();
    };
    frame(0);
    if (!opts.manual) raf = requestAnimationFrame(tick);
  });
  return {
    canvas: cv, done, frame,
    dispose() { alive = false; cancelAnimationFrame(raf); renderer.dispose(); cv.remove(); },
  };
}
