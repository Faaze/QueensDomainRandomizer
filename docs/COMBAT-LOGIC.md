# Combat logic: Effective Combat Level (ECL)

Status: design agreed with the player 2026-11-29. Not built yet; checks are still finished first.

## Why

Some checks are fights (bosses, minibosses, mimics such as the Scarlet Mimic, Underworld 10). Movement and keys
say whether you can *reach* them; nothing yet says whether you can reasonably *win*. The PopTracker pack and the
randomizer both need that: the tracker to show a fight as "in logic", the randomizer to avoid putting progression
behind a fight the player can't win yet.

## What counts toward ECL

Player levels aren't tracked, so ECL is built only from items:

- **Meal upgrades eaten.** These are permanent stat boosts. Meat, Fish, Clams, Lobster and Poultry pedestals each
  raise a stat, so count them per stat, not as one total.
- **Best weapon's effective DPS:** damage × attack speed, adjusted for damage type against the target's
  weaknesses or resistances where known. A mastered (evolved) weapon counts at its evolved stats.
- **Offensive and defensive accessories:** amulets, charms, rings and armor-like items that change damage dealt or
  taken. Resist charms count only against enemies that use that status.

## Target side

Each fight check already has a combat tier (`st.combat.tier`, 0–4) from enemy HP. Player ratings override it in
`progression.json` actor_rules `combat_tier`; the Scarlet Mimic is rated 4. The target becomes a required ECL:
the tier plus, where known, the enemy's damage output and any resistances.

## Calibrate low

The logic is rough, so **ECL deliberately underestimates the player.** Someone should never be forced to collect
nearly every meal and a top weapon before a critical progression blocker. In practice:

- Logic requires a modest ECL even for tier 4; the full requirement applies only to optional fights (minibosses
  and mimics with no progression behind them).
- In the randomizer, a progression item may sit behind a fight only when a low-end ECL is enough for that fight.
  Very-high fights hold filler or optional rewards unless the player opts in (for example a "hard combat" setting).
- The PopTracker pack can show a fight as "possible, but hard" between the low and full thresholds.

## Data (read 2026-11-29) → `data/probe/combat_model.json`

Read-only tools: `tools/pak.py`, which reads the game's .pak (v11, uncompressed), `tools/uasset.py`, which reads
tagged properties, and `tools/dump-combat.py`, which writes `data/probe/combat_data.json`. The in-game probes
(weapon_stats.txt, enemy_census.txt, player_balance.txt) supply the values the pak leaves at class defaults.

- **Player.**
  - Attack power is 10 + 0.75 × level + 0.75 × Broiled Meat eaten, times the accessory multipliers.
  - Max HP is 100 + 4 × level + 4 × Roasted Poultry eaten, times the HP% accessories.
  - The other meals: Fish raises attack speed, Clams raise energy/ability rate, Lobster raises ultra charge and
    Pizza raises healing.
- **Weapons (106).**
  - Each has primary/secondary power, AttackAnimSpeed, MaxWeaponLevel (+3% power per level) and damage types
    (Slashing/Blunt/Pierce; the Final Sword is Absolute).
  - Proxy DPS = power × anim speed × (1 + 0.03 × level). It's rough: swing animations differ by weapon family.
  - Examples at max level: Holy Sword Endu 1.30, Soul Bound Endu 1.77, Cestus 1.04, Golem Crusher 4.33, Josami
    Sword 3.12, Wodaso Great Sword 2.86.
