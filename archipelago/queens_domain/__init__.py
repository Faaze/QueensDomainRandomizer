"""Queen's Domain for Archipelago.

Locations, items and rules come from data/world.json, which is generated from the same project data the
standalone randomizer and the tracker pack use (randomizer/export-ap.mjs)."""
import re
from typing import Any, Dict, List, Mapping

from BaseClasses import Item, ItemClassification, Location, LocationProgressType, Region, Tutorial
from worlds.AutoWorld import WebWorld, World
from worlds.LauncherComponents import Component, Type, components, launch_subprocess

from .data_loader import world_data
from .options import QueensDomainOptions
from .rules import RuleCompiler

# weapon masteries the vanilla route itself needs: kept in logic when masteries are excluded
_KEEP_MASTERY = re.compile(r"TridentKeyTrident|Master: Trident|FlyingSword")
_KEEP_MASTERED = re.compile(r"Mastered_(TridentKeyTrident|FlyingSword)$")

GAME = "Queen's Domain"


def _launch_client(*args):
    from .client import launch
    launch_subprocess(launch, name="Queen's Domain Client", args=args)


components.append(Component("Queen's Domain Client", func=_launch_client, component_type=Type.CLIENT, game_name=GAME))
FILLER = "Coin Pouch"

_CLASS = {
    "progression": ItemClassification.progression,
    "progression_skip_balancing": ItemClassification.progression_skip_balancing,
    "useful": ItemClassification.useful,
    "filler": ItemClassification.filler,
}
_GOALS = {1: "ending1", 2: "ending2", 3: "ending3", 4: "ending4"}


class QueensDomainItem(Item):
    game = GAME


class QueensDomainLocation(Location):
    game = GAME


class QueensDomainWeb(WebWorld):
    theme = "stone"
    tutorials = [Tutorial(
        "Multiworld Setup Guide",
        "How to set up Queen's Domain for Archipelago.",
        "English",
        "setup_en.md",
        "setup/en",
        ["Faaze"],
    )]


def _item_table() -> Dict[str, dict]:
    return {i["name"]: i for i in world_data()["items"]}




_REWARD_KINDS = {"shop", "boss", "miniboss", "enemy", "npc", "skull_reward", "memento", "mastery"}


def _mod_swaps(loc: dict) -> bool:
    """Same test as randomizer/lib/fill.mjs modSwaps: a pickup that lies in a level, not a runtime reward."""
    if loc["kind"] in _REWARD_KINDS or loc["game"].get("drop"):
        return False
    return any(not a.startswith(("spawn/", "evolve/", "event:")) for a in loc["game"].get("actors", []))

