// build-route.mjs — builds route.json for the QD Route overlay from queensdomainatlas.com data.
//
// Two ways to run it:
//   1. Node 18+:   node build-route.mjs [output-path]          (default: ./route.json)
//   2. Browser:    open https://queensdomainatlas.com, open DevTools > Console,
//                  paste this whole file and press Enter. route.json downloads.
//
// It re-derives the same 14 area routes used in the walkthrough doc: stop order, labels,
// meal dishes, special steps and the estimated "how to reach" notes.

const ORIGIN = 'https://queensdomainatlas.com';
const IS_NODE = typeof window === 'undefined';

// ---- Route order per area, as pixel positions of the numbered stops on the doc maps ----
// (map frame: 712 px per 200 cells, origin (24,104); see bbox()).
const PX = {
  gr: '269.5,384.3;295.3,430.2;329.8,429.8;334.8,402.6;462.4,471.5;440.2,492.1;386.4,511.5;415.8,580;439.8,580.1;452.7,540.1;478.8,616.1;422.2,740;433.3,769.4;403.3,806.6;249.5,786.3;228.2,786.2;341.1,659.3;374.6,676.6;458.9,680.4;551.2,500.7;468.4,299.9;453.7,312;686.9,159;232.8,500.2;225.3,507.2;119.1,437.3;73.1,394.7;109.9,319.6;176.3,369.1;194.4,441.9;213.9,443.4;147.3,435.3;272.8,778.1;255.5,789.7;255.2,809.1;359.7,845.9;402.5,789.1;366.3,306.9;341.2,323.5;458.6,318.2;483.6,369.8;453.6,407.4;438.3,367.8;421.9,379.8;417.1,333.8;261,398.8;265,380.4;177.9,449.8;162,467.9;155.7,506.5;327.8,692.3;617.2,543.2;513.6,627.1;384.6,700;426.1,565;293.8,539.5;314.9,509.6;148,519.4;195.7,539.6;680.2,161.5',
  aqr: '412.8,827.7;483.2,826.1;495.1,822.2;476.7,820.5;411.2,903.8;453.6,847.6;414.1,783.6;370,728.7;459.5,727.8;508.4,632.3;488.7,594.6;531.1,578.1;584.8,576.8;624.3,530.6;635.5,535.8;676.3,608.1;572.1,703.6;654.4,725.2;653,718.8;662.1,751.5;618.3,648.9;597.6,444.5;596.2,437.1;483.7,502.2;452,485.7;375.8,358.4;375.4,347.9;407.4,256.6;415.3,237.1;414.4,228.5;368.5,556.5;312.8,562;232.3,513.6;340,555.3;338.1,545.8;342.6,584.6;264.1,795.3;286.5,903.1;514.7,915.7;630,750.3;634.9,729.8;314.8,688;302.1,495.6;238.5,455.5;73.1,412.1;75.3,466.1;645.9,240.7;624.2,218.6;629.6,164.1',
  lib: '503,609.3;560.2,477.2;537,415.5;518.7,382.1;489.4,342.9;591.7,405.2;612.9,447.6;675,374.4;661,353.7;609.6,319.1;527.7,368.4;410.6,410.3;398.6,473.2;390,482.3;358.7,493.2;447.9,658.5;540,671.4;497,623.7;390.7,563.6;283.1,520.5;316,415.5;343.6,446;317.7,468.6;362.9,553.2;365.2,593.3;352.2,636.6;503.2,649.5;354.2,516.5;547.1,485.5;605.6,408.5;657.4,430;671.9,425.3;543.2,317;499.1,405.7;597.5,417;359.8,345.2;350.3,607.9;464.4,677.9;521.8,165;293.9,431.1;579.3,553.9;567.2,601.4;468,656.8;516.8,627.7;440.9,503;136.2,619.5;85,594.9',
  maus: '596.4,271.7;627.2,245;560.2,254.5;553.6,247;550.1,243.7;489.1,241;500,396.5;484.8,411.6;502.5,447.3;418.7,354.8;416.2,263.1;390.9,264.1;290.4,227.4;256.1,261.9;296.9,370.5;321.7,355.2;337.8,367.3;387.7,525.9;373.7,505.6;303.4,567.2;318.6,659.2;393.2,699.3;386.9,699.5;415.3,616.5;464.5,576.7;488.2,622.7;654.3,307.1;662.2,290.2;641.5,276.6;686.8,353.9;627.2,395.1;344.9,264.2;319.4,264.3;401.2,159;96,355.2;73.1,320.6;358,150.3;538.6,273;313.9,321;435.4,728.8;541.9,430.1;293.7,197.8;128.8,293.2;111.1,354.8;253.2,205.3;314.4,199;317.2,197;195.2,287.8',
  'au-droptunnel': '231.1,485.3;108.7,299;651.6,380.4;423.1,399.1;411.1,375.7;306.7,188.4',
  au: '456.8,462.9;467.1,461.5;470.2,463.8;499,488.9;507.5,488.2;501.5,504.7;478.4,558.4;446.9,549;405.3,550.3;406.5,547.5;400.5,556.1;310.5,719.7;298.9,707.5;328.3,719.7;269.9,718.2;302.6,788.5;352.5,815.7;332,724.9;330.2,708.3;349.3,710.3;300.8,702.7;283,706.8;280.7,722;284.1,721.9;213.5,431.8;210.7,431.8;186.7,418.8;181.9,413.9;247.9,369.1;253.5,375.3;268.7,401.7;286.1,421.6;284.4,431.3;286.2,388.1;266.9,407.9;208,349;281.9,303.9;277.6,306.8;301.7,333.5;292.8,321.9;290.6,322;371.3,300.1;396.6,295.3;418.3,329.1;421.3,329;479.7,307.8;504.9,350;567,373.4;485.8,422.7;611,468.7;662.5,494.1;686.9,505.6;676.5,157.7;671.1,156.7;424.1,315.4;179.2,472.8;176.9,470.3;173.9,470.3;135.2,434.4;254.7,288.9;502.7,491.9;451.3,441.9;365.3,464.6;362.8,464.6;361.6,464.6;308.1,389.5;77.5,441;75.3,440.8;73.1,440.5;75.9,436.4;73.6,436.2;74.8,424.6;74,408.4;348,794.3;354.3,794.5;244,458.7;223.7,448.7;218.9,418.3;448.6,570.3',
  cs: '331.8,236.7;205.2,194.9;159.1,295.5;132.4,300;136.8,290.2;173.4,384.6;203.7,396.6;230.9,400;226.8,352.8;228.1,339;211.3,358.1;202.5,358.2;241.2,363.3;278.6,314.3;318.7,349;356.1,366;378,341.7;436.2,295.4;523.7,357.2;546.1,362.1;509.3,354.8;520.5,322.4;490.9,384.5;515.4,322.3;405.8,350.3;353.3,348.9;374.6,297.5;275.4,363.9;311.5,375.2;86.7,299.7;73.1,276.4;399.7,306.3;484.2,203.3;654.8,269.8;686.9,316.4',
  ros: '513.6,363.9;517,364.2;549,479.8;520.2,506;686.9,490.8;512.2,384.7;474.2,324.3;409.8,262.1;578,175.3;644.5,194.1;615.4,261.1;549.9,360.4;513.6,401.8;483.6,306.8;498.2,288.9;588.8,174.2;417.2,151.4;327.2,344.6;426.1,304.1;595.4,321.4;617.5,259.1;639.6,258.9;251.7,154.5;162,149.1;488.1,174.4;73.1,342;134.4,296.3',
  sg: '442,699.3;520.7,554;677.8,570.2;301.1,511.4;210.8,654.4;258.5,677.8;87.8,558.4;87.7,537.9;187.6,724.2;472.5,511.1',
  frs: '586.7,344.6;630.3,345.7;686.9,380.1;576.6,397.2;544.3,380.1;549.1,380.5;579.9,349.6;512.1,310.7;511.1,255.7;433,317.1;402.8,345.4;383.4,325.8;420.5,321.3;366,385.5;385.2,460.1;382.4,485;487.1,465.4;536.6,425.3;516.7,421.7;325.5,380.2;318,385.9;322.7,289.6;364.3,232.5;417.4,199.3;419.1,194.4;420.7,189.4;471.3,197.5;423.8,136.2;272,347.8;254.8,377.8;135.6,450;153.4,450.5;155.8,448.4;73.1,538.4;375.5,347.8;522.6,313;389.5,233.7;397.9,222.1;239.4,376.1',
  swamp: '525.5,149.7;522.2,140.6;487.6,222.8;425.8,329.9;337.7,359.8;282.4,365.2;277.1,362.8;322.7,288;215.2,168.4;77.4,456.4;93.6,492.8;83.6,499.4;122.7,571.9;198.7,550.7;197.2,544.1;212.5,559.6;295.7,546.5;641.4,483.3;663.8,511;655.4,514.2;686.9,523.5;646,572.6;623.1,279;458.9,344.3;480.9,303.5;349.2,256.1;229.4,324.7;229.1,296.2;81.3,272.2;172.1,548.3;134.4,598.3;432.6,430.3;440.3,441.5;440.7,454;669.7,421.9;443.8,422.3;205.9,354.9',
  prison: '155.8,373.6;249.7,375.8;231.5,235.8;604.2,471.7;464.2,736;227,723.1;436,484.2',
  sz: '301.6,207.1;317.4,272.7;329.8,275.6;283.6,236.9;303,273.1;303.3,306.6;389.9,200.8;409.8,197.3;355.5,216;426.6,162.6;427.3,142.8;579.2,265.9;579.2,304.6;521.8,387.4;521.7,377.2;511.8,395.8;530.8,396.1;686.9,456.5;440.7,486.5;442.4,476.9;372.4,604.5;569.5,337.1;646.8,379.6;624.3,256;579.5,212.9;558.2,300.5;536.3,283.5;381.9,351.8;386.1,328.6;530.1,627.7;523.8,628.2;468.2,552.5;73.1,601.3',
  umbada: '397.2,191;120.9,374.3;459.7,944.1;512.5,944.5',
};
// Known stop -> marker pairs used to seed the fit where the bounding-box guess is too rough.
const ANCHORS = {
  gr: { 0: 'collect:meal:D0109200-481D3B93-CDDBA9BB-FE3DF295', 3: 'collect:meal:50DE902A-4BED1BCD-03654DA7-7B3451DB', 5: 'collect:meal:005BBB98-4D0028F6-FB21ACA9-464FBA27' },
  sg: { 0: 'collect:egg:3ED3B76F-4A2345FC-468719B1-BB0EC8A3', 1: 'collect:treasures:TimeSpellPocketWatch_Data:1', 3: 'collect:chest:92E18415-4D45CF18-83B7EBBD-87089344' },
};
const AREAS = [
  ['gr', 'Isle of Neasied'], ['aqr', 'Obmuer Temple'], ['lib', 'Tower of Knowledge'], ['maus', 'Deimpo Mausoleum'],
  ['au-droptunnel', 'Ventilation Shaft'], ['au', 'Ancient World'], ['cs', 'Siraatsu Castle'], ['ros', 'Record of Sin'],
  ['sg', 'Petrified Garden'], ['frs', 'Verdant Hollow'], ['swamp', 'Rotting Cavern'], ['prison', 'Forgotten Dungeon'],
  ['sz', 'Underworld'], ['umbada', "Umbada's Islet"],
];
// Stops that need more wind dashes than you have on the first visit (white dashed circles on the maps).
// Areas that are themselves part of the Underworld / Shadow Zone (their *_SZ_* actors are normal there).
const SZ_AREAS = new Set(['sz', 'frs', 'swamp', 'ros', 'prison']);
const LATER = { gr: [60], umbada: [1, 2, 3, 4] };

const MEAL = { Chicken: 'Roasted Poultry', Clam: 'Steamed Clams', Fish: 'Grilled Fish', Lobster: 'Baked Lobster', Meat: 'Broiled Meat', meat: 'Broiled Meat' };
const GENERIC = /^(Use this food pedestal|Collection is checked|Pick up the silver skull|Approach the chest here|Pick up this energy|Collect this treasure|Approach the opening side|Pick up the book and bring)/;

let __fs = null; const require_fs = () => __fs;
const log = (...a) => console.log('[build-route]', ...a);

async function loadData() {
  if (IS_NODE) { // prefer the cache written by tools/fetch-atlas.mjs (data/atlas/), so this works offline
    const fs = await import('node:fs'); const path = await import('node:path'); const { pathToFileURL } = await import('node:url');
    const cache = process.env.QD_ATLAS_DIR || path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'data', 'atlas');
    if (fs.existsSync(path.join(cache, 'atlas.json')) && fs.existsSync(path.join(cache, 'navigation.bin'))) {
      log('using cached atlas data in ' + cache);
      const atlas = JSON.parse(fs.readFileSync(path.join(cache, 'atlas.json'), 'utf8'));
      const mod = await import(pathToFileURL(path.join(cache, 'navigation-raster.js')).href);
      const raw = fs.readFileSync(path.join(cache, 'navigation.bin'));
      return { atlas, nav: mod.parseNavigation(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)) };
    }
  }
  const url = p => (IS_NODE ? ORIGIN : '') + p;
  const atlas = await (await fetch(url('/maps/data/atlas.json'))).json();
  let mod;
  if (IS_NODE) {
    const src = await (await fetch(url('/maps/navigation-raster.js'))).text();
    mod = await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(src));
  } else {
    mod = await import('/maps/navigation-raster.js');
  }
  const gz = await fetch(url('/maps/data/navigation.bin.gz'));
  const buf = await new Response(gz.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const nav = mod.parseNavigation(buf);
  return { atlas, nav };
}

// "level/actor" as reported by the game when the item is picked up (matches QDRouteLink's pickups.jsonl).
const actorKey = m => (m && m.actor && m.scene) ? m.scene.split('/').pop() + '/' + m.actor : null;

