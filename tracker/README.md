# Queen's Domain PopTracker pack

Map tracker for the Queen's Domain randomizer: one map per area, every location pinned, items you hold on the
left, and locations coloured by whether they are in logic. It uses the generator's own rules, so "in logic" means
exactly what the generator assumed. Events (bosses, seals, puzzle steps) count as done once you can reach them.

Archipelago: click **AP** in PopTracker and connect to the room. Received items and checked locations update
automatically, and the goal is read from the slot data.

Standalone seeds (made with `randomizer/generate.mjs`): run `QD Tracker Bridge.cmd` in the QDRoute folder and leave
its window open. It reads `data\seed.json` and the game mod's check log (`data\pickups.jsonl`) and serves them to
PopTracker over UAT (`ws://localhost:65399`); the pack connects by itself. Only checks logged after the seed was
installed count; after reloading an older save, restart it with `-Since <UTC time>` if stale checks show.

## Building

```
python tracker/render-maps.py      # one image per area from data/geo (only after geometry changes)
python tracker/make-icons.py       # item icons
node tracker/build-pack.mjs        # items, locations, layouts, logic tables, AP mappings
```

Zip the contents of `tracker/pack/` (not the folder itself) to release it. Bump `tracker/version.json` with each
release.
