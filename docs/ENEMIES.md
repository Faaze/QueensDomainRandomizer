# Enemy randomization — classification draft (2026-11-25)

The data is in `logic/enemies.json`: 185 enemy types from 415 spawners. Per type it records family, count, HP, the Boss
flag, respawn/kill limits, behaviour modes in use, levels, and the proposed category.
**The categories are a first pass from names and data — please correct them.**

## How the game encodes behaviour

`EnemySpawner.BehaviourMode` (enum `EnemyBehaviourMode`) can be:

| Value | Name |
|---|---|
| 0 | Default |
| 1 | No AI |
| 2 | Trap Mode 0 |
| 3 | Trap Mode 1 |
| 4 | Trap Mode 2 |
| 5 | Trap Mode 3 |

What a trap mode does is defined **per enemy family**. For one family Trap Mode 1 might mean "drop from the ceiling";
for another it might mean "burst out of the water". So an ambush is the pair (family, trap mode).

**Rule:**
- A spawner in **Default** mode can take any enemy from the same pool.
- A spawner in a **Trap** or **No AI** mode only swaps within the **same family**, keeping its mode.
  - Alternatively, it is converted to Default and loses the ambush. That could be an option.

## Proposed pools

| Pool | Types | Notes |
|---|---|---|
| `ground_melee` | 65 | Boners, crawlers, cockers, ratties, ribbers, robots, knights, golems, slimes, spiders, wasp-deer… The main shuffle pool. |
| `ground_ranged` | 8 | Archers, arbalists, gunners, crossbow garglers. Could merge into ground_melee. |
| `flying` | 18 | Everything on `FlyingEnemyBase` (bats, dragonflies, mantas, flying robots, magic book-bugs), plus ballooners and lookers. |
| `water` | 9 | Fishers (jump from water), sea slugs, barnacles. Only swap among water spawners. |
| `disguised` | 9 | Poltergeists (chairs, tables, planters), the disguised Looker, and stone variants (crawler, ribber, archer, spider, fishman). Within-family only. |
| `miniboss` | 35 | `*_Miniboss` types plus named one-offs: Executioner-adjacent uniques, Brass Drill, Lost Librarian, Grave Warden, Undead Knight, Whale Prince… Swap among themselves. |
| `boss` | 19 | Boss flag or known boss: shrine bosses, lords, dragons, whale kings, Necronomicon… Swap among bosses only. The spawner keeps its arena triggers. |
| `treasure_unique` | 15 | Never respawn and/or drop valuables: mimics, gold/sparkle ratty bugs, gold and metal slimes, potion lizers. **Decision needed.** |
| `progression_guard?` | 3 | `Ribber_Boss_00`, `Cocker_Boss_00`, `Fishmaner_Boss_00`: the "Royal" trio in `210_AQ_underground`. These are probably the three guards for a boss door. **Keep vanilla** if confirmed. |
| `scripted` | 2 | Blood-pool fake enemies. Never touch. |
| `final_boss` | 2 | Queen and Sipeha. Never touch. |

## Treasure / non-respawning enemies (mimic question)

Options:
1. **Leave vanilla.** They stay where they are, and their drops stay unrandomized.
2. **Leave the enemy vanilla but make its drop a check** (`OverrideItemDrop` / `ItemDropOverride` on the spawner).
   This is the natural fit for mimics and gold critters.
3. Shuffle them among `treasure_unique` spawners only, each one's drop becoming a check.

The recommendation is option 2 by default and option 3 as a setting.

## Confirmed by player

- **Ambush families:**
  - Giant spiders (`Spider_Base`) drop from above.
  - Homopiscium (`FishManer_Base`) jump out of water.
  - Centipedes (`Ribber_Base`) burst from below.
  - Eye flowers (`Looker*`) are wall-mounted, so they get their own `wall_mounted` pool.
- **Enemy size:** not a concern for now.
- **Mimics, the guard trio and other unique enemies:** their drops become randomized locations (option 2), which makes them required checks.

## Things that need human eyes

