# QDRando (UE4SS mod)

Applies a seed in game. Works alongside QDRouteLink, which keeps reporting every location collected.

- Reads `%LOCALAPPDATA%\QDRoute\seed.json` (from `randomizer/generate.mjs` or the Archipelago client).
- When a placed pickup loads, rewrites its `ItemsToGrant` to the seed's item for that location.
- Polls `inbox.jsonl` once a second and gives each received item once (`FS_Cheats:GiveItem`); the last index
  handed out is kept in `ap_given.txt`.
- Ctrl+F8 reloads the seed.

## Status

Placed-pickup swap and GiveItem are proven techniques; the rest is written from the game's bytecode and has not run
yet. `docs/ITEM-PLACEMENT.md` has the mechanism per location kind and the first test run's checklist.

- Placed pickups, chest contents, loose food, Wind Gem / Endu pedestals: `ItemsToGrant` rewrite at load + ground model
  (`visuals.lua`, regenerate with `python tools/gen-visuals.py`).
- Meal pedestals: the spawned food gets the seed item, the spawned meal ticket is emptied.
- NPC / ghost / boss / event rewards: swapped when they spawn (by pickup class; Chef Gagi's pizzas by reward index).
- One-time enemy drops: kill hook + swap of the matching drop nearby.
- Shop: the stock table is rewritten to the next unsold unit's item every 2 s.
- Weapon masteries: the evolution result is taken back and the seed item given.
- Seed option `akunra = no_boost`: hooks `PlayerMathFunctions:GetFSChargeCount` and, when it returns Akunra's fixed 10,
  puts back the Wind Gem count (named save data `WindGemsAcquired`).

Still to do: store `ap_given.txt` per save slot; a generic model for other players' items.

### Checks made of several pickups

A check can cover several pickups at one spot (a supply sack: all the consumables of a chest; or a pile of the same
thing). The seed lists all of their actors; the mod gives the check's item at the first one and empties the rest, so
nothing is handed out twice.
