// Queen's Domain 3D map — Level 1 viewer.
// Data (served by the overlay app on http://localhost:47800):
//   world/index.json, world/<area>.floor.bin, world/pins.json   (tools/build-world.mjs)
//   live.json  (QDRouteLink mod: player position, Unreal cm)     state.json (overlay: stop statuses)
import * as THREE from './vendor/three.module.min.js';
import { OrbitControls } from './vendor/OrbitControls.js';

const $ = id => document.getElementById(id);
const U = (x, y, z) => new THREE.Vector3(x / 100, z / 100, y / 100); // Unreal cm -> three metres

// ---------- scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.localClippingEnabled = true;
$('view').appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x101418);
const camera = new THREE.PerspectiveCamera(55, 1, 0.5, 5000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.15;
controls.screenSpacePanning = true;   // pan moves along the screen, not the ground plane, so looking around up close stays predictable
controls.zoomSpeed = 1.6;
controls.panSpeed = 1.4;
// OrbitControls zooms and pans in proportion to the distance to the orbit point, so close to the player both crawl.
// Keep a minimum orbit distance; zooming in past it moves the camera AND the orbit point forward (fly-through),
// and panning gets a floor so it never becomes glacial.
const NEAR_ORBIT = 12; // metres
controls.minDistance = NEAR_ORBIT * 0.6;
renderer.domElement.addEventListener('wheel', ev => {
  const dist = camera.position.distanceTo(controls.target);
  if (ev.deltaY < 0 && dist <= NEAR_ORBIT) {
    ev.preventDefault(); ev.stopImmediatePropagation();
    const dir = new THREE.Vector3().subVectors(controls.target, camera.position).normalize();
    const step = Math.min(6, Math.max(1.5, Math.abs(ev.deltaY) / 40));
    camera.position.addScaledVector(dir, step); controls.target.addScaledVector(dir, step);
    if (followPlayer) { followPlayer = false; $('follow').classList.remove('on'); }
  }
}, { capture: true, passive: false });
renderer.domElement.addEventListener('pointerdown', () => { // pan floor: scale pan speed up when the orbit point is close
  const dist = camera.position.distanceTo(controls.target); controls.panSpeed = dist < NEAR_ORBIT * 2 ? 1.4 * (NEAR_ORBIT * 2) / Math.max(dist, 1) : 1.4;
}, { capture: true });
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x30281e, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.2); sun.position.set(0.4, 1, 0.3); scene.add(sun);
const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6);
function resize() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// ---------- state ----------
let index = null, pins = null, stateJson = null, live = null;
let area = null;
// Overlay: extra area maps drawn together with the selected one (neighbouring Underworld areas blur together)
const shownExtra = new Set();
try { for (const k of JSON.parse(localStorage.getItem('qd.overlayAreas') || '[]')) shownExtra.add(k); } catch { }
const floorMeshes = new Map(); // area key -> mesh
// Auto maps: the shown area follows the player, and nearby areas are overlaid automatically (manual picks pause it)
let autoMaps = true; try { autoMaps = localStorage.getItem('qd.autoMaps') !== '0'; } catch { }
const autoExtra = new Set();
const shownKeys = () => new Set([area.key, ...(autoMaps ? autoExtra : shownExtra)]);
const multi = () => { const s = autoMaps ? autoExtra : shownExtra; return s.size > 0 && [...s].some(k => k !== area.key); };
const AREA_TINT = ['#4fc3f7','#ffb74d','#ba68c8','#81c784','#f06292','#fff176','#4db6ac','#e57373','#9575cd','#aed581','#ff8a65','#90a4ae','#dce775','#64b5f6'];
const areaTint = key => AREA_TINT[Math.max(0, index.areas.findIndex(a => a.key === key)) % AREA_TINT.length];
const areaShort = key => { const a = index.areas.find(x => x.key === key); return a ? a.name.replace(/'s\b/g, '').split(/\s+/).filter(w => !/^(of|the)$/i.test(w)).map(w => w[0].toUpperCase()).join('') : key; };
const layers = {
  route:   { label: 'Route stops',        color: '#ffd54a', on: true,  size: 0.9 },
  pickup:  { label: 'Item pickups',       color: '#7cc4ff', on: true,  size: 0.55 },
  chest:   { label: 'Chests',             color: '#ff9f43', on: true,  size: 0.7 },
  food:    { label: 'Food plinths',       color: '#ff6b81', on: true,  size: 0.7 },
  shop:    { label: 'Shop stock',         color: '#c39bff', on: false, size: 0.5 },
  doors:   { label: 'Doors & secret walls (pink arrow = one-way, opens from that side; green = both sides)', color: '#ff5ac8', on: true, size: 0.9 },
  gated:   { label: 'Switch-operated walls', color: '#ffa24a', on: true, size: 0.9 },
  switches:{ label: 'Switches / diamond buttons (line = what it opens)', color: '#3ee8ff', on: true, size: 1.0 },
  npc:     { label: 'NPCs',               color: '#5ee6a8', on: true,  size: 0.7 },
  coins:   { label: 'Coins',              color: '#d4c27a', on: false, size: 0.35 },
  scenery: { label: 'Scenery (not checks)', color: '#6b7680', on: false, size: 0.3 },
  gates:   { label: 'Gates: gold = key, orange = lever/switch, white = plain door', color: '#ff8c1a', on: true, size: 1.3, multi: true },
  levers:  { label: 'Levers / switches / plates (dashed line = gate it opens)', color: '#3ee8ff', on: true, size: 1.0 },
  lifts:   { label: 'Lifts (purple line = travel)', color: '#b388ff', on: true, size: 1.1 },
  saves:   { label: 'Save monuments (green) & wing altars (white)', color: '#43d17a', on: true, size: 1.6, multi: true },
  teleports:{ label: 'Teleporter actors (raw)', color: '#ffffff', on: false, size: 1.2 },
  jumps:   { label: 'Designer jump links (enemy AI; no dash)', color: '#9be564', on: false, size: 0.4 },
  regions: { label: 'Region tags (colour = level file)', color: '#9be564', on: false, size: 0.5, multi: true },
  music:   { label: 'Music-zone triggers (area borders)', color: '#ffffff', on: false, size: 1.4 },
  walls:   { label: 'Level geometry (game collision; red = walls, grey = floors/ceilings; use the height cut to see inside)', color: '#c0563f', on: true, size: 1 },
  seals:   { label: 'Sipeha seals (magenta, 8 open the dragons\' door) · curse fountains (green) & their Jigeki runes (line = fountain it clears)', color: '#ff3df2', on: true, size: 1.4, multi: true },
  flesh:   { label: 'Flesh walls (red) & their screaming faces (pink; hit each with an acid-coated thrown dagger; line = wall it clears)', color: '#e23b3b', on: true, size: 1.3, multi: true },
};
// one fixed colour per streaming level (the game's own region tag)
const LEVEL_COLORS = ['#e6194b','#3cb44b','#ffe119','#4363d8','#f58231','#911eb4','#46f0f0','#f032e6','#bcf60c','#fabebe','#008080','#e6beff','#9a6324','#fffac8','#800000','#aaffc3','#808000','#ffd8b1','#7f7fff','#a9a9a9'];
const levelColorMap = {};
function levelColor(lv) { if (!lv) return '#888888'; if (!levelColorMap[lv]) { let h = 0; for (const ch of lv) h = (h * 31 + ch.charCodeAt(0)) >>> 0; const used = new Set(Object.values(levelColorMap)); let i = h % LEVEL_COLORS.length; for (let k = 0; k < LEVEL_COLORS.length && used.has(LEVEL_COLORS[i]); k++) i = (i + 1) % LEVEL_COLORS.length; levelColorMap[lv] = LEVEL_COLORS[i]; } return levelColorMap[lv]; }
const pinGroups = {};
const lineGroups = {}; // layer -> LineSegments
let doorArrows = null, switchLines = null;
let pickables = [];
let followPlayer = false;

// ---------- UI: layers ----------
for (const [k, L] of Object.entries(layers)) {
  const row = document.createElement('div'); row.className = 'row';
  row.innerHTML = `<label><input type="checkbox" ${L.on ? 'checked' : ''}><span class="sw" style="background:${L.color}"></span>${L.label}<span class="muted" id="n_${k}"></span></label>`;
  row.querySelector('input').onchange = e => { L.on = e.target.checked; if (pinGroups[k]) pinGroups[k].visible = L.on; if (lineGroups[k]) lineGroups[k].visible = L.on; if (k === 'regions') { $('legend').style.display = L.on ? 'block' : 'none'; refreshLabels(); } if (k === 'doors' && doorArrows) doorArrows.visible = L.on; if (k === 'switches' && switchLines) switchLines.visible = L.on; if (k === 'walls') for (const m of wallMeshes.values()) m.visible = L.on; };
  $('layers').appendChild(row);
}
$('follow').onclick = () => { followPlayer = !followPlayer; $('follow').classList.toggle('on', followPlayer); };
$('top').onclick = () => { const t = controls.target; camera.position.set(t.x, t.y + 120, t.z + 0.01); };
$('cut').onclick = () => { $('cut').classList.toggle('on'); applyClip(); };
$('cuth').oninput = () => { $('cutv').textContent = $('cuth').value + ' m'; applyClip(); };
$('dx').onclick = () => { $('detail').style.display = 'none'; };

// ---------- data ----------
async function getJson(url) { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }
async function init() {
  try {
    index = await getJson('world/index.json');
    pins = await getJson('world/pins.json');
  } catch (e) {
    $('status').textContent = 'No world data yet. Run: node tools/fetch-atlas.mjs, then node tools/build-world.mjs (' + e.message + ')';
    return;
  }
  for (const a of index.areas) { const o = document.createElement('option'); o.value = a.key; o.textContent = a.name; $('area').appendChild(o); }
  $('area').onchange = () => { setAuto(false); loadArea($('area').value, true); };
  // "overlay other maps" checkboxes + a preset for the southern Underworld cluster
  const ex = $('extra');
  const saveExtra = () => { try { localStorage.setItem('qd.overlayAreas', JSON.stringify([...shownExtra])); } catch { } };
  const preset = document.createElement('div'); preset.className = 'row';
  preset.innerHTML = '<button id="pSouth">Verdant Hollow + Rotting Cavern + Petrified Garden + Record of Sin</button>';
  ex.appendChild(preset);
  for (const a of index.areas) {
    const row = document.createElement('div'); row.className = 'row';
    row.innerHTML = `<label><input type="checkbox" data-k="${a.key}" ${shownExtra.has(a.key) ? 'checked' : ''}><span class="sw" style="background:${areaTint(a.key)}"></span>${a.name} <span class="muted">(${areaShort(a.key)})</span></label>`;
    row.querySelector('input').onchange = e => { setAuto(false); if (e.target.checked) shownExtra.add(a.key); else shownExtra.delete(a.key); saveExtra(); loadArea(area.key, false); };
    ex.appendChild(row);
  }
  const autoRow = document.createElement('div'); autoRow.className = 'row';
  autoRow.innerHTML = '<label><input type="checkbox" id="autoMaps"> <b>Auto</b>: show the area you are in and the areas around you</label>';
  ex.prepend(autoRow); $('autoMaps').checked = autoMaps;
  $('autoMaps').onchange = e => { setAuto(e.target.checked); if (autoMaps) { lastAutoKey = ''; autoUpdate(true); } else loadArea(area.key, false); };
  $('pSouth').onclick = () => { setAuto(false); shownExtra.clear(); for (const k of ['swamp', 'sg', 'ros']) shownExtra.add(k);
    for (const i of ex.querySelectorAll('input[data-k]')) i.checked = shownExtra.has(i.dataset.k); saveExtra(); loadArea('frs', true); };
  await loadArea(index.areas[0].key, true);
  pollLive(); pollState();
}

// ---------- floors ----------
function heightColor(t) { // t in 0..1: deep teal -> sand -> warm white
  const c = new THREE.Color();
  if (t < 0.5) c.setRGB(0.15 + t * 0.9, 0.35 + t * 0.6, 0.42 + t * 0.2); else c.setRGB(0.6 + (t - 0.5) * 0.7, 0.65 + (t - 0.5) * 0.5, 0.52 + (t - 0.5) * 0.6);
  return c;
}
async function floorFor(key, primary) {
  const meta = index.areas.find(a => a.key === key); if (!meta) return null;
  const buf = await (await fetch('world/' + meta.floor, { cache: 'no-store' })).arrayBuffer();
  const pos = new Float32Array(buf);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const y0 = meta.bounds.min[1], y1 = meta.bounds.max[1];
  const col = new Float32Array(pos.length), tint = new THREE.Color(areaTint(key));
  for (let i = 0; i < pos.length; i += 3) {
    const c = heightColor(Math.min(1, Math.max(0, (pos[i + 1] - y0) / (y1 - y0 || 1))));
    if (!primary) c.lerp(tint, 0.55); // overlaid maps: tinted in their area colour
    col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, clippingPlanes: [clip], flatShading: true }));
  m.userData = { key, primary };
  return m;
}
const wallMeshes = new Map(); // area key -> level geometry mesh
async function wallsFor(key) {
  const meta = index.areas.find(a => a.key === key); if (!meta || !meta.walls) return null;
  const r = await fetch('world/' + meta.walls, { cache: 'no-store' }); if (!r.ok) return null;
  const pos = new Float32Array(await r.arrayBuffer());
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const col = new Float32Array(pos.length), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < pos.length; i += 9) {
    a.set(pos[i], pos[i + 1], pos[i + 2]); b.set(pos[i + 3], pos[i + 4], pos[i + 5]); c.set(pos[i + 6], pos[i + 7], pos[i + 8]);
    const n = b.sub(a).cross(c.sub(a)).normalize(); const wall = Math.abs(n.y) < 0.5;
    const rgb = wall ? [0.75, 0.34, 0.25] : [0.55, 0.57, 0.62];
    for (let v = 0; v < 3; v++) { col[i + v * 3] = rgb[0]; col[i + v * 3 + 1] = rgb[1]; col[i + v * 3 + 2] = rgb[2]; }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, clippingPlanes: [clip], flatShading: true, transparent: true, opacity: 0.45, depthWrite: false }));
  m.visible = layers.walls.on; m.renderOrder = 2; m.userData = { key, walls: true };
  return m;
}
async function loadArea(key, frame) {
  const meta = index.areas.find(a => a.key === key); if (!meta) return;
  area = meta; $('area').value = key;
  const want = shownKeys();
  for (const [k, m] of floorMeshes) if (!want.has(k) || m.userData.primary !== (k === key)) { scene.remove(m); m.geometry.dispose(); floorMeshes.delete(k); }
  for (const k of want) if (!floorMeshes.has(k)) { const m = await floorFor(k, k === key); if (m) { scene.add(m); floorMeshes.set(k, m); } }
  for (const [k, m] of wallMeshes) if (k !== key) { scene.remove(m); m.geometry.dispose(); wallMeshes.delete(k); }
  if (!wallMeshes.has(key)) { const m = await wallsFor(key); if (m) { scene.add(m); wallMeshes.set(key, m); } }
  buildPins();
  if (frame) {
    const ms = [...want].map(k => index.areas.find(a => a.key === k)).filter(Boolean);
    const mn = [0, 1, 2].map(i => Math.min(...ms.map(a => a.bounds.min[i]))), mx = [0, 1, 2].map(i => Math.max(...ms.map(a => a.bounds.max[i])));
    const c = new THREE.Vector3((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2);
    const r = Math.max(mx[0] - mn[0], mx[2] - mn[2]);
    controls.target.copy(c); camera.position.set(c.x, c.y + r * 0.8, c.z + r * 0.6); controls.update();
  }
  const others = [...want].filter(k => k !== key).map(k => (index.areas.find(a => a.key === k) || {}).name).filter(Boolean);
  $('status').textContent = `${meta.name}: ${meta.cells} floor cells` + (others.length ? ` · overlaid: ${others.join(', ')}` : '') + (autoMaps ? ' · auto (follows you)' : '');
  for (const i of document.querySelectorAll('#extra input[data-k]')) i.checked = want.has(i.dataset.k) && i.dataset.k !== key;
}

// ---------- pins ----------
const routeLabels = [];
const mechLabels = []; // small text badges for gates / levers / lifts / altars
function stopStatus(areaKey, n) {
  const r = stateJson && stateJson.stops && stateJson.stops[areaKey + ':' + n];
  return r ? String(r.status || '').toLowerCase() : '';
}
function addColorPoints(kind, list, colorOf) {
  if (pinGroups[kind]) { scene.remove(pinGroups[kind]); }
  const L = layers[kind];
  const pts = new Float32Array(list.length * 3), col = new Float32Array(list.length * 3), c = new THREE.Color();
  list.forEach((p, i) => { const v = U(p.x, p.y, p.z); pts[i * 3] = v.x; pts[i * 3 + 1] = v.y + 0.3; pts[i * 3 + 2] = v.z; c.set(colorOf(p)); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pts, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ vertexColors: true, size: L.size, sizeAttenuation: true, clippingPlanes: [clip], depthTest: true }));
  m.userData = { kind, list }; m.visible = L.on;
  scene.add(m); pinGroups[kind] = m;
  const n = $('n_' + kind); if (n) n.textContent = ' (' + list.length + ')';
}
function buildLegend(list, route) {
  const cnt = {}; for (const p of list) cnt[p.lv] = (cnt[p.lv] || 0) + 1;
  const stops = {}; for (const s of route) if (s.level) stops[s.level] = (stops[s.level] || 0) + 1;
  const names = pins.levelNames || {};
  $('legend').innerHTML = '<div class="muted" style="margin:4px 0">Level file → area (stops here on this map). Stop labels get a bar in their level\'s colour.</div>' +
    Object.keys({ ...cnt, ...stops }).sort().map(lv => `<div class="row"><span class="sw" style="background:${levelColor(lv)}"></span><span style="flex:1">${lv}</span><span class="muted">${names[lv] || '?'}${stops[lv] ? ' · ' + stops[lv] + ' stops' : ''}</span></div>`).join('');
}
function addPoints(kind, list) {
  if (pinGroups[kind]) { scene.remove(pinGroups[kind]); }
  const L = layers[kind];
  const pts = new Float32Array(list.length * 3);
  list.forEach((p, i) => { const v = U(p.x, p.y, p.z); pts[i * 3] = v.x; pts[i * 3 + 1] = v.y + 0.4; pts[i * 3 + 2] = v.z; });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ color: L.color, size: L.size, sizeAttenuation: true, clippingPlanes: [clip], depthTest: true }));
  m.userData = { kind, list }; m.visible = L.on;
  scene.add(m); pinGroups[kind] = m;
  const n = $('n_' + kind); if (n) n.textContent = ' (' + list.length + ')';
}
function buildPins() {
  for (const l of routeLabels) l.el.remove(); routeLabels.length = 0;
  for (const l of mechLabels) l.el.remove(); mechLabels.length = 0;
  const keys = shownKeys(); const inArea = p => keys.has(p.area);
  const route = pins.route.filter(inArea);
  addPoints('route', route);
  // Stops at the same spot (weapon pickup + its MASTER check, Umbada's shop stops, ...) share one label
  // ("5·70") so no number hides behind another.
  const spots = new Map();
  for (const s of route) {
    const k = s.area + ':' + [s.x, s.y, s.z].map(c => Math.round(c / 150)).join(',');
    if (!spots.has(k)) spots.set(k, []); spots.get(k).push(s);
  }
  for (const group of spots.values()) {
    group.sort((a, b) => a.n - b.n);
    const s = group[0];
    const el = document.createElement('div'); el.className = 'lbl'; el.textContent = (multi() ? areaShort(s.area) + ' ' : '') + group.map(g => g.n).join('·');
    if (multi()) el.style.borderLeft = `4px solid ${areaTint(s.area)}`;
    document.body.appendChild(el); routeLabels.push({ el, s, group, v: U(s.x, s.y, s.z).add(new THREE.Vector3(0, 0.6, 0)) });
  }
  for (const k of ['pickup', 'chest', 'food', 'shop', 'npc', 'coins', 'scenery']) addPoints(k, pins.census.filter(p => p.kind === k && inArea(p)));
  const inBoxes = p => (p.areas || []).some(k => keys.has(k));
  const regs = (pins.regions || []).filter(inBoxes);
  addColorPoints('regions', regs, p => levelColor(p.lv));
  addColorPoints('music', (pins.music || []).filter(inBoxes), () => '#ffffff');
  buildLegend(regs, route);
  const GK = { key: '#ffd700', lever: '#ff8c1a', oneway: '#ff5ac8', twoway: '#e8ecef' };
  addColorPoints('gates', (pins.gates || []).filter(inBoxes), g => GK[g.kind] || '#e8ecef');
  addPoints('levers', (pins.levers || []).filter(inBoxes));
  const lifts = (pins.lifts || []).filter(inBoxes);
  addPoints('lifts', lifts.flatMap(l => [{ ...l, sz: l.z }, { ...l, sz: l.z, x: l.to[0], y: l.to[1], z: l.to[2], end: true }]));
  addPoints('teleports', (pins.teleports || []).filter(inBoxes));
  addPoints('jumps', (pins.jumps || []).filter(inBoxes).map(j => ({ ...j, x: j.a[0], y: j.a[1], z: j.a[2] })));
  const seg = (kind, pairs, color, dashed) => {
    if (lineGroups[kind]) { scene.remove(lineGroups[kind]); }
    const pts = []; for (const [a, b] of pairs) pts.push(U(...a).add(new THREE.Vector3(0, 0.6, 0)), U(...b).add(new THREE.Vector3(0, 0.6, 0)));
    const mat = dashed ? new THREE.LineDashedMaterial({ color, dashSize: 0.7, gapSize: 0.4, clippingPlanes: [clip] }) : new THREE.LineBasicMaterial({ color, clippingPlanes: [clip] });
    const L = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), mat); if (dashed) L.computeLineDistances();
    L.visible = layers[kind].on; scene.add(L); lineGroups[kind] = L;
  };
  seg('levers', (pins.gateLinks || []).filter(inBoxes).map(l => [l.a, l.b]), 0xff8c1a, true);
  const badge = (layer, p, text, bg) => { const el = document.createElement('div'); el.className = 'mlbl'; el.textContent = text; el.style.background = bg;
    document.body.appendChild(el); mechLabels.push({ el, layer, v: U(p.x, p.y, p.z).add(new THREE.Vector3(0, 1.4, 0)) }); };
  const short = k => k.replace(/ Key Stone$/, ' stone').replace(/^Jigeki key \((\w+)\)$/, 'Jigeki $1').replace(/Door Key /, 'key ');
  for (const g of (pins.gates || []).filter(inBoxes)) {
    if (g.kind === 'key') badge('gates', g, 'KEY: ' + [...new Set(g.keys.map(short))].join(' + '), '#8a6d00e6');
    else if (g.kind === 'lever') badge('gates', g, g.openers.length ? (g.needs > 1 ? `GATE (${g.needs} levers)` : 'GATE (lever)') : 'GATE (event)', '#a34d00e6');
  }
  for (const l of lifts) badge('lifts', { x: (l.x + l.to[0]) / 2, y: (l.y + l.to[1]) / 2, z: (l.z + l.to[2]) / 2 }, `LIFT ${Math.abs(Math.round((l.to[2] - l.z) / 100))} m · starts ${l.to[2] > l.z ? 'bottom' : 'top'}`, '#5a3d99e6');
  const saves = (pins.saves || []).filter(inBoxes);
  addColorPoints('saves', saves, v => v.kind === 'altar' ? '#ffffff' : '#43d17a');
  for (const v of saves) badge('saves', v, (v.kind === 'altar' ? 'ALTAR · ' : 'SAVE · ') + v.label, v.kind === 'altar' ? '#3a4652f0' : '#1f7a45f0');
  seg('lifts', lifts.map(l => [[l.x, l.y, l.z], l.to]), 0xb388ff, false);
  seg('jumps', (pins.jumps || []).filter(inBoxes).map(j => [j.a, j.b]), 0x9be564, false);
  const flesh = (pins.flesh || []).filter(inBoxes);
  addColorPoints('flesh', flesh, p => p.kind === 'wall' ? '#e23b3b' : '#ff8fb0');
  seg('flesh', flesh.filter(p => p.kind === 'face').map(p => [[p.x, p.y, p.z], p.wallAt]), 0xff4d6d, true);
  for (const w of flesh.filter(p => p.kind === 'wall')) badge('flesh', w, `FLESH WALL · ${w.faces} faces`, '#8b1e2be6');
  const seals = (pins.seals || []).filter(inBoxes);
  addColorPoints('seals', seals, p => p.kind === 'seal' ? '#ff3df2' : p.kind === 'fountain' ? '#3ddc84' : '#b6ffcf');
  seg('seals', seals.filter(p => p.kind === 'rune').map(p => [[p.x, p.y, p.z], p.fountainAt]), 0x3ddc84, true);
  for (const p of seals.filter(q => q.kind !== 'rune')) badge('seals', p, `${p.kind === 'seal' ? 'SIPEHA SEAL' : 'CURSE FOUNTAIN'} ${p.n}${p.stop ? ' · stop ' + p.stop.n : ''}`, p.kind === 'seal' ? '#8a1484e6' : '#1d6b3fe6');
  const allDoors = (pins.doors || []).filter(inArea);
  const doors = allDoors.filter(d => !d.activatable);
  addPoints('doors', doors);
  addPoints('gated', allDoors.filter(d => d.activatable));
  const sw = (pins.switches || []).filter(inArea);
  addPoints('switches', sw);
  if (switchLines) { scene.remove(switchLines); }
  const segs = [];
  const doorByKey = new Map((pins.doors || []).filter(d => d.key).map(d => [d.key, d]));
  for (const s0 of sw) for (const t of s0.targets) { const d = doorByKey.get(t); if (d) segs.push(U(s0.x, s0.y, s0.z).add(new THREE.Vector3(0, 0.4, 0)), U(d.x, d.y, d.z).add(new THREE.Vector3(0, 1.2, 0))); }
  switchLines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(segs), new THREE.LineDashedMaterial({ color: 0x3ee8ff, dashSize: 0.6, gapSize: 0.4, clippingPlanes: [clip] }));
  switchLines.computeLineDistances(); switchLines.visible = layers.switches.on; scene.add(switchLines);
  if (doorArrows) { scene.remove(doorArrows); }
  doorArrows = new THREE.Group();
  for (const d of allDoors) {
    const len = Math.hypot(d.nx, d.ny); if (!len) continue;
    const dir = new THREE.Vector3(d.nx / len, 0, d.ny / len);
    // one-way doors (OneSided): one pink arrow pointing to the side you open it from; two-way doors: green arrows both ways
    const at = U(d.x, d.y, d.z).add(new THREE.Vector3(0, 1.2, 0));
    const arrows = d.oneSided === false ? [new THREE.ArrowHelper(dir, at, 2.5, 0x5ee67a, 0.9, 0.6), new THREE.ArrowHelper(dir.clone().negate(), at, 2.5, 0x5ee67a, 0.9, 0.6)]
                                        : [new THREE.ArrowHelper(dir, at, 2.5, 0xff5ac8, 0.9, 0.6)];
    for (const a of arrows) { a.traverse(o => { if (o.material) o.material.clippingPlanes = [clip]; }); doorArrows.add(a); }
  }
  doorArrows.visible = layers.doors.on; scene.add(doorArrows);
  pickables = Object.values(pinGroups);
  refreshLabels();
}
function refreshLabels() {
  for (const l of routeLabels) {
    // a shared label shows the "least finished" status of its stops
    const g = l.group || [l.s];
    const sts = g.map(x => stopStatus(x.area, x.n));
    const open = g.filter((x, i) => sts[i] !== 'done');
    const st = !open.length ? 'done' : open.some(x => stopStatus(x.area, x.n) === 'blocked') && open.every(x => ['blocked', 'done'].includes(stopStatus(x.area, x.n))) ? 'blocked' : '';
    const later = open.length && open.every(x => x.later || stopStatus(x.area, x.n) === 'later');
    l.el.className = 'lbl' + (st === 'done' ? ' done' : st === 'blocked' ? ' blocked' : later ? ' later' : '');
    l.el.style.borderBottom = layers.regions.on ? `3px solid ${levelColor(g[0].level)}` : '';
  }
}
function describeStop(p) {
    const st = stopStatus(p.area, p.n) || 'pending';
    const an = (index.areas.find(a => a.key === p.area) || {}).name || p.area;
    return `${an} stop ${p.n} · ${p.label}${p.level ? '\nLevel file: ' + p.level + ((pins.levelNames || {})[p.level] ? ' (' + pins.levelNames[p.level] + ')' : '') : ''}${p.meal ? '\nDish: ' + p.meal : ''}\nStatus: ${st}${p.later ? ' (later list)' : ''}${p.how ? '\n' + p.how : ''}${p.path ? '\n' + p.path : ''}${p.requires ? '\nNeeds: ' + p.requires : ''}`;
}
function describe(kind, p) {
  if (kind === 'route') {
    const same = pins.route.filter(q => q.area === p.area && q !== p && Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < 150);
    if (same.length) return [p, ...same].sort((a, b) => a.n - b.n).map(q => describeStop(q)).join('\n— — —\n');
    return describeStop(p);
  }
  if (kind === 'switches') {
    const req = p.throwOnly ? 'Hit it with a thrown weapon (Dagger Belt; not exploding daggers, chakram, throwing axe, vineshroom, wind cutter or fireball)' : p.primary ? 'Hit it with your main weapon' : 'Hit / activate it';
    return `${p.label}\n${req}\nOpens: ${p.targets.map(t => t.split('/').pop()).join(', ')}\nActor: ${p.level}/${p.actor}\nAt: ${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)}`;
  }
  if (kind === 'gates') {
    const how = p.kind === 'key' ? 'Needs: ' + p.keys.join(' + ') : p.kind === 'lever' ? (p.openers.length ? `Opened by ${p.openers.length > 1 ? p.needs + ' of ' : ''}${p.openers.map(o => o.cls.replace(/_C$/, '') + ' (' + o.actor + ')').join(', ')} — follow the dashed line` : 'Opened by a script or event (no lever found in its level)') : p.oneSided ? 'One-way door: opens only from the arrow side' : 'Door: opens from either side';
    return `${p.cls.replace(/_C$/, '')} · ${p.actor}\n${how}\nLevel: ${p.level}\nAt: ${p.x}, ${p.y}, ${p.z}`;
  }
  if (kind === 'levers') return `${p.trigger ? 'Trigger area' : 'Lever / switch'}: ${p.cls.replace(/_C$/, '')} · ${p.actor}${p.opens.length ? '\nOpens: ' + p.opens.join(', ') : ''}${p.lift ? '\nCalls lift ' + p.lift : ''}\nLevel: ${p.level}\nAt: ${p.x}, ${p.y}, ${p.z}`;
  if (kind === 'lifts') return `Lift ${p.actor} (${p.cls.replace(/_C$/, '')})\nThe car starts at the ${p.to[2] > p.sz ? 'bottom' : 'top'}: it usually has to be ridden from there once (often after a lever) before the other end can call it.\n${p.end ? 'Other end' : 'Start'}: ${p.x}, ${p.y}, ${p.z}\nTravel: ${Math.abs(Math.round((p.to[2] - p.sz) / 100))} m (ends at ${p.to.join(', ')})\nLevel: ${p.level}`;
  if (kind === 'saves') return `${p.kind === 'altar' ? 'Wing altar (teleport network)' : 'Save monument'}: ${p.label}\nAt: ${p.x}, ${p.y}, ${p.z}`;
  if (kind === 'teleports') return `Teleporter / wing altar: ${p.actor}\nLevel: ${p.level}\nAt: ${p.x}, ${p.y}, ${p.z}`;
  if (kind === 'jumps') return `Designer jump link (enemies use it; you can make it without dashing)\nFrom ${p.a.join(', ')}\nTo ${p.b.join(', ')}`;
  if (kind === 'regions') return `Region tag: level ${p.lv}${(pins.levelNames || {})[p.lv] ? ' (' + pins.levelNames[p.lv] + ')' : ''}\nEnvironment: ${p.fog || '—'}\nAt: ${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)}`;
  if (kind === 'music') return `Music-zone trigger ${p.actor} (${p.lv})\nOne side: ${p.a || '—'}\nOther side: ${p.b || '—'}\nAt: ${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)}`;
  if (kind === 'seals') return p.kind === 'seal'
    ? `${p.label}: break it with the Mask of Second Sight equipped and Sipeha's Lens. All 8 open the eight-torch door to the dragons (Ending 2).${p.stop ? '\nRoute stop: ' + p.stop.area + ' ' + p.stop.n : ''}\nLevel: ${p.level}\nAt: ${p.x}, ${p.y}, ${p.z}`
    : p.kind === 'fountain'
      ? `${p.label}: clears once its 3 Jigeki runes are dispelled (Mask + Jigeki's Lens).${p.n === 4 ? ' Sipeha seal 8 is underneath.' : ''}\nSave flag: ${p.flag}${p.stop ? '\nRoute stop: ' + p.stop.area + ' ' + p.stop.n : ''}\nAt: ${p.x}, ${p.y}, ${p.z}`
      : `${p.label}: dispel it with the Mask + Jigeki's Lens.\nActor: ${p.level}/${p.actor}\nAt: ${p.x}, ${p.y}, ${p.z}`;
  if (kind === 'flesh') return p.kind === 'wall'
    ? `${p.label}\nDissolves once all ${p.faces} screaming faces are hit with an acid-coated thrown dagger (Acid Vial + Dagger Belt).\nSave flag: ${p.flag || '—'}\nActor: ${p.level}/${p.actor}\nAt: ${p.x}, ${p.y}, ${p.z}`
    : `${p.label}\nHit it with an acid-coated thrown dagger (Acid Vial + Dagger Belt; only the base throwing daggers work).${p.needsActivation ? '\nOnly vulnerable once something activates it (Necronomicon door).' : ''}\nActor: ${p.level}/${p.actor}\nAt: ${p.x}, ${p.y}, ${p.z}`;
  if (kind === 'gated') kind = 'doors';
  if (kind === 'doors') {
    const st = p.stand ? `\nOpen it standing near: ${Math.round(p.stand[0])}, ${Math.round(p.stand[1])}, ${Math.round(p.stand[2])}` : '';
    const way = p.oneSided === false ? 'Opens from either side.' : p.oneSided === true ? 'ONE-WAY: opens only from the side the arrow points to.' : 'Arrow points to the side it opens from.';
    return `${p.label} (${p.actor})\n${way}${st}${p.note ? '\n' + p.note : ''}\nAt: ${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)}`;
  }
  const items = (p.items || '').replace(/;/g, ', ') || '—';
  return `${layers[kind].label.replace(/s$/, '')}: ${p.actor}\nGives: ${items}\nClass: ${p.cls}\nLevel: ${p.level}\nAt: ${p.x}, ${p.y}, ${p.z}${p.guid ? '\nID: ' + p.guid : ''}`;
}