function buildRoute(atlas, nav) {
  const byId = new Map(atlas.markers.map(m => [m.id, m]));
  const items = atlas.markers.filter(m => /^collect/.test(m.id) && m.collectionKind !== 'bestiary');

  // ---------- 1. Fit each map's stop pixels to collectible markers ----------
  const fitLS = pairs => {
    const n = pairs.length; let mx = 0, my = 0, mX = 0, mY = 0;
    for (const [p, w] of pairs) { mx += p[0]; my += p[1]; mX += w[0]; mY += w[1]; }
    mx /= n; my /= n; mX /= n; mY /= n; let num = 0, den = 0;
    for (const [p, w] of pairs) { num += (p[0] - mx) * (w[0] - mX) + (p[1] - my) * (w[1] - mY); den += (p[0] - mx) ** 2 + (p[1] - my) ** 2; }
    const a = num / den; return [a, mX - a * mx, mY - a * my];
  };
  const bbox = rid => {
    const its = items.filter(i => i.region === rid); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const i of its) { x0 = Math.min(x0, i.pos[0]); y0 = Math.min(y0, i.pos[1]); x1 = Math.max(x1, i.pos[0]); y1 = Math.max(y1, i.pos[1]); }
    const mx = Math.max(1500, (x1 - x0) * 0.08), my = Math.max(1500, (y1 - y0) * 0.08); x0 -= mx; x1 += mx; y0 -= my; y1 += my;
    if ((y1 - y0) > (x1 - x0) * 1.3) { const c = (x0 + x1) / 2, h = (y1 - y0) / 1.3 / 2; x0 = Math.min(x0, c - h); x1 = Math.max(x1, c + h); }
    const a = (x1 - x0) / 200 / 3.56; return [a, x0 - 24 * a, y0 - 104 * a];
  };
  const S = {}; const fitErr = {};
  for (const [rid, s] of Object.entries(PX)) {
    const pts = s.split(';').map(p => p.split(',').map(Number));
    const its = items.filter(i => i.region === rid);
    let T = ANCHORS[rid] ? fitLS(Object.entries(ANCHORS[rid]).map(([i, id]) => [pts[+i], byId.get(id).pos])) : bbox(rid);
    let match;
    for (let it = 0; it < 5; it++) {
      const [a, bx, by] = T; const pairs = [];
      pts.forEach((p, i) => { const X = a * p[0] + bx, Y = a * p[1] + by; its.forEach((m, j) => pairs.push([Math.hypot(m.pos[0] - X, m.pos[1] - Y), i, j])); });
      pairs.sort((u, v) => u[0] - v[0]); match = new Array(pts.length); const used = new Set();
      for (const [, i, j] of pairs) { if (match[i] !== undefined || used.has(j)) continue; match[i] = j; used.add(j); }
      if (pts.length >= 3) T = fitLS(pts.map((p, i) => [p, its[match[i]].pos]));
    }
    const [a, bx, by] = T;
    fitErr[rid] = Math.max(...pts.map((p, i) => Math.hypot(its[match[i]].pos[0] - (a * p[0] + bx), its[match[i]].pos[1] - (a * p[1] + by)) / 100));
    S[rid] = match.map(j => its[j].id);
  }

  // ---------- 2. Walkable-floor model from the nav raster ----------
  const n = nav.n, B = nav.bounds, H = nav.heights, P = nav.points, ST = nav.starts, C = nav.counts, G = 1000;
  const grid = new Map();
  for (let i = 0; i < n; i++) {
    const gx0 = Math.floor(B[i * 4] / G), gy0 = Math.floor(B[i * 4 + 1] / G), gx1 = Math.floor(B[i * 4 + 2] / G), gy1 = Math.floor(B[i * 4 + 3] / G);
    for (let x = gx0; x <= gx1; x++) for (let y = gy0; y <= gy1; y++) { const k = x + ',' + y; let arr = grid.get(k); if (!arr) { arr = []; grid.set(k, arr); } arr.push(i); }
  }
  const par = new Int32Array(n).map((_, i) => i);
  const f = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (const arr of grid.values()) for (let u = 0; u < arr.length; u++) {
    const i = arr[u];
    for (let v = u + 1; v < arr.length; v++) {
      const j = arr[v]; if (Math.abs(H[i] - H[j]) > 130) continue;
      const gx = Math.max(B[j * 4] - B[i * 4 + 2], B[i * 4] - B[j * 4 + 2]), gy = Math.max(B[j * 4 + 1] - B[i * 4 + 3], B[i * 4 + 1] - B[j * 4 + 3]);
      if (gx <= 15 && gy <= 15 && !(gx > 0 && gy > 0)) { const x = f(i), y = f(j); if (x !== y) par[x] = y; }
    }
  }
  const inPoly = (i, x, y) => { const s = ST[i] * 2, c = C[i]; let ins = false; for (let j = 0, k = c - 1; j < c; k = j++) { const xi = P[s + j * 2], yi = P[s + j * 2 + 1], xk = P[s + k * 2], yk = P[s + k * 2 + 1]; if (((yi > y) !== (yk > y)) && (x < (xk - xi) * (y - yi) / (yk - yi) + xi)) ins = !ins; } return ins; };
  const dPoly = (i, x, y) => Math.hypot(Math.max(B[i * 4] - x, 0, x - B[i * 4 + 2]), Math.max(B[i * 4 + 1] - y, 0, y - B[i * 4 + 3]));
  const floorAt = p => { let best = -1, bd = 1e9; for (const i of grid.get(Math.floor(p[0] / G) + ',' + Math.floor(p[1] / G)) || []) { if (!inPoly(i, p[0], p[1])) continue; const dz = p[2] - H[i]; if (dz < -150 || dz > 400) continue; if (Math.abs(dz) < bd) { bd = Math.abs(dz); best = i; } } return best; };
  const near = (p, R) => { let best = -1, bd = 1e9; const r = Math.ceil(R / G), gx = Math.floor(p[0] / G), gy = Math.floor(p[1] / G); for (let x = gx - r; x <= gx + r; x++) for (let y = gy - r; y <= gy + r; y++) for (const i of grid.get(x + ',' + y) || []) { const dz = p[2] - H[i]; if (dz < -300 || dz > 1500) continue; const d = dPoly(i, p[0], p[1]); if (d < bd) { bd = d; best = i; } } return [best, bd]; };
  const polysNear = (p, R) => { const out = []; const r = Math.ceil(R / G), gx = Math.floor(p[0] / G), gy = Math.floor(p[1] / G); const seen = new Set(); for (let x = gx - r; x <= gx + r; x++) for (let y = gy - r; y <= gy + r; y++) for (const i of grid.get(x + ',' + y) || []) if (!seen.has(i)) { seen.add(i); out.push(i); } return out; };
  const bd = (i, j) => Math.hypot(Math.max(B[j * 4] - B[i * 4 + 2], 0, B[i * 4] - B[j * 4 + 2]), Math.max(B[j * 4 + 1] - B[i * 4 + 3], 0, B[i * 4 + 1] - B[j * 4 + 3]));
  const m1 = v => Math.round(v / 100);
  const floorOf = p => { const fl = floorAt(p); if (fl >= 0) return [fl, null]; const [ni, d] = near(p, 900); if (ni < 0) return [-1, { k: 'none' }]; const dz = p[2] - H[ni]; return [ni, dz > 350 ? { k: 'raised', dz, d } : (d >= 200 ? { k: 'off', d } : null)]; };
  const mealOf = m => { const k = (m.actor.match(/Chicken|Clam|Fish|Lobster|Meat|meat/) || [])[0]; return k ? MEAL[k] : 'dish not named in the game data'; };

  // ---------- 3. Per-stop notes ----------
  const areas = [];
  for (const [rid, name] of AREAS) {
    const ids = S[rid]; if (!ids) continue;
    const usedIds = new Set(ids);
    const others = items.filter(i => i.region === rid && !usedIds.has(i.id));
    const stops = []; let prev = null, prevF = -1;
    ids.forEach((id, ix) => {
      const m = byId.get(id), p = m.pos, cat = id.split(':')[1];
      const [fl, sp] = floorOf(p); const how = [];
      if (prev) {
        const pp = prev.pos, d = Math.hypot(p[0] - pp[0], p[1] - pp[1]), dz = p[2] - pp[2], D = m1(d), Z = m1(Math.abs(dz));
        let gap = null;
        if (fl >= 0 && prevF >= 0) {
          if (f(fl) === f(prevF)) gap = 0;
          else if (d < 6000) {
            const A = polysNear(pp, Math.min(d / 2 + 1500, 3500)).filter(i => f(i) === f(prevF)), Bp = polysNear(p, Math.min(d / 2 + 1500, 3500)).filter(i => f(i) === f(fl));
            let g = 1e9; for (const i of A) for (const j of Bp) { const v = bd(i, j); if (v < g) g = v; } gap = g;
          }
        }
        if (d < 300 && Math.abs(dz) < 300) how.push('Right beside ' + ix);
        else if (gap !== null && gap < 200 && Math.abs(dz) < 600) how.push('Walk from ' + ix + ' (' + D + ' m' + (Z >= 3 ? ', ' + (dz > 0 ? 'up ' : 'down ') + Z + ' m' : '') + ')');
        else if (dz < -400 && d < 4000) how.push('Drop down ' + Z + ' m from ' + ix + '’s level (' + D + ' m across)');
        else if (gap !== null && gap < 5000 && gap >= 200 && Math.abs(dz) < 400) {
          const g = m1(gap);
          if (g <= 4) how.push('Hop over a small ~' + g + ' m gap or step (' + D + ' m from ' + ix + ')');
          else { const k = Math.ceil((g - 10.5) / 9.7); how.push(k <= 0 ? 'Jump across a ~' + g + ' m gap — no dash needed (' + D + ' m from ' + ix + ')' : 'Wind dash ×' + k + ' across a ~' + g + ' m gap (' + D + ' m from ' + ix + ')'); }
        } else if (dz > 400) how.push('Climb ' + Z + ' m from ' + ix + ' (' + D + ' m away) via stairs, lift or ledges');
        else how.push(D + ' m from ' + ix + (Z >= 3 ? (dz > 0 ? ', ' + Z + ' m up' : ', ' + Z + ' m down') : '') + ' — no direct floor link; go round through the doors/corridors');
        const sd = ids.slice(0, ix).map((j, q) => [j, q]).filter(([j]) => /^collect:secret:/.test(j)).reverse()
          .find(([j]) => { const s = byId.get(j).pos; return Math.hypot(s[0] - p[0], s[1] - p[1]) < 1500 && Math.abs(s[2] - p[2]) < 500; });
        if (sd && cat !== 'secret') how.push('Behind secret wall ' + (sd[1] + 1));
        if (d >= 25000) how.push('Long haul — warp to the nearest save point if you have one unlocked');
      } else how.push('Start of this area’s route');
      if (sp) {
        if (sp.k === 'none') how.push('No mapped floor around it (sealed room, water or hidden pocket) — check the 3D map');
        else if (sp.k === 'raised') how.push('Sits ~' + m1(sp.dz) + ' m above the floor below — on a ledge or upper platform');
        else how.push('About ' + m1(sp.d) + ' m off the walkable floor — wall niche, behind props or on a ledge');
      }
      // Everything else within 4 m counts as part of this stop.
      const group = others.filter(i => Math.hypot(i.pos[0] - p[0], i.pos[1] - p[1], i.pos[2] - p[2]) < 400);
      // meal spots are named by their dish (the check); the ticket that follows is not a separate location
      const dishName = x => { const d = mealOf(x), num = (x.label.match(/\d+/) || [''])[0]; return /not named/.test(d) ? 'Meal ' + num + ' (dish not named)' : d + ' (meal ' + num + ')'; };
      const nm = x => /^collect:meal/.test(x.id) ? dishName(x) : x.label.replace(/ · .*$/, '');
      let label;
      if (!group.length) label = /^collect:meal/.test(m.id) ? nm(m) : m.label;
      else if (group.length > 10) label = nm(m) + ' + ' + group.length + ' more shop items (weapons and key items)';
      else { const c = new Map(); for (const x of [m, ...group]) { const k = nm(x); c.set(k, (c.get(k) || 0) + 1); } label = [...c].map(([k, v]) => v > 1 ? k + ' ×' + v : k).join(' + '); }
      let act = '';
      if (cat === 'secret') act = (m.note || '').startsWith('Opened by') ? 'Secret wall opened by linked controls elsewhere' : 'Secret wall: face it from the opening side and interact';
      else if (m.note && !GENERIC.test(m.note)) act = m.note;
      stops.push({
        n: ix + 1, ids: [id, ...group.map(g => g.id)],
        x: Math.round(p[0]), y: Math.round(p[1]), z: Math.round(p[2]),
        label, meal: (cat === 'meal' && !group.length) ? mealOf(m) : '', act, how: how.join('. ') + '.',
        later: (LATER[rid] || []).includes(ix + 1),
        actors: [m, ...group].map(actorKey).filter(Boolean),
      });
      { // reachability hints: Underworld (Shadow Zone) copies inside overworld areas, and big wind-dash gaps
        const st = stops[stops.length - 1];
        const szActors = st.actors.filter(k => /_SZ_/.test(k));
        if (!SZ_AREAS.has(rid) && szActors.length && szActors.length === st.actors.length) {
          st.later = true; st.gate = 'underworld';
          st.how = 'In the Underworld (Shadow Zone) version of this area — come back once you can enter the Underworld. ' + st.how;
        }
        const dm = /Wind dash ×(\d)/.exec(st.how);
        if (dm) { st.later = true; st.needDashes = Math.max(st.needDashes || 0, +dm[1]); }
      }
      prev = m; prevF = fl;
    });
    areas.push({ key: rid, name, fitErrorMetres: +fitErr[rid].toFixed(2), stops });
  }
  return { version: 1, source: ORIGIN, built: new Date().toISOString(), units: 'cm (Unreal world space)', areas };
}

globalThis.QD_buildRoute = buildRoute;

// ---------- key / progression items ----------
// Items that unlock other parts of the route. They are appended to their area with new stop numbers
// (existing numbers stay stable) and flagged priority, so the overlay sends you to them first.
const KEY_ITEMS = {
  KnifeBelt_KeyItem: 'Dagger Belt (throwing daggers: diamond buttons, throwable gates)',
  SwordShrineKey: 'Sword Shrine Key (opens the shrine gate to Holy Sword Endu)',
  FlyingSword: 'Holy Sword Endu + first Wind Gem (wind dash)',
  FlyingSwordChargeRelic: 'Wind Gem (+1 wind dash)',
  Torch_Weapon_Item: 'Azure Torch (lights ceremonial torches: Tower of Knowledge)',
  AquaDoorKey_1_Data: 'Triangular Slate (4 open Obmuer Temple)', AquaDoorKey_2_Data: 'Triangular Slate (4 open Obmuer Temple)',
  AquaDoorKey_3_Data: 'Triangular Slate (4 open Obmuer Temple)', AquaDoorKey_4_Data: 'Triangular Slate (4 open Obmuer Temple)',
  DAquaDoorKey_1_Data: 'Dark Triangular Slate', DAquaDoorKey_2_Data: 'Dark Triangular Slate',
  DAquaDoorKey_3_Data: 'Dark Triangular Slate', DAquaDoorKey_4_Data: 'Dark Triangular Slate',
  UltraMoveUnlockRelic: 'Storm Gem (special attack)',
  EnergyCell: 'Energy Cell (gun energy)', EnergyCell_Half: 'Small Energy Cell (gun energy)',
};
async function addKeyItems(route) {
  const fs = await import('node:fs'); const path = await import('node:path');
  const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const censusPath = path.join(root, 'data', 'probe', 'locations_census.tsv');
  if (!fs.existsSync(censusPath)) { log('no census (data/probe/locations_census.tsv): key items not added'); return; }
  const lines = fs.readFileSync(censusPath, 'utf8').split(/\r?\n/).filter(Boolean);
  const head = lines.shift().split('\t');
  const existing = new Map();
  for (const a of route.areas) for (const st of a.stops) for (const k of st.actors || []) existing.set(k.toLowerCase(), st);
  let added = 0, flagged = 0;
  for (const l of lines) {
    const r = Object.fromEntries(l.split('\t').map((v, i) => [head[i], v]));
    const ids = (r.items || '').split(';').map(t => t.replace(/x\d+$/, '')).filter(Boolean);
    const keyId = ids.find(id => KEY_ITEMS[id]); if (!keyId) continue;
    const x = +r.x, y = +r.y, z = +r.z; if (!Number.isFinite(x) || (x === 0 && y === 0 && z === 0)) continue;
    const actorKey = r.level + '/' + r.actor;
    const already = existing.get(actorKey.toLowerCase());
    const grants = keyId === 'FlyingSword' ? ['FlyingSword', 'FlyingSwordChargeRelic'] : [keyId];
    if (already) { already.priority = true; already.keyItem = KEY_ITEMS[keyId]; already.grants = grants; flagged++; continue; }
    // area = the one whose stops are nearest (3D)
    let best = null, bd = Infinity;
    for (const a of route.areas) for (const st of a.stops) { const d = Math.hypot(st.x - x, st.y - y, (st.z - z) * 2); if (d < bd) { bd = d; best = a; } }
    if (!best) continue;
    const isSZ = /_SZ_/.test(r.level);
    const n = Math.max(0, ...best.stops.map(q => q.n)) + 1;
    best.stops.push({ n, ids: ['game:' + actorKey], x: Math.round(x), y: Math.round(y), z: Math.round(z),
      label: 'KEY: ' + KEY_ITEMS[keyId], meal: '', act: 'Progression item — unlocks other stops',
      how: (isSZ && !SZ_AREAS.has(best.key) ? 'In the Underworld (Shadow Zone) version of this area. ' : '') + `Nearest route stop is ${Math.round(bd / 100)} m away.`,
      later: isSZ && !SZ_AREAS.has(best.key), priority: !(isSZ && !SZ_AREAS.has(best.key)), keyItem: KEY_ITEMS[keyId], grants, actors: [actorKey] });
    added++;
  }
  log(`key items: ${added} added as priority stops, ${flagged} existing stops flagged priority`);
}

