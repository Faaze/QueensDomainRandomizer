from . import QDTestBase


class TestEnding1(QDTestBase):
    options = {"goal": "ending_1"}

    def test_endu_gates_dashes(self) -> None:
        self.assertFalse(self.can_reach_location("Isle of Neasied - Cemetery Precipice - Chest 1") and not self.can_reach_location("Isle of Neasied - Knight's Encampment - Jar Club"))


class TestEnding2(QDTestBase):
    options = {"goal": "ending_2"}


class TestEnding3(QDTestBase):
    options = {"goal": "ending_3", "long_quests": "include"}


class TestEnding4(QDTestBase):
    options = {"goal": "ending_4"}


class TestFlightAnywhere(QDTestBase):
    options = {"flight": "anywhere", "shop": "exclude", "optional_areas": "exclude", "hard_fights": "include"}


class TestVanillaShop(QDTestBase):
    options = {"shop": "vanilla"}
