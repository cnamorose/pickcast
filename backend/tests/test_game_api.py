"""'판매자의 하루' 게임 데이터(scripts/build_game.py)와 API(game_api.py)를 확인한다."""
import importlib.util
import json
import shutil
import tempfile
import unittest
from pathlib import Path

import pandas as pd
from fastapi import HTTPException

from backend.app.game_api import CATEGORIES, GAME_PATH, RULES, category_of, game, get_game

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "build_game.py"
spec = importlib.util.spec_from_file_location("build_game", SCRIPT)
build_game = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build_game)


def visit(kinds):
    return pd.DataFrame({"event": kinds, "timestamp": range(len(kinds)), "itemid": [1] * len(kinds)})


class ScriptTest(unittest.TestCase):
    def test_visit_type(self):
        self.assertEqual(build_game.visit_type(visit(["view", "addtocart", "transaction", "view"])), "buy")
        self.assertEqual(build_game.visit_type(visit(["view", "addtocart", "view", "view"])), "cart_leave")
        self.assertEqual(build_game.visit_type(visit(["view", "view", "view", "view"])), "browse")
        # 담지 않고 샀거나, 산 뒤에 담았거나, 조회로 시작하지 않으면 쓰지 않는다
        self.assertIsNone(build_game.visit_type(visit(["view", "transaction", "view", "view"])))
        self.assertIsNone(build_game.visit_type(visit(["view", "transaction", "addtocart", "view"])))
        self.assertIsNone(build_game.visit_type(visit(["addtocart", "view", "view", "view"])))

    def test_compress_keeps_order_and_span(self):
        game_times = build_game.compress([0, 5, 600, 610], arrive=10.0, stay=8.0)
        self.assertEqual(game_times[0], 10.0)
        self.assertAlmostEqual(game_times[-1], 18.0, places=1)
        self.assertEqual(game_times, sorted(game_times))
        # 긴 간격(595초)이 짧은 간격(5초)보다 길지만, 몇 배로 눌려 있다
        gaps = [b - a for a, b in zip(game_times, game_times[1:])]
        self.assertGreater(gaps[1], gaps[0])
        self.assertLess(gaps[1] / gaps[0], 10)

    def test_compress_single_event(self):
        self.assertEqual(build_game.compress([0], arrive=3.0, stay=8.0), [3.0])


class GameApiTest(unittest.TestCase):
    def test_category_is_fixed_and_known(self):
        keys = {c["key"] for c in CATEGORIES}
        self.assertEqual(category_of(461686), category_of(461686))
        self.assertEqual({category_of(item) for item in range(1, 500)}, keys)

    def test_missing_file_is_404(self):
        directory = Path(tempfile.mkdtemp())
        try:
            with self.assertRaises(HTTPException) as caught:
                game(directory / "none.json")
            self.assertEqual(caught.exception.status_code, 404)
        finally:
            shutil.rmtree(directory)

    def test_repository_game(self):
        data = get_game()
        self.assertEqual(data["rules"], RULES)
        self.assertEqual(len(data["rounds"]), build_game.ROUNDS)
        self.assertEqual([r["ai"] for r in data["rounds"]], RULES["round_ai"])
        for r in data["rounds"]:
            self.check_round(r)

    def check_round(self, r):
        customers = r["customers"]
        self.assertEqual(len(customers), sum(build_game.COUNTS.values()))
        self.assertEqual([c["type"] for c in customers].count("buy"), build_game.COUNTS["buy"])
        transactions = 0
        for customer in customers:
            times = [s["t"] for s in customer["steps"]]
            self.assertEqual(times, sorted(times))
            self.assertTrue(0 <= customer["arrive"] <= customer["leave"] < build_game.CUSTOMER_SECONDS)
            kinds = [s["event"] for s in customer["steps"]]
            if customer["type"] == "buy":
                self.assertLess(kinds.index("addtocart"), kinds.index("transaction"))
            else:
                self.assertNotIn("transaction", kinds)
            for step in customer["steps"]:
                self.assertTrue(all(0 <= c["probability"] <= 1 for c in step["candidates"]))
                if step["event"] == "transaction":
                    transactions += 1
                    # 산 직후에는 산 상품이 후보에서 빠진다
                    self.assertNotIn(step["item_id"], [c["item_id"] for c in step["candidates"]])
        self.assertEqual(sum(r["orders_by_category"].values()), transactions)
        # 마지막 주문도 라운드가 끝나기 전에 포장할 시간이 남는다
        last_order = max(s["t"] for c in customers for s in c["steps"] if s["event"] == "transaction")
        self.assertLess(last_order, RULES["round_seconds"] - 15)

    def test_rounds_use_different_customers(self):
        # 라운드마다 다른 손님이다: 같은 기록(실제 시각과 상품의 순서)이 두 라운드에 함께 나오지 않는다
        data = json.loads(GAME_PATH.read_text(encoding="utf-8"))
        signatures = [
            {tuple((e[1], e[2], e[3]) for e in c["events"]) for c in r["customers"]} for r in data["rounds"]
        ]
        self.assertFalse(signatures[0] & signatures[1])


if __name__ == "__main__":
    unittest.main()