class QueensDomainWorld(World):
    """Washed up on the Isle of Neasied, you search for your father through an interconnected world of tombs,
    sunken temples and shadow realms. Every pickup, chest, boss drop, NPC reward and shop listing is a check."""

    game = GAME
    web = QueensDomainWeb()
    options_dataclass = QueensDomainOptions
    options: QueensDomainOptions
    topology_present = False

    item_name_to_id = {i["name"]: i["id"] for i in world_data()["items"]}
    location_name_to_id = {l["name"]: l["id"] for l in world_data()["locations"] if not l["event"] and l["reachable"]}
    item_name_groups = {
        "Wind Gems": {"Wind Gem"},
        "Seal Breakers": {i["name"] for i in world_data()["items"] if "Seal Breaker" in i["name"]},
        "Trident Keys": {i["name"] for i in world_data()["items"] if "Trident Key" in i["name"]},
        "Lenses": {i["name"] for i in world_data()["items"] if i["name"].endswith("Lens")},
        "Data Modules": {i["name"] for i in world_data()["items"] if i["name"].startswith("Data Module")},
    }
    location_name_groups = {a["name"]: {l["name"] for l in world_data()["locations"] if l["area"] == a["key"] and not l["event"] and l["reachable"]}
                            for a in world_data()["areas"]}

    def generate_early(self) -> None:
        data = world_data()
        self.goal_key = _GOALS[self.options.goal.value]
        goal_req = data["goals"][self.goal_key]["requires"]
        self.goal_requires = goal_req
        levels = data["goalLevels"].get(self.goal_key)
        self.goal_levels = set(levels) if levels else None

    # ------------------------------------------------------------------ helpers
    def create_item(self, name: str) -> QueensDomainItem:
        info = _item_table()[name]
        return QueensDomainItem(name, _CLASS[info["classification"]], info["id"], self.player)

    def get_filler_item_name(self) -> str:
        return FILLER

    def _locked_vanilla(self, loc: dict) -> bool:
        if self.options.akunra == self.options.akunra.option_altar and loc["vanilla"] and "SecretSword" in _item_table()[loc["vanilla"]]["grants"]:
            return True
        if self.options.flight == self.options.flight.option_vanilla and loc["vanilla"] and "SkullFlight" in _item_table()[loc["vanilla"]]["grants"]:
            return True
        if self.options.swap_scope == self.options.swap_scope.option_placed and loc["vanilla"] and not _mod_swaps(loc):
            return True
        return loc["kind"] == "shop" and self.options.shop == self.options.shop.option_vanilla

    def _excluded(self, loc: dict) -> bool:
        tags = loc["tags"]
        o = self.options
        if loc["kind"] == "shop" and o.shop == o.shop.option_exclude:
            return True
        if o.masteries == o.masteries.option_exclude and not _KEEP_MASTERY.search(loc["key"] + " " + loc["name"]):
            # mastery rewards and the shop listings a mastery unlocks; the Trident's and the Flying Sword's stay in
            if loc["kind"] == "mastery" or any(not _KEEP_MASTERED.match(m) for m in re.findall(r"Mastered_\w+", loc.get("requires") or "")):
                return True
        if "count_gated" in tags and o.long_quests == o.long_quests.option_exclude:
            return True
        if "hard_fight" in tags and (o.hard_fights == o.hard_fights.option_exclude or (o.hard_fights == o.hard_fights.option_late and loc["depth"] < 0.5)):
            return True
        if o.optional_areas == o.optional_areas.option_exclude and self.goal_levels and loc["level"] and loc["level"] not in self.goal_levels:
            return True
        return False

    # ------------------------------------------------------------------ world steps
    def create_regions(self) -> None:
        data = world_data()
        menu = Region("Menu", self.player, self.multiworld)
        self.multiworld.regions.append(menu)
        regions: Dict[str, Region] = {}
        for a in data["areas"]:
            r = Region(a["name"], self.player, self.multiworld)
            regions[a["key"]] = r
            self.multiworld.regions.append(r)
            menu.connect(r)

        flags = {f for l in data["locations"] for f in l["flags"]}
        items = data["items"]
        if self.options.akunra == self.options.akunra.option_no_boost:  # Akunra is only a sword: it no longer counts as 10 dashes
            items = [dict(it, grants=[g for g in it["grants"] if g != "AkunraDashes"]) for it in items]
        self.rules = RuleCompiler(self.player, data["macros"], items, flags,
                                  alt_routes=self.options.logic_level == self.options.logic_level.option_standard,
                                  combat=self.options.combat_logic.current_key)
        self.locked: List[tuple] = []
        self.check_count = 0
        for l in data["locations"]:
            region = regions[l["area"]]
            if not l["event"] and l["reachable"]:
                loc = QueensDomainLocation(self.player, l["name"], l["id"], region)
                loc.access_rule = self.rules.compile(l["requires"])
                if self._locked_vanilla(l):
                    self.locked.append((loc, l["vanilla"]))
                elif self._excluded(l):
                    # no progression here; useful items may go (a strict EXCLUDED would need one filler item per
                    # such location, more than this pool has once shops and optional areas are both excluded)
                    loc.item_rule = lambda item: not item.advancement
                region.locations.append(loc)
                self.check_count += 1
            # every flag a location sets becomes an event, collected wherever that location is reached
            for f in l["flags"]:
                ev = QueensDomainLocation(self.player, f"{l['name']} [{f}]", None, region)
                ev.access_rule = self.rules.compile(l["requires"])
                ev.place_locked_item(QueensDomainItem(f, ItemClassification.progression, None, self.player))
                region.locations.append(ev)

        goal = self.rules.compile(self.goal_requires)
        self.multiworld.completion_condition[self.player] = goal

    def create_items(self) -> None:
        data = world_data()
        pool: List[str] = []
        for l in data["locations"]:
            if not l["event"]:
                pool.append(l["vanilla"])  # items of locations left out of the world stay in the pool
        for loc, name in self.locked:
            pool.remove(name)
            loc.place_locked_item(self.create_item(name))
        # one item per open location: trim filler (never progression) until the counts match
        open_slots = self.check_count - len(self.locked)
        start = {name: n for name, n in self.options.start_inventory.value.items()}
        travel = {0: [], 1: ["Travel Crystal"], 2: ["Pigeon Fossil"], 3: ["Travel Crystal", "Pigeon Fossil"]}[self.options.start_travel.value]
        for name in travel:
            if name in pool:   # handed out at the start, its location gets filler
                pool.remove(name)
                pool.append(FILLER)
                self.multiworld.push_precollected(self.create_item(name))
        for name, n in start.items():
            for _ in range(n):
                if name in pool:
                    pool.remove(name)
                    pool.append(FILLER)
        surplus = len(pool) - open_slots
        if surplus > 0:
            for cls in ("filler", "useful"):
                for name in sorted(set(pool), key=lambda x: (x != FILLER, x)):
                    while surplus > 0 and name in pool and _item_table()[name]["classification"] == cls:
                        pool.remove(name)
                        surplus -= 1
        while len(pool) < open_slots:
            pool.append(FILLER)
        self.multiworld.itempool += [self.create_item(n) for n in pool]

    def pre_fill(self) -> None:
        # Knight Ekonta's gift is the only check before the wooden barricade: it holds one of our melee weapons
        gift = next((l for l in world_data()["locations"] if "100_GR/Knight_RustySwordPickup_2" in l["game"].get("actors", [])), None)
        if not gift or gift["id"] is None:
            return
        loc = self.multiworld.get_location(gift["name"], self.player)
        if loc.item:
            return
        kinds = {"starter"} if self.options.knight_gift == self.options.knight_gift.option_starter else {"starter", "melee"}
        weapons = {i["name"] for i in world_data()["items"] if i.get("weapon") in kinds}
        choices = [it for it in self.multiworld.itempool if it.player == self.player and it.name in weapons]
        if not choices:
            return
        it = self.random.choice(choices)
        self.multiworld.itempool.remove(it)
        loc.place_locked_item(it)

    def fill_slot_data(self) -> Mapping[str, Any]:
        return {
            "goal": self.goal_key,
            "goal_requires": self.goal_requires,
            "data_built": world_data()["built"],
            **self.options.as_dict("flight", "akunra", "knight_gift", "swap_scope", "start_travel", "death_save", "logic_level", "combat_logic", "long_quests", "shop", "masteries", "hard_fights", "optional_areas", "death_link"),
            "player_xp": [1, 1.5, 2, 3][self.options.player_xp.value],
            "weapon_xp": [1, 1.5, 2, 3, 5][self.options.weapon_xp.value],
        }
