# Player stats, damage and XP (decoded from blueprints + PlayerBalance asset)

Sources: data/pak/*.json (FModel bytecode), data/probe/player_balance.txt, data/probe/xp_curve.txt.

## Attack Power (pause-menu number)
Base = BaseDamage 10 + DamagePerLevel 0.75 x PlayerLevel + Meat_DamageIncrease 0.75 x Broiled Meat count
       + "BaseDamageIncrease" stat (accessories).
Meat counts as 0 while a NoFood-tagged item is equipped.
Full = Base x equipment damage multiplier (accessories)
       x Berserk (+0.10 fruit / +0.25 potion) x Disease penalty (lerped by disease resistance).
Check: level 7 + 1 meat = 10 + 5.25 + 0.75 = 16.

## Damage per hit
hit = FullAttackPower x AttackMult x WeaponPower
WeaponPower = PrimaryAttackPower x (1 + AttackPowerIncreasePerLevel x weaponLevel)  (secondary attack likewise).
Upgraded weapons use PrimaryAttackPower_Upgraded flat. The Final Sword ignores weapon level.
Charge and power-meter spending scale it further. The weapon script's ModifyOutgoingMeleeDamage gets the last say.
Flying-sword and Ultra hits use their own path (Ultra mult 6, FlyingSwordDash_AttackMult).
The enemy side applies Blunt/Pierce/Slash resistance from its EnemyData:
Immune 0, Less 0.5, Normal 1.0, More 1.25.

## Levels and XP
XP needed for level L -> L+1 = XPCurve[L] x XPCurveMult 1.8.
XPCurve: 200,250,300,350,400,450,550,600,650,750,900,1050,1200,1350,1500,1700,...
Steps grow +50 at first, then +250, then +500 per level by the late 30s.
Check: level 7 starts at 1.8 x 1950 = 3510. The next level costs 1.8 x 550 = 990.
At 3539 XP there are 961 XP left. This matches the pause menu.

## Max HP
BaseMaxHP 100, MaxHPPerLevel 4, Chicken_HPIncrease 4 per Roast Chicken.
The exact formula is in PlayerMathFunctions.CalculateMaxHP, which isn't exported yet.
Level 7 with 141 HP doesn't fit 100 + 4L + 4C cleanly.

## Built-in difficulty hook
King Abraon's Crown: EnemyHPMultiplier 2, EnemyDamageMultiplier 2, XPMultiplier 2.
This is a ready-made model for the enemy_scaling and xp_multiplier options.

## Weapon evolutions and breaks (FS_WeaponStats.Evolution; scan: data/probe/weapon_stats.txt, weapon_table.tsv)
At MaxWeaponLevel each weapon turns into its Evolution item.
Evolves into a new weapon at level 10:
- WoodClub -> WoodClubEvolved
- RustySword -> RustedSwordEvolved
- BasicSpear -> BasicSpearEvolved
- FlyingSword (Endu) -> FlyingSwordEvolved
- Rusted_LeafBlade -> PuwemaRapier
- RustedGreatSword -> WodasoGreatSword
- Rusted_LongHammer -> Sipeha_LongHammer
- Rusted_Great_MorningStar -> JigekiGMS
- Rusted_GreatAxe -> ForestFlameAxe

Breaks into a non-weapon item at level 5:
- JarHammer -> JarHammerTreasure (a Jigeki treasure symbol)
- TridentKeyTrident -> TridentKey_02 (one of the trident heads)

Every one of these 11 has a "_Shop" twin (WoodClub_Shop, JarHammer_Shop, TridentKeyTrident_Shop, ...).
The twins have no Evolution, so the shop sells a non-evolving replacement.
That a twin appears in the shop only after its weapon evolves or breaks is not yet confirmed in game.
Weapons with no evolution level to 10 or 25. Pandora levels to 100. Per-level attack gain is +3% for all weapons.