- Which families are wall-mounted (barnacles? spikers?), burrow up from underground, or climb down from above?
  These live inside Trap modes, so the per-family rule should cover them. Naming them would help an "ambush-heavy" option.
- Golem variants with Trap modes (Tree Golems use modes 2–4) may be disguised as scenery.
- Poltergeists and the stone variants could become a "disguised" shuffle among themselves if their trap modes are compatible.
- Size and terrain sanity: big ground enemies (Manticore Forest, Large Robot, Snail Bull) in narrow corridors.
  Option: weight swaps by HP/size band.

## Future option: bestiary as checks (from player, 2026-11-25)

- **The option:** each bestiary entry (first kill of an enemy type) becomes an Archipelago location. Default off.
  - Completing the whole bestiary unlocks an endgame secret memento, so this could also be offered as a goal.
- **No entry may ever be locked out.** The enemy randomizer must guarantee every counted enemy type still spawns
  somewhere reachable:
  - Shuffle each pool as a **permutation** of the original assignments, not as independent random picks. Every type
    keeps the same number of spawners, including one-off bosses and minibosses.
  - Exclude types with `DoNotCountForBestiaryTotal` from the requirement.
  - The logic for "Bestiary: X" is "can reach any spawner now holding X, and can damage it" (flying or water enemies
    may need a ranged attack).
- **Detection:** the cheat object has `AddEnemyToBestiary` / `SetEnemyCountInBestiary`, so the bestiary is tracked in
  save data. Find the safe hook (a function that returns nothing) on a throwaway file first.

## Difficulty scaling for randomized enemies (planned)

Problem: a late enemy (e.g. 2,000+ HP, heavy hits) dropped into the Isle (median ~65 HP) means a
fresh character hitting it ~100 times while getting one-shot.

Data we already have (enemies.json `hp`, normal enemies only; bosses/treasure excluded):
| Map prefix | median HP | range |
|---|---|---|
| 100 Isle | 65 | 1–650 |
| 110 Isle crypt | 30 | 1–60 |
| 200/210 | ~105 | 30–2000 |
| 300 | 125 | 30–560 |
| 400–450 | 160–220 | 70–2000 |
| 500 | 400 | 85–1800 |
| 600 | 620 | 250–1800 |
| 700s | 260–800 | 70–2590 |

Plan:
- **Scale to the slot, not the newcomer.** A swapped-in enemy takes the HP budget of the enemy it
  replaced: `newHP = slotOriginalHP × (newType.hp / newType.categoryMedianHP) / (slotType.hp / slotType.categoryMedianHP)`,
  i.e. keep the newcomer's *relative* toughness (a tanky type stays tankier than a frail one) but at
  the local level. Clamp to the slot area's [min, max] normal-enemy HP.
