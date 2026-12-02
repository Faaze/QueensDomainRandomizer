// Writes docs/PROGRESSION.md from data/route.json: sphere by sphere, the key items/bosses that move you on,
// and how many other checks open up in each area along the way. Re-run after every route rebuild.
// Usage: node tools/progression-report.mjs [route.json] [out.md]
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const routeP = process.argv[2] || path.join(ROOT, 'data', 'route.json');
const outP = process.argv[3] || path.join(ROOT, 'docs', 'PROGRESSION.md');
const route = JSON.parse(fs.readFileSync(routeP, 'utf8'));
const names = route.names || {};
const soft = new Set(route.soft || []);
const collapse = ts => { for (const [pre, label] of [['AquaDoorKey_', '4 Triangular Slates'], ['DAquaDoorKey_', '4 Dark Triangular Slates'], ['JIgeki_Key_', '3 Jigeki key pieces']]) {
  const hit = ts.filter(t => t.startsWith(pre)); if (hit.length >= 3) ts = [...ts.filter(t => !t.startsWith(pre)), label]; } return ts; };
const nice = expr => !expr ? 'nothing' : expr.split('|').map(alt => collapse(alt.split('&').map(t => t.trim()).filter(Boolean))
  .map(t => { const m = /^Dash>=(\d+)$/.exec(t); const c = !m && /^(\w+)>=(\d+)$/.exec(t); return m ? `${m[1]} dash${m[1] > 1 ? 'es' : ''}` : c ? `${c[2]} ${names[c[1]] || c[1]}` : (names[t] || t) + (soft.has(t) ? ' (recommended order)' : ''); })
  .join(' + ')).join(' — or — ');
const spheres = new Map();
for (const a of route.areas) for (const st of a.stops) {
  const k = st.sphere ?? 9999; if (!spheres.has(k)) spheres.set(k, { keys: [], areas: new Map() });
  const S = spheres.get(k);
  if ((st.grants || []).length || st.event) S.keys.push({ a, st });
  else S.areas.set(a.name + (st.optional ? ' (optional)' : ''), (S.areas.get(a.name + (st.optional ? ' (optional)' : '')) || 0) + 1);
}
const L = [];
L.push('# Progression plan (generated)', '',
  `Generated ${new Date().toISOString().slice(0, 10)} from data/route.json by tools/progression-report.mjs. Spheres: everything in a sphere opens once you hold everything from the spheres before it. "Recommended order" items are the guides' route, not hard locks.`, '',
  'Stop numbers match the overlay and map. Optional movement items (Cestus, Pandora lunge) only ever add shortcuts.', '');
for (const k of [...spheres.keys()].sort((x, y) => x - y)) {
  const S = spheres.get(k);
  L.push(`## Sphere ${k === 9999 ? '— unreachable with the current logic' : k}`, '');
  if (S.keys.length) {
    L.push('**Progression:**', '');
    for (const { a, st } of S.keys.sort((p, q) => p.a.name.localeCompare(q.a.name) || p.st.n - q.st.n)) {
      const gives = (st.grants || []).filter(g => g !== 'FlyingSwordChargeRelic').map(g => names[g] || g);
      const wind = (st.grants || []).includes('FlyingSwordChargeRelic') ? '+1 Wind Dash' : '';
      L.push(`- **${a.name} #${st.n}**${st.optional ? ' _(optional for ' + (route.goal || 'goal') + ')_' : ''} — ${st.label.replace(/^KEY: |^BOSS: /, '')}${gives.length || wind ? ' → ' + [...gives, wind].filter(Boolean).join(', ') : ''}. Needs: ${nice(st.requires)}.${st.requiresWhy ? ' _' + st.requiresWhy.split('; ').slice(-1)[0] + '_' : ''}`);
    }
    L.push('');
  }
  if (S.areas.size) L.push('**Other checks opening here:** ' + [...S.areas.entries()].map(([n, c]) => `${n} ${c}`).join(', '), '');
}
fs.writeFileSync(outP, L.join('\n'));
console.log('[progression-report] wrote ' + outP);
