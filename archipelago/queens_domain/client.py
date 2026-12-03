"""Queen's Domain Archipelago client.

The game mod (QDRouteLink) and this client talk through three files in the mod's data folder:
  pickups.jsonl  written by the mod: one line per location collected (level/actor, spawned class, NPC reward ...)
  seed.json      written here on connect: what each of this slot's locations holds (local item or another player's)
  inbox.jsonl    written here: items received from the server, numbered, for the mod to hand out exactly once
"""
import asyncio
import json
import os
import typing

from CommonClient import ClientCommandProcessor, CommonContext, get_base_parser, gui_enabled, logger, server_loop
from NetUtils import ClientStatus, NetworkItem

from .data_loader import world_data
from .rules import dnf

GAME = "Queen's Domain"


def default_data_dir() -> str:
    base = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~/.local/share")
    return os.path.join(base, "QDRoute")


class LocationMatcher:
    """Maps the mod's log lines to location ids, using the same keys the overlay uses."""
    # runtime copies of placed pickups, logged under their class: Knight Ekonta hands you a copy of his sword
    ALIASES = {"spawn/Knight_RustySwordPickup_C": "100_GR/Knight_RustySwordPickup_2",
               "spawn/TridentKey_02_BP_C": "evolve/TridentKeyTrident_Item",
               "spawn/JarHammerTreasure_Pickup_C": "evolve/JarHammer_Item"}

    def __init__(self):
        data = world_data()
        # actor key -> groups of location ids; a group is one physical spot (all parts of a split chest/boss drop)
        self.by_key: typing.Dict[str, typing.List[typing.List[int]]] = {}
        self.event_flags: typing.Dict[str, typing.List[str]] = {}
        for l in data["locations"]:
            base = l["key"].split("#")[0]
            for a in dict.fromkeys(l["game"]["actors"]):
                if l["event"]:
                    self.event_flags.setdefault(a, []).extend(l["flags"])
                elif l["id"] is not None and l["reachable"]:
                    groups = self.by_key.setdefault(a, [])
                    if groups and groups[-1][0] == base:
                        groups[-1][1].append(l["id"])
                    else:
                        groups.append((base, [l["id"]]))

    def match(self, line: dict, checked: typing.Set[int]) -> typing.Tuple[typing.List[int], typing.List[str]]:
        level, actor = line.get("level", ""), line.get("actor", "")
        if line.get("kind") == "npcreward-offered":
            return [], []
        key = f"spawn/{line.get('class', actor)}" if level == "spawn" else f"{level}/{actor}"
        key = self.ALIASES.get(key, key)
        # the same actor can belong to several spots (a reward NPC that spawns the same class each time, an item
        # listed on two stops): the first spot that is still open gets the check
        for _, ids in self.by_key.get(key, []):
            if not all(i in checked for i in ids):
                return ids, self.event_flags.get(key, [])
        return [], self.event_flags.get(key, [])


class QDCommandProcessor(ClientCommandProcessor):
    def _cmd_datadir(self, path: str = "") -> bool:
        """Show or set the folder where the game mod reads and writes its files."""
        if path:
            self.ctx.data_dir = path
        self.output(f"Mod data folder: {self.ctx.data_dir}")
        return True