- **Damage scales by the same factor** (area median vs the newcomer's home-area median), clamped.
  Needs research: which fields hold outgoing damage / defence (EnemyData, attack montages, damage
  components) and whether they can be set per spawned actor at runtime.
- **Bosses**: scale to the replaced boss's HP/damage (arena slot), same rule.
- **Option** `enemy_scaling`: `slot` (default) | `area_median` | `off` (chaos).
- **Randomizer caveat:** with weapons shuffled, player damage is no longer tied to area. Later option:
  scale by logic sphere of the slot instead of the vanilla area, since that tracks the gear the player
  can have.
- Also respect XP/drop value? Keep the slot's XP/drops (drops are locations anyway).

Research to-do (throwaway file only): find the HP field on a spawned enemy and test setting it after
`RespawnEnemy()`; find damage/defence fields.

### Findings (scan on a throwaway save, 2026-11-25)
- Live HP is `EnemyBase_C.HP` (float) on the spawned enemy (Mossy Fighter read 60). Settable per enemy.
- Damage and defence are NOT on the enemy: they come from its data asset `EnemyBase_C.Data` (EnemyData:
  `BaseDamage`, Slash/Blunt/Pierce/Fire/Poison/Disease resistances, XPReward, StaggerStacks). That asset is
  shared by every enemy of the type, so editing it changes all of them.
- Plan for per-slot scaling: give the slot's spawner a *copy* of the newcomer's EnemyData
  (StaticConstructObject with the original as template) with scaled HP/BaseDamage/resistances, then
  RespawnEnemy(). Fallback: set `HP` on the spawned enemy only (no damage scaling).
- Offline numbers for every type are already in data/probe/enemy_census.txt (HP, BaseDamage, resistances, XP).

### Write test results (throwaway file, 2026-11-26)
- `EnemyBase_C.HP` is the live health: a Ribber's HP fell 75 -> 53.5 from player hits; setting it to 1 made it die in one hit. Works.
- A private copy of the data asset (`StaticConstructObject(dataClass, /Engine/Transient, name, ..., template=original)`) assigned to
  `enemy.Data` with BaseDamage x5 changed only that enemy (shared asset and other Ribbers unchanged). Player (low HP) died in one hit;
  damage multiplier not measured exactly.
- The enemy also keeps `NativeData` (the C++ side's pointer to the original asset). Set it to the copy as well.
- Health bar: max comes from the data's `HP`, so setting only the live HP shows a nearly-empty bar. Correct way to scale:
  copy.HP = scaled max, copy.BaseDamage/resistances scaled, enemy.Data = enemy.NativeData = copy, enemy.HP = copy.HP,
  done right after spawn (before the first hit).
- Pick the target by the enemy that's actually aggro'd/near the pawn, not "nearest at command time" (two mis-targets).

## Bestiary entries that only appear in boss fights (possibly missable) — 2026-11-27
Found by grouping the atlas's bestiary sources by the spawner each enemy type comes from.
Enemy types whose ONLY source is a boss encounter:
- Necronomicon fight (300_LIB/Necronomicon_Boss_Spawner):
  - NecroZombie_Data (Necrotic Shambler);
  - Necronomicon_Eater_Data, Necronomicon_Eye_Data and Necronomicon_Goat_Data, plus the boss itself.
  - The Rotting Cavern "NecroZombie_MP" shamblers use a different data asset. Whether they fill the same bestiary entry is unconfirmed.
- Queen Siraatsu (600_Castle/Queen_Spawner_BP_2): Queen_Data and Queen_Nude_Data. These are boss phases and fine.
- Black Mage (740_SZ_Prison/Boner_Black_Mage_Spawner_2): BlackFlamingSkull_Data is its summon.
  - It's a normal spawner, so it probably respawns. Verify.

To verify in game:
1. Does the bestiary register an add on sight or on kill?
2. Can the Necronomicon fight be repeated?
3. Does a fast kill skip the add waves?

Randomizer fix options if they're missable:
- Spawn the adds again after the fight (e.g. via an extra spawner in the Library).
- Have the client credit the entry.
- Mark those bestiary checks as excluded when a seed has bestiary checks on.

Enemy-randomizer idea: the boss spawns its adds by class. Swapping those classes, scaled to the area tier, would let the adds be randomized "for fun". This needs the boss's spawn function to be found first.

Player answers (2026-11-27):
- The bestiary records an enemy only on DEFEAT.
- The Necronomicon can't be refought, so its adds are missable unless each one is killed during the fight.
- The Obmuer whale boss fight probably has adds that don't appear anywhere else. Check its spawner the same way.
- Killing a boss credits all of its phases, but probably not the adds you didn't kill.
- Next step: find where the bestiary is written (the kill / "defeated" path in EnemyBase or the bestiary save struct).
  That decides whether the client can grant missed entries.

## Spawner distance rule (found 2026-11-27, Forgotten Dungeon Gleaming Star Lizard)
Enemy "spawners" (e.g. Potion_Lizer_07_C) only create their enemy when the player is between
MinSpawnDistance (5000 = 50 m) and MaxSpawnDistance (10000 = 100 m) away, and they retry while it's out of view (RespawnVisRetryTime).
The enemy despawns beyond PlayerDistanceDespawnCheck (120 m).
If you walk straight onto a spawner that hasn't spawned yet, nothing appears. Back off 50-100 m (out of sight), then come back.
