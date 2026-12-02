# Queen's Domain Randomizer — install and play

Shuffles the items of Queen's Domain: every pickup, chest, meal pedestal, boss and NPC reward, one-time enemy drop,
shop listing and weapon mastery. Seeds are always beatable, and a map tracker shows what you can reach. Play it alone
(make a seed in your browser) or in an Archipelago multiworld.

## What is in the download

| Folder / file | What it is |
|---|---|
| `Mods/QDRando`, `Mods/QDRouteLink` | The game mods. QDRando swaps the items; QDRouteLink reports every check you collect. |
| `Queens Domain Seed Generator.html` | Makes a seed. Opens in any browser, works offline, uploads nothing. |
| `PopTracker/queens_domain_tracker.zip` | The map tracker pack for [PopTracker](https://github.com/black-sliver/PopTracker). |
| `Tracker Bridge/` | Feeds PopTracker automatically while you play a seed from the generator. |
| `Archipelago/queens_domain.apworld` | Archipelago support (world + client). |

## 1. Install UE4SS and the mods (once)

1. Install [UE4SS](https://github.com/UE4SS-RE/RE-UE4SS/releases) into the game: extract it into
   `QueensDomain\QueensDomain\Binaries\Win64\` (the folder with `QueensDomain-Win64-Shipping.exe`).
2. Copy the two folders from `Mods\` into `...\Win64\ue4ss\Mods\`.
3. Open `...\Win64\ue4ss\Mods\mods.txt` and add these two lines above the `Keybinds` line:
   ```
   QDRouteLink : 1
   QDRando : 1
   ```
4. Start the game once. `%LOCALAPPDATA%\QDRoute\` appears; the mods read and write their files there.

## 2a. Play a seed on your own

1. Open `Queens Domain Seed Generator.html`, pick your options and press **Generate**.
2. Press **Save seed.json** and save it into `%LOCALAPPDATA%\QDRoute\` (paste that path into the file dialog or the
   Explorer address bar). Keep the spoiler log if you want one.
3. Start the game and begin a **new save**. The seed binds itself to that save: only a new save (nothing in the
   inventory yet) takes a seed, and from then on the mod is active only while that save is loaded. Your other saves are
   never touched, and loading a save that belongs to an older seed leaves it as it is.
4. Optional tracking: install the PopTracker pack (copy the zip into PopTracker's `packs` folder), run
   `Tracker Bridge\QD Tracker Bridge.cmd`, and load the pack. It connects by itself and follows your checks and items.

To change seeds, save a new `seed.json` over the old one and start a new save. To play the unmodified game, set
`QDRando : 0` in `mods.txt`.

## 2b. Play in an Archipelago multiworld

1. Put `queens_domain.apworld` into the `custom_worlds` folder of your Archipelago install.
2. Make your player options file from the Archipelago Launcher (**Generate Template Options**), set your options,
   and hand it to whoever generates the multiworld.
3. When the room is up, open the Launcher and start **Queen's Domain Client**. Connect to the room; the client
   writes the seed for the mod and passes items in both directions.
4. Start the game and begin a new save.
5. Tracking: load the PopTracker pack and press **AP** to connect it to the room.

## Options worth knowing

- **Logic** — `standard` counts every route that works, including movement-only shortcuts. `casual` leaves those
  out, so the seed follows the intended routes; the tracker shows shortcut-only checks in yellow.
- **Dash pacing** — spreads the Wind Gems so most dashes don't arrive at the very start.
- **Start travel** — start with the Travel Crystal and/or the Pigeon Fossil.
- **Death save** — the game saves the moment you die, so nothing you picked up is lost. On by default.
- **Goal** — Ending 1 to 4.

Every option is explained next to it in the seed generator.

## Things to know

- Seeds expect you to have and use a Wind Gem dash once Holy Sword Endu is found; most areas open with dashes.
- Shop prices are vanilla. Logic only counts the coins you get by selling treasures, so loose coins are a bonus.
- Shop listings with a key item somewhere in their remaining stock show `*` after the price. Umbada also drops hints.
- Meal pedestals holding something other than a meal are replaced by a plain pickup of that item.

## Troubleshooting

- The mods log to `...\Win64\ue4ss\UE4SS.log`; QDRando's lines start with `[QDRando]`.
- Nothing is randomized: check that `seed.json` is in `%LOCALAPPDATA%\QDRoute\`, that you started a new save, and
  `%LOCALAPPDATA%\QDRoute\rando_status.txt` (it says whether the loaded save is bound to the seed).
- The tracker bridge shows checks from an older attempt: start it as `"QD Tracker Bridge.cmd" -Since <UTC time>`.
