from dataclasses import dataclass

from Options import Choice, DeathLink, DefaultOnToggle, PerGameCommonOptions, Range, Toggle


class Goal(Choice):
    """Which ending completes the game.
    Ending 1: defeat Queen Siraatsu.
    Ending 2: face the Queen with True Holy Sword Akunra.
    Ending 3: strike the Queen with the Spectral Sword (eight mementos), then banish Sipeha.
    Ending 4: as Ending 3 with the 69-skull ritual done, then devour Sipeha."""
    display_name = "Goal"
    option_ending_1 = 1
    option_ending_2 = 2
    option_ending_3 = 3
    option_ending_4 = 4
    default = 1


class Flight(Choice):
    """Flight (the 30-skull donation reward) opens almost every location.
    vanilla: it stays at the 30-skull donation.
    anywhere: it is shuffled like any other item."""
    display_name = "Flight"
    option_vanilla = 0
    option_anywhere = 1
    default = 0


class Akunra(Choice):
    """True Holy Sword Akunra sets your wind dashes to 10 while you hold it.
    altar: it stays on its altar (after all 8 Sipeha seals and both temple dragons); logic counts the 10 dashes once you have it.
    no_boost: it is shuffled like any other item, and the game mod pins your dashes to your Wind Gem count, so it is only a sword."""
    display_name = "Akunra"
    option_altar = 0
    option_no_boost = 1
    default = 0


class LogicLevel(Choice):
    """standard: every route that works counts, including movement-only shortcuts (4 dashes into Deimpo, one dash
    into the secret underground zones from the start).
    casual: those shortcuts are left out of logic, so the seed expects the intended routes (the flesh wall into Deimpo,
    the Tower beacons, the slates into Obmuer, and the underground zones only once the Tower of Knowledge is open)."""
    display_name = "Logic Level"
    option_standard = 0
    option_casual = 1
    default = 0


class CombatLogic(Choice):
    """Fights that hit hard need combat strength in logic: a strong melee weapon and meals eaten (Broiled Meat for
    attack, Roasted Poultry for max HP, Grilled Fish for ailment resistance). normal: the toughest fights expect a
    top-class weapon and about 15 Meat and 15 Poultry, which also puts them late. relaxed: about two thirds of that.
    off: no combat requirements. Never more than the unrandomized game gives you by that fight."""
    display_name = "Combat Logic"
    option_normal = 0
    option_relaxed = 1
    option_off = 2
    default = 0


class PlayerXP(Choice):
    """Multiplies the experience you gain (player level)."""
    display_name = "Player XP Multiplier"
    option_x1 = 0
    option_x1_5 = 1
    option_x2 = 2
    option_x3 = 3
    default = 0


class WeaponXP(Choice):
    """Multiplies the experience your weapons gain (weapon levels and masteries, Spirit Oil included)."""
    display_name = "Weapon XP Multiplier"
    option_x1 = 0
    option_x1_5 = 1
    option_x2 = 2
    option_x3 = 3
    option_x5 = 4
    default = 0


class StartTravel(Choice):
    """Travel items you start with (taken out of the pool). Neither opens anything new, so logic is unchanged.
    travel_crystal: the Travel Crystal, an unbreakable return to the last Crystal Monument you used.
    pigeon_fossil: the Pigeon Fossil, a teleport to any save point you have used.
    both: both of them."""
    display_name = "Start With Travel Items"
    option_none = 0
    option_travel_crystal = 1
    option_pigeon_fossil = 2
    option_both = 3
    default = 3


class DeathSave(DefaultOnToggle):
    """The game mod saves the moment you die, so items and checks collected since your last rest are kept and the
    game stays in step with the items the server has sent. You still respawn at your last save point."""
    display_name = "Save On Death"


class KnightGift(Choice):
    """Knight Ekonta's gift is the only check before the wooden barricade, so it always holds a melee weapon
    (never a battery weapon).
    any_melee: any melee weapon, an early damage boost is fair game.
    starter: one of the nine rusted/basic weapons, like the vanilla Rusted Short Sword."""
    display_name = "Knight's Gift"
    option_any_melee = 0
    option_starter = 1
    default = 0


class SwapScope(Choice):
    """Which locations the game mod changes.
    placed: only pickups lying in the world (chests, loose items, pedestals); boss, NPC and enemy rewards, mementos,
    masteries and the shop keep their own items. These pickups are the part of the mod tested in game.
    all: every location, including rewards that are spawned at runtime and the shop listings (not yet tested in game)."""
    display_name = "Swap Scope"
    option_placed = 0
    option_all = 1
    default = 1


class LongQuests(Choice):
    """Locations behind collect-N hand-ins (50 eggs, skull donations, 60 meal tickets, full bestiary).
    exclude: they never hold progression. include: they may."""
    display_name = "Long Quests"
    option_exclude = 0
    option_include = 1
    default = 0


class Shop(Choice):
    """Umbada's one-time shop listings.
    shuffle: any item. exclude: filler only. vanilla: unchanged."""
    display_name = "Shop"
    option_shuffle = 0
    option_exclude = 1
    option_vanilla = 2
    default = 0


class Masteries(Choice):
    """Weapon mastery rewards (raising a weapon to level 10) and the shop listings a mastery unlocks. exclude keeps
    required items away from the grind; the Trident and Flying Sword masteries, which the vanilla route needs, stay in."""
    display_name = "Weapon Masteries"
    option_exclude = 0
    option_include = 1
    default = 0


class HardFights(Choice):
    """Optional fights that hit hard (tier 4 or 1500+ HP).
    late: they only hold progression when they sit late in the game anyway. exclude: never. include: always allowed."""
    display_name = "Hard Optional Fights"
    option_late = 0
    option_exclude = 1
    option_include = 2
    default = 0


class OptionalAreas(Choice):
    """Areas the chosen goal never needs (for Ending 1: the Shadow Zone).
    include: normal checks. exclude: filler only, so the seed never sends you there."""
    display_name = "Optional Areas"
    option_include = 0
    option_exclude = 1
    default = 0



@dataclass
class QueensDomainOptions(PerGameCommonOptions):
    goal: Goal
    flight: Flight
    akunra: Akunra
    logic_level: LogicLevel
    combat_logic: CombatLogic
    player_xp: PlayerXP
    weapon_xp: WeaponXP
    start_travel: StartTravel
    death_save: DeathSave
    knight_gift: KnightGift
    swap_scope: SwapScope
    long_quests: LongQuests
    shop: Shop
    masteries: Masteries
    hard_fights: HardFights
    optional_areas: OptionalAreas
    death_link: DeathLink
