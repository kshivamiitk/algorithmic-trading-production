"""Reference strategy worker.

Runs outside the request/response dashboard process. It consumes a normalised
candle feed, evaluates an SMA crossover, and submits signed order intents to the
QuantFlow execution boundary. Paper mode is the default and the dashboard still
performs every pre-trade check.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
import sqlite3
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, TypedDict


class Candle(TypedDict):
    timestamp: str
    close: float


Signal = Literal["BUY", "SELL", "HOLD"]


@dataclass(frozen=True)
class Config:
    execution_url: str
    feed_url: str
    shared_secret: str
    user_id: str
    strategy_id: str
    symbol: str = "NIFTYBEES"
    exchange: str = "NSE"
    mode: Literal["paper", "live"] = "paper"
    fast_window: int = 20
    slow_window: int = 50
    allocation_rupees: float = 300_000
    interval_seconds: int = 15
    state_path: str = "/data/runner.sqlite3"

    @classmethod
    def from_env(cls) -> "Config":
        required = ["QUANTFLOW_EXECUTION_URL", "QUANTFLOW_FEED_URL", "EXECUTION_ENGINE_TOKEN", "QUANTFLOW_USER_ID", "QUANTFLOW_STRATEGY_ID"]
        missing = [key for key in required if not os.getenv(key)]
        if missing:
            raise RuntimeError(f"Missing required environment variables: {', '.join(missing)}")
        mode = os.getenv("STRATEGY_MODE", "paper")
        if mode not in {"paper", "live"}:
            raise RuntimeError("STRATEGY_MODE must be paper or live")
        return cls(
            execution_url=os.environ["QUANTFLOW_EXECUTION_URL"],
            feed_url=os.environ["QUANTFLOW_FEED_URL"],
            shared_secret=os.environ["EXECUTION_ENGINE_TOKEN"],
            user_id=os.environ["QUANTFLOW_USER_ID"],
            strategy_id=os.environ["QUANTFLOW_STRATEGY_ID"],
            symbol=os.getenv("STRATEGY_SYMBOL", "NIFTYBEES"),
            exchange=os.getenv("STRATEGY_EXCHANGE", "NSE"),
            mode=mode,  # type: ignore[arg-type]
            fast_window=int(os.getenv("STRATEGY_FAST_WINDOW", "20")),
            slow_window=int(os.getenv("STRATEGY_SLOW_WINDOW", "50")),
            allocation_rupees=float(os.getenv("STRATEGY_ALLOCATION_RUPEES", "300000")),
            interval_seconds=int(os.getenv("STRATEGY_INTERVAL_SECONDS", "15")),
            state_path=os.getenv("STRATEGY_STATE_PATH", "/data/runner.sqlite3"),
        )


def configure_logging() -> None:
    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(message)s")


def log(event: str, **fields: object) -> None:
    logging.info(json.dumps({"event": event, "time": int(time.time()), **fields}, separators=(",", ":")))


def sma(values: list[float], window: int) -> float:
    if window <= 0 or len(values) < window:
        raise ValueError("not enough values for moving average")
    return sum(values[-window:]) / window


def crossover_signal(candles: list[Candle], fast: int, slow: int) -> Signal:
    if fast >= slow:
        raise ValueError("fast window must be smaller than slow window")
    if len(candles) < slow + 1:
        return "HOLD"
    closes = [float(candle["close"]) for candle in candles]
    previous_fast = sma(closes[:-1], fast)
    previous_slow = sma(closes[:-1], slow)
    current_fast = sma(closes, fast)
    current_slow = sma(closes, slow)
    if previous_fast <= previous_slow and current_fast > current_slow:
        return "BUY"
    if previous_fast >= previous_slow and current_fast < current_slow:
        return "SELL"
    return "HOLD"


class StateStore:
    def __init__(self, path: str) -> None:
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.connection = sqlite3.connect(path)
        self.connection.execute("PRAGMA journal_mode=WAL")
        self.connection.execute("CREATE TABLE IF NOT EXISTS emissions (client_order_id TEXT PRIMARY KEY, emitted_at INTEGER NOT NULL)")
        self.connection.commit()

    def claim(self, client_order_id: str) -> bool:
        cursor = self.connection.execute(
            "INSERT OR IGNORE INTO emissions(client_order_id, emitted_at) VALUES(?, ?)",
            (client_order_id, int(time.time())),
        )
        self.connection.commit()
        return cursor.rowcount == 1


def fetch_candles(url: str, timeout: float = 8) -> list[Candle]:
    request = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "quantflow-strategy-runner/1.0"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        payload = json.load(response)
    candles = payload.get("candles") if isinstance(payload, dict) else payload
    if not isinstance(candles, list):
        raise ValueError("price feed must return a candles array")
    return [{"timestamp": str(item["timestamp"]), "close": float(item["close"])} for item in candles]


def make_client_order_id(config: Config, candle: Candle, signal: Signal) -> str:
    source = f"{config.user_id}|{config.strategy_id}|{candle['timestamp']}|{signal}"
    return "qf_" + hashlib.sha256(source.encode()).hexdigest()[:29]


def submit_intent(config: Config, payload: dict[str, object], timeout: float = 10) -> dict[str, object]:
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode()
    timestamp = str(int(time.time()))
    signature = hmac.new(config.shared_secret.encode(), timestamp.encode() + b"." + raw, hashlib.sha256).hexdigest()
    request = urllib.request.Request(
        config.execution_url,
        data=raw,
        method="POST",
        headers={"Content-Type": "application/json", "X-QF-Timestamp": timestamp, "X-QF-Signature": signature},
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.load(response)


def run_once(config: Config, state: StateStore) -> None:
    candles = fetch_candles(config.feed_url)
    signal = crossover_signal(candles, config.fast_window, config.slow_window)
    latest = candles[-1]
    log("signal_evaluated", strategy_id=config.strategy_id, signal=signal, candle=latest["timestamp"])
    if signal == "HOLD":
        return
    client_order_id = make_client_order_id(config, latest, signal)
    if not state.claim(client_order_id):
        log("duplicate_suppressed", client_order_id=client_order_id)
        return
    price = latest["close"]
    quantity = max(1, int(config.allocation_rupees // price))
    payload: dict[str, object] = {
        "clientOrderId": client_order_id,
        "userId": config.user_id,
        "strategyId": config.strategy_id,
        "symbol": config.symbol,
        "exchange": config.exchange,
        "side": signal,
        "quantity": quantity,
        "estimatedPrice": price,
        "orderType": "MARKET",
        "mode": config.mode,
    }
    result = submit_intent(config, payload)
    log("intent_submitted", client_order_id=client_order_id, mode=config.mode, result=result)


def main() -> None:
    configure_logging()
    config = Config.from_env()
    state = StateStore(config.state_path)
    failures = 0
    log("runner_started", strategy_id=config.strategy_id, mode=config.mode)
    while True:
        try:
            run_once(config, state)
            failures = 0
            time.sleep(config.interval_seconds)
        except (urllib.error.URLError, TimeoutError, ValueError, RuntimeError) as error:
            failures += 1
            delay = min(60, 2 ** min(failures, 6))
            log("runner_error", error=type(error).__name__, detail=str(error), retry_seconds=delay)
            time.sleep(delay)


if __name__ == "__main__":
    main()