// ---------- movement reachability (tools/reach.mjs) ----------
// Isle of Neasied only for now (start = knight camp). Adds st.reachDashes (min dashes by floor geometry) or
// st.reachNote when no walk/jump/dash path exists (lift, ladder, door, climb...).
const REACH_AREAS = { gr: [4719, 2645, 373] };
// Other areas: reach is measured from every save point / wing altar of the area (you can warp to them once
// visited), so it answers "how many dashes from the nearest save point", not "from the beach".
const REACH_FROM_SAVES = true;
async function applyReach(route) {
  const fs = await import('node:fs'); const path = await import('node:path'); const { pathToFileURL } = await import('node:url');
  const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  const cache = path.join(here, '..', 'data', 'atlas');
  if (!fs.existsSync(path.join(cache, 'navigation.bin'))) return;
  const { computeReach, KITS } = await import(pathToFileURL(path.join(here, 'reach.mjs')).href);
  const mod = await import(pathToFileURL(path.join(cache, 'navigation-raster.js')).href);
  const raw = fs.readFileSync(path.join(cache, 'navigation.bin'));
  const nav = mod.parseNavigation(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  const links = [];
  for (const f of ['connectors.json', 'connectors.learned.json', 'connectors.census.json', 'connectors.pak.json']) {
    const fp = path.join(here, '..', 'logic', f);
    if (fs.existsSync(fp)) for (const L of JSON.parse(fs.readFileSync(fp, 'utf8')).links || []) if (L.a && L.b) links.push(L);
  }
  const doors = []; // secret walls: blocking, opened from their facing side (see reach.mjs)
  const gp = path.join(here, '..', 'data', 'probe', 'gates_census.tsv');
  const mp = path.join(here, '..', 'data', 'probe', 'mechanisms.json'); // offline read of every level: all SecretWall_C-family doors
  if (fs.existsSync(mp)) { for (const recs of Object.values(JSON.parse(fs.readFileSync(mp, 'utf8')).levels || {})) for (const r of recs)
      if (r.cat === 'door' && (r.chain || []).includes('SecretWall_C') && !(r.props || {}).ActivatableMode) { const y = (r.yaw || 0) * Math.PI / 180; doors.push({ x: r.x, y: r.y, z: r.z, nx: Math.cos(y), ny: Math.sin(y), twoWay: !(r.props || {}).OneSided, locked: (r.keys || []).length > 0 }); } }
  // lever-operated gates (Door_Base doors a lever opens): they block until opened; the lever-door connector
  // (logic/connectors.census.json) is the way through, from the lever's side. 'locked' = block crossing, no door link here.
  if (process.env.REACH_WALLS && fs.existsSync(mp)) for (const recs of Object.values(JSON.parse(fs.readFileSync(mp, 'utf8')).levels || {})) {
    const byA = new Map(recs.map(r => [r.actor, r]));
    for (const L of recs) if (L.cat === 'lever') for (const tn of (L.refs || {}).ActivatableTargets || []) {
      const d = byA.get(tn); if (!d || d.cat !== 'door' || (d.chain || []).includes('SecretWall_C')) continue;
      const y = (d.yaw || 0) * Math.PI / 180; doors.push({ x: d.x, y: d.y, z: d.z, nx: Math.cos(y), ny: Math.sin(y), locked: true, leverGate: true });
    }
  }
  if (!fs.existsSync(mp) && fs.existsSync(gp)) for (const l of fs.readFileSync(gp, 'utf8').split(/\r?\n/).slice(1)) { const c = l.split('\t'); if (c[0] === 'door' && c[8] !== 'true') doors.push({ x: +c[3], y: +c[4], z: +c[5], nx: +c[6], ny: +c[7], twoWay: c[9] === 'false' }); } // every SecretWall_C subclass (incl. SZ_BoringDoor); OneSided=false opens from both sides
  const saves = {};
  try {
    const A = JSON.parse(fs.readFileSync(path.join(cache, 'atlas.json'), 'utf8'));
    // Only saves the player has used (data/visited_saves.json, from tools/visited-saves.mjs reading the World save):
    // an unvisited save in an area made checks look reachable from a spot the player can't get to yet.
    // An area with no visited save keeps every save as a start (best guess until the player gets there).
    let V = null; try { V = JSON.parse(fs.readFileSync(path.join(here, '..', 'data', 'visited_saves.json'), 'utf8')); } catch {}
    const seen = V ? new Set([...(V.saves || []), ...(V.altars || [])].filter(x => x.region && x.label).map(x => x.region + '|' + x.label)) : null;
    const all = {};
    for (const m of A.markers || []) if ((m.category === 'monument' || m.category === 'altar') && m.pos) (all[m.region] ||= []).push(m);
    for (const [k, ms] of Object.entries(all)) {
      const vis = seen ? ms.filter(m => seen.has(k + '|' + m.label)) : ms;
      saves[k] = (vis.length ? vis : ms).map(m => m.pos);
      if (seen) log(`reach starts ${k}: ` + (vis.length ? vis.map(m => m.label).join(', ') : 'none visited, using all ' + ms.length));
    }
  } catch {}
  // Reach cache: the movement model only depends on the floor mesh, doors, connectors, start points and stop
  // positions, not on route_rules / progression. A rules-only rebuild reuses the saved per-area result.
  // Set REACH_NOCACHE=1 to force a full recompute.
  const crypto = await import('node:crypto');
  const reachDir = path.join(here, '..', 'data', 'cache', 'reach'); fs.mkdirSync(reachDir, { recursive: true });
  // level geometry (data/geo, tools/extract-geometry.py): walls cut jump/dash links that pass through them
  const { loadWalls } = await import(pathToFileURL(path.join(here, 'geo.mjs')).href);
  const geoDir = path.join(here, '..', 'data', 'geo');
  const geoSig = fs.existsSync(geoDir) ? fs.readdirSync(geoDir).filter(f => /\.(json|bin)$/.test(f)).sort().map(f => f + ':' + fs.statSync(path.join(geoDir, f)).size).join('|') : 'none';
  const baseHash = crypto.createHash('sha1').update(raw).update(fs.readFileSync(path.join(here, 'reach.mjs'))).update(fs.readFileSync(path.join(here, 'geo.mjs')))
    .update(JSON.stringify({ links, doors, KITS, geoSig, walls: !!process.env.REACH_WALLS })).digest('hex');
  const areasToDo = { ...(REACH_FROM_SAVES ? Object.fromEntries(Object.entries(saves).filter(([k]) => k !== 'umbada')) : {}), ...REACH_AREAS };
  for (const [key, start] of Object.entries(areasToDo)) {
    const area = route.areas.find(a => a.key === key); if (!area || !area.stops.length) continue;
    const xs = area.stops.map(s => s.x), ys = area.stops.map(s => s.y), zs = area.stops.map(s => s.z);
    const sp0 = Array.isArray(start[0]) ? start : [start];
    const box = [Math.min(...xs, ...sp0.map(p => p[0])) - 8000, Math.min(...ys, ...sp0.map(p => p[1])) - 8000, Math.min(...zs, ...sp0.map(p => p[2])) - 6000,
                 Math.max(...xs, ...sp0.map(p => p[0])) + 8000, Math.max(...ys, ...sp0.map(p => p[1])) + 8000, Math.max(...zs, ...sp0.map(p => p[2])) + 6000];
    const kitNames = Object.keys(KITS);
    const posKey = st => [st.x, st.y, st.z].join(',');
    const ckey = crypto.createHash('sha1').update(baseHash).update(JSON.stringify({ start, box, pts: area.stops.filter(s => s.gate !== 'underworld').map(posKey) })).digest('hex').slice(0, 20);
    const cfile = path.join(reachDir, key + '-' + ckey + '.json');
    if (!process.env.REACH_NOCACHE && fs.existsSync(cfile)) {
      const C = JSON.parse(fs.readFileSync(cfile, 'utf8'));
      for (const st of area.stops) { const v = C.stops[posKey(st)]; if (!v || st.gate === 'underworld') continue;
        if (v.reachNote !== undefined) st.reachNote = v.reachNote; if (v.reachDashes !== undefined) st.reachDashes = v.reachDashes; if (v.reachKits) st.reachKits = v.reachKits; }
      log(C.line + ' [cached]'); continue;
    }
    // experimental (2026-11-30): too strict so far (cut places the player has reached), so opt-in with REACH_WALLS=1
    const walls = process.env.REACH_WALLS ? loadWalls(path.join(here, '..'), box) : null;
    const all = computeReach(nav, start, { box, links, doors, walls, variants: [{}, ...kitNames.map(k => KITS[k])] });
    const r = all[0];
    const kitR = Object.fromEntries(kitNames.map((k, i) => [k, all[i + 1]]));
    const t = {};
    for (const st of area.stops) {
      if (st.gate === 'underworld') continue;
      const q = r.dashesTo([st.x, st.y, st.z]);
      if (q.dashes === null) { st.reachNote = q.why; t['no path'] = (t['no path'] || 0) + 1; }
      else { st.reachDashes = q.dashes; t[q.dashes + ' dash'] = (t[q.dashes + ' dash'] || 0) + 1; }
      for (const [k, kr] of Object.entries(kitR)) {
        const d = kr.dashesTo([st.x, st.y, st.z]).dashes;
        if (d !== null && (q.dashes === null || d < q.dashes)) { (st.reachKits ||= {})[k] = d; t[k + ' helps'] = (t[k + ' helps'] || 0) + 1; }
      }
    }
    const line = `reach ${area.name} (${r.linked} connectors used${walls ? `, ${walls.tris} wall triangles, ${r.wallCuts} jumps cut by walls` : ''}): ` + Object.entries(t).map(([k, v]) => `${k} ×${v}`).join(', ');
    log(line);
    const CS = {}; for (const st of area.stops) if (st.gate !== 'underworld') CS[posKey(st)] = { reachDashes: st.reachDashes, reachNote: st.reachNote, reachKits: st.reachKits };
    for (const f of fs.readdirSync(reachDir)) if (f.startsWith(key + '-')) { try { fs.unlinkSync(path.join(reachDir, f)); } catch (e) {} }
    fs.writeFileSync(cfile, JSON.stringify({ line, stops: CS }));
  }
}

// ---------- requirements from logic/route_rules.json ----------
async function applyRules(route) {
  const fs = await import('node:fs'); const path = await import('node:path');
  const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const rp = path.join(root, 'logic', 'route_rules.json');
  if (!fs.existsSync(rp)) { log('no logic/route_rules.json: requirements not applied'); return; }
  const R = JSON.parse(fs.readFileSync(rp, 'utf8'));
  route.names = R.names || {};
  for (const e of R.extra_stops || []) { // items the atlas route doesn't list (e.g. some weapons)
    const a = route.areas.find(x => x.key === e.area); if (!a) continue;
    if (a.stops.some(st => (st.actors || []).some(k => k.toLowerCase() === e.actor.toLowerCase()))) continue;
    a.stops.push({ n: Math.max(0, ...a.stops.map(q => q.n)) + 1, ids: e.ids || ['game:' + e.actor], x: e.x, y: e.y, z: e.z, label: e.label, meal: '', act: '',
      how: e.why || '', later: false, actors: [e.actor], ...(e.grants ? { grants: e.grants } : {}), ...(e.priority ? { priority: true } : {}), ...(e.keyItem ? { keyItem: e.keyItem } : {}), ...(e.later ? { later: true, purchase: true } : {}) });
  }
  const counts = {};
  for (const a of route.areas) for (const st of a.stops) {
    const acts = (st.actors || []).map(x => x.toLowerCase());
    let req = null, why = '';
    // actor rules first (they name the exact object); area+stop-number rules only as a fallback
    const ordered = [...(R.rules || []).filter(r => r.actor), ...(R.rules || []).filter(r => !r.actor)];
    for (const r of ordered) {
      const hit = (r.actor && acts.includes(r.actor.toLowerCase())) || (!r.actor && r.area === a.key && (r.stops || []).includes(st.n));
      if (hit) { req = r.requires || ''; why = r.why || ''; if (r.later === false && !st.purchase) { st.later = false; delete st.needDashes; } break; } // later:false = player collected it; off the later list
    }
    const explicit = req !== null; // a hand-written rule (usually player-tested) is authoritative: no floor-model bump
    if (req === null && st.mastery) { req = ''; why = 'reached with its weapon'; }
    if (req === null) { req = (R.area_defaults || {})[a.key] ?? (R.area_defaults || {})['*'] ?? ''; why = 'area default'; }
    const need = explicit ? 0 : Math.max(st.needDashes || 0, st.reachDashes || 0);
    if (need) {
      const m = /Dash>=(\d)/.exec(req);
      if (!m || +m[1] < need) req = [req.replace(/\s*&?\s*Dash>=\d\s*/, ' ').replace(/^\s*&\s*|\s*&\s*$/g, '').trim(), 'Dash>=' + need].filter(Boolean).join(' & ');
    }
    const baseReq = req;
    if (st.reachNote && !REACH_AREAS[a.key]) {
      // outside the hand-checked areas the floor model misses doors, lifts, teleporters: don't demote the stop,
      // just say so (better to over-consider a check)
      st.how = 'Path not confirmed by the floor model (' + st.reachNote + '). ' + st.how;
      delete st.reachNote; st.reachKits = undefined; // no base path to compare kits against
    }
    // movement-kit alternatives (e.g. Cestus uppercut): "base | base-without-dash & Kit & Dash>=k"
    const minDash = +((/Dash>=(\d)/.exec(req) || [])[1] || 0);
    const baseDash = st.reachNote ? Infinity : Math.max(st.needDashes || 0, st.reachDashes || 0, minDash);
    const alts = [];
    if (req === '') st.reachKits = undefined;
    const cand = [];
    for (const [kit, kd] of Object.entries(explicit ? {} : (st.reachKits || {}))) {
      const defD = +((/Dash>=(\d)/.exec(((R.area_defaults || {})[a.key] ?? (R.area_defaults || {})['*']) || '') || [])[1] || 0);
      const d = Math.max(kd, st.needDashes || 0, defD);
      if (d < baseDash) cand.push({ kit, parts: kit.split('&').map(x => x.trim()), d });
    }
    // drop a combo if a kit using a subset of its items already gets there with as few dashes
    const keep = cand.filter(c => !cand.some(o => o !== c && o.parts.length < c.parts.length && o.parts.every(p => c.parts.includes(p)) && o.d <= c.d));
    st.reachKits = keep.length ? Object.fromEntries(keep.map(c => [c.kit, c.d])) : undefined;
    for (const c of keep) alts.push([req.replace(/\s*&?\s*Dash>=\d\s*/, ' ').replace(/^\s*&\s*|\s*&\s*$/g, '').trim(), c.kit, c.d ? 'Dash>=' + c.d : ''].filter(Boolean).join(' & '));
    if (st.reachNote && !alts.length && !st.later) { st.later = true; st.how = 'Floor data shows no walk/jump/dash path here (likely a lift, ladder, door or climb) — find the way and mark it. ' + st.how; }
    if (st.reachNote && alts.length) req = alts.join(' | ');
    else if (alts.length) req = [req || '', ...alts].filter(x => x !== undefined).join(' | ');
    if (alts.length) { why = (why ? why + '; ' : '') + 'shorter with ' + Object.keys(st.reachKits || {}).join(' or '); if (st.reachNote) st.how = 'Only found a path with ' + Object.keys(st.reachKits || {}).join(' or ') + ' (optional movement items). ' + st.how; }
    // logicRequires: strict logic for the randomizer — optional items (Cestus, Pandora tech) never count.
    // requires: what the overlay routes by — optional movement items widen the sphere but never gate alone.
    // Cestus counts as a real logic item (player decision 2026-11-27: its uppercut is a base weapon mechanic,
    // roughly worth an air dash), so logic keeps the Cestus alternatives. Glitch-tier kits are never added.
    if (st.masteryReq) { req = andExpr(req, st.masteryReq, {}); why = (why ? why + '; ' : '') + 'weapon mastery'; }
    st.logicRequires = (st.reachNote && !alts.length) ? null : req;
    st.requires = req; st.requiresWhy = why;
    counts[req || '(nothing)'] = (counts[req || '(nothing)'] || 0) + 1;
  }
  log('requirements: ' + Object.entries(counts).map(([k, v]) => `${k} ×${v}`).join(', '));
}


// ---------- game-wide progression (logic/progression.json) ----------
// Requirement expressions are DNF: "a & b | c & Dash>=2". "@Macro" expands. Soft tokens = recommended order only.
function dnf(expr, macros = {}, depth = 0) {
  if (!expr || !String(expr).trim()) return [[]];
  const out = [];
  for (const alt of String(expr).split('|')) {
    let acc = [[]];
    for (const raw of alt.split('&')) {
      const t = raw.trim(); if (!t) continue;
      const sub = t.startsWith('@') && depth < 5 ? dnf(macros[t.slice(1)] || '', macros, depth + 1) : [[t]];
      const next = []; for (const a of acc) for (const b of sub) next.push([...a, ...b]); acc = next;
    }
    out.push(...acc);
  }
  return out;
}
function normConj(c) {
  let dash = 0; const set = new Set();
  for (const t of c) { const m = /^Dash>=(\d+)$/i.exec(t); if (m) dash = Math.max(dash, +m[1]); else set.add(t); }
  return [...[...set].sort(), ...(dash ? ['Dash>=' + dash] : [])];
}
function fromDnf(alts) {
  const seen = new Set(), out = [];
  for (const c of alts.map(normConj)) { const k = c.join(' & '); if (!seen.has(k)) { seen.add(k); out.push(c); } }
  // drop alternatives that are supersets of another (a | a & b == a)
  const keep = out.filter(c => !out.some(o => o !== c && o.length < c.length && o.every(t => c.includes(t) || (/^Dash>=/.test(t) && c.some(u => /^Dash>=/.test(u) && +u.slice(6) >= +t.slice(6))))));
  if (keep.some(c => c.length === 0)) return '';
  return keep.map(c => c.join(' & ')).join(' | ');
}
function andExpr(a, b, macros) {
  const A = dnf(a, macros), B = dnf(b, macros), out = [];
  for (const x of A) for (const y of B) out.push([...x, ...y]);
  return fromDnf(out);
}
async function applyProgression(route, phase = 'all') {
  const fs = await import('node:fs'); const path = await import('node:path');
  const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const pp = path.join(root, 'logic', 'progression.json');
  if (!fs.existsSync(pp)) { log('no logic/progression.json'); return; }
  const P = JSON.parse(fs.readFileSync(pp, 'utf8'));
  const M = P.macros || {};
  route.names = { ...(route.names || {}), ...(P.names || {}) };
  route.soft = P.soft || [];
  // census: actor -> {x,y,z,items[]}
  const census = new Map();
  const cp = path.join(root, 'data', 'probe', 'locations_census.tsv');
  if (fs.existsSync(cp)) for (const l of fs.readFileSync(cp, 'utf8').split(/\r?\n/).slice(1)) {
    const c = l.split('\t'); if (c.length < 7) continue;
    census.set((c[0] + '/' + c[2]).toLowerCase(), { level: c[0], actor: c[2], x: +c[3], y: +c[4], z: +c[5], cls: c[1], items: (c[6] || '').split(';').filter(Boolean).map(i => i.replace(/x\d+$/, '')) });
  }
  // atlas boss markers
  const bosses = new Map();
  const ap = path.join(root, 'data', 'atlas', 'atlas.json');
  if (fs.existsSync(ap)) for (const m of JSON.parse(fs.readFileSync(ap, 'utf8')).markers || []) if (m.category === 'boss') bosses.set(m.actor, m);
  const nearestLevel = (a, at) => { let bl = null, bd = Infinity;
    for (const st of a.stops) for (const x of st.actors || []) { if (x.startsWith('event:')) continue; const d = Math.hypot(st.x - at[0], st.y - at[1], (st.z - at[2]) * 2); if (d < bd) { bd = d; bl = x.split('/')[0]; } }
    return bl; };
  // boss spawners (level/actor) from the spawner census: a boss stop also carries its spawner, so the mod's kill
  // report ticks it automatically
  const spawnerLevel = new Map();
  const scp0 = path.join(root, 'data', 'probe', 'spawner_census.tsv');
  if (fs.existsSync(scp0)) for (const l of fs.readFileSync(scp0, 'utf8').split(/\r?\n/).slice(1)) { const c = l.split('\t'); if (c.length > 2 && !spawnerLevel.has(c[1])) spawnerLevel.set(c[1], c[0]); }
  // 1. event stops (bosses, NPC hand-outs, puzzles). Created in the 'stops' phase, BEFORE reach/rules, so a boss gets
  //    the same location requirement (area default, floor-model dashes) as any other stop in its area — an item
  //    requirement alone would let a randomizer put the boss in logic before its area is reachable.
  let ev = 0;
  if (phase !== 'rules') for (const e of P.events || []) {
    const a = route.areas.find(x => x.key === e.area); if (!a) continue;
    const bm = e.boss ? bosses.get(e.boss) : null;
    const at = e.at || (bm && bm.pos); if (!at) continue;
    const actor = 'event:' + e.id;
    if (a.stops.some(st => (st.actors || []).includes(actor))) continue;
    a.stops.push({ n: Math.max(0, ...a.stops.map(q => q.n)) + 1, ids: ['game:' + actor], x: Math.round(at[0]), y: Math.round(at[1]), z: Math.round(at[2]),
      label: (bm ? 'BOSS: ' + bm.label : e.label || e.id), meal: '', act: '', how: (e.why || '') + (e.confidence ? ` [${e.confidence}]` : ''),
      later: false, actors: [actor, ...(e.boss && spawnerLevel.has(e.boss) ? [spawnerLevel.get(e.boss) + '/' + e.boss] : [])], event: true, eventRequires: e.requires || '', eventLevel: e.level || nearestLevel(a, at), grants: e.grants || [], ...(e.nsd ? { nsdTick: e.nsd } : {}), ...(e.priority ? { priority: true, keyItem: e.label || (bm && bm.label) } : {}) });
    ev++;
  }
  // 1b. actor rules that grant something but whose pickup isn't on the atlas route: add the stop
  if (phase !== 'rules') for (const r of P.actor_rules || []) {
    if (!r.actor || !(r.grants || []).length) continue;
    if (route.areas.some(a => a.stops.some(st => (st.actors || []).some(x => x.toLowerCase() === r.actor.toLowerCase())))) continue;
    const c = census.get(r.actor.toLowerCase()); if (!c) { log('progression: no census row for ' + r.actor); continue; }
    const byLevel = new Map();
    for (const a of route.areas) for (const st of a.stops) if ((st.actors || []).some(x => x.split('/')[0] === c.level)) byLevel.set(a, (byLevel.get(a) || 0) + 1);
    let best = [...byLevel.entries()].sort((p, q) => q[1] - p[1])[0]?.[0] || null, bd = best ? -1 : Infinity;
    if (!best) for (const a of route.areas) for (const st of a.stops) {
      const same = (st.actors || []).some(x => x.split('/')[0] === c.level);
      const d = Math.hypot(st.x - c.x, st.y - c.y, (st.z - c.z) * 2) * (same ? 1 : 4);
      if (d < bd) { bd = d; best = a; }
    }
    if (!best) continue;
    const nm = (P.names || {})[r.grants[0]] || r.grants[0];
    if (Math.hypot(c.x, c.y) < 600 && Math.abs(c.z) < 200) { // attached to a parent: position is relative, use the level's stops
      const ls = best.stops.filter(st => (st.actors || []).some(x => x.split('/')[0] === c.level));
      if (ls.length) { c.x = ls.reduce((t, q) => t + q.x, 0) / ls.length; c.y = ls.reduce((t, q) => t + q.y, 0) / ls.length; c.z = ls.reduce((t, q) => t + q.z, 0) / ls.length; }
      r.why = (r.why || '') + ' [position approximate]';
    }
    best.stops.push({ n: Math.max(0, ...best.stops.map(q => q.n)) + 1, ids: ['game:' + r.actor], x: Math.round(c.x), y: Math.round(c.y), z: Math.round(c.z),
      label: 'KEY: ' + (r.keyItem || nm), meal: '', act: '', how: r.why || '', later: false, actors: [r.actor], priority: true, keyItem: r.keyItem || nm,
      requires: (route.areas.find(a => a === best) && 'Dash>=1') });
    ev++;
  }
  if (phase === 'stops') { log(`progression: ${ev} event/key stops created`); return; }
  // 2. tokens referenced anywhere -> stops that hold those items grant them (census items)
  const referenced = new Set();
  const addRefs = x => { for (const c of dnf(x, M)) for (const t of c) if (!/^\w+>=\d+$/.test(t)) referenced.add(t); };
  for (const v of Object.values(P.level_entry || {})) addRefs(v.requires);
  for (const r of P.actor_rules || []) addRefs(r.requires);
  for (const e of P.events || []) addRefs(e.requires);
  for (const a of route.areas) for (const st of a.stops) { addRefs(st.requires); if (st.shopRequires) addRefs(st.shopRequires); }
  let autoGrants = 0;
  for (const a of route.areas) for (const st of a.stops) for (const act of st.actors || []) {
    const c = census.get(act.toLowerCase()); if (!c) continue;
    for (const it of c.items) if (referenced.has(it) && !(st.grants || []).includes(it)) { (st.grants ||= []).push(it); autoGrants++; }
  }
  // 3. requirements: level entry & actor rule & event requirement & existing (dash/reach/rules)
  const entries = Object.entries(P.level_entry || {}).sort((x, y) => y[0].length - x[0].length);
  const soft = new Set(P.soft || []);
  const stripSoft = e => e === null ? null : fromDnf(dnf(e, M).map(c => c.filter(t => !soft.has(t))));
  let applied = 0;
  for (const a of route.areas) for (const st of a.stops) {
    let add = '', why = [], playerPath = false; // a player-confirmed rule for this very actor = the player found the way there
    const skipEntry = (P.actor_rules || []).some(r => r.ignore_level_entry && r.actor && (st.actors || []).some(x => x.toLowerCase() === r.actor.toLowerCase()));
    const lvl = skipEntry ? null : [...(st.actors || []).map(x => x.split('/')[0]), st.eventLevel || ''].find(l => l && entries.some(([k]) => l.startsWith(k)));
    if (lvl) { const [k, v] = entries.find(([k]) => lvl.startsWith(k)); add = andExpr(add, v.requires, M); why.push(v.why + (v.confidence && v.confidence !== 'guide' ? ' [' + v.confidence + ']' : '')); }
    const exclusive = (P.actor_rules || []).some(r => r.exclusive && r.actor && (st.actors || []).some(x => x.toLowerCase() === r.actor.toLowerCase()));
    for (const r of P.actor_rules || []) {
      if (exclusive && !r.exclusive) continue; // an exclusive rule is the stop's whole requirement (no class/other rules)
      const hit = (st.actors || []).some(x => (r.actor && x.toLowerCase() === r.actor.toLowerCase()) ||
        (r.actorClass && (census.get(x.toLowerCase())?.cls?.startsWith(r.actorClass) || (x.split('/')[1] || '').startsWith(r.actorClass))));
      if (!hit) continue;
      if (r.requires) { add = andExpr(add, r.requires, M); why.push(r.why); if (r.actor && r.confidence === 'player') playerPath = true; }
      for (const g of r.grants || []) if (!(st.grants || []).includes(g)) (st.grants ||= []).push(g);
      if (r.keyItem) { st.keyItem = r.keyItem; st.priority = true; }
      if (r.split_items) st.splitItems = true;
    }
    if (st.eventRequires) { add = andExpr(add, st.eventRequires, M); why.push(st.how); delete st.eventRequires; }
    if (st.shopRequires) { add = andExpr(add, st.shopRequires, M); why.push('Umbada shop listing (game data)'); delete st.shopRequires; }
    if (!add && !why.length) continue;
    const replaced = (P.actor_rules || []).some(r => (r.replace || r.exclusive) && r.actor && (st.actors || []).some(x => x.toLowerCase() === r.actor.toLowerCase()));
    if (replaced) { st.requires = ''; st.logicRequires = ''; }
    st.requires = andExpr(st.requires || '', add, M);
    if (playerPath && st.logicRequires === null) { st.logicRequires = undefined; delete st.reachNote; st.later = false; st.how = (st.how || '').replace(/Floor data shows no walk\/jump\/dash path here[^.]*\.\s*/, '').trim(); }
    st.logicRequires = st.logicRequires === null ? null : stripSoft(andExpr(st.logicRequires === undefined ? st.requires : st.logicRequires, add, M));
    st.requiresWhy = [st.requiresWhy, ...why].filter(Boolean).join('; ');
    applied++;
  }
  // goal relevance: stops outside the goal's required levels are optional (still listed at their real access point)
  const req = new Set((P.goal || {}).required_levels || []);
  let opt = 0;
  if (req.size) for (const a of route.areas) for (const st of a.stops) {
    const lv = [...(st.actors || []).map(x => x.split('/')[0]), st.eventLevel || ''].filter(l => l && !l.startsWith('event:'));
    if (lv.length && !lv.some(l => req.has(l))) { st.optional = true; opt++; }
  }
  route.goal = (P.goal || {}).id || '';
  log(`progression: ${opt} stops optional for goal ${route.goal}`);
  log(`progression: ${ev} event stops, ${autoGrants} item grants from census, requirements applied to ${applied} stops`);
}


// ---------- path hints: from the previous stop in the new order, plus the nearest save point ----------
async function addPathHints(route) {
  const fs = await import('node:fs'); const path = await import('node:path');
  const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const saves = {};
  try { for (const m of JSON.parse(fs.readFileSync(path.join(root, 'data', 'atlas', 'atlas.json'), 'utf8')).markers || [])
    if ((m.category === 'monument' || m.category === 'altar') && m.pos) (saves[m.region] ||= []).push({ name: m.label + (m.category === 'altar' ? ' (Wing Altar)' : ''), p: m.pos }); } catch {}
  const MOVE_SENT = /[^.]*\b(?:from|of) \d+(?:’s level)?\b[^.]*\.\s*|Start of this area’s route\.\s*|Nearest route stop is \d+ m away\.\s*/g;
  const dirOf = (dx, dy) => ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'][((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8];
  for (const a of route.areas) {
    let prev = null;
    for (const st of a.stops) {
      const parts = [];
      if (prev) {
        const dx = st.x - prev.x, dy = st.y - prev.y, dz = st.z - prev.z, d = Math.round(Math.hypot(dx, dy) / 100);
        parts.push(`From ${prev.n} (${prev.label.split(' · ')[0].replace(/^KEY: |^BOSS: /, '').slice(0, 40)}): ${d} m ${d ? dirOf(dx, dy) : ''}${Math.abs(dz) >= 300 ? (dz > 0 ? ', up ' : ', down ') + Math.round(Math.abs(dz) / 100) + ' m' : ''}.`.replace(' :', ':'));
      } else parts.push('First stop of this area.');
      const sv = (saves[a.key] || []).map(v => ({ ...v, d: Math.hypot(v.p[0] - st.x, v.p[1] - st.y, (v.p[2] - st.z) * 2) })).sort((p, q) => p.d - q.d)[0];
      if (sv) parts.push(`Nearest save: ${sv.name} (${Math.round(sv.d / 100)} m).`);
      if (st.reachDashes !== undefined) parts.push(st.reachDashes ? `Floor model: ${st.reachDashes} dash${st.reachDashes > 1 ? 'es' : ''} from the nearest save.` : 'Floor model: no dash needed from the nearest save.');
      if (st.optional) parts.push(`Optional for ${route.goal || 'the main goal'} (post-game/side area).`);
      st.path = parts.join(' ');
      st.how = (st.how || '').replace(MOVE_SENT, '').trim();
      prev = st;
    }
  }
}

async function addEnemyChecks(route) {
  const fs = await import('node:fs'); const path = await import('node:path');
  const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  // 1c. one-time enemies with unique drops (mimics, star/potion lizards, golden variants, minibosses) as checks,
  //     from the in-game spawner census + logic/enemies.json (drop_is_location). Bosses are already event stops.
  const scp = path.join(root, 'data', 'probe', 'spawner_census.tsv'), ep = path.join(root, 'logic', 'enemies.json');
  if (fs.existsSync(scp) && fs.existsSync(ep)) {
    const E = JSON.parse(fs.readFileSync(ep, 'utf8')).enemies || {};
    // boss-category enemies are normally event stops (progression.json); any that aren't (optional minibosses,
    // e.g. the Forgotten Dungeon's black skeleton witch) become kill checks here
    const pp = path.join(root, 'logic', 'progression.json');
    const eventBosses = new Set(fs.existsSync(pp) ? (JSON.parse(fs.readFileSync(pp, 'utf8')).events || []).map(e => e.boss).filter(Boolean).map(b => b.toLowerCase()) : []);
    // in-game (bestiary) names, e.g. Potion_Lizer_7 -> "Gleaming Star Lizard"
    const bestiaryName = new Map();
    try { const at = JSON.parse(fs.readFileSync(path.join(root, 'data', 'atlas', 'atlas.json'), 'utf8'));
      for (const m of at.markers || []) if (/^beast:/.test(m.id) && m.label) bestiaryName.set(m.id.split(':')[1], m.label); } catch { }
    let added = 0;
    for (const l of fs.readFileSync(scp, 'utf8').split(/\r?\n/).slice(1)) {
      const c = l.split('\t'); if (c.length < 6) continue;
      const [level, actor, x, y, z, data] = c; const e = E[data];
      if (!e || !e.drop_is_location) continue;
      const isBoss = /boss/.test(e.category);
      if (isBoss && eventBosses.has(actor.toLowerCase())) continue;
      if (+x === 0 && +y === 0 && +z === 0) continue;
      const act = level + '/' + actor;
      if (route.areas.some(a => a.stops.some(st => (st.actors || []).some(q => q.toLowerCase() === act.toLowerCase())))) continue;
      const byLevel = new Map();
      for (const a of route.areas) for (const st of a.stops) if ((st.actors || []).some(q => q.split('/')[0] === level)) byLevel.set(a, (byLevel.get(a) || 0) + 1);
      let a = [...byLevel.entries()].sort((p, q) => q[1] - p[1])[0]?.[0];
      if (!a) { // a level with no stops of its own (e.g. 120_GR_goldenroom): the area holding most stops of the same region code (GR)
        const code = level.split('_')[1];
        for (const ar of route.areas) for (const st of ar.stops) if ((st.actors || []).some(q => q.split('/')[0].split('_')[1] === code)) byLevel.set(ar, (byLevel.get(ar) || 0) + 1);
        a = [...byLevel.entries()].sort((p, q) => q[1] - p[1])[0]?.[0];
      }
      if (!a) continue;
      const nice = bestiaryName.get(data) || (e.name || data).replace(/_Data$|_/g, ' ').trim();
      a.stops.push({ n: Math.max(0, ...a.stops.map(q => q.n)) + 1, ids: ['game:' + act], x: Math.round(+x), y: Math.round(+y), z: Math.round(+z),
        label: (isBoss ? 'MINIBOSS: ' + nice + ' (optional, one-time kill)' : 'ENEMY: ' + nice + ' (one-time kill, unique drop)'), meal: '', act: '', how: `${e.category.replace('_', ' ')}; kill it for its drop.`, later: false, actors: [act], });
      added++;
    }
    log(`progression: ${added} one-time enemy checks added from the spawner census`);
  }
}

// ---------- renumber: stop numbers follow the order you'll actually do things ----------
// Sphere = how many rounds of "collect everything you can reach, then gain its items" before a stop opens.
// Order within an area: not-later before later, then sphere; inside a sphere, priority key items first
// (the overlay sends you to them first anyway), then atlas stops in walkthrough order, with extra
// stops slotted in right after the nearest atlas stop of the same sphere.
// Counted collectibles: a token "Egg>=12" is met once that many of the counted things are collected
// (st.counts, e.g. { Egg: 1 } on every Orbewa Egg stop). Dash>=N stays the wind-gem count.
const THROWABLES = new Set(['DefaultDagger', 'Chakram', 'Needle', 'HomingDagger', 'ParalyzeDagger', 'DiseaseDagger', 'ThrowingAxe', 'PoisonDagger', 'VampireDagger', 'KingsDagger', 'ExplodeDagger', 'TechDagger', 'EnergyDagger', 'MagicFireDagger', 'WeakenDagger', 'FreezeDagger', 'WindCutter', 'StrangeStoneBlock', 'ShopStoneBlock', 'Fireball', 'Vineshroom', 'SpikeBall', 'ThrowingDuckDagger']);
const COUNTED = {
  Egg: st => (st.ids || []).filter(id => id.startsWith('collect:egg:')).length,
  RaiderNecklace: st => (st.actors || []).filter(a => /\/RaiderNecklace_Pickup/i.test(a)).length, // Aganmi's 4 crew necklaces
  Throwable: st => (st.grants || []).filter(g => THROWABLES.has(g)).length, // any throwing weapon (thrown-weapon switches need one + the Dagger Belt)
  Book: st => (st.grants || []).filter(g => /^BookKey_00_/.test(g)).length, // any-book slots (Tower treasure gates take N books of any kind)
  MealTicket: st => (st.ids || []).filter(id => id.startsWith('collect:meal:')).length, // each meal pedestal also gives a meal ticket (Chef Gagi takes them)
  RosOrb: st => (st.actors || []).filter(a => /\/Ros_Orb_BP\d*$/.test(a)).length, // Okbujo's Orbs: all 3 open the Record of Sin tree door
};
function tagCounts(route) {
  let n = 0;
  for (const a of route.areas) for (const st of a.stops) {
    const c = {}; for (const [k, f] of Object.entries(COUNTED)) { const v = f(st); if (v) c[k] = v; }
    if (Object.keys(c).length) { st.counts = c; n++; } else delete st.counts;
  }
  log(`counted collectibles tagged on ${n} stops (${Object.keys(COUNTED).join(', ')})`);
}
function satisfies(expr, have, dashes, counts = {}) {
  if (!expr || !expr.trim()) return true;
  return expr.split('|').some(alt => alt.split('&').every(raw => {
    const t = raw.trim(); if (!t) return true;
    const m = /^Dash>=(\d+)$/i.exec(t); if (m) return dashes >= +m[1];
    const c = /^(\w+)>=(\d+)$/.exec(t); if (c) return (counts[c[1]] || 0) >= +c[2];
    return have.has(t);
  }));
}
// ---------- stops taken off the route on purpose (logic/progression.json "remove_stops": actor keys) ----------
function removeStops(route) {
  const P = JSON.parse(__fs.readFileSync(new URL('../logic/progression.json', import.meta.url), 'utf8'));
  const drop = new Set((P.remove_stops || []).map(x => x.toLowerCase()));
  let n = 0;
  for (const a of route.areas) { const before = a.stops.length; a.stops = a.stops.filter(st => !(st.actors || []).some(x => drop.has(x.toLowerCase()))); n += before - a.stops.length; }
  log(`removed ${n} stop(s) listed in remove_stops`);
  // stops listed under the wrong area (logic/progression.json "area_override": {actor: area key})
  const move = Object.fromEntries(Object.entries(P.area_override || {}).map(([k, v]) => [k.toLowerCase(), v]));
  let m = 0;
  for (const a of route.areas) for (const st of [...a.stops]) {
    const to = (st.actors || []).map(x => move[x.toLowerCase()]).find(Boolean);
    const dest = to && route.areas.find(b => b.key === to);
    if (dest && dest !== a) { a.stops.splice(a.stops.indexOf(st), 1); dest.stops.push(st); m++; }
  }
  if (m) log(`moved ${m} stop(s) to the area named in area_override`);
}

function renumber(route) {
  const all = []; for (const a of route.areas) for (const st of a.stops) all.push(st);
  const have = new Set(['AltRoutes']); let dashes = 0, sphere = 0; const counts = {}; // AltRoutes: the route tool follows standard logic
  const sp = new Map();
  for (;;) {
    const open = all.filter(st => !sp.has(st) && satisfies(st.requires, have, dashes, counts));
    if (!open.length) break;
    for (const st of open) { sp.set(st, sphere); for (const g of st.grants || []) { have.add(g); if (g === 'FlyingSwordChargeRelic') dashes++; }
      for (const [k, v] of Object.entries(st.counts || {})) counts[k] = (counts[k] || 0) + v; }
    sphere++;
  }
  let moved = 0;
  for (const a of route.areas) {
    const S = st => sp.has(st) ? sp.get(st) : 9999;
    // groups in order: not-later before later, then sphere. Inside a group: nearest-neighbour chain from
    // wherever the previous stop left you (start: the area's start point / its first walkthrough stop).
    const groups = new Map();
    for (const st of a.stops) { const k = (st.later ? 1 : 0) * 100000 + S(st); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(st); }
    const first = [...a.stops].sort((p, q) => p.n - q.n)[0];
    let cur = REACH_AREAS[a.key] || (first ? [first.x, first.y, first.z] : [0, 0, 0]);
    const D = (st) => Math.hypot(st.x - cur[0], st.y - cur[1], (st.z - cur[2]) * 2);
    const ordered = [];
    for (const k of [...groups.keys()].sort((x, y) => x - y)) {
      const left = groups.get(k);
      while (left.length) {
        let bi = 0; for (let i = 1; i < left.length; i++) if (D(left[i]) < D(left[bi])) bi = i;
        const st = left.splice(bi, 1)[0]; ordered.push(st); cur = [st.x, st.y, st.z];
      }
    }
    a.stops = ordered.map((st, i) => { if (st.n !== i + 1) moved++; st.sphere = S(st); st.n = i + 1; return st; });
  }
  log(`renumbered: ${moved} stops changed number (${sphere} logic spheres)`);
}

// Shop purchases: the save's ShopPurchases map (data/shop_purchases.json, written by tools/shop-purchases.mjs from World1)
// counts buys per listing key; a listing stop "shop:<key>" or capacity stop "shop:<key>#k" is done once count >= k.
function syncShopFromSave(fs, path, route, out) {
  const root = path.dirname(path.resolve(out)), sp = path.join(root, 'state.json'), pp = path.join(root, 'shop_purchases.json');
  if (!fs.existsSync(sp) || !fs.existsSync(pp)) return;
  const bought = JSON.parse(fs.readFileSync(pp, 'utf8')).purchases || {};
  const S = JSON.parse(fs.readFileSync(sp, 'utf8')); S.stops ||= {};
  const t = new Date().toISOString(), got = [];
  for (const a of route.areas) for (const st of a.stops) {
    const m = /^shop:(\w+?)(?:#(\d+))?$/.exec((st.ids || [])[0] || ''); if (!m) continue;
    const k = a.key + ':' + st.n;
    if ((bought[m[1]] || 0) >= +(m[2] || 1) && (S.stops[k] || {}).status !== 'done') { S.stops[k] = { ...(S.stops[k] || {}), status: 'done', note: 'bought (save ShopPurchases)', time: t }; got.push(k); }
  }
  // events ticked from named save data ({"ChefQuestRewardCount": 3} = done once that value is >= 3)
  const nsd = JSON.parse(fs.readFileSync(pp, 'utf8')).nsd || {}; const gotN = [];
  for (const a of route.areas) for (const st of a.stops) { if (!st.nsdTick) continue; const k = a.key + ':' + st.n;
    if (Object.entries(st.nsdTick).every(([name, v]) => (nsd[name] || 0) >= v) && (S.stops[k] || {}).status !== 'done') { S.stops[k] = { ...(S.stops[k] || {}), status: 'done', note: 'done (save ' + Object.keys(st.nsdTick).join(', ') + ')', time: t }; gotN.push(k); } }
  if (got.length || gotN.length) fs.writeFileSync(sp, JSON.stringify(S, null, 2));
  log(`shop: ${got.length} purchase(s) ticked from the save` + (got.length ? ' (' + got.join(', ') + ')' : '') + `; ${gotN.length} NPC reward(s) from named save data` + (gotN.length ? ' (' + gotN.join(', ') + ')' : ''));
}

// Carry state.json over to the new numbers (matched by each stop's stable id), keeping a backup.
async function migrateState(fs, path, oldRoute, route, out) {
  const sp = path.join(path.dirname(path.resolve(out)), 'state.json');
  if (!oldRoute || !fs.existsSync(sp)) return;
  const idOf = st => (st.ids || [])[0] ?? ('n' + st.n);
  const map = {};
  // match by stop id across ALL areas, so a stop that moved to another area keeps its record
  const plain = new Map();
  for (const na of route.areas) for (const st of na.stops) plain.set(idOf(st), na.key + ':' + st.n);
  const byId = new Map(plain);
  for (const na of route.areas) for (const st of na.stops) for (const al of st.aliases || []) byId.set(al, na.key + ':' + st.n); // split stops keep their old record
  // a stop that was already a split-off MASTER/SHOP stop maps by its own id, never through a base stop's alias
  for (const a of oldRoute.areas || []) for (const st of a.stops) { const m = st.mastery ? plain : byId; if (m.has(idOf(st))) map[a.key + ':' + st.n] = m.get(idOf(st)); }
  const S = JSON.parse(fs.readFileSync(sp, 'utf8'));
  const changed = Object.entries(map).filter(([o, n]) => o !== n).length;
  if (!changed) return;
  fs.writeFileSync(sp.replace(/\.json$/, `.before-renumber-${Date.now()}.json`), JSON.stringify(S, null, 2));
  const stops = {}, lost = [];
  for (const [k, v] of Object.entries(S.stops || {})) { if (map[k]) stops[map[k]] = v; else lost.push(k); }
  S.stops = stops;
  S.backTrack = (S.backTrack || []).map(k => map[k]).filter(Boolean);
  fs.writeFileSync(sp, JSON.stringify(S, null, 2));
  log(`state.json: moved ${Object.keys(stops).length} stop records to the new numbers` + (lost.length ? `; no match for ${lost.join(', ')}` : ''));
}


// Weapon mastery: the atlas puts a base weapon's evolution (or break item) and its shop copy (":2", sold by
// Umbada once the base is mastered) on the base weapon's pickup. Split them into their own checks:
//   base pickup (keeps the actor, auto-ticks) | MASTER: raise it to max level | SHOP: buy the copy afterwards.
const MASTERY_EVO = /\/(WoodClubEvolved_Item|WodasoGreatSword_Item|Sipeha_LongHammer_Item|RustedSwordEvolved_Item|PuwemaRapier_Item|JigekiGMS_Item|ForestFlameAxe_Item|FlyingSwordEvolved|BasicSpearEvolved_Item):|JarHammerTreasure_Data|TridentKey_02_Data/;
const MASTERY_BASE = { WoodClubEvolved_Item: 'woodclub', WodasoGreatSword_Item: 'rustedgreatsword', Sipeha_LongHammer_Item: 'rustedlonghammer', RustedSwordEvolved_Item: 'rustysword', PuwemaRapier_Item: 'rustedleafblade', JigekiGMS_Item: 'rustedgreatmorningstar', ForestFlameAxe_Item: 'rustedgreataxe', FlyingSwordEvolved: 'flyingsword', BasicSpearEvolved_Item: 'basicspear', JarHammerTreasure_Data: 'jarhammer', TridentKey_02_Data: 'tridentkeytrident' };
const MASTERY_BREAKS = { JarHammer: 5, TridentKeyTrident: 5 };
const MASTERY_BREAK_ITEM = { JarHammer: 'JarHammerTreasure_Data', TridentKeyTrident: 'TridentKey_02_Data' }; // break into a treasure; everything else evolves at 10
// MASTER stops: QDRouteLink hooks PlayerStatsAndUtils "DoEvo Weapon Swap" (the game's evolve/break step) and reports
// level "evolve", actor = the weapon item that evolved. Give each MASTER stop that actor so the overlay ticks it.
function tagEvolveActors(route) {
  // also: progression.extra_actors {actor: [extra actor keys]} — e.g. 'spawn/<Class>' for items an NPC or enemy spawns at
  // runtime (QDRouteLink reports runtime-spawned pickups a second time as level "spawn", actor = the class).
  try {
    const P = JSON.parse(require_fs().readFileSync(new URL('../logic/progression.json', import.meta.url), 'utf8'));
    const X = Object.fromEntries(Object.entries(P.extra_actors || {}).map(([k, v]) => [k.toLowerCase(), v])); let m = 0;
    for (const a of route.areas) for (const st of a.stops) for (const k of [...(st.actors || [])]) for (const x of X[k.toLowerCase()] || [])
      if (!st.actors.includes(x)) { st.actors.push(x); m++; }
    if (m) log(`extra actors: ${m} added (runtime-spawned rewards)`);
  } catch (e) { log('extra actors: ' + e.message); }
  let n = 0;
  for (const a of route.areas) for (const st of a.stops)
    if (st.mastery && /^MASTER:/.test(st.label || '') && st.masteryReq && !/&|\|/.test(st.masteryReq)) {
      const k = 'evolve/' + st.masteryReq; st.actors = [...new Set([...(st.actors || []), k])]; n++;
    }
  log(`weapon evolutions: ${n} MASTER stops tick from the game's evolve event`);
}
function splitMastery(route, atlas) {
  const byId = new Map(atlas.markers.map(m => [m.id, m]));
  const nm = id => ((byId.get(id) || {}).label || id).replace(/ · .*$/, '');
  const asset = id => (id.match(/([^/:]+):\d+$/) || [])[1] || id;
  const norm = a => a.replace(/_?Shop_?/gi, '_').replace(/_(Item(Data)?|Data)$/i, '').replace(/_/g, '').toLowerCase();
  const isShop2 = id => /^collect:weapons:.*\/(shop|shopver)\/[^:]*:2$/i.test(id);
  const umbada = atlas.markers.find(m => /Merchant_Idle_Shop/.test(m.id));
  const shopArea = route.areas.find(a => a.stops.some(st => st.ids.some(i => /^collect:weapons:.*\/(shop|shopver)\/[^:]*:1$/i.test(i)))) || route.areas[0];
  // Shop purchases are checks, but never hold up the route (Ancient Coins take a while): park them in "later".
  let nP = 0;
  for (const a of route.areas) for (const st of a.stops)
    if (st.ids.some(i => /['’]s shop/i.test((byId.get(i) || {}).label || ''))) { st.later = true; st.purchase = true; nP++; }
  if (nP) log(`shop purchases: ${nP} stops moved to the later list`);
  let nM = 0, nS = 0; const doneEvo = new Set();
  const work = route.areas.flatMap(a => a.stops.map(st => [a, st]));
  for (const [a, st] of work) {
    if (st.mastery) continue;
    const evo = st.ids.filter(i => MASTERY_EVO.test(i)), shop = st.ids.filter(isShop2);
    if (!evo.length && !shop.length) continue;
    const rest = st.ids.filter(i => !evo.includes(i) && !shop.includes(i));
    const newEvo = evo.filter(i => !doneEvo.has(i)); evo.forEach(i => doneEvo.add(i));
    const key = shop.length ? norm(asset(shop[0])) : evo.length ? (MASTERY_BASE[asset(evo[0])] || null) : null;
    const baseId = rest.find(i => /^collect:weapons:/.test(i) && (!key || norm(asset(i)) === key)) || rest.find(i => /^collect:weapons:/.test(i));
    const baseAsset = baseId ? asset(baseId) : null;
    const baseName = baseId ? nm(baseId) : st.label.split(' + ')[0];
    const tag = (baseAsset || baseName).replace(/_Item(Data)?$/, '').replace(/\W+/g, '');
    const lvl = MASTERY_BREAKS[tag] || 10, breaks = !!MASTERY_BREAKS[tag];
    if (rest.length) { st.aliases = [st.ids[0]]; st.ids = rest; st.label = [...new Set(rest.map(nm))].join(' + '); }
    const synth = !evo.length && shop.length && MASTERY_BREAKS[tag]; // break item listed elsewhere (trident head)
    if (newEvo.length || synth) {
      const ms = { n: 0, ids: synth ? ['mastery:' + tag] : newEvo, x: st.x, y: st.y, z: st.z, label: 'MASTER: ' + baseName + ' → ' + (synth ? ({ TridentKey_02_Data: 'Trident head (TridentKey_02)' }[MASTERY_BREAK_ITEM[tag]] || MASTERY_BREAK_ITEM[tag]) : newEvo.map(nm).join(' + ')), meal: '',
        act: 'Raise ' + baseName + ' to weapon level ' + lvl + (breaks ? ' — it BREAKS into this item (keep another weapon)' : ' — it evolves into this weapon'),
        how: '', later: true, actors: [], grants: ['Mastered_' + tag, ...(breaks && MASTERY_BREAK_ITEM[tag] ? [MASTERY_BREAK_ITEM[tag]] : [])], mastery: true, ...(baseAsset ? { masteryReq: baseAsset } : {}) };
      if (!rest.length) { Object.assign(st, ms, { n: st.n, aliases: [st.ids[0]] }); } else { ms.n = Math.max(0, ...a.stops.map(q => q.n)) + 1; a.stops.push(ms); }
      nM++;
    }
    for (const sid of shop) {
      const ss = { n: Math.max(0, ...shopArea.stops.map(q => q.n)) + 1, ids: [sid], x: Math.round(umbada ? umbada.pos[0] : st.x), y: Math.round(umbada ? umbada.pos[1] : st.y), z: Math.round(umbada ? umbada.pos[2] : st.z),
        label: 'SHOP: ' + nm(sid) + ' (Umbada sells it after you ' + ((evo.length || synth) ? 'master ' : 'get ') + baseName + ')', meal: '', act: 'Buy from Umbada', how: '', later: true, purchase: true, actors: [], mastery: true,
        masteryReq: [(evo.length || synth) ? 'Mastered_' + tag : baseAsset, 'StoneDuckShopUnlock'].filter(Boolean).join(' & ') };
      shopArea.stops.push(ss); nS++;
    }
    if (!rest.length && !newEvo.length) a.stops.splice(a.stops.indexOf(st), 1);
  }
  log(`weapon mastery: ${nM} MASTER stops, ${nS} SHOP-after-mastery stops`);
}


// Secret walls the atlas doesn't list (found by the in-game gates census): add each as its own check so the live
// "secret" hook (exact actor) can tick it. Switch-operated walls are skipped (they're part of a puzzle, not a find).
async function addUnlistedSecretWalls(route) {
  const fs = await import('node:fs'); const path = await import('node:path');
  const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const gp = path.join(root, 'data', 'probe', 'gates_census.tsv');
  if (!fs.existsSync(gp)) return;
  const known = new Set(route.areas.flatMap(a => a.stops.flatMap(st => (st.actors || []).map(x => x.toLowerCase()))));
  let added = 0;
  for (const l of fs.readFileSync(gp, 'utf8').split(/\r?\n/).slice(1)) {
    const c = l.split('\t'); if (c[0] !== 'door' || c[8] === 'true' || !/^SecretWall/.test(c[2] || '')) continue;
    const key = c[1] + '/' + c[2]; if (known.has(key.toLowerCase())) continue;
    const x = +c[3], y = +c[4], z = +c[5];
    // area: the one holding most stops from the same level, else the nearest stop's area
    const byLevel = new Map();
    for (const a of route.areas) for (const st of a.stops) if ((st.actors || []).some(k => k.split('/')[0] === c[1])) byLevel.set(a, (byLevel.get(a) || 0) + 1);
    let best = [...byLevel.entries()].sort((p, q) => q[1] - p[1])[0]?.[0];
    if (!best) { let bd = Infinity; for (const a of route.areas) for (const st of a.stops) { const d = Math.hypot(st.x - x, st.y - y, st.z - z); if (d < bd) { bd = d; best = a; } } }
    if (!best) continue;
    best.stops.push({ n: Math.max(0, ...best.stops.map(q => q.n)) + 1, ids: ['game:' + key], x: Math.round(x), y: Math.round(y), z: Math.round(z),
      label: 'Secret Door (not on the atlas map) · ' + c[2], meal: '', act: 'Secret wall: face it from the opening side and interact', how: '', later: false, actors: [key] });
    known.add(key.toLowerCase()); added++;
  }
  log(`unlisted secret walls: ${added} added`);
}


// The atlas assigns stops to map regions by position, which misplaces a few: Underworld (7xx "SZ" level) things
// filed under a surface area (e.g. a chest under the Isle listed with the Tower), or surface things filed under the
// Underworld. Move such stops to the area that holds most of their level's stops.
const SZ_AREA_KEYS = new Set(['sz', 'prison', 'ros', 'frs', 'swamp', 'sg', 'au-droptunnel']);
function fixAreaPlacement(route) {
  const LEVEL_AREA = { '740_SZ_Prison': 'prison' }; // levels that are one named area in the game
  // level stops that proximity put in the wrong neighbouring area: { level: { fromArea: toArea } }
  // 780_SZ_Depths is the Verdant Hollow level; its caves under the Record of Sin are Verdant Hollow (player 2026-11-28, Chest 098)
  // 770_SZ_Swamp is the Rotting Cavern level (swamp lighting); its stops on the Verdant Hollow map are Rotting Cavern
  const LEVEL_AREA_FROM = { '780_SZ_Depths': { ros: 'frs' }, '770_SZ_Swamp': { frs: 'swamp' } };
  const isSZLevel = l => /^7\d\d_/.test(l);
  const levelOf = st => ((st.actors || [])[0] || '').split('/')[0];
  const counts = new Map(); // level -> Map(area -> n)
  for (const a of route.areas) for (const st of a.stops) { const l = levelOf(st); if (!l) continue; if (!counts.has(l)) counts.set(l, new Map()); counts.get(l).set(a, (counts.get(l).get(a) || 0) + 1); }
  let moved = 0;
  for (const a of route.areas) for (const st of [...a.stops]) {
    const l = levelOf(st); if (!l) continue;
    if (LEVEL_AREA[l] && a.key !== LEVEL_AREA[l]) {
      const to = route.areas.find(x => x.key === LEVEL_AREA[l]);
      if (to) { a.stops.splice(a.stops.indexOf(st), 1); st.n = Math.max(0, ...to.stops.map(q => q.n)) + 1; to.stops.push(st); moved++; continue; }
    }
    const fixTo = (LEVEL_AREA_FROM[l] || {})[a.key];
    if (fixTo) { const to = route.areas.find(x => x.key === fixTo); if (to) { a.stops.splice(a.stops.indexOf(st), 1); st.n = Math.max(0, ...to.stops.map(q => q.n)) + 1; to.stops.push(st); moved++; continue; } }
    const wrong = isSZLevel(l) ? !SZ_AREA_KEYS.has(a.key) : a.key === 'sz';
    if (!wrong) continue;
    const best = [...counts.get(l).entries()].filter(([b]) => b !== a && (isSZLevel(l) ? SZ_AREA_KEYS.has(b.key) : b.key !== 'sz')).sort((x, y) => y[1] - x[1])[0]?.[0];
    if (!best) continue;
    a.stops.splice(a.stops.indexOf(st), 1);
    st.n = Math.max(0, ...best.stops.map(q => q.n)) + 1;
    if (SZ_AREA_KEYS.has(best.key) && /^In the Underworld \(Shadow Zone\) version of this area/.test(st.how || '')) {
      // it was parked as "later" only because it sat in a surface area; in its own Underworld area it's a normal stop
      st.how = st.how.replace(/^In the Underworld \(Shadow Zone\) version of this area[^.]*\.\s*/, ''); st.later = false;
      delete st.gate;
    }
    best.stops.push(st); moved++;
    log(`area fix: ${st.label} (${l}) ${a.key} -> ${best.key}`);
  }
  // Underworld levels span several named areas (780_SZ_Depths is mostly Verdant Hollow, a bit of Petrified Garden...).
  // A stop of such a level goes to the area that most of its 5 nearest same-level neighbours belong to, so e.g. a
  // Verdant Hollow chest the atlas filed under Record of Sin shows up in Verdant Hollow.
  const all = route.areas.flatMap(a => a.stops.map(st => [a, st]));
  const moves = [];
  for (const [a, st] of all) {
    const l = levelOf(st); if (!/^7\d\d_/.test(l) || LEVEL_AREA[l] || !SZ_AREA_KEYS.has(a.key)) continue;
    const nb = all.filter(([b, q]) => q !== st && levelOf(q) === l && SZ_AREA_KEYS.has(b.key))
      .map(([b, q]) => [b, Math.hypot(q.x - st.x, q.y - st.y, q.z - st.z)]).sort((x, y) => x[1] - y[1]).slice(0, 5);
    if (nb.length < 3) continue;
    const votes = new Map(); for (const [b] of nb) votes.set(b, (votes.get(b) || 0) + 1);
    const [best, v] = [...votes.entries()].sort((x, y) => y[1] - x[1])[0];
    if (best !== a && v >= 5 && !new RegExp(a.name.split(" ")[0], "i").test(st.label)) moves.push([a, st, best]);
  }
  for (const [a, st, best] of moves) {
    a.stops.splice(a.stops.indexOf(st), 1); st.n = Math.max(0, ...best.stops.map(q => q.n)) + 1; best.stops.push(st); moved++;
    log(`area fix: ${st.label} (${levelOf(st)}) ${a.key} -> ${best.key} (neighbours)`);
  }
  if (moved) log(`area fix: moved ${moved} stops to their level's area`);
}


// Combat tagging (data only for now; no requirements yet). Every stop gets its level's threat tier from the typical
// (median) HP of the normal enemies there; checks that need a KILL (mimics, minibosses, bosses) also record the target.
// Star/potion lizards are left out: they can't hurt you, a patient player can always get them.
const THREAT_NAMES = ['low', 'moderate', 'notable', 'high', 'very high'];
const threatTier = hp => hp < 150 ? 0 : hp < 300 ? 1 : hp < 500 ? 2 : hp < 800 ? 3 : 4;
async function tagCombat(route) {
  const fs = await import('node:fs'); const path = await import('node:path');
  const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const ep = path.join(root, 'logic', 'enemies.json'), scp = path.join(root, 'data', 'probe', 'spawner_census.tsv'), pp = path.join(root, 'logic', 'progression.json');
  if (!fs.existsSync(ep) || !fs.existsSync(scp)) return;
  const E = JSON.parse(fs.readFileSync(ep, 'utf8')).enemies || {};
  const byLevel = new Map();
  for (const e of Object.values(E)) if (!/boss/.test(e.category || '') && !e.ambush_only) for (const l of e.levels || []) { if (!byLevel.has(l)) byLevel.set(l, []); byLevel.get(l).push(e.hp); }
  const median = l => { const h = (byLevel.get(l) || []).slice().sort((a, b) => a - b); return h.length ? h[Math.floor(h.length / 2)] : null; };
  const spawner = new Map(), spawnerAny = new Map();
  for (const l of fs.readFileSync(scp, 'utf8').split(/\r?\n/).slice(1)) { const c = l.split('\t'); if (c.length < 6) continue; spawner.set((c[0] + '/' + c[1]).toLowerCase(), c[5]); spawnerAny.set(c[1].toLowerCase(), c[5]); }
  const tierOverride = new Map(); if (fs.existsSync(pp)) for (const r of JSON.parse(fs.readFileSync(pp, 'utf8')).actor_rules || []) if (r.actor && r.combat_tier != null) tierOverride.set(r.actor.toLowerCase(), r.combat_tier);
  const bossOf = new Map(); if (fs.existsSync(pp)) for (const e of JSON.parse(fs.readFileSync(pp, 'utf8')).events || []) if (e.boss) bossOf.set('event:' + e.id, e.boss);
  let kills = 0;
  for (const a of route.areas) for (const st of a.stops) {
    const lvl = (st.actors || []).map(x => x.split('/')[0]).find(l => byLevel.has(l)) || st.eventLevel;
    const med = lvl ? median(lvl) : null;
    if (med != null) st.threat = { level: lvl, typicalHp: med, tier: threatTier(med) };
    let data = null;
    for (const x of st.actors || []) { data = spawner.get(x.toLowerCase()) || (bossOf.has(x) ? spawnerAny.get(bossOf.get(x).toLowerCase()) : null); if (data) break; }
    const e = data && E[data];
    if (!e) continue;
    if (/^Potion_Lizer|Lizer/i.test(data)) {
      // star lizards can't hurt you, but you still have to chase them down (and their HP grows with the area) among
      // whatever lives there; e.g. the Forgotten Dungeon one sets off every Fanatical Star Lizard in the room.
      // Weight them by the area's threat and their own HP; not a "must kill a fighter" check.
      const name = (e.name || data).replace(/_Data$/, '').replace(/_/g, ' ');
      const tier = Math.max(med != null ? threatTier(med) : 0, threatTier(e.hp / 1.5));
      const ov = tierOverride.get(((st.actors || [])[0] || '').toLowerCase());
      const tierF = ov != null ? Math.max(tier, ov) : tier;
      st.combat = { kill: false, chase: true, target: name, hp: e.hp, tier: tierF };
      if (ov != null) st.how = 'Hard: damaging it sets the nearby enemies on you. ' + (st.how || '');
      if (tierF >= 3) st.how = `Chase it down (${e.hp} HP, harmless itself) while dealing with the area's enemies; area threat: ${THREAT_NAMES[threatTier(med || 0)]}. ` + (st.how || '');
      continue;
    }
    if (!(e.drop_is_location || /boss/.test(e.category || '') || st.event)) continue;
    const name = (e.name || data).replace(/_Data$/, '').replace(/_/g, ' ');
    const ovK = tierOverride.get(((st.actors || [])[0] || '').toLowerCase());
    st.combat = { kill: true, target: name, hp: e.hp, tier: ovK != null ? Math.max(threatTier(e.hp / 1.5), ovK) : threatTier(e.hp / 1.5) };
    if (ovK != null) st.combat.playerRated = true;
    st.how = `Must be killed: ${name} (${e.hp} HP${st.combat.playerRated ? ', rated ' + THREAT_NAMES[st.combat.tier] + ' by the player' : ''}). Area threat: ${med != null ? THREAT_NAMES[threatTier(med)] + ' (typical enemy ' + med + ' HP)' : 'unknown'}. ` + (st.how || '');
    kills++;
  }
  log(`combat: ${kills} kill-required checks tagged`);
}


// One-of-a-kind pickups the atlas doesn't list (charms, amulets, accessories, keys, books, ...): add each as a check.
// Consumables (cures, potions, herbs, fruit, coins, fragments) stay out. "One of a kind" = the item appears at most
// 4 times in the whole census.
async function addUniquePickups(route) {
  const fs = await import('node:fs'); const path = await import('node:path');
  const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const cp = path.join(root, 'data', 'probe', 'locations_census.tsv'); if (!fs.existsSync(cp)) return;
  const rows = fs.readFileSync(cp, 'utf8').split(/\r?\n/).slice(1).map(l => l.split('\t')).filter(c => c.length >= 7);
  const itemsOf = c => (c[6] || '').split(';').filter(Boolean).map(i => i.replace(/x\d+$/, ''));
  const count = new Map(); for (const c of rows) for (const i of itemsOf(c)) count.set(i, (count.get(i) || 0) + 1);
  const CONSUMABLE = /Cure$|Potion|Herb|Fruit|Panacea|Coin|WeaponXP|CrystalFragment|TeleporterFragment|Bomb|Ink|Antidote|Elixir/i;
  const known = new Set(route.areas.flatMap(a => a.stops.flatMap(st => (st.actors || []).map(x => x.toLowerCase()))));
  // actors that get their own stop later (route_rules extra_stops, progression actor_rules with grants -> "KEY:" stops)
  for (const f of [['logic', 'route_rules.json', 'extra_stops'], ['logic', 'progression.json', 'actor_rules']]) {
    const fp = path.join(root, f[0], f[1]); if (!fs.existsSync(fp)) continue;
    for (const r of JSON.parse(fs.readFileSync(fp, 'utf8'))[f[2]] || []) if (r.actor && (f[2] === 'extra_stops' || (r.grants || []).length)) known.add(r.actor.toLowerCase());
  }
  const pretty = i => (route.names || {})[i] || i.replace(/_?(Item|Data|ItemData)$/, '').replace(/^BookKey_00_/, 'Book: ').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
  let added = 0, merged = 0;
  // chests: a pickup lying inside a chest (within 1.5 m) is that chest's CONTENTS -> attach it to the chest's stop
  const chests = rows.filter(c => /Chest/i.test(c[1]));
  const stopOfActor = new Map(); for (const a of route.areas) for (const st of a.stops) for (const k of st.actors || []) stopOfActor.set(k.toLowerCase(), [a, st]);
  for (const c of rows) {
    const [level, cls, actor, x, y, z] = c;
    if (level === '?' || /^Ruins_Level/.test(level) || /_C_\d+$/.test(actor)) continue;
    const key = level + '/' + actor; if (known.has(key.toLowerCase())) continue;
    const items = itemsOf(c); if (!items.length || items.every(i => CONSUMABLE.test(i))) continue;
    if (!items.some(i => !CONSUMABLE.test(i) && (count.get(i) || 0) <= 4)) continue;
    const label = items.filter(i => !CONSUMABLE.test(i)).map(pretty).join(' + ');
    const chest = chests.filter(h => h[0] === level).map(h => [h, Math.hypot(+h[3] - +x, +h[4] - +y, +h[5] - +z)]).sort((p, q) => p[1] - q[1])[0];
    if (chest && chest[1] < 150) {
      const ck = level + '/' + chest[0][2], hit = stopOfActor.get(ck.toLowerCase());
      if (hit) { const [, st] = hit; st.actors.push(key); if (!st.label.includes(label)) st.label += ' + ' + label; known.add(key.toLowerCase()); merged++; continue; }
      // chest not on the route yet: one stop for the chest, holding the item (its key rule applies via the chest actor)
      let ba = null, bdd = Infinity;
      for (const a of route.areas) for (const st of a.stops) { const same = (st.actors || []).some(k => k.split('/')[0] === level); const d = Math.hypot(st.x - +x, st.y - +y, (st.z - +z) * 2) * (same ? 1 : 4); if (d < bdd) { bdd = d; ba = a; } }
      if (!ba) continue;
      const nst = { n: Math.max(0, ...ba.stops.map(q => q.n)) + 1, ids: ['game:' + ck], x: Math.round(+chest[0][3]), y: Math.round(+chest[0][4]), z: Math.round(+chest[0][5]),
        label: chest[0][1].replace(/_C$/, '').replace(/_/g, ' ') + ' + ' + label + ' · chest (not on the atlas map)', meal: '', act: '', how: '', later: false, actors: [ck, key] };
      ba.stops.push(nst); stopOfActor.set(ck.toLowerCase(), [ba, nst]); known.add(key.toLowerCase()); known.add(ck.toLowerCase()); added++; continue;
    }
    let best = null, bd = Infinity;
    for (const a of route.areas) for (const st of a.stops) {
      const same = (st.actors || []).some(k => k.split('/')[0] === level);
      const d = Math.hypot(st.x - +x, st.y - +y, (st.z - +z) * 2) * (same ? 1 : 4);
      if (d < bd) { bd = d; best = a; }
    }
    if (!best) continue;
    best.stops.push({ n: Math.max(0, ...best.stops.map(q => q.n)) + 1, ids: ['game:' + key], x: Math.round(+x), y: Math.round(+y), z: Math.round(+z),
      label: label + ' · pickup (not on the atlas map)', meal: '', act: '', how: '', later: false, actors: [key] });
    known.add(key.toLowerCase()); added++;
  }
  log(`unique pickups: ${added} added, ${merged} attached to their chest`);
}


// Chest contents: a chest stop is only "checked" once its CONTENTS are taken (opening the chest and leaving the item
// inside must not count). For every stop holding a chest plus pickups lying inside it (within 1.5 m, census), record
// the contents' actors and save GUIDs: the overlay ticks the stop on the content pickup / when the save has them.
// Meal pedestals that stand together (e.g. Petrified Garden meals 91-93) come from the atlas as one stop, but each is its
// own location for the randomizer (player 2026-11-28): split them into one stop per meal.
// Move ids out of the stop the atlas put them in, into a stop of their own (progression.json "relocate").
// Used where the atlas merged two different checks: e.g. Treasure Hunter's Note III (read it) and the Blood Key
// Stone it adds to Umbada's stock (buy it), which the atlas listed as one stop at the note.
// Umbada's shop, one stop per unique listing (data/probe/shop_stock.json, pak). Replaces the atlas's single
// "38 shop items" stop. Skipped: consumables, throwing-weapon refills (their listing needs the throwable already),
// listings that already have their own stop (Blood Key Stone, Cestus, the post-mastery "_shop" weapons).
// Each listing keeps the game's own unlock: duck tier (RequiredProgression), UnlockItem, RequiredNSD.
async function addShopListings(route) {
  const fs = await import('node:fs'); const path = await import('node:path');
  const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const sp = path.join(root, 'data', 'probe', 'shop_stock.json'), tp = path.join(root, 'data', 'probe', 'strings_en.json');
  if (!fs.existsSync(sp)) return;
  const stock = JSON.parse(fs.readFileSync(sp, 'utf8')).Stock || [];
  const T = fs.existsSync(tp) ? JSON.parse(fs.readFileSync(tp, 'utf8')) : {};
  const area = route.areas.find(a => a.key === 'umbada'); if (!area) return;
  const gi = area.stops.findIndex(st => /^\d+ shop items/.test(st.label || ''));
  const at = gi >= 0 ? area.stops[gi] : area.stops[0];
  const SKIP = new Set(['key_sz_door_red', 'wep_cestus']);
  const UNLOCK = { PuwemaRapier_Item: 'Mastered_Rusted_LeafBlade', RuneVisionCharm: 'RuneVisionCharm' };
  const NSD = { ChefInitialGreet: 'ChefMet', ErmaInitialGreetDone: 'Dagoom', LizerTreasuresAcquired: 'LizerTreasureFound', FirstTimeScientistSpeak: 'OssiMet' };
  const out = [];
  for (const [key, v] of stock) {
    const items = (v.ItemsToGrant || []).map(x => x[0]);
    if (SKIP.has(key) || /_shop$/.test(key) || !items.length) continue;
    if (items.some(i => /\/Items\/Consumables\//.test(i))) continue;
    if (v.bInfiniteStock) continue;
    const item = items[0].split('.').pop();
    const unlock = v.UnlockItem && v.UnlockItem !== 'None' ? v.UnlockItem.split('.').pop() : null;
    const req = ['StoneDuckShopUnlock', v.RequiredProgression ? '@ShopL' + v.RequiredProgression : null,
      unlock ? (UNLOCK[unlock] || unlock) : null, v.RequiredNSD && v.RequiredNSD !== 'None' ? (NSD[v.RequiredNSD] || v.RequiredNSD) : null].filter(Boolean).join(' & ');
    const name = T[key + '_name'] || T[key.toLowerCase() + '_name'] || Object.entries(T).find(([k]) => k.toLowerCase() === key.toLowerCase() + '_name')?.[1] || item;
    const tier = v.RequiredProgression ? ` — after ${v.RequiredProgression + 1} duck figurines` : '';
    // Throwing weapons: each of the BaseStock purchases is a one-time +1 carry capacity, unlocked once you own that
    // throwable. One check per purchase (the save's ShopPurchases map counts them per listing).
    const N = Math.max(1, v.BaseStock || 1), cap = /^trw_/.test(key) && N > 1;
    for (let k = 1; k <= N; k++) {
      const id = 'shop:' + key + (N > 1 ? '#' + k : '');
      out.push({ n: 0, ids: [id], x: at.x, y: at.y, z: at.z, label: `SHOP: ${name}${cap ? ` capacity +1 (${k} of ${N})` : N > 1 ? ` (${k} of ${N})` : ''} (${v.Price} coins${tier})`, meal: '', act: 'Buy from Umbada', how: '',
        later: true, purchase: true, actors: [id], grants: cap ? [] : [item], shopRequires: req, shopKey: key, shopIndex: k });
    }
  }
  if (gi >= 0) { const g = area.stops[gi]; area.stops.splice(gi, 1); log(`shop: replaced "${g.label}" with ${out.length} listing stops`); }
  for (const st of out) { st.n = Math.max(0, ...area.stops.map(q => q.n)) + 1; area.stops.push(st); }
}
async function relocateIds(route) {
  const fs = await import('node:fs'); const path = await import('node:path');
  const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const pp = path.join(root, 'logic', 'progression.json'); if (!fs.existsSync(pp)) return;
  const P = JSON.parse(fs.readFileSync(pp, 'utf8')); let n = 0;
  for (const r of P.relocate || []) {
    const ids = new Set(r.ids); let src = null;
    for (const a of route.areas) for (const st of a.stops) {
      if (!(st.ids || []).some(i => ids.has(i))) continue;
      src = src || st; const parts = st.label.split(' + ');
      const keep = st.ids.map((i, k) => !ids.has(i));
      if (parts.length === st.ids.length) st.label = parts.filter((_, k) => keep[k]).join(' + ');
      st.actors = (st.actors || []).filter((_, k) => keep[k] || st.actors.length !== st.ids.length);
      st.ids = st.ids.filter(i => !ids.has(i));
      if (r.stripGrants) st.grants = (st.grants || []).filter(g => !r.stripGrants.includes(g));
      if (r.labelFix && r.labelFix[st.label]) st.label = r.labelFix[st.label];
      for (const [id, v] of Object.entries(r.relabel || {})) if (st.ids.includes(id)) { if (v.label) st.label = v.label; if (v.act) st.act = v.act; }
    }
    for (const a of route.areas) a.stops = a.stops.filter(st => (st.ids || []).length);
    const to = route.areas.find(a => a.key === r.area); if (!to) continue;
    const anchor = r.nearStop ? to.stops.find(st => st.label.startsWith(r.nearStop)) : null;
    const pos = r.at || (anchor ? [anchor.x, anchor.y, anchor.z] : src ? [src.x, src.y, src.z] : null); if (!pos) continue;
    to.stops.push({ n: Math.max(0, ...to.stops.map(q => q.n)) + 1, x: pos[0], y: pos[1], z: pos[2], ids: r.ids, actors: [r.actor],
      label: r.label, meal: '', act: r.act || '', how: r.how || '', later: !!r.later, purchase: !!r.purchase, grants: r.grants || [] });
    n++;
  }
  if (n) log(`relocated ${n} merged check(s) into their own stops`);
}
function splitMeals(route) {
  let n = 0;
  for (const a of route.areas) for (const st of [...a.stops]) {
    const mids = (st.ids || []).filter(i => i.startsWith('collect:meal:'));
    // a meal pedestal is its own location: split it from other meals AND from a chest / pickup sharing the stop
    // (player 2026-11-28: Obmuer "Roasted Poultry + Chest 019" are two distinct checks). Non-meal parts stay together.
    if (!mids.length || mids.length === st.ids.length && mids.length < 2 || (st.actors || []).length !== (st.ids || []).length) continue;
    const parts = st.label.split(' + ');
    if (parts.length !== st.ids.length) continue;
    const at = a.stops.indexOf(st);
    const groups = []; const rest = { ids: [], actors: [], label: [] };
    st.ids.forEach((id, k) => { if (id.startsWith('collect:meal:')) groups.push({ ids: [id], actors: [st.actors[k]], label: [parts[k]] }); else { rest.ids.push(id); rest.actors.push(st.actors[k]); rest.label.push(parts[k]); } });
    if (rest.ids.length) groups.push(rest);
    if (groups.length < 2) continue;
    const pieces = groups.map(g => { const label = g.label.join(' + '); const isMeal = g.ids[0].startsWith('collect:meal:');
      return { ...st, ids: g.ids, actors: g.actors, label, meal: isMeal ? ((label.match(/^(.*?) \(meal/) || [])[1] || st.meal) : '', _split: true }; });
    a.stops.splice(at, 1, ...pieces.map((p, k) => k === 0 ? p : { ...p, n: Math.max(0, ...a.stops.map(q => q.n)) + k }));
    n++;
  }
  log(`meal spots split from shared stops: ${n}`);
}

async function tagChestContents(route) {
  const fs = await import('node:fs'); const path = await import('node:path');
  const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const cp = path.join(root, 'data', 'probe', 'locations_census.tsv'); if (!fs.existsSync(cp)) return;
  const rows = new Map();
  for (const l of fs.readFileSync(cp, 'utf8').split(/\r?\n/).slice(1)) { const c = l.split('\t'); if (c.length > 8) rows.set((c[0] + '/' + c[2]).toLowerCase(), c); }
  const byLevel = new Map(); for (const c of rows.values()) { let a = byLevel.get(c[0]); if (!a) byLevel.set(c[0], a = []); a.push(c); }
  // stops split apart (meal pedestal vs skull/chest sharing a spot) each go to their own actor's position
  let moved = 0;
  for (const a of route.areas) for (const st of a.stops) { if (!st._split) continue; delete st._split;
    const c = rows.get(((st.actors || [])[0] || '').toLowerCase()); if (!c) continue;
    if (Math.hypot(+c[3] - st.x, +c[4] - st.y, +c[5] - st.z) > 50) { st.x = Math.round(+c[3]); st.y = Math.round(+c[4]); st.z = Math.round(+c[5]); moved++; } }
  log(`split stops placed at their own actors: ${moved}`);
  let n = 0, parts = 0;
  const gameContents = new Map(); const gp = path.join(root, 'data', 'probe', 'chest_contents.json');
  if (fs.existsSync(gp)) for (const c of JSON.parse(fs.readFileSync(gp, 'utf8'))) gameContents.set((c.level + '/' + c.actor).toLowerCase(), c.contents || []);
  const owner = new Map(); for (const a of route.areas) for (const st of a.stops) for (const x of st.actors || []) if (!owner.has(x.toLowerCase())) owner.set(x.toLowerCase(), st);
  for (const a of route.areas) for (const st of a.stops) {
    const cs = (st.actors || []).map(k => rows.get(k.toLowerCase())).filter(Boolean);
    const chests = cs.filter(c => /Chest/i.test(c[1])); if (!chests.length) continue;
    // contents = census pickups inside the chest (within 1.5 m, same level), whether or not the stop already lists them:
    // consumable-only chests (e.g. Verdant Hollow Chest 095) are bundles whose vanilla contents are the location.
    // game data first (the chest's ActorsToActivateOnOpen list, data/probe/chest_contents.json); proximity for any chest not in it
    const known = chests.filter(h => gameContents.has((h[0] + '/' + h[2]).toLowerCase()));
    const fromGame = known.flatMap(h => gameContents.get((h[0] + '/' + h[2]).toLowerCase()).map(t => rows.get((h[0] + '/' + t).toLowerCase())).filter(Boolean))
      .filter(c => { const k = (c[0] + '/' + c[2]).toLowerCase(), w = owner.get(k); return !w || w === st || (st.actors || []).some(x => x.toLowerCase() === k); }); // a content listed as its own stop elsewhere stays there
    const inner = c => !/Chest/i.test(c[1]) && chests.some(h => !known.includes(h) && h[0] === c[0] && Math.hypot(+h[3] - +c[3], +h[4] - +c[4], +h[5] - +c[5]) < 150);
    const inside = [...new Map([...fromGame, ...cs.filter(inner), ...(byLevel.get(chests[0][0]) || []).filter(inner)].map(c => [c[0] + "/" + c[2], c])).values()];
    if (!inside.length) continue;
    // randomizer: one location per distinct item in the chest; coins and consumables in it stay one bundle (player 2026-11-29)
    const FILLER = /^(Coin|\w*Potion\w*|Panacea|\w*Cure|RadiantFruit|HealingHerb\w*)$/;
    const key = c => (c[6] || '').replace(/x\d+$/, '');
    const filler = inside.filter(c => FILLER.test(key(c))), solo = inside.filter(c => !FILLER.test(key(c)));
    // pickups merged into the stop that are not inside the chest (e.g. the knight's sword beside Chest 007) are checks of their own
    const inKeys = new Set(inside.map(c => c[0] + '/' + c[2]));
    const beside = [...new Map(cs.filter(c => !/Chest/i.test(c[1]) && !inKeys.has(c[0] + '/' + c[2]) && c[6]).map(c => [c[0] + '/' + c[2], c])).values()];
    st.chestParts = [...solo.map(c => ({ items: [c[6]], actors: [c[0] + '/' + c[2]] })), ...beside.map(c => ({ items: [c[6]], actors: [c[0] + '/' + c[2]], outside: true })), ...(filler.length ? [{ items: filler.map(c => c[6]), actors: filler.map(c => c[0] + '/' + c[2]), bundle: true }] : [])];
    if (st.chestParts.length < 2) delete st.chestParts; else parts++;
    st.contentActors = [...new Set(inside.map(c => c[0] + '/' + c[2]))];
    for (const x of st.contentActors) if (!(st.actors || []).some(y => y.toLowerCase() === x.toLowerCase())) (st.actors ||= []).push(x); // the overlay ticks a chest only on a pickup it lists in actors
    // a coin left in a chest shouldn't hold the check back (player 2026-11-28: Chest 006's daggers taken, its coin missed):
    // ticks need every non-coin content; a coin-only chest still needs its coins
    const tickRows = inside.filter(c => !/Coin/.test(c[1])).length ? inside.filter(c => !/Coin/.test(c[1])) : inside;
    st.contentGuids = [...new Set(tickRows.map(c => c[8]).filter(g => /^[0-9A-F]{32}$/i.test(g)))];
    st.bundle = inside.map(c => c[6]).filter(Boolean); // vanilla contents, e.g. ['IronPotionx1', 'Coinx4'] -> one pool item
    n++;
  }
  log(`chests: ${n} stops tick on their contents, not on opening; ${parts} hold 2+ randomizer checks (one per distinct item, consumables bundled)`);
}

async function main() {
  log('downloading atlas + navigation data…');
  const { atlas, nav } = await loadData();
  log('building route…');
  const route = buildRoute(atlas, nav);
  fixAreaPlacement(route);
  splitMastery(route, atlas);
  if (IS_NODE) { __fs = await import('node:fs'); splitMeals(route); await addKeyItems(route); await relocateIds(route); await addShopListings(route); await addEnemyChecks(route); await addUnlistedSecretWalls(route); await addUniquePickups(route); fixAreaPlacement(route); await applyProgression(route, 'stops'); await applyReach(route); await applyRules(route); await applyProgression(route, 'rules'); await tagCombat(route); await tagChestContents(route); tagCounts(route); tagEvolveActors(route); removeStops(route); renumber(route); await addPathHints(route); }
  for (const a of route.areas) {
    log(`${a.name}: ${a.stops.length} stops (fit error ${a.fitErrorMetres} m)`);
    if (a.fitErrorMetres > 1.5) log(`  WARNING: ${a.name} stop positions did not line up with the atlas — check this area.`);
  }
  const json = JSON.stringify(route, null, 1);
  if (IS_NODE) {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const out = (globalThis.process && process.argv[2]) || 'route.json';
    let oldRoute = null; try { oldRoute = JSON.parse(fs.readFileSync(out, 'utf8')); } catch {}
    fs.writeFileSync(out, json);
    if (!process.argv.includes('--no-state')) await migrateState(fs, path, oldRoute, route, out);
    if (!process.argv.includes('--no-state')) syncShopFromSave(fs, path, route, out);
    log('wrote ' + out);
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = 'route.json'; a.click();
    log('route.json downloaded');
  }
}

if (!(globalThis.QD_ROUTE_NO_MAIN)) main().catch(e => { console.error('[build-route] failed:', e); if (IS_NODE) process.exitCode = 1; });
