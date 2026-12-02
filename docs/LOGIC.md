# Randomizer logic — format and conventions

`logic/logic.json` is the single source of truth. The in-game randomizer (Lua + C#) and the Archipelago
apworld (Python) both read it, so a rule is written once.

## Building blocks

- **Item ids** are `FS_ItemData` asset names, e.g. `WoodClub_Item`. These are also the ids `GiveItem` accepts.
- **Groups** (`@Name`) are named sets of items. `@MeleeWeapon` means "any one item from the group".
- **Macros** are named requirements, so a rule like `CanBreakWood` can change in one place.
- **Regions** hold **locations** (checks) and **exits** to other regions. Each exit has a requirement.
- **Locations** record:
  - `actors`: the pickup actor(s) to hook and patch;
  - `vanilla`: the original item;
  - `requires`: extra requirements beyond reaching the region;
  - optionally `item_rule` (what may be placed there), `randomized: false`, and `dialogue_patch`.

## Requirement syntax

| Form | Meaning |
|---|---|
| *(empty string)* | Always reachable. |
| `WoodClub_Item` | Have this item. |
| `@MeleeWeapon` | Have any item in the group. |
| `@Key:3` | Have at least 3 items from the group. |
| `Dash>=2` | `WindGemsAcquired` is 2 or more. |
| `flag:Visited_ShipWreck` | A named save-data flag is set (non-zero). |
| `CanBreakWood` | Expands to that macro's definition. |
| `A & B`, `A \| B`, `( … )` | And, or, grouping. `&` binds tighter than `\|`. |

## Early-game constraint (sphere 1)

At the start, only two checks are reachable: the Knight's gift and the Grimoire. The Grimoire stays vanilla
because it hosts the randomizer's commands. The wooden barricade right after the camp needs a weapon
(`CanBreakWood`).

So with `starting_weapon = knight_gives_weapon` (the default):
- **Solo randomizer:** the Knight's gift is filled first, with a random `@MeleeWeapon`.
- **Archipelago:** the location gets an item rule allowing only this player's own `@MeleeWeapon` items.
  Fill it in `pre_fill` so generation never strands the player.
- **`start_with_weapon`:** the player starts with a random weapon instead, and the Knight's gift becomes an
  ordinary check.

The Knight's line is patched to name the item he actually hands over; he also visibly holds it.

## Design rules agreed so far

- **Enemy randomization doesn't affect logic.** Swap only a spawner's `EnemyData`; spawn conditions, arena
  triggers and on-defeat effects stay with the spawner.
  - Bosses only swap with other bosses.
  - Spawners whose kills unlock progression stay vanilla (e.g. the three guards for a boss door).
- **Enemy drops are an optional feature.** Enemies that drop key items or treasures should drop checks.
- **Randomized pickups show the new item's model** (mesh and scale copied from its pickup class).

## Progressive Wind Gem

- Holy Sword Endu (`FlyingSword`) and the Wind Gems (`FlyingSwordChargeRelic`) merge into one **Progressive Wind Gem**.
  - The first copy gives the sword plus one gem.
  - Each later copy gives one gem.
- So every gem received is usable, and `Dash>=N` means you hold N copies.
- The first copy also counts as a melee weapon.
- The original Endu pickup and the gem pickups become ordinary locations.
- Open question: do Vibrant Wind Gems or the Holy Storm Gem belong in this chain?

## Enemy drops as locations

Unique enemies that don't respawn get their drop turned into a check: mimics, gold critters, the guard trio, and
probably minibosses and bosses. The candidates are flagged `drop_is_location` in `logic/enemies.json`.

## Placement rules

- Guns can be placed anywhere, even before any energy. Logic only counts a gun as usable through `CanShoot`.
- Energy cells must be in the pool whenever guns are.

## Open questions

- Which weapons break wooden barriers?
  - Melee weapons: yes (Rusted Sword / Wooden Club).
  - Throwables: yes. Throwing Daggers work, but throwables need the Dagger Belt (`KnifeBelt_KeyItem`). The belt comes with 3 daggers in vanilla, so `CanThrow = KnifeBelt_KeyItem`.
  - Guns: yes, but they need energy. `CanShoot = @Gun & HasEnergy`; `HasEnergy = EnergyCell | EnergyCell_Half` (half a cell seems enough — verify).
  - So `CanBreakWood = @MeleeWeapon | CanThrow | CanShoot`.
- ~~Shop variants~~: distinct items that unlock in shops after getting/upgrading the original. Separate items; shop slots become locations.
- ~~Evolved weapons~~: only from levelling a weapon to max. Upgrade paths stay vanilla. *Future idea:* option to shuffle evolution targets.

## Lifts, elevators and lever doors (connectors)
- Most lifts are **one-way until used**: they only work from their starting end (where the car sits when the
  level loads); after one ride they work both ways. Logic treats every lift as one-way from its start end.
- **Lever doors** open from the lever side only; once open they're a two-way shortcut. Logic: one-way.
- Example (player-confirmed): crypt elevator (88,-1560) from the crypt floor up to z 801; a lever at the top
  opens a door out to an already-visited area.
- Sources: `logic/connectors.json` (hand-entered), `logic/connectors.learned.json` (from the position trail via
  `tools/learn-links.mjs`, direction = first ride). Planned: `data/probe/cmd_traversal_census.lua.txt` on a
  throwaway file lists every lift/lever; a lift car's position at load = its start end.
- Randomizer note: never place a required item so the only way back out is a lift that hasn't been unlocked
  from its start end (soft-lock check).

## Flesh walls (Deimpo) — 2026-11-27
Only the base throwing daggers, coated with the Acid Vial, destroy the flesh masses.
Macro @FleshWall = AcidVial & KnifeBelt_KeyItem.
It's used for:
- entry to 400/420/450 MAUS and 750_SZ_MAUS2;
- Puwema's Lens (Peha);
- the Wujomiod and Usunha temple fights.

The Dagger Belt comes with 3 daggers, so the belt alone implies having daggers.
To test: pick up the Acid Vial BEFORE the Dagger Belt and check that the coating still applies when the belt arrives.

## Teleports and the 1-dash Underworld loop (player, 2026-11-27)
- Wing Altars (the atlas "areaname-altar" landmarks) are the general teleporters.
  - Touching one activates it, and you can warp between activated altars.
  - The Isle of Neasied altar at the top of the island is reachable with 1 air dash.
  - The Verdant Hollow altar was used to warp back to the Isle.
- Crystal Monuments only save and go to Umbada's shop (and back).
- The 1-dash loop:
  1. Isle plateau (1 dash), then the cave and Secret Door 09.
  2. Stairs down to the Halls Shrouded in Darkness save point.
  3. Elevator down to the Isle Underworld (700_SZ_GR).
  4. Drop down to the Forgotten Dungeon (740_SZ_Prison).
  5. Drop down again to Verdant Hollow (780_SZ_Depths), also reachable by falling down the well.
  6. Out through the Verdant Hollow Wing Altar, or the elevator back up to the Isle Underworld (not directly connected to the first one).
- For the randomizer: these drops are one-way. The way back is the Verdant Hollow altar, so that altar has to be reachable from where the drops land.
- Isle Wing Altar plateau: a lever-operated gate means the first visit is only by teleport (from another activated altar).
  Once up there, the lever opens the gate back to the areas below. Chef Gagi's Grilled Fish (meal 05) event is up there.

## Chests: the contents are the locations (player decision 2026-11-27)
- Opening a chest isn't randomized. What gets shuffled is the item(s) inside, so each chest's contents are its location(s).
- A chest's location is gated by what opens the chest:
  - nothing (plain Chest_C);
  - Knights Key (Chest_Knights);
  - Raiders Key (Chest_Raiders);
  - Brass Key (Brass_Sci_Chest);
  - Merchant Chest Key (Chest_Merchant).
- The census lists chest contents as separate pickup actors sitting inside the chest, e.g.:
  - King's Crest is in Chest_Knights_2;
  - the HP Increase Necklace is in Chest10_2 (Chest 008);
  - the Bind Resist Charm is in Chest4_2 (Chest 077).
  The route builder attaches such a pickup to its chest's stop (within 1.5 m) instead of making a separate check, so it inherits the chest's key requirement.

## Tower of Knowledge (player, 2026-11-27)
- Tower opens = Azure Torch + all 3 Gargoyle beacons lit (events TowerBeacon1-3):
  1. up the stairs from the Silver Ratty Bug mimic (1 dash);
  2. up the long stairs above the Grave Guardian crypt entrance (2 dashes from a nearby ledge);
  3. after the Dagoom fight (behind all of Obmuer).
- Only the Azure Torch is reachable outside before the Tower opens; the rest of 310_LIB_exterior needs @TowerOpen.
- Floor-model check (Secret Door 03): the model's shortcut drop from the plateau into the cave is blocked by a real wall
  between that cliff and the crypt / cave route. Known limitation, left for in-game collision checks later.

## Principle: area entry = how you physically get there, not "you hold the item that's normally found there"
In vanilla, holding the Acid Vial implies you've been through the Tower, because the Necronomicon drops it.
A randomizer can hand you the Acid Vial in sphere 1. So every area's entry rule must spell out the physical route.
- Deimpo (400/420/450, plus 750 below it): @FleshWall & @TowerOpen. The flesh-wall entrance is only reachable through the Tower.
- Bosses and other events are fine as tokens (MausoleumBosses, JosamiLord, PowerTowers, Dagoom). They aren't shuffled, and their stops carry their location's requirement.
- To audit (item-only entries):
  - 775_JigekiTemple (needs only the 3 Jigeki keys: where is the temple?);
  - 760_Dekanima (Ros Orb alternatives without a location);
  - 140 shop isle (StoneDuckShopUnlock is the access itself, OK);
  - 210_AQ (Slates; the location is already Dash>=2).
- Deimpo's Isle side (player, 2026-11-27): the checks just south of Deimpo (Roasted Poultry 28, Baked Lobster 30, Eggs 18/19, Secret Doors 24/26, Jigeki key (top), ...) are behind a normal ONE-WAY door that only opens from inside Deimpo. So they correctly need @FleshWall & @TowerOpen.
- Isle well to Verdant Hollow (player, 2026-11-27): the stones on the well are a breakable cover (Wellcover_Breakable, HP-based, no story flag).
  To verify on a fresh file: is it just a wooden cover that any weapon breaks?
  The drop lands you in water, so the rest of Verdant Hollow still needs >= 1 wind dash either way.
- Forgotten Dungeon: Unholy Bone and Orbewa Egg 37 are inside locked cells and need a cell key, probably Prison key 1F (Chest 079).
