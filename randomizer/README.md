# Queen's Domain Randomizer

Shuffles every item location in Queen's Domain — placed pickups, chest contents, one-time enemy and boss
drops, NPC rewards, memento hand-overs, skull-donation rewards, Umbada's one-time shop listings and (optionally)
secret doors — while guaranteeing the chosen ending can be reached.

The same location/item/rule table drives three things:

| Part | Folder | What it is |
|---|---|---|
| Standalone generator | `randomizer/` | Node script: options → seed file + spoiler log |
| Archipelago world | `archipelago/queens_domain/` | `.apworld` for multiworld play, plus its client |
| Tracker | `tracker/` | PopTracker pack with maps, in-logic highlighting and Archipelago autotracking |
| Game side | `ue4ss/QDRouteLink`, `ue4ss/QDRando` | Reports checks (QDRouteLink) and applies the seed in game (QDRando) |

## Quick start

```
node randomizer/export-world.mjs                 # after any logic change (reads data/route.json + logic/)
node randomizer/generate.mjs --seed 12345        # writes randomizer/out/QD-12345.{seed.json,spoiler.txt,spoiler.json}
node randomizer/generate.mjs --seed 12345 --trace                # also QD-12345.trace.md: every placement decision
node randomizer/generate.mjs --settings my.json --set goal=ending2 --set key_item_bias=60
node randomizer/batch.mjs 50 --set goal=ending3  # 50 seeds, summary statistics
node --test randomizer/test/*.test.mjs            # rule and generator tests
node randomizer/build.mjs                         # world.json + Archipelago data + tracker pack in one go
```

Copy `QD-<seed>.seed.json` to `%LOCALAPPDATA%\QDRoute\seed.json` for the in-game mod.

## Options

| Option | Default | Values | What it does |
|---|---|---|---|
| `goal` | `ending1` | `ending1`–`ending4` | Ending that completes the seed |
| `accessibility` | `full` | `full`, `goal` | `full`: every location ends up reachable. `goal`: only the goal is guaranteed |
| `key_item_bias` | 30 | 0–100 | 0 places progression anywhere reachable; higher pushes it toward locations that come late in the unrandomized game |
| `useful_item_bias` | 10 | 0–100 | Same for useful weapons and accessories |
| `flight` | `vanilla` | `vanilla`, `late`, `anywhere` | Flight (30-skull reward) opens nearly everything; `late` only lets it land deep in the game |
| `flight_late_depth` | 0.6 | 0–1 | Minimum depth for `flight: late` |
| `shop` | `shuffle` | `shuffle`, `junk`, `vanilla` | Umbada's one-time listings |
| `masteries` | `junk` | `shuffle`, `junk` | Weapon mastery rewards (level-10 grind) |
| `hard_fights` | `late` | `include`, `late`, `junk` | Optional fights with tier 4 / 1500+ HP enemies |
| `long_quests` | `junk` | `shuffle`, `junk` | Collect-N hand-ins (50 eggs, skull donations, 60 meal tickets, full bestiary) |
| `optional_areas` | `include` | `include`, `junk` | Areas the goal never needs only hold filler |
| `excluded_locations` | `[]` | names, keys, `kind:…`, `area:…`, `tag:…` | Never hold progression |
| `excluded_behavior` | `forbid_useful` | `allow_useful`, `forbid_useful` | What excluded locations may hold |
| `priority_locations` | `[]` | as above | Must hold progression |
| `start_inventory` | `{}` | `{"Wind Gem": 2}` | Starting items, removed from the pool |
| `early_items` | `{}` | `{"Holy Sword Endu": 2}` | Item must be reachable within the first N spheres |
| `plando` | `{}` | `{"<location>": "<item>"}` | Fixed placements |
| `hints` | 8 | 0–40 | Hints in the spoiler and seed file |

## Endings

| Goal | Requirement |
|---|---|
| `ending1` | Queen Siraatsu defeated |
| `ending2` | Ending 1 + True Holy Sword Akunra |
| `ending3` | Ending 2 + all eight mementos + the Memento Mirror |
| `ending4` | Ending 3 + all 69 Silver Etched Skulls |

## How a seed is built

1. **World model** (`lib/world.mjs`). Every stop in `data/route.json` becomes one location per item it hands out
   (a chest with a weapon and loose coins is two locations). Stops that only set a flag — bosses without drops,
   Sipeha seals, puzzle steps — become *events*: they stay in place and set their flag wherever the player reaches
   them. Each location keeps its requirement as an OR of ANDs (see `lib/rules.mjs`). The vanilla game is swept
   once to give every location a *depth* (how late it opens without randomization, 0–1).
2. **Location rules** (`lib/fill.mjs`). Options decide which locations may hold anything, only filler, or keep
   their vanilla item. Locations that no placement can reach are filler-only.
3. **Assumed fill.** Progression items are placed one at a time. For each, the generator assumes the player
   already holds every item still waiting, works out what that reaches, drops locations the item may not use,
   and draws one at random — weighted by `exp(bias × depth)`. Placing an item there never breaks the items
   placed before it, so the result is always completable.
4. **Useful items and filler** fill the rest (useful items with their own, weaker bias).
5. **Checks.** The goal must be reachable; with `full` accessibility every reachable location must be too.
   A failed attempt is retried with the next random stream (`<seed>:1`, `<seed>:2`, …).
6. **Playthrough.** Spheres are computed and then trimmed to the steps the goal actually needs.

`--trace` writes the full decision log for a seed.

## Files

| File | Contents |
|---|---|
| `data/world.json` | Generated world model (locations, items, events, goals) |
| `data/ids.json` | Stable numeric ids; append-only so ids survive data updates |
| `out/QD-<seed>.seed.json` | What the game mod needs: location → item (with game asset names) |
| `out/QD-<seed>.spoiler.txt` | Readable spoiler: options, hints, playthrough, every location |
| `out/QD-<seed>.spoiler.json` | Same, machine-readable, with sphere and depth per location |
| `out/QD-<seed>.trace.md` | (with `--trace`) every placement decision |
