// Files written for a generated seed.
import fs from 'node:fs';
import path from 'node:path';

const itemRecord = it => it && ({ name: it.name, assets: it.assets || [], grants: it.grants, counts: it.counts, classification: it.classification });

// seed.json: what the game mod (or the Archipelago client) needs, keyed the way the mod reports locations
export function seedFile(world, res) {
  const idOf = new Map(world.items.map(i => [i.name, i.id]));
  const assetsOf = new Map(world.items.map(i => [i.name, i.assets || []]));
  const withAssets = it => ({ ...it, assets: it.assets || assetsOf.get(it.name) || [] });
  return {
    format: 1, game: "Queen's Domain", seed: res.seed, goal: res.goal.id, goalRequires: res.goal.requires, options: res.options,
    start_inventory: res.startItems.map(i => ({ id: idOf.get(i.name) ?? null, ...itemRecord(withAssets(i)) })),
    placements: res.locations.map(l => {
      const it = l.rule === 'vanilla' ? l.vanilla : l.item;
      return { location: l.id, key: l.key, name: l.name, kind: l.kind, actors: l.game.actors || [], game: l.game, vanilla: l.rule === 'vanilla',
        // what the game would hand out here, and where: the mod matches enemy drops and evolution rewards by these
        vanilla_assets: (l.vanilla && withAssets(l.vanilla).assets) || [], pos: l.x != null ? [l.x, l.y, l.z] : null,
        item: { id: idOf.get(it.name) ?? null, ...itemRecord(withAssets(it)) } };
    }),
    hints: res.hints.map(h => h.text),
  };
}

export function spoilerText(world, res) {
  const L = [];
  const o = res.options;
  L.push(`Queen's Domain randomizer - seed ${res.seed}`, `Goal: ${res.goal.name}`, `Requires: ${res.goal.requires}`, '');
  L.push('Options:'); for (const [k, v] of Object.entries(o)) L.push(`  ${k}: ${JSON.stringify(v)}`); L.push('');
  if (res.startItems.length) { L.push('Start inventory: ' + res.startItems.map(i => i.name).join(', '), ''); }
  if (res.hints.length) { L.push('Hints:'); for (const h of res.hints) L.push('  - ' + h.text); L.push(''); }
  L.push('Playthrough (only the steps the goal needs):');
  res.playthrough.forEach((s, i) => {
    L.push(`  Sphere ${i + 1}`);
    for (const l of s) L.push(l.event ? `    [event] ${l.name}` : `    ${l.name}: ${(l.rule === 'vanilla' ? l.vanilla : l.item).name}`);
  });
  L.push('', 'All locations:');
  for (const a of world.areas) {
    const ls = res.locations.filter(l => l.area === a.key);
    if (!ls.length) continue;
    L.push(`  ${a.name}`);
    for (const l of ls) {
      const it = l.rule === 'vanilla' ? l.vanilla : l.item;
      const tag = it.classification?.startsWith('progression') ? ' *' : '';
      L.push(`    ${l.name.slice(a.name.length + 2)}: ${it.name}${tag}${l.price ? ` (${l.price} coins)` : ''}`);
    }
  }
  return L.join('\n') + '\n';
}

export function spoilerJson(world, res) {
  return {
    seed: res.seed, attempt: res.attempt, goal: res.goal, options: res.options, start: res.startItems.map(i => i.name), hints: res.hints,
    playthrough: res.playthrough.map((s, i) => ({ sphere: i + 1, steps: s.map(l => ({ location: l.name, event: l.event, item: l.event ? null : (l.rule === 'vanilla' ? l.vanilla : l.item).name })) })),
    locations: res.locations.map(l => ({ id: l.id, location: l.name, area: l.area, kind: l.kind, rule: l.rule, why: l.why, vanilla: l.vanilla.name,
      item: (l.rule === 'vanilla' ? l.vanilla : l.item).name, classification: (l.rule === 'vanilla' ? l.vanilla : l.item).classification, sphere: res.sphereOf.get(l) ?? null, depth: l.depth })),
  };
}

