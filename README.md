# Queen's Domain Randomizer

An item randomizer for [Queen's Domain](https://store.steampowered.com/search/?term=Queen%27s%20Domain), playable
as a standalone seed or as part of an [Archipelago](https://archipelago.gg) multiworld.

> **Status:** early testing. Seeds generate and play, but some features haven't been through a full run yet.
> Expect rough edges, and please report anything odd in [Issues](../../issues).

## What is this?

A randomizer shuffles where the game's items are. The sword you'd normally find in the first room might be
hidden behind a late-game boss, and the key that opens that boss's door might be sitting in the first room
instead. Every seed is checked before you get it, so it can always be finished: you just won't know the way.

Queen's Domain is a good fit because so much of its world is gated by what you're carrying: movement upgrades,
keys, weapons that break specific barriers. Shuffling those turns a familiar map into a new route each time.

**Archipelago** goes a step further: several people, each playing their own game, share one pool of items. An
item you need might be in a friend's game, and finding things in yours unlocks progress for them.

**Play the vanilla game first.** The randomizer assumes you know the world and how to get around it.

## What gets shuffled

- Items lying in the world, chests, and hidden pickups
- Rewards from bosses, NPCs and quests
- Meals, one-time enemy drops and weapon mastery rewards
- The merchant's stock: anything she sells can be anything, and her prices stay as they were

Seeds you generate yourself can limit which of these are shuffled.

## What else changes

- **Your seed only touches a new save.** Start a fresh file and the seed locks to it. Your other saves are left
  alone, so a seed can't overwrite your main playthrough.
- **Nothing is lost on death.** By default the game saves when you die, so items you picked up stay picked up.
- **Fair shop logic.** The randomizer only counts on money you can get by selling treasure, so you'll never be
  expected to grind coins.
- **Hints.** The merchant marks listings that lead to an important item, and her dialogue drops hints.
- **Logic levels.** *Standard* expects you to use every movement trick the game allows; *casual* sticks to the
  intended routes.
- **Optional quality of life**: start with the fast-travel items, control how early movement upgrades appear,
  and choose what the opening weapon gift can be.

## Getting started

You need the game on PC (Steam), [UE4SS](https://github.com/UE4SS-RE/RE-UE4SS/releases) to load the mod, and
the [latest release](../../releases/latest) of this randomizer.

- **Playing solo:** make a seed with the seed generator page from the release (it runs offline in your browser),
  then start a new save.
- **Playing in Archipelago:** install `queens_domain.apworld`, add your options to the multiworld, and connect with
  the Queen's Domain Client.

Step-by-step instructions for both are in the **[setup guide](docs/INSTALL.md)**.

## Tracker

A [PopTracker](https://github.com/black-sliver/PopTracker) pack is included. It shows every check on the map,
colours them by whether you can reach them, and tracks your items automatically (through the Archipelago
connection, or through the included bridge for solo seeds).

## Building from source

Players don't need any of this: the release has everything prebuilt.

Developing needs Node 18+ and Python 3.10+.

```
node --test randomizer/test/*.test.mjs        # generator tests
node randomizer/generate.mjs --seed myseed    # a seed and spoiler log from the committed world
node tools/build-generator.mjs                # the single-file seed generator page
python tools/package-release.py               # apworld, tracker pack and the release zip
```

| Path | Contents |
|---|---|
| `randomizer/` | Seed generator: logic evaluation, item placement, seed and spoiler output |
| `logic/` | Hand-written logic: what each area and location needs |
| `archipelago/queens_domain/` | Archipelago world and client |
| `ue4ss/` | The game mods (UE4SS Lua) |
| `tracker/` | PopTracker pack and its build scripts |
| `tools/` | Build, packaging and data-extraction tools, tracker bridge |
| `docs/` | Setup guide and design notes |

Rebuilding the compiled world (`randomizer/data/world.json`) from the logic also needs data extracted from your
own copy of the game, which isn't included here.

## AI disclosure

AI tools (Anthropic's Claude) were used in developing this project, mainly to write code and documentation from the
maintainer's direction. The design, the logic and the decisions about how the randomizer behaves are the
maintainer's, and every change is reviewed and tested in game before it is published. No game art, audio or other
assets were created with AI.

## Credits

- The developers of Queen's Domain
- [UE4SS](https://github.com/UE4SS-RE/RE-UE4SS), which makes the mod possible
- [Archipelago](https://github.com/ArchipelagoMW/Archipelago) and [PopTracker](https://github.com/black-sliver/PopTracker)

## License

[MIT](LICENSE). Queen's Domain and its assets belong to their owners; no game files are included here.