// ---------- picking ----------
const ray = new THREE.Raycaster(); ray.params.Points.threshold = 0.8;
const mouse = new THREE.Vector2();
function pick(ev) {
  mouse.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const hits = ray.intersectObjects(pickables.filter(o => o.visible), false)
    .filter(h => clipOff() || h.point.y <= cutY());
  if (!hits.length) return null;
  const h = hits[0]; return { kind: h.object.userData.kind, p: h.object.userData.list[h.index] };
}
renderer.domElement.addEventListener('pointermove', ev => {
  const r = pick(ev); const tip = $('tip');
  if (!r) { tip.style.display = 'none'; return; }
  tip.textContent = describe(r.kind, r.p).split('\n').slice(0, 2).join('\n');
  tip.style.left = ev.clientX + 14 + 'px'; tip.style.top = ev.clientY + 14 + 'px'; tip.style.display = 'block';
});
renderer.domElement.addEventListener('click', ev => {
  const r = pick(ev); if (!r) return;
  $('dbody').textContent = describe(r.kind, r.p); $('detail').style.display = 'block';
});

// ---------- search ----------
$('q').oninput = () => {
  const q = $('q').value.trim().toLowerCase(); const out = $('results'); out.innerHTML = '';
  if (q.length < 2) return;
  const hits = pins.census.filter(p => (p.items + ' ' + p.actor + ' ' + p.cls).toLowerCase().includes(q)).slice(0, 60);
  for (const p of hits) {
    const d = document.createElement('div');
    const an = (index.areas.find(a => a.key === p.area) || {}).name || p.level;
    d.textContent = `${(p.items || p.actor).replace(/;/g, ', ')} — ${an}`;
    d.onclick = async () => {
      if (p.area && !shownKeys().has(p.area)) await loadArea(p.area, false);
      const v = U(p.x, p.y, p.z); controls.target.copy(v); camera.position.set(v.x + 15, v.y + 25, v.z + 15);
      $('dbody').textContent = describe(p.kind, p); $('detail').style.display = 'block';
      marker.position.copy(v).add(new THREE.Vector3(0, 0.4, 0)); marker.visible = true;
    };
    out.appendChild(d);
  }
  if (!hits.length) out.textContent = 'No matches.';
};
const marker = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.12, 8, 32), new THREE.MeshBasicMaterial({ color: 0xffffff }));
marker.rotation.x = Math.PI / 2; marker.visible = false; scene.add(marker);

