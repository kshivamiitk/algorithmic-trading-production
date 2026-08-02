"""Offline SMA crossover backtest for QuantFlow strategy candles.

This script does not call the QuantFlow execution API and cannot place orders.
It reuses the runner's signal function against historical candles and simulates
long-only fills at candle close.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path
from typing import TypedDict

from runner import Candle, crossover_signal


class Trade(TypedDict):
    entry_time: str
    exit_time: str
    entry_price: float
    exit_price: float
    quantity: int
    pnl: float
    return_pct: float


@dataclass(frozen=True)
class BacktestResult:
    starting_capital: float
    ending_capital: float
    net_pnl: float
    return_pct: float
    trades: list[Trade]
    open_position: dict[str, object] | None


def load_candles(path: Path) -> list[Candle]:
    payload = json.loads(path.read_text())
    raw_candles = payload.get("candles") if isinstance(payload, dict) else payload
    if not isinstance(raw_candles, list):
        raise ValueError("Input must be a JSON array or an object with a candles array")
    candles = [{"timestamp": str(item["timestamp"]), "close": float(item["close"])} for item in raw_candles]
    if not candles:
        raise ValueError("Input contains no candles")
    return candles


def run_backtest(candles: list[Candle], fast: int, slow: int, capital: float) -> BacktestResult:
    cash = capital
    position_qty = 0
    entry_price = 0.0
    entry_time = ""
    trades: list[Trade] = []

    for index in range(len(candles)):
        history = candles[: index + 1]
        signal = crossover_signal(history, fast, slow)
        candle = candles[index]
        price = float(candle["close"])

        if signal == "BUY" and position_qty == 0:
            quantity = int(cash // price)
            if quantity <= 0:
                continue
            position_qty = quantity
            entry_price = price
            entry_time = candle["timestamp"]
            cash -= quantity * price
        elif signal == "SELL" and position_qty > 0:
            proceeds = position_qty * price
            pnl = (price - entry_price) * position_qty
            cash += proceeds
            trades.append({
                "entry_time": entry_time,
                "exit_time": candle["timestamp"],
                "entry_price": round(entry_price, 4),
                "exit_price": round(price, 4),
                "quantity": position_qty,
                "pnl": round(pnl, 2),
                "return_pct": round((price - entry_price) / entry_price * 100, 2),
            })
            position_qty = 0
            entry_price = 0.0
            entry_time = ""

    last_price = float(candles[-1]["close"])
    ending_capital = cash + position_qty * last_price
    open_position = None
    if position_qty > 0:
        open_position = {
            "entry_time": entry_time,
            "entry_price": round(entry_price, 4),
            "last_price": round(last_price, 4),
            "quantity": position_qty,
            "unrealised_pnl": round((last_price - entry_price) * position_qty, 2),
        }
    return BacktestResult(
        starting_capital=capital,
        ending_capital=round(ending_capital, 2),
        net_pnl=round(ending_capital - capital, 2),
        return_pct=round((ending_capital - capital) / capital * 100, 2),
        trades=trades,
        open_position=open_position,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Backtest QuantFlow's SMA crossover strategy on historical candles.")
    parser.add_argument("input", type=Path, help="JSON file containing candles")
    parser.add_argument("--fast", type=int, default=20)
    parser.add_argument("--slow", type=int, default=50)
    parser.add_argument("--capital", type=float, default=300000)
    args = parser.parse_args()

    result = run_backtest(load_candles(args.input), args.fast, args.slow, args.capital)
    win_trades = [trade for trade in result.trades if trade["pnl"] > 0]
    summary = {
        "starting_capital": result.starting_capital,
        "ending_capital": result.ending_capital,
        "net_pnl": result.net_pnl,
        "return_pct": result.return_pct,
        "trade_count": len(result.trades),
        "win_rate_pct": round(len(win_trades) / len(result.trades) * 100, 2) if result.trades else 0,
        "open_position": result.open_position,
        "trades": result.trades,
    }
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