class QDContext(CommonContext):
    game = GAME
    items_handling = 0b111  # every item, including our own and the start inventory, goes through the inbox
    command_processor = QDCommandProcessor

    def __init__(self, server_address: typing.Optional[str], password: typing.Optional[str], data_dir: str):
        super().__init__(server_address, password)
        self.data_dir = data_dir
        self.matcher = LocationMatcher()
        self.offset = 0
        self.flags: typing.Set[str] = set()
        self.slot_data: dict = {}
        self.inbox_written = 0
        self.goal_sent = False

    async def server_auth(self, password_requested: bool = False):
        if password_requested and not self.password:
            await super().server_auth(password_requested)
        await self.get_username()
        await self.send_connect()

    def path(self, name: str) -> str:
        return os.path.join(self.data_dir, name)

    def on_package(self, cmd: str, args: dict):
        if cmd == "Connected":
            self.slot_data = args.get("slot_data", {})
            self.offset = self._load_offset()
            asyncio.create_task(self.send_msgs([{"cmd": "LocationScouts", "locations": list(self.missing_locations | self.checked_locations), "create_as_hint": 0}]))
        elif cmd == "LocationInfo":
            self._write_seed(args["locations"])
        elif cmd == "ReceivedItems":
            self._write_inbox()

    # ---------------------------------------------------------------- files for the mod
    def _write_seed(self, infos: typing.List[NetworkItem]):
        items = {i["id"]: i for i in world_data()["items"]}
        placements = {}
        for n in infos:
            if n.player == self.slot:
                it = items.get(n.item)
                placements[n.location] = {"local": True, "item": it["name"] if it else str(n.item),
                                          "assets": it["assets"] if it else [], "grants": it["grants"] if it else [],
                                          "counts": it["counts"] if it else {}}
            else:
                placements[n.location] = {"local": False, "player": self.player_names.get(n.player, str(n.player)),
                                          "item": self.item_names.lookup_in_slot(n.item, n.player)}
        loc_by_id = {l["id"]: l for l in world_data()["locations"] if l["id"] is not None}
        out = {"format": 1, "game": GAME, "seed": self.server_seed_name, "slot": self.auth, "slot_data": self.slot_data,
               "placements": [{"location": lid, **self._location_fields(loc_by_id[lid]), **p}
                              for lid, p in placements.items() if lid in loc_by_id]}
        os.makedirs(self.data_dir, exist_ok=True)
        with open(self.path("seed.json"), "w", encoding="utf-8") as f:
            json.dump(out, f, indent=1)
        logger.info(f"Wrote seed.json for {len(out['placements'])} locations.")

    @staticmethod
    def _location_fields(loc: dict) -> dict:
        # what the game mod needs to find the location: its actors, shop key or spawner, and the vanilla drop it replaces
        items = {i["name"]: i for i in world_data()["items"]}
        v = loc.get("vanilla") or {}
        assets = v.get("assets") or (items.get(v.get("name"), {}).get("assets") if v.get("name") else None) or []
        return {"key": loc["key"], "kind": loc.get("kind"), "actors": loc["game"].get("actors", []), "game": loc["game"],
                "vanilla_assets": assets, "pos": [loc["x"], loc["y"], loc["z"]] if loc.get("x") is not None else None}

    def _write_inbox(self):
        items = {i["id"]: i for i in world_data()["items"]}
        os.makedirs(self.data_dir, exist_ok=True)
        with open(self.path("inbox.jsonl"), "w", encoding="utf-8") as f:  # rewritten whole: the mod keys on "index"
            for index, n in enumerate(self.items_received):
                it = items.get(n.item, {})
                f.write(json.dumps({"index": index, "item": it.get("name", str(n.item)), "assets": it.get("assets", []), "grants": it.get("grants", []),
                                    "counts": it.get("counts", {}), "from": self.player_names.get(n.player, ""),
                                    # found in our own world: the mod already handed it out when it swapped the location
                                    "found_here": n.player == self.slot and n.location > 0}) + "\n")
        self.inbox_written = len(self.items_received)

    def _load_offset(self) -> int:
        try:
            with open(self.path(f"ap_offset_{self.server_seed_name}_{self.slot}.txt")) as f:
                return int(f.read().strip() or 0)
        except (OSError, ValueError):
            return 0

    def _save_offset(self):
        with open(self.path(f"ap_offset_{self.server_seed_name}_{self.slot}.txt"), "w") as f:
            f.write(str(self.offset))

    # ---------------------------------------------------------------- reading the mod's log
    async def watch(self):
        while not self.exit_event.is_set():
            await asyncio.sleep(1.0)
            if not self.slot or not os.path.exists(self.path("pickups.jsonl")):
                continue
            new_checks: typing.List[int] = []
            with open(self.path("pickups.jsonl"), "rb") as f:
                f.seek(self.offset)
                for raw in f:
                    if not raw.endswith(b"\n"):
                        break  # the mod is still writing this line
                    self.offset += len(raw)
                    try:
                        line = json.loads(raw)
                    except ValueError:
                        continue
                    ids, flags = self.matcher.match(line, self.checked_locations | set(new_checks))
                    new_checks += [i for i in ids if i in self.missing_locations]
                    self.flags.update(flags)
            if new_checks:
                await self.send_msgs([{"cmd": "LocationChecks", "locations": sorted(set(new_checks))}])
            self._save_offset()
            await self._check_goal()

    async def _check_goal(self):
        if self.goal_sent or not self.slot_data.get("goal_requires"):
            return
        held: typing.Set[str] = set(self.flags)
        counts: typing.Dict[str, int] = {}
        items = {i["id"]: i for i in world_data()["items"]}
        for n in self.items_received:
            it = items.get(n.item)
            if not it:
                continue
            held.update(it["grants"])
            for k, v in it["counts"].items():
                counts[k] = counts.get(k, 0) + v
            if "FlyingSwordChargeRelic" in it["grants"]:
                counts["Dash"] = counts.get("Dash", 0) + 1

        def term(t: str) -> bool:
            if ">=" in t:
                name, need = t.split(">=")
                return counts.get(name, 0) >= int(need)
            return t in held
        if any(all(term(t) for t in clause) for clause in dnf(self.slot_data["goal_requires"], world_data()["macros"])):
            self.goal_sent = True
            await self.send_msgs([{"cmd": "StatusUpdate", "status": ClientStatus.CLIENT_GOAL}])
            logger.info("Goal complete.")


def launch(*args):
    async def main(args):
        ctx = QDContext(args.connect, args.password, args.data_dir)
        ctx.auth = args.name
        ctx.server_task = asyncio.create_task(server_loop(ctx), name="server loop")
        watcher = asyncio.create_task(ctx.watch(), name="pickups watcher")
        if gui_enabled:
            ctx.run_gui()
        ctx.run_cli()
        await ctx.exit_event.wait()
        watcher.cancel()
        await ctx.shutdown()

    import colorama
    parser = get_base_parser(description="Queen's Domain client")
    parser.add_argument("--name", default=None, help="Slot name to connect as.")
    parser.add_argument("--data-dir", default=default_data_dir(), help="Folder the game mod reads and writes.")
    args = parser.parse_args(args)
    colorama.just_fix_windows_console()
    asyncio.run(main(args))
    colorama.deinit()
