// Reads the ShopPurchases map (listing key -> times bought) and a few named-save-data counters (NPC rewards) from the World save named in data/save_slot.txt
// (World1 by default; never World0) and writes data/shop_purchases.json; build-route ticks shop stops from it.
// Usage: node tools/shop-purchases.mjs [path/to/WorldN.sav]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const root = path.join(here, '..');
const slot = (() => { try { return fs.readFileSync(path.join(root, 'data', 'save_slot.txt'), 'utf8').trim() || 'World1'; } catch { return 'World1'; } })();
if (/^World0$/i.test(slot)) { console.error('[shop-purchases] refusing to read World0 (personal save)'); process.exit(1); }
function findSave() {
  if (process.argv[2]) return process.argv[2];
  const bases = [path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'QueensDomain', 'Saved', 'SaveGames'), path.join(os.homedir(), 'mnt', 'Saved', 'SaveGames')];
  for (const base of bases) { if (!fs.existsSync(base)) continue; for (const d of fs.readdirSync(base)) {
    // the newest of WorldN.sav and its suspend snapshots (the game writes those during play)
    const dir = path.join(base, d); if (!fs.existsSync(path.join(dir, slot + '.sav'))) continue;
    const cands = fs.readdirSync(dir).filter(f => f === slot + '.sav' || new RegExp('^' + slot + '_Suspend_\\d+\\.sav$').test(f)).map(f => path.join(dir, f));
    return cands.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  } }
  throw new Error('no ' + slot + '.sav found');
}
const file = findSave();
if (/World0\.sav$/i.test(file)) { console.error('[shop-purchases] refusing to read World0 (personal save)'); process.exit(1); }
const d = fs.readFileSync(file);
const name = Buffer.from('ShopPurchases\0');
let i = d.indexOf(name); if (i < 0) throw new Error('no ShopPurchases in ' + file);
i += name.length;
const fstr = () => { const n = d.readInt32LE(i); i += 4; const s = d.toString('latin1', i, i + n - 1); i += n; return s; };
if (fstr() !== 'MapProperty') throw new Error('ShopPurchases is not a map');
i += 8; // size
fstr(); fstr(); // key type (NameProperty), value type (IntProperty)
i += 1; // no guid
i += 4; // keys to remove
const count = d.readInt32LE(i); i += 4;
const purchases = {};
for (let k = 0; k < count; k++) { const key = fstr(); purchases[key] = d.readInt32LE(i); i += 4; }
// named save data ints the route ticks NPC rewards from (each stored as <FString name><int32 value>)
const NSD = ['ChefQuestRewardCount', 'MealTicketsCollected', 'FishWifeQuestRewardCount', 'FishWifeTotalEggs', 'BMMCQuestDone', 'BMMC_RewardCount', 'GotKnightKey', 'UndeadKnightKilled', 'Knight_Budaen_State'];
// plus every save flag an event ticks from (progression.json events[].nsd)
try { for (const e of JSON.parse(fs.readFileSync(path.join(root, 'logic', 'progression.json'), 'utf8')).events || []) for (const k of Object.keys(e.nsd || {})) if (!NSD.includes(k)) NSD.push(k); } catch {}
const nsd = {};
for (const n of NSD) { const b = Buffer.from(n + '\0'); let p = d.indexOf(b); while (p >= 4 && d.readInt32LE(p - 4) !== b.length) p = d.indexOf(b, p + 1); if (p >= 4) nsd[n] = d.readInt32LE(p + b.length); }
fs.writeFileSync(path.join(root, 'data', 'shop_purchases.json'), JSON.stringify({ save: path.basename(file), read: new Date().toISOString(), purchases, nsd }, null, 1));
console.log(`[shop-purchases] ${count} listings from ${path.basename(file)}`);