// ---------- player ----------
const player = new THREE.Group();
const body = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff3d71 }));
const nose = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.6, 12), new THREE.MeshBasicMaterial({ color: 0xff3d71 }));
nose.rotation.z = -Math.PI / 2; nose.position.x = 1.2; player.add(body, nose); player.visible = false; scene.add(player);
const trail = []; const trailGeo = new THREE.BufferGeometry();
const trailLine = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: 0xff3d71, transparent: true, opacity: 0.6 })); scene.add(trailLine);

function setAuto(on) { autoMaps = on; try { localStorage.setItem('qd.autoMaps', on ? '1' : '0'); } catch { } const cb = document.getElementById('autoMaps'); if (cb) cb.checked = on; }
// Which area the player is in: among areas whose box holds the player, the one with a route stop closest
// (height counts double: stacked levels). Neighbours: other areas with a stop within NEAR of the player.
const NEAR = 15000, NEIGH_MAX = 3;
function areaScores(x, y, z) {
  const best = new Map();
  for (const r of pins.route || []) { const d = Math.hypot(r.x - x, r.y - y, (r.z - z) * 2); if (!best.has(r.area) || d < best.get(r.area)) best.set(r.area, d); }
  return best;
}
let lastAutoKey = '', autoBusy = false, autoPending = null, autoSince = 0;
async function autoUpdate(force) {
  if (!autoMaps || !live || !index || autoBusy) return;
  if (!lastAutoKey) force = true;
  const x = live.x, y = live.y, z = live.z, sc = areaScores(x, y, z);
  const inside = index.areas.filter(a => { const b = a.unrealBox; return x >= b[0] && y >= b[1] && z >= b[2] && x <= b[3] && y <= b[4] && z <= b[5]; });
  const pool = (inside.length ? inside : index.areas).filter(a => sc.has(a.key)).sort((p, q) => sc.get(p.key) - sc.get(q.key));
  if (!pool.length) return;
  let primary = pool[0].key;
  // hysteresis: keep the current area unless the new one is clearly closer, and only after it has led for 2 s
  if (area && primary !== area.key && sc.has(area.key) && sc.get(area.key) < sc.get(primary) * 1.3 + 1500) primary = area.key;
  if (!force && primary !== area.key) { if (autoPending !== primary) { autoPending = primary; autoSince = Date.now(); return; } if (Date.now() - autoSince < 2000) return; }
  autoPending = null;
  const neigh = [...sc.entries()].filter(([k, d]) => k !== primary && d < NEAR).sort((p, q) => p[1] - q[1]).slice(0, NEIGH_MAX).map(([k]) => k);
  const key = primary + '|' + neigh.slice().sort().join(',');
  if (!force && key === lastAutoKey) return;
  lastAutoKey = key; autoExtra.clear(); for (const k of neigh) autoExtra.add(k);
  autoBusy = true; try { await loadArea(primary, false); } finally { autoBusy = false; }
}
function areaFor(x, y, z) {
  return index.areas.find(a => { const b = a.unrealBox; return x >= b[0] && y >= b[1] && z >= b[2] && x <= b[3] && y <= b[4] && z <= b[5]; });
}
let lastSeq = -1;
async function pollLive() {
  try {
    live = await getJson('live.json');
    if (live && live.seq !== lastSeq) {
      lastSeq = live.seq;
      const v = U(live.x, live.y, live.z);
      player.position.copy(v); player.rotation.y = -(live.yaw || 0) * Math.PI / 180; player.visible = true;
      const last = trail[trail.length - 1];
      if (!last || last.distanceTo(v) > 1) { trail.push(v.clone()); if (trail.length > 2000) trail.shift(); trailGeo.setFromPoints(trail); }
      const a = areaFor(live.x, live.y, live.z);
      if (autoMaps) autoUpdate(false); else if (a && !shownKeys().has(a.key) && followPlayer) await loadArea(a.key, false);
      if (followPlayer) { const d = camera.position.clone().sub(controls.target); controls.target.lerp(v, 0.25); camera.position.copy(controls.target).add(d); }
      applyClip();
    }
  } catch { /* no live data yet */ }
  setTimeout(pollLive, 150);
}
let worldBuilt = null;
async function pollState() {
  try { stateJson = await getJson('state.json'); if (area) refreshLabels(); } catch { }
  // a route rebuild renumbers stops: reload so the map's numbers match the overlay's ticks again
  try { const v = await getJson('world/version.json'); if (worldBuilt === null) worldBuilt = v.built; else if (v.built !== worldBuilt) location.reload(); } catch { }
  setTimeout(pollState, 2000);
}

