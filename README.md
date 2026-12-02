# Queen's Domain Randomizer

An item randomizer for **Queen's Domain**, playable on its own or in an [Archipelago](https://archipelago.gg)
multiworld.

Every pickup, chest, meal pedestal, boss and NPC reward, one-time enemy drop, shop listing and weapon mastery can be
shuffled. Seeds are always beatable, and a [PopTracker](https://github.com/black-sliver/PopTracker) map tracker
shows what you can reach.

**Players:** download the latest release and follow [docs/INSTALL.md](docs/INSTALL.md).

## Features

- Ending 1–4 goals; full or goal-only accessibility.
- Logic levels: `standard` (every route that works) or `casual` (intended routes only; shortcut-only checks show
  as sequence breaks in the tracker).
- Wind Gem pacing, a guaranteed melee weapon from Knight Ekonta, optional starting travel items.
- Shop logic based on treasure sell value, with purchase chains spending coins in logic.
- Save on death, so items are never lost to a respawn (important for Archipelago).
- A seed binds to the save it was started on; other saves are never touched.
- Hints from Umbada, and a `*` on shop listings whose remaining stock holds a key item.
- A single-file seed generator page that runs offline in any browser.

## Repository layout

| Path | What it is |
|---|---|
| `randomizer/` | The generator: logic evaluation, placement, seed and spoiler output (`generate.mjs`, `lib/`). |
| `randomizer/data/world.json` | The compiled world: every location, its requirement and its vanilla item. |
| `logic/` | The hand-maintained logic: area entries, macros, per-location rules. |
| `archipelago/queens_domain/` | The Archipelago world and client. |
| `tracker/` | The PopTracker pack (`pack/`) and the scripts that build it. |
| `ue4ss/QDRando/` | Game mod (UE4SS Lua): applies the seed in game. |
| `ue4ss/QDRouteLink/` | Game mod: reports every check collected to `pickups.jsonl`. |
| `tools/` | Build, packaging and research tools, and the tracker bridge (`QDTrackerBridge.ps1`). |
| `viewer/` | 3D map viewer (work in progress). |
| `docs/` | Install guide and design notes. |

## Building

Requires Node 18+ and Python 3.10+.

```
node randomizer/generate.mjs --seed myseed --set goal=ending1   # a seed from the committed world
node --test randomizer/test/*.test.mjs                           # generator tests
node tools/build-generator.mjs                                   # release/Queens Domain Seed Generator.html
python tools/package-release.py                                  # apworld, tracker pack and the player zip
```

Rebuilding `world.json` from the logic (`node randomizer/build.mjs`) also needs data read from your own copy of the
game (`data/`, not part of this repository): `tools/pak.py`, `tools/uasset.py` and the extraction scripts in
`tools/` produce it from the game's pak.
