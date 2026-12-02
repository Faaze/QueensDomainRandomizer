"""Requirement expressions -> Archipelago access rules.

Every requirement in the data is an OR of ANDs: "A & B | C & Dash>=3 | @Macro".
  Token      an item or event flag
  Name>=N    a counted item (Egg, Skull, RaiderNecklace, MealTicket, Throwable, Book)
  Dash>=N    N Wind Gems, which only work once Holy Sword Endu is held; holding Akunra counts as 10
  @Macro     expands to the macro's expression
"""
import re
from typing import Callable, Dict, Iterable, List, Set, Tuple

from BaseClasses import CollectionState

_COUNT = re.compile(r"^(\w+)>=(\d+)$")
_SKULLS = re.compile(r"^Skulls(\d+)$")


def normalize(term: str) -> str:
    m = _SKULLS.match(term)
    return f"Skull>={m.group(1)}" if m else term


def dnf(expr: str, macros: Dict[str, str], depth: int = 0) -> List[List[str]]:
    if not expr or not expr.strip():
        return [[]]
    out: List[List[str]] = []
    for alt in expr.split("|"):
        acc: List[List[str]] = [[]]
        for raw in alt.split("&"):
            t = raw.strip()
            if not t:
                continue
            sub = dnf(macros.get(t[1:], ""), macros, depth + 1) if t.startswith("@") and depth < 8 else [[normalize(t)]]
            acc = [a + b for a in acc for b in sub]
        out.extend(sorted(set(c)) for c in acc)
    return out


class RuleCompiler:
    """Turns requirement strings into CollectionState checks for one player."""

    def __init__(self, player: int, macros: Dict[str, str], items: Iterable[dict], flags: Set[str], alt_routes: bool = True):
        self.player = player
        self.alt_routes = alt_routes   # AltRoutes: movement-only shortcuts, in logic unless the casual logic level is chosen
        self.macros = macros
        self.flags = flags
        self.providers: Dict[str, List[str]] = {}      # token -> item names that grant it
        self.weights: Dict[str, List[Tuple[str, int]]] = {}  # counted name -> (item name, amount per copy)
        for it in items:
            for g in it["grants"]:
                self.providers.setdefault(g, []).append(it["name"])
                if g == "FlyingSwordChargeRelic":
                    self.weights.setdefault("Dash", []).append((it["name"], 1))
            for k, v in it["counts"].items():
                self.weights.setdefault(k, []).append((it["name"], v))

    def term(self, t: str) -> Callable[[CollectionState], bool]:
        p = self.player
        if t == "AltRoutes":
            return (lambda state: True) if self.alt_routes else (lambda state: False)
        m = _COUNT.match(t)
        if m:
            name, need = m.group(1), int(m.group(2))
            weights = self.weights.get(name, [])
            if not weights:
                return lambda state: False
            if name == "Dash":
                endu = self.providers.get("FlyingSword", [])
                akunra = self.providers.get("AkunraDashes", []) if need <= 10 else []  # holding Akunra: exactly 10 dashes
                return lambda state: (bool(akunra) and state.has_any(akunra, p)) or (state.has_any(endu, p) and sum(state.count(i, p) * w for i, w in weights) >= need)
            return lambda state: sum(state.count(i, p) * w for i, w in weights) >= need
        is_flag = t in self.flags
        prov = self.providers.get(t, [])
        if is_flag and prov:
            return lambda state: state.has(t, p) or state.has_any(prov, p)
        if is_flag:
            return lambda state: state.has(t, p)
        if prov:
            return lambda state: state.has_any(prov, p)
        return lambda state: False  # nothing grants it (logic still unknown): never satisfied

    def compile(self, expr: str) -> Callable[[CollectionState], bool]:
        clauses = dnf(expr, self.macros)
        if any(len(c) == 0 for c in clauses):
            return lambda state: True
        compiled = [[self.term(t) for t in c] for c in clauses]
        if len(compiled) == 1:
            only = compiled[0]
            return lambda state: all(f(state) for f in only)
        return lambda state: any(all(f(state) for f in c) for c in compiled)