// ---------- cut-away ----------
const clipOff = () => !$('cut').classList.contains('on');
const cutY = () => (player.visible ? player.position.y : controls.target.y) + Number($('cuth').value);
function applyClip() { clip.constant = clipOff() ? 1e6 : cutY(); }

// ---------- loop ----------
const tmp = new THREE.Vector3();
function frame() {
  controls.update();
  for (const l of routeLabels) {
    tmp.copy(l.v).project(camera);
    const vis = layers.route.on && tmp.z < 1 && (clipOff() || l.v.y <= cutY() + 0.6);
    l.el.style.display = vis ? 'block' : 'none';
    if (vis) { l.el.style.left = (tmp.x + 1) / 2 * innerWidth + 'px'; l.el.style.top = (1 - tmp.y) / 2 * innerHeight + 'px'; }
  }
  for (const l of mechLabels) {
    tmp.copy(l.v).project(camera);
    const vis = layers[l.layer].on && tmp.z < 1 && (clipOff() || l.v.y <= cutY() + 1.4);
    l.el.style.display = vis ? 'block' : 'none';
    if (vis) { l.el.style.left = (tmp.x + 1) / 2 * innerWidth + 'px'; l.el.style.top = (1 - tmp.y) / 2 * innerHeight + 'px'; }
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
init(); frame();
