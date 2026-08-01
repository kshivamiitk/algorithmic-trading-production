import unittest
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from runner import crossover_signal, make_client_order_id, Config


def candles(values):
    return [{"timestamp": str(index), "close": value} for index, value in enumerate(values)]


class StrategyTests(unittest.TestCase):
    def test_buy_crossover(self):
        values = [10, 10, 10, 10, 10, 10, 9, 9, 9, 12]
        self.assertEqual(crossover_signal(candles(values), 3, 6), "BUY")

    def test_insufficient_history_holds(self):
        self.assertEqual(crossover_signal(candles([1, 2, 3]), 2, 5), "HOLD")

    def test_client_order_id_is_deterministic(self):
        config = Config("x", "y", "z", "user", "strategy")
        candle = {"timestamp": "2026-08-01T09:30:00+05:30", "close": 241.2}
        self.assertEqual(make_client_order_id(config, candle, "BUY"), make_client_order_id(config, candle, "BUY"))


if __name__ == "__main__":
    unittest.main()
