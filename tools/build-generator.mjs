// Builds release/Queens Domain Seed Generator.html: one self-contained page (no install, works from a double-click)
// with the generator, the world data and a form built from randomizer/lib/options.mjs, so the page always offers
// exactly the options the generator has.
//   node tools/build-generator.mjs
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const lib = f => fs.readFileSync(path.join(root, 'randomizer/lib', f), 'utf8');

// the browser-safe modules, in dependency order, joined into one script: imports dropped, exports made plain
const MODULES = ['rng.mjs', 'rules.mjs', 'options.mjs', 'fill.mjs', 'output.mjs'];
let code = MODULES.map(f => `// ---- randomizer/lib/${f}\n` + lib(f)
  .replace(/^import .*$/gm, '')
  .replace(/^export (function|const|let|class) /gm, '$1 ')
).join('\n');
// writeSeed needs the file system; the page saves files itself
code = code.replace(/function writeSeed\([\s\S]*?\n}\n/, '');

const world = fs.readFileSync(path.join(root, 'randomizer/data/world.json'), 'utf8');
const version = JSON.parse(fs.readFileSync(path.join(root, 'tracker/version.json'), 'utf8')).version || '0.1.0';

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Queen's Domain Randomizer – Seed Generator</title>
<style>
  :root { --bg: #14161d; --panel: #1d2029; --line: #2d3240; --text: #e6e3da; --muted: #9a9688; --accent: #c9a55a; --bad: #d9705a; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 860px; margin: 0 auto; padding: 32px 20px 80px; }
  h1 { font-size: 26px; margin: 0 0 4px; letter-spacing: .01em; }
  .sub { color: var(--muted); margin: 0 0 28px; }
  section { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 18px 20px; margin: 0 0 18px; }
  h2 { font-size: 15px; text-transform: uppercase; letter-spacing: .08em; color: var(--accent); margin: 0 0 14px; }
  .opt { display: grid; grid-template-columns: 210px 1fr; gap: 6px 18px; padding: 10px 0; border-top: 1px solid var(--line); }
  .opt:first-of-type { border-top: 0; }
  .opt label { font-weight: 600; padding-top: 5px; }
  .opt .doc { grid-column: 2; color: var(--muted); font-size: 13px; }
  select, input[type=text], input[type=number], textarea { width: 100%; background: #12141a; color: var(--text); border: 1px solid var(--line);
    border-radius: 6px; padding: 6px 9px; font: inherit; }
  textarea { min-height: 54px; font-family: ui-monospace, Consolas, monospace; font-size: 13px; }
  input[type=range] { width: 100%; accent-color: var(--accent); }
  .range { display: flex; gap: 12px; align-items: center; } .range output { min-width: 3.2em; text-align: right; font-variant-numeric: tabular-nums; }
  .row { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
  button { background: var(--accent); color: #1a1508; border: 0; border-radius: 7px; padding: 10px 18px; font: 600 15px system-ui, sans-serif; cursor: pointer; }
  button.secondary { background: transparent; color: var(--text); border: 1px solid var(--line); }
  button:disabled { opacity: .5; cursor: default; }
  #status { margin-top: 12px; min-height: 1.5em; }
  #status.err { color: var(--bad); }
  pre { white-space: pre-wrap; background: #12141a; border: 1px solid var(--line); border-radius: 6px; padding: 12px; max-height: 360px; overflow: auto; font-size: 12.5px; }
  details summary { cursor: pointer; color: var(--muted); }
  ol { padding-left: 20px; margin: 6px 0; } code { background: #12141a; padding: 1px 5px; border-radius: 4px; }
</style>
</head>
<body>
<main>
  <h1>Queen's Domain Randomizer</h1>
  <p class="sub">Seed generator · v${version} · runs entirely in this page, nothing is uploaded</p>

  <section>
    <h2>Seed</h2>
    <div class="row">
      <input type="text" id="seed" placeholder="Seed name (blank = random)" style="max-width:320px">
      <button id="go">Generate</button>
      <button class="secondary" id="saveSettings">Save settings</button>
      <button class="secondary" id="loadSettings">Load settings</button>
      <input type="file" id="settingsFile" accept=".json" hidden>
    </div>
    <div id="status"></div>
  </section>

  <section id="result" hidden>
    <h2>Result</h2>
    <div class="row">
      <button id="saveSeed">Save seed.json</button>
      <button class="secondary" id="saveSpoiler">Save spoiler log</button>
    </div>
    <p class="doc" style="color:var(--muted)">Put <code>seed.json</code> in <code>%LOCALAPPDATA%\\QDRoute\\</code> (paste that into the Explorer address bar), then start the game and begin a new save. The game mod reads it at startup.</p>
    <details><summary>Spoiler log</summary><pre id="spoiler"></pre></details>
  </section>

  <section><h2>Goal &amp; logic</h2><div id="g-logic"></div></section>
  <section><h2>Item placement</h2><div id="g-place"></div></section>
  <section><h2>Quality of life</h2><div id="g-qol"></div></section>
  <section><h2>Locations</h2><div id="g-loc"></div></section>
  <section><h2>Advanced</h2><div id="g-adv"></div></section>
</main>

<script id="world" type="application/json">${world.replace(/<\//g, '<\\/')}</script>
<script>
${code}

// ---------------------------------------------------------------- page
const WORLD = JSON.parse(document.getElementById('world').textContent);
const GROUPS = {
  'g-logic': ['goal', 'logic', 'accessibility', 'flight', 'flight_late_depth', 'akunra'],
  'g-place': ['swap_scope', 'key_item_bias', 'useful_item_bias', 'dash_pacing', 'knight_gift', 'hints'],
  'g-qol': ['start_travel', 'death_save'],
  'g-loc': ['shop', 'masteries', 'hard_fights', 'long_quests', 'optional_areas', 'excluded_behavior'],
};
const placed = new Set(Object.values(GROUPS).flat());
GROUPS['g-adv'] = Object.keys(OPTIONS).filter(k => !placed.has(k));
const LABEL = k => k.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
const inputs = {};
for (const [box, keys] of Object.entries(GROUPS)) {
  const el = document.getElementById(box);
  for (const k of keys) {
    const spec = OPTIONS[k]; if (!spec) continue;
    const row = document.createElement('div'); row.className = 'opt';
    const lab = document.createElement('label'); lab.textContent = LABEL(k); lab.htmlFor = 'o-' + k;
    let input;
    if (spec.choices) {
      input = document.createElement('select');
      for (const c of spec.choices) { const o = document.createElement('option'); o.value = c; o.textContent = c; input.append(o); }
      input.value = spec.default;
    } else if (spec.range) {
      const wrap = document.createElement('div'); wrap.className = 'range';
      input = document.createElement('input'); input.type = 'range';
      const step = spec.range[1] <= 1 ? 0.05 : 1;
      Object.assign(input, { min: spec.range[0], max: spec.range[1], step, value: spec.default });
      const out = document.createElement('output'); out.textContent = spec.default;
      input.addEventListener('input', () => { out.textContent = input.value; });
      wrap.append(input, out); row.append(lab, wrap);
    } else {
      input = document.createElement('textarea'); input.value = JSON.stringify(spec.default); input.spellcheck = false;
    }
    input.id = 'o-' + k; inputs[k] = input;
    if (!spec.range) row.append(lab, input);
    const doc = document.createElement('div'); doc.className = 'doc'; doc.textContent = spec.doc || ''; row.append(doc);
    el.append(row);
  }
}
const readOptions = () => {
  const o = {};
  for (const [k, input] of Object.entries(inputs)) {
    const spec = OPTIONS[k];
    if (spec.choices) o[k] = input.value;
    else if (spec.range) o[k] = Number(input.value);
    else { try { o[k] = JSON.parse(input.value || 'null') ?? spec.default; } catch { throw new Error(LABEL(k) + ': not valid JSON'); } }
  }
  return o;
};
const writeOptions = o => {
  for (const [k, v] of Object.entries(o)) {
    const input = inputs[k]; if (!input) continue;
    if (OPTIONS[k].choices || OPTIONS[k].range) { input.value = v; input.dispatchEvent(new Event('input')); } else input.value = JSON.stringify(v);
  }
};

const status = (msg, err) => { const s = document.getElementById('status'); s.textContent = msg; s.className = err ? 'err' : ''; };
async function save(name, text) {
  if (window.showSaveFilePicker) {
    try {
      const h = await showSaveFilePicker({ suggestedName: name, types: [{ description: name.endsWith('.json') ? 'JSON' : 'Text', accept: { [name.endsWith('.json') ? 'application/json' : 'text/plain']: [name.slice(name.lastIndexOf('.'))] } }] });
      const w = await h.createWritable(); await w.write(text); await w.close(); return;
    } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

let last = null;
document.getElementById('go').addEventListener('click', () => {
  let options;
  try { options = resolveOptions(readOptions()); } catch (e) { status(e.message, true); return; }
  const seed = document.getElementById('seed').value.trim() || String(Math.floor(Math.random() * 1e9));
  const btn = document.getElementById('go'); btn.disabled = true;
  status('Generating seed ' + seed + ' …');
  setTimeout(() => {
    try {
      const t0 = performance.now();
      const res = generate(WORLD, options, seed);
      last = { seed, file: JSON.stringify(seedFile(WORLD, res), null, 1), spoiler: spoilerText(WORLD, res) };
      document.getElementById('spoiler').textContent = last.spoiler;
      document.getElementById('result').hidden = false;
      status('Seed ' + seed + ': ' + res.playthrough.length + ' spheres, ' + res.playthrough.flat().filter(l => !l.event).length + ' required steps (' + ((performance.now() - t0) / 1000).toFixed(1) + ' s).');
    } catch (e) { status('Could not generate: ' + e.message, true); }
    btn.disabled = false;
  }, 30);
});
document.getElementById('saveSeed').addEventListener('click', () => last && save('seed.json', last.file));
document.getElementById('saveSpoiler').addEventListener('click', () => last && save('QD-' + last.seed + '.spoiler.txt', last.spoiler));
document.getElementById('saveSettings').addEventListener('click', () => { try { save('qd-settings.json', JSON.stringify(readOptions(), null, 1)); } catch (e) { status(e.message, true); } });
document.getElementById('loadSettings').addEventListener('click', () => document.getElementById('settingsFile').click());
document.getElementById('settingsFile').addEventListener('change', async ev => {
  const f = ev.target.files[0]; if (!f) return;
  try { writeOptions(JSON.parse(await f.text())); status('Loaded settings from ' + f.name); } catch (e) { status('Settings file: ' + e.message, true); }
  ev.target.value = '';
});
</script>
</body>
</html>
`;
fs.mkdirSync(path.join(root, 'release'), { recursive: true });
const out = path.join(root, 'release', "Queens Domain Seed Generator.html");
fs.writeFileSync(out, html);
console.log(`${out}: ${(html.length / 1024 / 1024).toFixed(1)} MB`);