- **Accessories (33).**
  - DataTags give the effects.
  - Offense: DamageMultiplier (Attack Power Amulet ×1.25, Attack Power Charm and Knights Crest ×1.1),
    BaseDamageIncrease, AttackSpeedBonus.
  - Defense: DamageReductionPercent (Defense Amulet 25%; Defense Charm, King's Crest and Holy Amulet 10%),
    HPIncreasePercent, AllResistances, RegenPerSecond, HPStealPercent (Josami Amulet 20%).
  - Status resist charms are 50% each.
- **Enemies (185).**
  - Fields: HP, BaseDamage, XP, and Slash/Blunt/Pierce resistance (enum value 0 Normal ×1, 1 More ×1.25,
    2 Less ×0.5, 3 Immune ×0), plus status type and chance.
  - Scarlet Mimic: 900 HP, **218 damage** (5th-highest hit in the game), Weaken on every hit. Weaken halves your
    damage dealt (WeakenDamageReduction −0.5). That matches the player's report.

## Proposed ECL (to calibrate in play)

Two numbers per fight, compared on a log scale so they stay readable:

- **Offense:** time to kill = enemy HP ÷ (attack power × best weapon's proxy DPS × resistance multiplier for its
  damage type × accessory multipliers). Weaken counts as ×0.5 unless the Weaken Resist Crown is held.
- **Defense:** hits survived = max HP × (1 + HP%) ÷ (enemy damage × (1 − damage reduction)).
- A fight is in logic when hits survived ≥ 3 and time to kill ≤ a cap per tier.
  - For checks that guard progression, assume **no** meals, weapon levels or accessories beyond what the logic
    guarantees, and use a generous cap, so the estimate stays low.
  - The full numbers apply only to optional fights and the "hard combat" setting.
- Player level is unknown to the logic; assume a low level for the sphere (to be tuned).

## Weapon XP and player XP mechanics (pak read 2026-11-30)

Source: FS_PlayerChar (EnemyWasDamaged, Generate on Hit Resources, Grant XP Via Resource Gen to Weapon,
GrantXPDirectlyToWeapon, AddXP), PlayerStatsAndUtils.CalculateResourceGenForAttackCost, DaggerChargeLogic.GetDaggerDamage,
PlayerMathFunctions.CalculateLevelWithValues, Player/PlayerBalance (instance values override the class defaults).

- Every attack carries a **resource** amount set by its *cost*, not its damage:
  power-meter seconds spent x 1.0 + power cells x 10 + weapon ability points x 0.5 + dagger cooldown seconds x 0.1; AOE x 0.5.
- On hit: resource x (1 + 0.1 crit + (-0.1) resisted + 0.1 x charge%). Misses give nothing. Each enemy hit counts
  (the once-per-attack GUID check is wired as a no-op).
- The resource is credited to the **item named in the hit** (the damage's AdditionalData): melee hits name the in-hand
  weapon; thrown hits name the throwable. So **thrown/ranged damage never gives melee weapon XP**. The throwable gets the
  XP itself (it has no level, so it is wasted); only the GemsAndBatteries item category is skipped explicitly.
  The same resource also feeds Ultra charge (all hits) and Grimoire ink.
- Weapon XP = resource x 1.5 (Resource Conversion To Weapon XP) x (1 + WeaponXPIncrease stat) x (1 + cvar fs.WeaponXPIncrease).
  Items tagged ItemTags.NoWXP block weapon XP.
- Weapon level = floor(XP / (100 x weapon XPPerWeaponLevelMult)), linear, stored level capped at MaxWeaponLevel - 1
  (most weapons MaxWeaponLevel 25). A full-meter Rusted Greatsword hit (PowerMeterTime 4.0) = ~6 XP, ~17 hits per level.
- Weapon XP Potion / orb: in-hand weapon gets 100 x XPPerWeaponLevelMult x 2.5 (WeaponXPOrbAmount) = 2.5 levels.
- Player XP: enemy XPReward x (1 + XPIncrease stat) x (1 + in-hand item XPIncrease), floored; ItemTags.NoXP blocks it.
  Level from PlayerBalance XPCurve (per-level requirements 200, 250, 300, ...).

Randomizer use: these are the knobs for weapon/player XP scaling options (e.g. a weapon-XP multiplier so masteries
are reachable in a shuffled run, or crediting thrown hits to the in-hand weapon).
