# Queen's Domain — randomizer / Archipelago findings (2026-11-25)

Everything below was confirmed live in-game on UE4SS **v4.0.0 experimental (build 17, git 52f0bc1d)**
unless marked otherwise. v3.0.1 is backed up in `Binaries\Win64\_ue4ss_v3.0.1_backup\`.

## Proven building blocks

| Need | How | Status |
|---|---|---|
| Detect a location check | Hook `/Game/Blueprints/ItemPickup_Base.ItemPickup_Base_C:Pickup` (or `GrantItemsAndActivate`). `self` is the pickup actor (stable level path, e.g. `100_GR.100_GR:PersistentLevel.Herb_Item_BP3_5`). Covers world pickups, NPC gifts (Rusted Sword = `Knight_RustySwordPickup_C`), and grimoire rewards. | Proven (spy) |
| Change what a pickup gives | `pickup.ItemsToGrant` is a `TMap<TSoftObjectPtr<FS_ItemData>, int>`. On v4: `key = KismetSystemLibrary:Conv_ObjectToSoftObjectReference(itemData)`, `map:Add(key, count)`, `map:Remove(oldKey)`. The pickup popup and inventory both show the new item; the ground model stays the original. | Proven (herb → Iron Fruit) |
| Read what a pickup gives | `map:ForEach(function(k, v) ... KismetSystemLibrary:Conv_SoftObjectReferenceToObject(k:get()) ... v:get() end)`. Soft-pointer userdata has no Lua methods of its own. | Proven |
| Give an item quietly | `FindFirstOf("FS_Cheats_C"):GiveItem("HealingHerb|2")` — arg is the item's **primary asset name** (`FS_Item` type) with optional `|count`; calls `SaveFunctions.AddItemToInventory`. No popup. | Proven (v3.0.1) |
| Give an item with full presentation | Spawn the item's pickup class and call `Pickup(false)`: `GameplayStatics:BeginDeferredActorSpawnFromClass(pawn, cls, xf, 1, pawn)` with `xf` 1 m in front of the camera at scale 0.01, set `TransientPickup = true`, `FinishSpawningActor`, then `actor:Pickup(false)`. Class = item data's `"Drop BP / Fallback Visual BP"` (e.g. `Herb_Item_BP_C`). This mirrors `Grimoire_Logic_C:SpawnPickup` + `DoNextPickupGrant`. | Proven |
| Change the ground model | `pickup.PickupGraphics:SetStaticMesh(mesh)` + `SetRelativeScale3D(scale)`, both taken from the new item's pickup class template `<Class>:PickupGraphics_GEN_VARIABLE`. The class is on the item data as `"Pickup BP"` (weapons, e.g. `WoodClub_Pickup_C`) **or** `"Drop BP / Fallback Visual BP"` (consumables, e.g. `IronFruit_Pickup_Bp_C`) — check both. Always copy the scale, or the model inherits the old pickup's (grimoire → tiny pineapple). The hold-up animation already follows `ItemsToGrant`. | Proven (grimoire → Iron Fruit, sword → Wood Club) |
| NPC hand-overs | The knight's sword exists as **two** `Knight_RustySwordPickup_C` actors (level-placed `_2` + one spawned at runtime in `Ruins_Level_00`); swap both. The knight visibly holds whatever the pickup shows — keep this, it's charming. His dialogue still says "rusted blade" (text change = open item). | Proven |
| Swap an enemy | `spawner.EnemyData = <EnemyData asset>` then `spawner:RespawnEnemy()` (destroys current enemy, spawns `EnemyData.EnemyBP` with the spawner's wander/home/behaviour, clears dead save state). For the randomizer: set `EnemyData` at level load, before the first spawn. Original = `spawner:GetClass():GetCDO().EnemyData`. 415 spawners, ~60+ enemy data types. | Proven (RattyBugger → Ribber) |
| Wind dash count | Named save data `WindGemsAcquired` (one per dash). | Confirmed by player |
| Item catalogue | 388 `FS_ItemData_C` assets → `data/item_data_assets.txt`. | Extracted |

## Grimoire

- Flow: `Open` → `KeyboardConfirmPressed(text)` → `HasPasswordBeenUsed` → `HashPassword` → `FindPasswordEntry` →
  `Submit(text, accepted)` → `DoAcceptedAnimation` / `DoRejectAnimation`. Text is upper-cased.
- Rewards: `ItemsToSequentialGrant` (array of `FS_ItemData`) → `SpawnPickup(item)` (uses item's `"Pickup BP"` field,
  which many items, e.g. HealingHerb, leave unset) → `Pickup(false)`.
- Codes are stored hashed. Custom commands: hook `Submit` / `KeyboardConfirmPressed` (both return nothing).

## Rules learned the hard way

1. **Never hook a function that returns a value** on v3.0.1 — UE4SS overwrote the return (all grimoire codes failed).
   v4 changelog says this is fixed; still prefer void functions. The spy skips Is/Has/Get/Find/Can/Try/Hash… names.
2. **Never blanket-dump properties of core engine objects** (game instance etc.) — crashed the game in UE4SS
   (access violation reading 0x42). Read named properties only.
3. Remove spy hooks when the spy turns off (done: `UnregisterHook` on toggle-off).
4. Calling a UFunction with an out-param needs a table placeholder: `fn(arg, {})`, result in `tbl.ParamName`.
6. **Actors in unloaded streaming levels report location (0,0,0).** Distance searches must skip them (or check the level is visible) — otherwise "nearest" picks things in other areas.
5. `SaveFunctions_C` helper calls (e.g. `AddItemToInventory`) made from Blueprint bytecode don't trigger UE4SS hooks
   reliably — hook the pickup actor instead.

## Pak / Blueprint code

FModel (Settings → serialize script bytecode) exports Blueprint code as JSON; `tools/kismet_decode.py <json> <Function> [startOffset] [count]`
prints readable bytecode. Exports so far live in `data/pak/`.

## Open items

- Stable location IDs: pickups have GUIDs (`HasValidGUID`, `GUIDs`); use those (or level path) as AP location keys.
- Prevent double-grant on reload: `SavableActorItems` / `RestoreGrantedItemsFromSave` in save data.
- Chests, shops, NPC multi-rewards, meal tickets: confirm each funnels through `ItemPickup_Base_C` or needs its own hook.
- Items whose pickup class has special behaviour (key items, upgrades, wind gems) — test presentation per category.

## Shop stock (pak read 2026-11-28, `Blueprints/Shop/Shop` → data/probe/shop_stock.json)
- 74 entries. Each has Price, BaseStock / bInfiniteStock, RequiredProgression (0–4, the shopkeeper level raised by the duck figurines; ShopFunctions reads NSDs ShopkeepUnlock1–4. Level 0 = shop open (Stone Duck); player 2026-11-28: handing in the Silver Duck brought the level 1 set. Levels 2–4 presumably Gold, Mechanical, Secret ducks — unconfirmed), an optional RequiredNSD, and an optional **UnlockItem**.
- **UnlockItem = the listing only shows while that item is in your inventory** (ShopFunctions.IsShopEntryUnlocked → GetInventoryCount). Selling or spending the item hides the listing.
  - **Reinforced Jar Club (10c) needs the Symbol of Jigeki (JarHammerTreasure_Data, a sellable treasure).** Sell the Symbol before buying the club and the club can no longer be bought. Buy the club first.
  - Sturdy Trident (10c) needs the Ruby Trident Key (TridentKey_02) in inventory: buy it while you still hold the key.
  - Other weapon-upgrade listings need the base weapon held (Bronze Great Morning Star ← JigekiGMS, Gilded Leaf Blade / Ring of Wind ← Puwema Rapier, Black Steel Greataxe ← Forest Flame Axe, Scaled Greatsword ← Wodaso Greatsword, Silver Longhammer ← Sipeha Long Hammer, Holy Sword Unok Replica ← Secret Sword, evolved Rusted Sword / Spear / Wood Club…); throwing-weapon refills need that throwing weapon; the 6 rune charms need the Rune Vision Charm (plus an NSD each).
- Randomizer: one-time (non-infinite) entries are locations; an UnlockItem is an item requirement for the location, and a sellable UnlockItem is a missable in vanilla (the client could keep the listing unlocked once seen).
- One-time entries by level: L0 Sacred Necklace, Strength Charm, Protection Charm, Morning Star, Needle Rapier, Simple Axe, Cestus, + the UnlockItem weapon listings; Blood Key Stone (needs note ReadNote_AQR_SZ_GreenRoomNote_1); L1 Brutal Amulet, Warding Amulet, Diamond Blade, Spiked Buckler; L2 Silver Bangle, Trident Key - Amethyst, Lantern, Occult Warhammer, Vampiric Scimitar; L3 Plasma Sword, Heavy Rifle, Small Energy Cell; L4 rune charms.

## Erma, Matron of the Deep (Orbewa egg hand-ins) (pak read 2026-11-28)
- Fishwife_NPC_BP in 200_AQ, upper temple (~635, -15212, 1455); reached after Dagoom (player). The level has 50 egg displays, and there are 50 Orbewa Egg pickups.
- RewardList (cumulative eggs handed in, save data FishWifeTotalEggs / FishWifeQuestRewardCount): 1 → Grilled Fish meal pickup; 5 → coin reward; 12 → Jewelled Golden Fish (treasure); 22 → Baked Lobster meal + Steamed Clams meal; 34 → Holy Amulet; 50 → Whale King Crown. At 50, FishWifeQuestDone is set (quest-state manager swaps her to the post-quest state; a Fishwife ghost actor exists nearby).
- Logic: these are 7 event locations requiring "Dagoom & Egg>=N". Egg>=N counts collected Orbewa Egg locations (route stops carry counts.Egg; build-route / overlay understand any "Name>=N" counted token).
- Randomizer: eggs become a counted item in the pool (keep all 50 or the thresholds' max in the pool); turn-ins check the count of egg items received, not egg locations.
- Treacherous Sea Prince (WhalePrince_Spawner_2, 200_AQ next to Erma, 2000 HP miniboss): RequireNamedSaveDataToSpawn FishWifeQuestDone ≥ 1, i.e. it only appears after the 50-egg hand-in. Player: probably part of her memento quest.