// A readable account of every decision the generator made for this seed.
export function traceMarkdown(world, res) {
  const L = [];
  const t = res.trace;
  const setup = t.find(e => e.phase === 'setup');
  L.push(`# Seed ${res.seed}: how it was built`, '');
  L.push(`Goal: **${res.goal.name}** (\`${res.goal.requires}\`). Valid placement found on attempt ${res.attempt + 1}.`, '');
  L.push('## 1. Locations', '');
  L.push(`${setup.locations} item locations and ${setup.events} events (bosses, seals, puzzle steps, masteries without an item). Events never move; they set their flags wherever the player reaches them.`, '');
  L.push('| How a location is treated | Count |', '|---|---|');
  for (const [r, n] of setup.rules) L.push(`| ${{ any: 'any item', junk: 'filler only', vanilla: 'keeps its vanilla item', no_progression: 'no progression', plando: 'fixed by plando' }[r] || r} | ${n} |`);
  L.push('', 'Reasons for filler-only or vanilla locations:', '');
  for (const [r, n] of setup.junkReasons) L.push(`- ${r}: ${n}`);
  L.push('', `Item pool: ${setup.pool} items (one per randomized location). Start inventory: ${setup.start.length ? setup.start.join(', ') : 'none'}.`, '');
  for (const r of t.filter(e => e.phase === 'restart')) L.push(`- Attempt ${r.attempt + 1} was thrown away: ${r.reason}.`);
  for (const p of t.filter(e => e.phase === 'plando')) L.push(`- Plando: ${p.item} fixed at ${p.location}.`);
  const prog = t.filter(e => e.phase === 'progression');
  L.push('', '## 2. Progression items', '');
  L.push(`Placed one at a time (${prog.length} in total). For each item the generator assumes the player already has every item that is still waiting, works out every location that assumption reaches, removes the locations the item may not go to, and draws one location at random. With a key item bias above 0 the draw favours locations that come late in the unrandomized game: "chance" is the chosen location's probability, "uniform" what it would have been without the bias.`, '');
  L.push('| # | Item | Reachable | Allowed | Chosen location | Depth | Chance | Uniform | Location requires |', '|---|---|---|---|---|---|---|---|---|');
  for (const p of prog) L.push(`| ${p.step} | ${p.item}${p.early ? ` (${p.early})` : ''} | ${p.reachable} | ${p.candidates} | ${p.chosen} | ${p.depth} | ${p.chance}% | ${p.uniformChance}% | \`${String(p.requires).slice(0, 90)}\` |`);
  const useful = t.filter(e => e.phase === 'useful');
  L.push('', '## 3. Useful items', '', `${useful.length} weapons and accessories that no rule needs, spread with their own (weaker) bias toward late locations:`, '');
  for (const u of useful) L.push(`- ${u.item} → ${u.chosen} (depth ${u.depth}, ${u.candidates} candidates)`);
  const f = t.find(e => e.phase === 'filler');
  L.push('', '## 4. Filler', '', `${f?.placed ?? 0} filler items (supplies, coins, treasures, food) dealt into the remaining locations at random.`, '');
  L.push('## 5. Checks', '', `- The goal is reachable with the final placement.`,
    `- Accessibility '${res.options.accessibility}': ${res.options.accessibility === 'full' ? 'every location that any placement can reach is reachable.' : 'only the goal was checked.'}`,
    `- The playthrough below keeps only the steps the goal needs (each step was removed in turn and kept only if the goal failed without it).`, '');
  L.push('## 6. Playthrough', '');
  res.playthrough.forEach((s, i) => { L.push(`**Sphere ${i + 1}**`, ''); for (const l of s) L.push(`- ${l.event ? '[event] ' + l.name : `${l.name} → ${(l.rule === 'vanilla' ? l.vanilla : l.item).name}`}`); L.push(''); });
  return L.join('\n') + '\n';
}

export function writeSeed(world, res, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const base = path.join(dir, `QD-${res.seed}`);
  fs.writeFileSync(base + '.seed.json', JSON.stringify(seedFile(world, res), null, 1));
  fs.writeFileSync(base + '.spoiler.txt', spoilerText(world, res));
  fs.writeFileSync(base + '.spoiler.json', JSON.stringify(spoilerJson(world, res), null, 1));
  if (res.trace.length) fs.writeFileSync(base + '.trace.md', traceMarkdown(world, res));
  return base;
}
