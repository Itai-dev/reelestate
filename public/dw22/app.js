/* DW22 interactive apartment picker.
   Three stages on one canvas: the neighbourhood map zooms down to the address,
   the building turns and lets you pick an apartment, and the camera flies into
   it for a room-by-room look with the floor plan as a live guide. */
(() => {
  const D = window.DW22;
  const $ = (id) => document.getElementById(id);
  const app = $("app");
  const flats = D.flats;
  const byId = Object.fromEntries(flats.map((f) => [f.id, f]));
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const params = new URLSearchParams(location.search);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  const num = (n) => n.toFixed(2).replace(".", ",");
  const floorName = (f) => (f === 0 ? "parter" : f + " piętro");
  const roomsName = (n) => (n === 1 ? "1 pokój" : n + " pokoje");
  const flatsWord = (n) => {
    const d = n % 10, h = n % 100;
    if (n === 1) return "mieszkanie";
    return d >= 2 && d <= 4 && !(h >= 12 && h <= 14) ? "mieszkania" : "mieszkań";
  };
  // upper floors have balconies (the plans say so), the ground floor a terrace or a garden
  const outdoorName = (f) => (f.floor === 0 ? f.extra.toLowerCase() : f.spaces.filter((s) => s.name === "Balkon").length > 1 ? "2 balkony" : "balkon");
  const facts = (f) =>
    [roomsName(f.rooms), num(f.area) + " m²", floorName(f.floor), f.outdoor ? `${outdoorName(f)} ${num(f.outdoor)} m²` : ""]
      .filter(Boolean).join(" · ");

  let stage = "map";
  const tell = (type, detail) => { try { parent !== window && parent.postMessage({ source: "dw22-tour", type, ...detail }, "*"); } catch (e) {} };

  function setStage(s) {
    stage = s;
    app.dataset.stage = s;
    document.querySelectorAll(".steps button").forEach((b) => {
      if (b.dataset.go === s) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
    });
    tell("stage", { stage: s });
  }

  /* ------------------------------------------------------------------ okolica */
  const mapSq = $("mapSq");
  const mapImgs = [...mapSq.querySelectorAll("img")];
  const rings = $("rings");
  const KM_ACROSS = 31.26; // width of the widest map image on the ground
  let z = 0, mapAnim = 0, autoNext = 0, tilt = 0; // tilt: degrees the map leans back while the camera dives in
  const mpan = { x: 0, y: 0 }; // how far the visitor has moved the map, in screen pixels
  const mbase = { x: 0, y: 0 }; // where the building sits: the middle of the screen left free by the card
  function mapCentre() {
    const w = app.clientWidth, h = app.clientHeight, c = $("intro");
    const cl = c.offsetLeft, ct = c.offsetTop, cw = c.offsetWidth;
    mbase.x = mbase.y = 0;
    if (cw > w * 0.6) mbase.y = ct / 2 - h / 2 + 18; // card across the bottom: between the top of the screen and the card
    else if (cl < w / 3) mbase.x = (cl + cw + w) / 2 - w / 2; // card on the left: between the card and the right edge
  }

  rings.setAttribute("viewBox", "0 0 1000 1000");
  rings.innerHTML = [1, 2, 3].map((km) => `<g data-km="${km}"><circle cx="500" cy="500"/><text x="500">${km} km</text></g>`).join("");

  function drawMap() {
    mapImgs.forEach((im, i) => {
      const sc = Math.pow(4, z - i);
      im.style.transform = `scale(${sc})`;
      im.style.opacity = i === 0 ? 1 : clamp((z - (i - 1)) * 1.7 - 0.2, 0, 1);
      // a wider map stays underneath, so moving the map never shows an empty edge
      im.style.visibility = (i < mapImgs.length - 2 && z >= i + 2) || sc < 0.02 ? "hidden" : "visible";
    });
    const M = mapSq.offsetWidth || 1;
    const ox = mbase.x + mpan.x, oy = mbase.y + mpan.y;
    mapSq.style.transform = `translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px))` + (tilt ? ` rotateX(${tilt}deg)` : "");
    mapSq.parentElement.style.perspectiveOrigin = `calc(50% + ${ox}px) calc(50% + ${oy}px)`;
    $("pin").style.transform = `translate(calc(-50% + ${ox}px), calc(-100% + ${oy}px))`;
    rings.querySelectorAll("g").forEach((g) => {
      const r = (g.dataset.km / KM_ACROSS) * 1000 * Math.pow(4, z);
      const c = g.firstChild, t = g.lastChild;
      c.setAttribute("r", r);
      t.setAttribute("y", 500 - r - 8000 / M);
      t.style.fontSize = 13000 / M + "px";
      g.style.opacity = clamp(1.6 - r / 420, 0, 1) * clamp(r / 12, 0, 1);
    });
  }
  function layoutMap() {
    const M = Math.max(app.clientWidth, app.clientHeight);
    mapCentre(); // the map is a little larger when the building is off-centre, so its edges stay off screen
    mapSq.style.width = mapSq.style.height = M + 2 * Math.max(Math.abs(mbase.x), Math.abs(mbase.y)) + "px";
    drawMap();
  }
  function zoomMap(to, ms, done) {
    cancelAnimationFrame(mapAnim);
    const from = z, t0 = performance.now();
    if (reduce) ms = 1;
    const tick = (now) => {
      const t = clamp((now - t0) / ms, 0, 1);
      z = from + (to - from) * ease(t);
      drawMap();
      if (t < 1) mapAnim = requestAnimationFrame(tick); else done && done();
    };
    mapAnim = requestAnimationFrame(tick);
  }
  function playMap(auto) {
    clearTimeout(autoNext);
    $("replay").hidden = true;
    z = 0; mpan.x = mpan.y = 0; drawMap();
    cityReady();
    zoomMap(3, 6500, () => {
      $("replay").hidden = false;
      if (auto) autoNext = setTimeout(() => stage === "map" && goBld(), 3800);
    });
  }
  $("near").innerHTML = [
    ["Szpital Miejski", "3 min samochodem"], ["Politechnika Śląska", "6 min samochodem"],
    ["PKP Gliwice", "9 min samochodem"], ["Park Handlowy Arena", "9 min samochodem"],
    ["Szkoła Podstawowa nr 23", "13 min spacerem"], ["Park Chopina", "13 min rowerem"],
  ].map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join("");
  $("replay").onclick = () => playMap(false);

  // Look around the neighbourhood: drag to move the map, pinch or scroll to zoom. It stays near the building.
  const mapEl = $("map"), pts = new Map();
  let mdrag = null;
  const limitPan = () => {
    const w = app.clientWidth, h = app.clientHeight; // the DW22 pin always stays on screen
    mpan.x = clamp(mpan.x, -w * 0.4, w * 0.4); mpan.y = clamp(mpan.y, -h * 0.32, h * 0.32);
  };
  const zoomBy = (dz) => {
    const nz = clamp(z + dz, 0, 3), k = Math.pow(4, nz - z);
    mpan.x *= k; mpan.y *= k; z = nz; limitPan(); drawMap();
  };
  const takeOver = () => { clearTimeout(autoNext); cancelAnimationFrame(mapAnim); $("replay").hidden = false; };
  mapEl.addEventListener("pointerdown", (e) => {
    if (e.target.closest("a, button")) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); mapEl.setPointerCapture(e.pointerId);
    mdrag = { x: e.clientX, y: e.clientY, d: 0 };
  });
  mapEl.addEventListener("pointermove", (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    if (pts.size === 2) { // pinch
      const [a, b] = [...pts.values()], before = Math.hypot(a.x - b.x, a.y - b.y);
      p.x = e.clientX; p.y = e.clientY;
      const after = Math.hypot(a.x - b.x, a.y - b.y);
      if (before && after) { takeOver(); zoomBy(Math.log(after / before) / Math.log(4)); }
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (!mdrag) return;
    mdrag.d += Math.abs(dx) + Math.abs(dy);
    if (mdrag.d > 4) { takeOver(); mpan.x += dx; mpan.y += dy; limitPan(); drawMap(); }
  });
  const mEnd = (e) => { pts.delete(e.pointerId); if (!pts.size) mdrag = null; };
  mapEl.addEventListener("pointerup", mEnd); mapEl.addEventListener("pointercancel", mEnd);
  mapEl.addEventListener("wheel", (e) => { e.preventDefault(); takeOver(); zoomBy(-e.deltaY * 0.0022); }, { passive: false });
  $("toBld").onclick = () => goBld();
  $("intro").addEventListener("pointerdown", () => clearTimeout(autoNext));

  /* ------------------------------------------------------------------ budynek */
  const bld = $("bld"), box = $("bldBox"), cv = $("frame"), ctx = cv.getContext("2d"), ov = $("ov");
  const N = D.frames.length;
  const frameSrc = (i) => `frames/${String(i + 1).padStart(2, "0")}.webp`;
  const TOP = 0.15, MID = 0.8; // where the developer's 5:4 render sits inside a square frame
  const BX = 851 / 1600, BY = 688 / 1600; // every frame is centred so the building sits on this point
  const imgs = [], ready = [];
  let fi = 0, sel = null, started = false;
  let pos = 0, aim = 0, praf = 0, moving = false, anim = null; // pos: where the turn is, in frames (fractional while moving)
  const filter = { floor: null, rooms: null };

  const points = (d) => (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  function shape(d) { // area and centre of an outline (largest piece wins the centre)
    let area = 0, best = 0, c = null;
    d.split(/z/i).forEach((part) => {
      const p = points(part);
      if (p.length < 6) return;
      let a = 0, cx = 0, cy = 0;
      for (let i = 0; i < p.length; i += 2) {
        const x0 = p[i], y0 = p[i + 1], x1 = p[(i + 2) % p.length], y1 = p[(i + 3) % p.length];
        const k = x0 * y1 - x1 * y0; a += k; cx += (x0 + x1) * k; cy += (y0 + y1) * k;
      }
      a /= 2;
      if (Math.abs(a) > best) { best = Math.abs(a); c = [cx / (6 * a), cy / (6 * a)]; }
      area += Math.abs(a);
    });
    return { area, c };
  }
  const shapes = D.frames.map((fr) => Object.fromEntries(Object.entries(fr).map(([id, d]) => [id, shape(d)])));
  const bestFrame = (id) => {
    let b = -1, a = 0;
    shapes.forEach((s, i) => { if (s[id] && s[id].area > a) { a = s[id].area; b = i; } });
    return { i: b, area: a };
  };
  const matches = (f) => (filter.floor === null || f.floor === filter.floor) && (filter.rooms === null || f.rooms === filter.rooms);

  // Frames are fetched and decoded ahead, then painted on one canvas: turning never waits on a download or a decode.
  const wrap = (i) => ((i % N) + N) % N;
  function preload(i) {
    if (imgs[i]) return imgs[i];
    const im = (imgs[i] = new Image());
    im.decoding = "async";
    im.src = frameSrc(i);
    const done = () => { ready[i] = true; if (i === wrap(Math.round(aim)) || !started) paint(); };
    (im.decode ? im.decode() : new Promise((r, j) => { im.onload = r; im.onerror = j; })).then(done, () => { im.onload = done; });
    return im;
  }
  function preloadAll() { // nearest frames first, four at a time
    const order = [];
    for (let k = 0; k <= N / 2; k++) { order.push(wrap(fi + k)); if (k) order.push(wrap(fi - k)); }
    let at = 0;
    const next = () => {
      while (at < order.length && imgs[order[at]]) at++;
      if (at >= order.length) return;
      const im = preload(order[at++]);
      const go = () => next();
      if (im.complete) go(); else { im.addEventListener("load", go, { once: true }); im.addEventListener("error", go, { once: true }); }
    };
    for (let k = 0; k < 4; k++) next();
  }
  function nearestReady(i) {
    for (let k = 0; k <= N / 2; k++) { if (ready[wrap(i + k)]) return wrap(i + k); if (ready[wrap(i - k)]) return wrap(i - k); }
    return -1;
  }
  function paint() {
    const i = nearestReady(Math.round(aim));
    if (i < 0) return;
    const changed = i !== fi || !started;
    fi = i; started = true;
    const im = imgs[i];
    if (im.naturalWidth > im.naturalHeight * 1.1) { // a frame without the extra scenery: only the middle band is picture
      ctx.fillStyle = "#5f6b5a"; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(im, 0, TOP * cv.height, cv.width, MID * cv.height);
    } else ctx.drawImage(im, 0, 0, cv.width, cv.height);
    if (changed) { drawOverlay(); follow(); }
  }
  function request(p) { aim = p; if (!praf) praf = requestAnimationFrame(() => { praf = 0; paint(); }); }
  function drawOverlay() {
    const fr = D.frames[fi];
    let html = "";
    for (const id in fr) {
      const f = byId[id];
      html += `<path d="${fr[id]}" data-id="${id}" class="${matches(f) ? "" : "off"}${f.tour ? " ready" : ""}${id === sel ? " sel" : ""}"><title>${id} · ${facts(f)}</title></path>`;
    }
    if (sel && fr[sel]) {
      const c = shapes[fi][sel].c;
      html += `<g class="tag"><rect x="${c[0] - 82}" y="${c[1] - 38}" width="164" height="76" rx="12"/><text x="${c[0]}" y="${c[1]}">${sel}</text></g>`;
    }
    ov.innerHTML = html;
  }
  function setFrame(i) { stop(); pos = wrap(i); preload(pos); request(pos); }
  function stop() { if (anim) { cancelAnimationFrame(anim); anim = null; } }
  function settle() { moving = false; bld.classList.remove("moving"); pos = wrap(Math.round(pos)); request(pos); follow(); }
  function rotateTo(target, done) { // eased turn along the shorter way round
    stop();
    let d = wrap(target - Math.round(pos)); if (d > N / 2) d -= N;
    if (reduce || !d) { setFrame(target); done && done(); return; }
    const from = pos, ms = Math.min(1100, 160 + Math.abs(d) * 55), t0 = performance.now();
    moving = true; bld.classList.add("moving");
    const step = (now) => {
      const t = clamp((now - t0) / ms, 0, 1);
      pos = from + d * ease(t); request(pos);
      if (t < 1) anim = requestAnimationFrame(step); else { anim = null; settle(); done && done(); }
    };
    anim = requestAnimationFrame(step);
  }
  function glide(v) { // keep turning after a flick, slowing down; v in frames per millisecond
    stop();
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(48, now - last); last = now;
      pos += v * dt; v *= Math.pow(0.9935, dt); request(pos);
      if (Math.abs(v) > 0.003) anim = requestAnimationFrame(step); else { anim = null; settle(); }
    };
    anim = requestAnimationFrame(step);
  }
  let zoomed = false;
  $("zoomBtn").onclick = () => {
    zoomed = !zoomed;
    $("zoomBtn").textContent = zoomed ? "−" : "+";
    $("zoomBtn").setAttribute("aria-label", zoomed ? "Oddal" : "Przybliż");
    layoutBld();
  };
  function layoutBld() {
    const w = app.clientWidth, h = app.clientHeight;
    // Frames are square: the developer's 5:4 render sits 15% from the top (TOP) and fills 80% of the height (MID),
    // with extra scenery above and below. A wide screen is covered by the render itself; a tall phone by the whole
    // square, which shows the street and surroundings, unless the visitor zooms in.
    const tall = h > w;
    // on a wide screen the frame is a little larger than the screen, so the building can sit dead centre
    const W = tall && !zoomed ? Math.max(w, h) : Math.max(w * 1.14, h * 1.25);
    box.style.width = box.style.height = W + "px";
    // put the building in the middle of the screen, without uncovering an edge
    box.style.marginTop = clamp(-BY * W, h / 2 - W, -h / 2) + "px";
    $("zoomBtn").hidden = !tall;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const cw = Math.round(W * dpr), ch = cw;
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; ctx.imageSmoothingQuality = "high"; if (started) paint(); }
    follow();
  }
  function follow() {
    const w = app.clientWidth, W = box.offsetWidth, spare = Math.max(0, (W - w) / 2);
    // the building always stays in the middle of the screen, whichever way it is turned
    const dx = clamp((0.5 - BX) * W, -spare, spare);
    box.style.marginLeft = -W / 2 + dx + "px";
  }

  // drag to turn, tap to pick
  let drag = null;
  const stepPx = () => clamp(app.clientWidth / 26, 12, 40); // pixels of drag per frame
  bld.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    const wasMoving = !!anim; stop();
    drag = { x: e.clientX, y: e.clientY, p: pos, moved: wasMoving, id: !wasMoving && e.target.dataset && e.target.dataset.id, track: [[performance.now(), e.clientX]] };
    bld.setPointerCapture(e.pointerId);
  });
  bld.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.hypot(dx, e.clientY - drag.y) < 7) return;
    if (!drag.moved || !moving) { drag.moved = true; moving = true; bld.classList.add("dragging", "moving"); }
    const now = performance.now();
    drag.track.push([now, e.clientX]);
    while (drag.track.length > 2 && now - drag.track[0][0] > 90) drag.track.shift();
    pos = drag.p - dx / stepPx();
    request(pos);
  });
  const endDrag = (e) => {
    if (!drag) return;
    bld.classList.remove("dragging");
    const d = drag; drag = null;
    if (!d.moved) { moving = false; bld.classList.remove("moving"); d.id ? select(d.id) : select(null); return; }
    const t = d.track, a = t[0], b = [performance.now(), e ? e.clientX : t[t.length - 1][1]];
    const v = b[0] - a[0] > 8 ? -(b[1] - a[1]) / (b[0] - a[0]) / stepPx() : 0;
    Math.abs(v) > 0.006 && !reduce ? glide(clamp(v, -0.06, 0.06)) : settle();
  };
  bld.addEventListener("pointerup", endDrag);
  bld.addEventListener("pointercancel", () => endDrag());
  $("turnL").onclick = () => rotateTo((fi + 3) % N);
  $("turnR").onclick = () => rotateTo((fi - 3 + N) % N);
  addEventListener("keydown", (e) => {
    if (stage === "bld" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) rotateTo(wrap(fi + (e.key === "ArrowLeft" ? 1 : -1)));
    if (stage === "room" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) stepSpace(e.key === "ArrowLeft" ? -1 : 1);
    if (e.key === "Escape") { $("mini").classList.remove("big"); if (stage === "bld") select(null); }
  });

  function chips(el, items, key) {
    el.innerHTML = items.map(([label, v]) => `<button type="button" data-v="${v}" aria-pressed="${filter[key] === v}">${label}</button>`).join("");
    el.onclick = (e) => {
      const b = e.target.closest("button"); if (!b) return;
      const v = b.dataset.v === "null" ? null : +b.dataset.v;
      filter[key] = filter[key] === v ? null : v;
      [...el.children].forEach((c) => c.setAttribute("aria-pressed", String((c.dataset.v === "null" ? null : +c.dataset.v) === filter[key])));
      if (sel && !matches(byId[sel])) select(null); else drawOverlay();
      count();
    };
  }
  function count() {
    const n = flats.filter((f) => matches(f) && f.status === "available").length;
    $("count").textContent = `${n} ${flatsWord(n)}`;
    $("filterBtn").classList.toggle("active", filter.floor !== null || filter.rooms !== null);
  }
  $("filterBtn").onclick = () => {
    const open = $("filters").hidden;
    $("filters").hidden = !open;
    $("filterBtn").setAttribute("aria-expanded", String(open));
  };
  chips($("floorChips"), [["Parter", 0], ["1 piętro", 1], ["2 piętro", 2]], "floor");
  chips($("roomChips"), [["1 pokój", 1], ["2", 2], ["3", 3], ["4 pokoje", 4]], "rooms");

  function select(id) {
    sel = id;
    const card = $("card");
    app.classList.toggle("has-card", !!id);
    if (!id) { card.hidden = true; drawOverlay(); follow(); return; }
    const f = byId[id];
    $("cardId").textContent = id;
    const ok = f.status === "available";
    $("cardStatus").textContent = ok ? "Dostępne" : "Niedostępne";
    $("cardStatus").classList.toggle("no", !ok);
    $("cardFacts").textContent = facts(f);
    $("cardPlan").innerHTML = `<img src="plans/${id}.webp" alt="Plan mieszkania ${id}">`;
    $("cardPdf").href = f.pdf;
    $("enter").textContent = f.tour ? "Wejdź do środka" : "Zobacz plan";
    $("cardNote").hidden = !!f.tour;
    card.hidden = false;
    if (f.tour) f.tour.order.forEach((n) => { new Image().src = roomSrc(f, n); });
    const best = bestFrame(id), here = shapes[fi][id];
    if (best.i >= 0 && (!here || here.area < best.area * 0.55)) rotateTo(best.i); else { drawOverlay(); follow(); }
    tell("select", { id });
  }
  $("cardX").onclick = () => select(null);

  // the building opens on an apartment that has interiors, so the first tap leads somewhere
  const withTour = (byId.M11 && byId.M11.tour && byId.M11) || flats.find((f) => f.tour);
  $("readyKey").hidden = !withTour || flats.every((f) => f.tour);

  let opened = false;
  function hint() { // one short reminder of the two gestures, the first time the building is shown
    const el = $("coach");
    el.hidden = false;
    const off = () => { el.hidden = true; bld.removeEventListener("pointerdown", off); };
    bld.addEventListener("pointerdown", off);
    setTimeout(off, 6000);
  }
  // From the map into the building: the map leans back into 3D while the camera dollies in over the spot,
  // and the building rises out of it
  function dive(ms) {
    cancelAnimationFrame(mapAnim);
    const z0 = z, t0 = performance.now(), pin = $("pin");
    const tick = (now) => {
      const t = clamp((now - t0) / ms, 0, 1), e = (1 - Math.cos(Math.PI * t)) / 2;
      z = z0 + 1.15 * e; tilt = 58 * e;
      pin.style.opacity = rings.style.opacity = String(clamp(1 - t * 2.2, 0, 1));
      drawMap();
      if (t < 1) mapAnim = requestAnimationFrame(tick);
      else setTimeout(() => { tilt = 0; pin.style.opacity = rings.style.opacity = ""; drawMap(); }, 900); // flat again for the way back
    };
    mapAnim = requestAnimationFrame(tick);
  }
  // The 3D city (city.js) is fetched while the map plays, so the dive can start at once
  let city = null;
  const cityReady = () => city || (city = import("./city.js").then((m) => m.load("").then((a) => ({ m, a }))).catch(() => null));
  function fly3d(c) {
    const w = app.clientWidth, h = app.clientHeight;
    const s = (mapSq.offsetWidth / 488.36) * Math.pow(4, z - 3);
    const host = document.createElement("div"); host.className = "city-host"; $("map").appendChild(host);
    app.classList.add("flying");
    let run;
    try { run = c.m.play(host, c.a, { w, h, s, ox: mbase.x + mpan.x, oy: mbase.y + mpan.y }, { ms: 5600, handover: 0.8, onNearEnd: arrive }); }
    catch (e) { host.remove(); app.classList.remove("flying"); return false; }
    function arrive() {
      bld.dataset.arrived = "1"; bld.classList.add("rise"); app.classList.add("diving");
      goBld(); requestAnimationFrame(() => bld.classList.remove("rise"));
      setTimeout(() => { app.classList.remove("diving", "flying"); run.dispose(); host.remove(); }, 2600);
    }
    return true;
  }
  function goBld() {
    clearTimeout(autoNext);
    if (stage === "map" && !reduce && !bld.dataset.arrived && !app.classList.contains("flying")) {
      // the city rises in 3D if it is ready within a moment; otherwise the flat map tilts and dives
      let went = false;
      const flat = () => { if (went) return; went = true; bld.dataset.arrived = "1"; dive(2600); bld.classList.add("rise"); app.classList.add("diving");
        setTimeout(() => { goBld(); requestAnimationFrame(() => bld.classList.remove("rise")); }, 1300);
        setTimeout(() => app.classList.remove("diving"), 3200); };
      app.classList.add("flying");
      cityReady().then((c) => { if (went) return; went = true; app.classList.remove("flying"); if (!c || !fly3d(c)) { went = false; flat(); } });
      setTimeout(() => { if (!went) { app.classList.remove("flying"); flat(); } }, 700);
      return;
    }
    if (stage === "map" && !reduce && !bld.dataset.arrived) {
      // the dive first; the building takes over two thirds of the way down
      bld.dataset.arrived = "1";
      dive(2600);
      bld.classList.add("rise"); app.classList.add("diving");
      setTimeout(() => { goBld(); requestAnimationFrame(() => bld.classList.remove("rise")); }, 1300);
      setTimeout(() => app.classList.remove("diving"), 3200);
      return;
    }
    delete bld.dataset.arrived;
    if (stage === "map" && reduce) zoomMap(4.4, 1);
    if (!opened) {
      opened = true;
      if (!sel) { setFrame(5); setTimeout(() => { if (!sel && !drag) withTour ? select(withTour.id) : rotateTo(0); }, 700); }
      hint();
    }
    setStage("bld");
    preloadAll();
  }

  /* -------------------------------------------------------------- mieszkanie */
  const room = $("room"), flash = $("flash"), mini = $("mini");
  const views = [$("viewA"), $("viewB")];
  let cur = null, order = [], si = 0, vi = 0, raf = 0, lastTouch = 0;
  const pan = { x: 0, y: 0, tx: 0, ty: 0, rx: 0, ry: 0 };
  const roomSrc = (f, n) => `rooms/${f.tour.views[n].img}.webp`;
  const space = (n) => cur.spaces.find((s) => s.n === n);

  // 360° rooms: look around freely, and step to the next room through the labels in the picture
  let pv = null, links = [], touchedAt = 0, drift = [];
  const FOV_ROOM = (124 * Math.PI) / 180;
  // sharper 360° rooms for screens wide enough to show the difference; phones keep the lighter files
  const HD = innerWidth * (devicePixelRatio || 1) >= 1500;
  const panoSrc = (img, hd) => (hd ? `pano/hd/${img}.webp` : `pano/${img}.webp`);
  try { pv = new PanoView($("pano")); } catch (e) { pv = null; }
  const turnCone = (deg) => document.querySelectorAll(".plan-svg .me").forEach((g) => g.setAttribute("transform", `translate(${g.dataset.x} ${g.dataset.y}) rotate(${+g.dataset.dir + deg})`));
  if (pv) {
    room.classList.add("has-pano");
    pv.wheelZoom = false; // the page around the frame keeps its scroll
    // as wide as the viewer goes: the most of the room at once, even if the edges curve
    const lens = () => { pv.fov = FOV_ROOM; pv.curve = 0.75; pv.invalidate(); };
    lens(); addEventListener("resize", lens);
    pv.onTouch = () => bigPlan(false);
    // any touch of the room stops the slow camera move until the next room
    const still = () => { touchedAt = performance.now(); drift.forEach(clearTimeout); drift = []; pv.autoRotate(0); };
    $("pano").addEventListener("pointerdown", still); $("pano").addEventListener("wheel", still, { passive: true }); $("pano").addEventListener("keydown", still);
    pv.onFrame = () => {
      turnCone((pv.yaw * 180) / Math.PI);
      links.forEach((l) => {
        const q = pv.project(l.yaw, l.pitch);
        l.el.style.visibility = q.visible ? "" : "hidden";
        l.el.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px) translate(-50%, -50%)`;
      });
    };
  }
  // direction on the plan from one camera spot to another, clockwise from east
  const bearing = (a, b) => Math.atan2((b.cam[1] - a.cam[1]) * cur.plan.h, (b.cam[0] - a.cam[0]) * cur.plan.w);
  // a walk: turn to the room's label, move towards it, and arrive in the next room facing the same way
  const FOV = FOV_ROOM;
  let walking = false;
  const tween = (ms, ease, step, done) => {
    const t0 = performance.now();
    const tick = (now) => { const t = Math.min(1, (now - t0) / ms); step(ease(t)); if (t < 1) requestAnimationFrame(tick); else done && done(); };
    requestAnimationFrame(tick);
  };
  const inOut = (t) => (1 - Math.cos(Math.PI * t)) / 2; // gentle start and stop, like a camera on a slider
  const FADE = 1300; // the next room dissolves in while the camera keeps moving
  let walkEnds = 0; // when the turn towards the next room comes to rest
  function walkTo(m, yaw, from) {
    if (walking) return;
    const V = cur.tour.views, heading = bearing(V[from], V[m]) - (V[m].dir * Math.PI) / 180;
    const go = () => goSpace(order.indexOf(m), false, from, heading);
    if (reduce) { go(); return; }
    walking = true; touchedAt = performance.now(); drift.forEach(clearTimeout); drift = []; pv.autoRotate(0);
    room.classList.add("walking");
    // a calm turn towards the next room; the lens never changes, and the room dissolves in near the end of the turn
    const y0 = pv.yaw, p0 = pv.pitch, dy = Math.atan2(Math.sin(yaw - y0), Math.cos(yaw - y0));
    const ms = Math.min(2600, 650 + Math.abs(dy) * 1000);
    walkEnds = performance.now() + ms;
    let gone = false;
    tween(ms, inOut, (t) => {
      if (!gone && t > 0.55) { gone = true; go(); }
      pv.lookAt(y0 + dy * t, p0 * (1 - t));
    });
  }
  function showPano(n, first, from, heading) {
    const V = cur.tour.views, v = V[n], d = (v.dir * Math.PI) / 180;
    // rooms reachable through a door or an opening, as the plan draws them; without that, the three nearest
    const near = (v.links ? v.links.filter((m) => V[m] && order.includes(m)) : order.filter((m) => m !== n && V[m]))
      .map((m) => ({ m, dist: Math.hypot((V[m].cam[0] - v.cam[0]) * cur.plan.w, (V[m].cam[1] - v.cam[1]) * cur.plan.h), yaw: bearing(v, V[m]) - d }))
      .sort((a, b) => a.dist - b.dist).slice(0, v.links ? 4 : 3);
    const hots = $("hots"); hots.innerHTML = "";
    links = near.map((x, k) => {
      const el = document.createElement("button");
      el.type = "button"; el.className = "hot"; el.innerHTML = `<i></i>${space(x.m).name}`;
      el.onclick = () => walkTo(x.m, x.yaw, n);
      hots.appendChild(el);
      // labels in nearly the same direction sit one above the other
      const clash = near.slice(0, k).filter((y) => Math.abs(Math.atan2(Math.sin(y.yaw - x.yaw), Math.cos(y.yaw - x.yaw))) < 0.5).length;
      loadPano(panoSrc(V[x.m].img)).catch(() => {});
      return { el, yaw: x.yaw, pitch: -0.2 + clash * 0.16 };
    });
    const walked = heading != null;
    const look = ((v.look || 0) * Math.PI) / 180; // the room's best angle
    const land = () => { walking = false; room.classList.remove("walking"); };
    loadPano(panoSrc(v.img)).then((img) => {
      if (order[si] !== n || cur.tour.views[n] !== v) { land(); return; }
      drift.forEach(clearTimeout); drift = []; pv.autoRotate(0);
      const landed = performance.now(), mine = () => touchedAt < landed && order[si] === n && cur.tour.views[n] === v;
      // the camera keeps turning slowly the same way until the visitor touches the room; it eases into it
      const roll = (dir) => { if (reduce) return; [0.008, 0.016, 0.024, 0.03].forEach((sp, k) => drift.push(setTimeout(() => { if (mine()) pv.autoRotate(sp * dir); }, k * 400))); };
      // large screens swap in the sharper version once it has loaded, keeping the view
      const sharpen = (after) => { if (HD) loadPano(panoSrc(v.img, true)).then((hd) => { if (order[si] === n && cur.tour.views[n] === v) setTimeout(() => { if (!pv.turning) pv.setImage(hd, 0); }, after); }).catch(() => {}); };
      pv.fov = FOV;
      if (first || reduce) {
        // straight into the room at its best angle, with the normal lens
        pv.setImage(img, 0); pv.lookAt(look, 0); land(); sharpen(300);
        if (!reduce) drift.push(setTimeout(() => roll(1), 1400));
        return;
      }
      if (walked) {
        // the step: the room dissolves in facing the same way, then the camera turns slowly to the room's best angle
        const turn = ((V[from].dir - v.dir) * Math.PI) / 180; // the same direction, seen from the new room's picture
        pv.setImage(img, FADE, turn);
        sharpen(FADE + 200);
        const dy = Math.atan2(Math.sin(look - heading), Math.cos(look - heading)), dir = dy < 0 ? -1 : 1;
        const ms = Math.max(2600, Math.abs(dy) * 3200); // slow: about 18 degrees a second at most
        const wait = Math.max(0, walkEnds - performance.now());
        setTimeout(() => tween(ms, inOut, (t) => { if (mine()) pv.lookAt(heading + dy * t - pv.turning, 0); }, () => roll(dir)), wait);
        setTimeout(land, FADE); // labels come back once the new room is in
        return;
      }
      // chosen from the list: the new room dissolves in at its best angle
      pv.setImage(img, 900, look - pv.yaw); land(); sharpen(1100);
      drift.push(setTimeout(() => roll(1), 1600));
    }).catch(land);
  }

  function enter() {
    const f = byId[sel]; if (!f) return;
    const s = shapes[fi][sel];
    const start = () => { openRoom(f); setStage("room"); };
    if (!s || reduce) { start(); return; }
    const r = box.getBoundingClientRect(), a = app.getBoundingClientRect();
    const ox = s.c[0] / 2000, oy = TOP + MID * (s.c[1] / 1600);
    const tx = a.left + a.width / 2 - (r.left + r.width * ox), ty = a.top + a.height / 2 - (r.top + r.height * oy);
    app.classList.add("busy");
    box.style.transformOrigin = `${ox * 100}% ${oy * 100}%`;
    box.classList.add("fly");
    box.style.transform = `translate(${tx}px, ${ty}px) scale(7)`;
    setTimeout(() => flash.classList.add("on"), 620);
    setTimeout(() => {
      start();
      setTimeout(() => {
        flash.classList.remove("on"); app.classList.remove("busy");
        box.classList.remove("fly"); box.style.transform = "";
      }, 120);
    }, 1120);
  }
  $("enter").onclick = enter;

  function planHtml(f) {
    const { w, h } = f.plan;
    return `<img src="plans/${f.id}.webp" alt="Plan mieszkania ${f.id}" draggable="false">
      <svg class="plan-svg" viewBox="0 0 ${w} ${h}">
        <defs><radialGradient id="coneG" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${w * 0.24}">
          <stop offset="0" stop-color="#a8905f" stop-opacity=".75"/><stop offset="1" stop-color="#a8905f" stop-opacity="0"/></radialGradient></defs>
        <g class="marks"></g></svg>`;
  }
  function drawPlans() {
    const { w, h } = cur.plan, n = order[si], tour = cur.tour;
    const v = tour && tour.views[n];
    let g = "";
    order.forEach((m) => {
      const s = space(m); if (!s || !s.pt) return;
      if (m === n && v) return;
      const x = s.pt[0] * w, y = s.pt[1] * h + h * 0.045;
      g += `<circle class="hit" data-n="${m}" cx="${x}" cy="${y}" r="${w * 0.055}"><title>${s.name}</title></circle>
            <circle class="dot${m === n ? " on" : ""}" data-n="${m}" cx="${x}" cy="${y}" r="${w * (m === n ? 0.02 : 0.013)}"/>`;
    });
    if (v) {
      const x = v.cam[0] * w, y = v.cam[1] * h, R = w * 0.24, a = (34 * Math.PI) / 180;
      g += `<g class="me" transform="translate(${x} ${y}) rotate(${v.dir})" data-dir="${v.dir}" data-x="${x}" data-y="${y}">
              <path class="cone" d="M0 0 L${R * Math.cos(a)} ${-R * Math.sin(a)} A${R} ${R} 0 0 1 ${R * Math.cos(a)} ${R * Math.sin(a)} Z"/></g>
            <circle class="halo" cx="${x}" cy="${y}" r="${w * 0.03}"/><circle class="dot on" cx="${x}" cy="${y}" r="${w * 0.017}"/>`;
    }
    document.querySelectorAll(".plan-svg .marks").forEach((el) => (el.innerHTML = g));
  }
  function fit(img) {
    if (!img.naturalWidth) return;
    const w = app.clientWidth, h = app.clientHeight;
    const s = Math.max(w / img.naturalWidth, h / img.naturalHeight) * 1.08;
    img.style.width = img.naturalWidth * s + "px"; img.style.height = img.naturalHeight * s + "px";
    img.style.marginLeft = (-img.naturalWidth * s) / 2 + "px"; img.style.marginTop = (-img.naturalHeight * s) / 2 + "px";
    pan.rx = Math.max(0, (img.naturalWidth * s - w) / 2); pan.ry = Math.max(0, (img.naturalHeight * s - h) / 2);
  }
  function goSpace(i, first, from, heading) {
    si = ((i % order.length) + order.length) % order.length;
    const n = order[si], s = space(n);
    $("spaceLine").innerHTML = `${s.name}<small>${num(s.area)} m²</small>`;
    [...$("spaces").children].forEach((b, k) => {
      if (k === si) { b.setAttribute("aria-current", "true"); const sp = $("spaces"); sp.scrollTo({ left: b.offsetLeft - (sp.clientWidth - b.offsetWidth) / 2, behavior: first || reduce ? "auto" : "smooth" }); }
      else b.removeAttribute("aria-current");
    });
    drawPlans();
    if (!cur.tour) { links = []; $("hots").innerHTML = ""; return; }
    if (pv) { showPano(n, first, from, heading); return; }
    const next = views[(vi = 1 - vi)], img = next.firstElementChild;
    const show = () => {
      if (order[si] !== n) return;
      fit(img);
      pan.x = pan.rx * 0.35; pan.y = 0; pan.tx = 0; pan.ty = 0; lastTouch = performance.now();
      img.style.transform = `translate(${pan.x}px, 0)`;
      next.classList.add("on"); views[1 - vi].classList.remove("on");
    };
    img.onload = show;
    img.src = roomSrc(cur, n);
    if (img.complete && img.naturalWidth) show();
  }
  const stepSpace = (d) => cur && goSpace(si + d);

  function openRoom(f) {
    cur = f;
    order = f.tour ? f.tour.order.filter((n) => f.spaces.some((s) => s.n === n)) : f.spaces.map((s) => s.n);
    room.classList.toggle("plan-only", !f.tour);
    app.classList.toggle("calm", !!f.tour); // a room picture keeps only the essentials on screen; the rest is in the menu
    roomMenu(false);
    views.forEach((v) => v.classList.remove("on"));
    $("stepRoom").disabled = false; $("stepRoom").textContent = f.id;
    $("aptLine").textContent = `${f.id} · ${facts(f)}`;
    $("spaces").innerHTML = order.map((n) => { const s = space(n); return `<button type="button" data-n="${n}">${s.name}<small>${num(s.area)} m²</small></button>`; }).join("");
    $("miniPlan").innerHTML = planHtml(f);
    $("bigPlan").innerHTML = f.tour ? "" : planHtml(f);
    $("ask").href = `mailto:biuro@dw22.pl?subject=${encodeURIComponent(`Zapytanie o mieszkanie ${f.id} (DW22)`)}`;
    $("ask").onclick = () => tell("enquire", { id: f.id });
    $("roomPdf").href = f.pdf;
    $("note").textContent = f.tour
      ? pv ? "Wizualizacja poglądowa · widok 360° · przeciągnij, aby się rozejrzeć"
      : `Wizualizacja poglądowa · ${coarse ? "przeciągnij" : "porusz myszą"}, aby się rozejrzeć`
      : "Wizualizacje wnętrz tego mieszkania są w przygotowaniu. Na planie zaznaczono pomieszczenia.";
    bigPlan(false);
    goSpace(f.tour && f.tour.start ? Math.max(0, order.indexOf(f.tour.start)) : 0, true);
    cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
    tell("enter", { id: f.id });
  }
  $("spaces").onclick = (e) => { const b = e.target.closest("button"); if (b) goSpace(order.indexOf(b.dataset.n)); };
  const small = matchMedia("(max-width: 640px)");
  const planClick = (e) => {
    if (small.matches && e.currentTarget.id === "miniPlan" && !mini.classList.contains("big")) return bigPlan(true); // thumbnail: open first
    const n = e.target.dataset && e.target.dataset.n; if (n) { goSpace(order.indexOf(n)); bigPlan(false); }
  };
  $("miniPlan").onclick = planClick; $("bigPlan").onclick = planClick;
  function bigPlan(on) {
    mini.classList.toggle("big", on);
    $("shade").hidden = !on;
    $("miniZoom").setAttribute("aria-label", on ? "Zmniejsz plan" : "Powiększ plan");
    $("miniZoom").textContent = on ? "×" : "⤢";
    if (on && cur) { // as large as fits both ways
      const w = app.clientWidth, h = app.clientHeight, a = cur.plan.w / cur.plan.h;
      mini.style.width = Math.min(w * 0.92, 900, (h * 0.8) * a) + "px";
    } else mini.style.width = "";
  }
  $("miniZoom").onclick = () => bigPlan(!mini.classList.contains("big"));
  $("shade").onclick = () => bigPlan(false);
  // the menu that holds the room list, the arrows and the two buttons while a room picture is shown
  function roomMenu(open) {
    app.classList.toggle("menu-open", open);
    $("roomMenu").setAttribute("aria-expanded", open);
    $("roomMenu").setAttribute("aria-label", open ? "Zamknij menu" : "Pokoje i opcje");
  }
  $("roomMenu").onclick = () => roomMenu(!app.classList.contains("menu-open"));
  $("pano").addEventListener("pointerdown", () => roomMenu(false));
  $("prevSpace").onclick = () => stepSpace(-1);
  $("nextSpace").onclick = () => stepSpace(1);

  // look around: drag on touch, follow the pointer on desktop, drift when idle
  let rdrag = null;
  room.addEventListener("pointerdown", (e) => {
    if (pv || !cur || !cur.tour || e.button) return;
    bigPlan(false);
    rdrag = { x: e.clientX, y: e.clientY, px: pan.tx, py: pan.ty };
    room.setPointerCapture(e.pointerId); room.classList.add("dragging");
  });
  room.addEventListener("pointermove", (e) => {
    if (pv || !cur || !cur.tour) return;
    lastTouch = performance.now();
    if (rdrag) {
      pan.tx = clamp(rdrag.px + (e.clientX - rdrag.x), -pan.rx, pan.rx);
      pan.ty = clamp(rdrag.py + (e.clientY - rdrag.y), -pan.ry, pan.ry);
    } else if (e.pointerType === "mouse") {
      const r = app.getBoundingClientRect();
      pan.tx = -((e.clientX - r.left) / r.width - 0.5) * 2 * pan.rx;
      pan.ty = -((e.clientY - r.top) / r.height - 0.5) * 2 * pan.ry;
    }
  });
  const endR = () => { rdrag = null; room.classList.remove("dragging"); };
  room.addEventListener("pointerup", endR); room.addEventListener("pointercancel", endR);

  function loop(now) {
    if (!pv && stage === "room" && cur && cur.tour) {
      if (!rdrag && !reduce && now - lastTouch > 3500) pan.tx = Math.sin((now - lastTouch - 3500) / 5200) * pan.rx * 0.6;
      pan.x += (pan.tx - pan.x) * 0.07; pan.y += (pan.ty - pan.y) * 0.07;
      const img = views[vi].firstElementChild;
      img.style.transform = `translate(${pan.x.toFixed(1)}px, ${pan.y.toFixed(1)}px)`;
      const turn = pan.rx ? (-pan.x / pan.rx) * 30 : 0;
      document.querySelectorAll(".plan-svg .me").forEach((g) => g.setAttribute("transform", `translate(${g.dataset.x} ${g.dataset.y}) rotate(${+g.dataset.dir + turn})`));
    }
    raf = requestAnimationFrame(loop);
  }

  /* ------------------------------------------------------------------- całość */
  document.querySelector(".steps").onclick = (e) => {
    const go = e.target.dataset && e.target.dataset.go; if (!go || go === stage) return;
    if (go === "map") { clearTimeout(autoNext); cancelAnimationFrame(mapAnim); z = 3; mpan.x = mpan.y = 0; drawMap(); $("replay").hidden = false; setStage("map"); }
    else if (go === "bld") goBld();
    else if (cur) setStage("room");
  };
  addEventListener("resize", () => {
    layoutMap(); layoutBld();
    if (!pv && cur && cur.tour) fit(views[vi].firstElementChild);
  });
  layoutMap(); layoutBld(); count(); setStage("map");
  preload(0); preload(5);

  const want = byId[(params.get("m") || "").toUpperCase()];
  if (want) { // deep link: ?m=M11 opens the building on that apartment, &in=1 goes inside
    z = 3; drawMap(); goBld(); select(want.id);
    if (params.get("in")) { openRoom(want); setStage("room"); }
  } else if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((en) => { if (en[0].isIntersecting) { io.disconnect(); playMap(true); } }, { threshold: 0.4 });
    io.observe(app);
  } else playMap(true);
})();
