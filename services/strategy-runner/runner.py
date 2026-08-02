"""QuantFlow SMA strategy worker.

The worker calculates signals but cannot place broker orders directly. It sends
signed intents to the QuantFlow control plane, which repeats every risk check.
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
from datetime import datetime, timezone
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
    market_data_url: str = ""
    symbol: str = "NIFTYBEES"
    exchange: str = "NSE"
    product: str = "CNC"
    order_type: Literal["MARKET", "LIMIT"] = "LIMIT"
    mode: Literal["paper", "live"] = "paper"
    fast_window: int = 20
    slow_window: int = 50
    allocation_rupees: float = 10_000
    interval: str = "15minute"
    lookback_days: int = 30
    poll_seconds: int = 30
    state_path: str = "/data/runner.sqlite3"

    @classmethod
    def from_env(cls) -> "Config":
        required = ["QUANTFLOW_EXECUTION_URL", "EXECUTION_ENGINE_TOKEN", "QUANTFLOW_USER_ID", "QUANTFLOW_STRATEGY_ID"]
        missing = [key for key in required if not os.getenv(key)]
        if missing:
            raise RuntimeError(f"Missing required environment variables: {', '.join(missing)}")
        mode = os.getenv("STRATEGY_MODE", "paper")
        if mode not in {"paper", "live"}:
            raise RuntimeError("STRATEGY_MODE must be paper or live")
        market_data_url = os.getenv("QUANTFLOW_MARKET_DATA_URL", "")
        feed_url = os.getenv("QUANTFLOW_FEED_URL", "")
        if mode == "live" and not market_data_url:
            raise RuntimeError("QUANTFLOW_MARKET_DATA_URL is required in live mode")
        if not market_data_url and not feed_url:
            raise RuntimeError("Configure QUANTFLOW_MARKET_DATA_URL or QUANTFLOW_FEED_URL")
        order_type = os.getenv("STRATEGY_ORDER_TYPE", "LIMIT")
        if order_type not in {"MARKET", "LIMIT"}:
            raise RuntimeError("STRATEGY_ORDER_TYPE must be MARKET or LIMIT")
        if mode == "live" and order_type != "LIMIT":
            raise RuntimeError("The live pilot requires STRATEGY_ORDER_TYPE=LIMIT")
        product = os.getenv("STRATEGY_PRODUCT", "CNC")
        if mode == "live" and product != "CNC":
            raise RuntimeError("The live pilot requires STRATEGY_PRODUCT=CNC")
        return cls(
            execution_url=os.environ["QUANTFLOW_EXECUTION_URL"],
            feed_url=feed_url,
            shared_secret=os.environ["EXECUTION_ENGINE_TOKEN"],
            user_id=os.environ["QUANTFLOW_USER_ID"],
            strategy_id=os.environ["QUANTFLOW_STRATEGY_ID"],
            market_data_url=market_data_url,
            symbol=os.getenv("STRATEGY_SYMBOL", "NIFTYBEES"),
            exchange=os.getenv("STRATEGY_EXCHANGE", "NSE"),
            product=product,
            order_type=order_type,  # type: ignore[arg-type]
            mode=mode,  # type: ignore[arg-type]
            fast_window=int(os.getenv("STRATEGY_FAST_WINDOW", "20")),
            slow_window=int(os.getenv("STRATEGY_SLOW_WINDOW", "50")),
            allocation_rupees=float(os.getenv("STRATEGY_ALLOCATION_RUPEES", "10000")),
            interval=os.getenv("STRATEGY_INTERVAL", "15minute"),
            lookback_days=int(os.getenv("STRATEGY_LOOKBACK_DAYS", "30")),
            poll_seconds=int(os.getenv("STRATEGY_POLL_SECONDS", "30")),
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
        self.connection.execute("CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
        self.connection.commit()

    def claim(self, client_order_id: str) -> bool:
        cursor = self.connection.execute(
            "INSERT OR IGNORE INTO emissions(client_order_id, emitted_at) VALUES(?, ?)",
            (client_order_id, int(time.time())),
        )
        self.connection.commit()
        return cursor.rowcount == 1

    def position_quantity(self) -> int:
        row = self.connection.execute("SELECT value FROM state WHERE key = 'position_quantity'").fetchone()
        return int(row[0]) if row else 0

    def set_position_quantity(self, quantity: int) -> None:
        self.connection.execute(
            "INSERT INTO state(key, value) VALUES('position_quantity', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (str(max(0, quantity)),),
        )
        self.connection.commit()


def fetch_candles(url: str, timeout: float = 8) -> list[Candle]:
    request = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "quantflow-strategy-runner/1.0"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        payload = json.load(response)
    candles = payload.get("candles") if isinstance(payload, dict) else payload
    if not isinstance(candles, list):
        raise ValueError("price feed must return a candles array")
    return [{"timestamp": str(item["timestamp"]), "close": float(item["close"])} for item in candles]


def signed_post(url: str, shared_secret: str, payload: dict[str, object], timeout: float = 10) -> dict[str, object]:
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode()
    timestamp = str(int(time.time()))
    signature = hmac.new(shared_secret.encode(), timestamp.encode() + b"." + raw, hashlib.sha256).hexdigest()
    request = urllib.request.Request(
        url,
        data=raw,
        method="POST",
        headers={"Content-Type": "application/json", "X-QF-Timestamp": timestamp, "X-QF-Signature": signature},
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.load(response)


def fetch_strategy_market(config: Config, state: StateStore) -> tuple[list[Candle], int, float]:
    if not config.market_data_url:
        return fetch_candles(config.feed_url), state.position_quantity(), config.allocation_rupees
    payload: dict[str, object] = {
        "userId": config.user_id,
        "strategyId": config.strategy_id,
        "mode": config.mode,
        "interval": config.interval,
        "lookbackDays": config.lookback_days,
    }
    result = signed_post(config.market_data_url, config.shared_secret, payload)
    raw_candles = result.get("candles")
    if not isinstance(raw_candles, list):
        raise ValueError("market-data endpoint did not return candles")
    candles = [{"timestamp": str(item["timestamp"]), "close": float(item["close"])} for item in raw_candles]
    strategy = result.get("strategy") if isinstance(result.get("strategy"), dict) else {}
    allocation = float(strategy.get("allocationRupees", config.allocation_rupees))
    return candles, int(result.get("positionQuantity", 0)), allocation


def make_client_order_id(config: Config, candle: Candle, signal: Signal) -> str:
    source = f"{config.user_id}|{config.strategy_id}|{candle['timestamp']}|{signal}"
    return "qf_" + hashlib.sha256(source.encode()).hexdigest()[:29]


def submit_intent(config: Config, payload: dict[str, object], timeout: float = 10) -> dict[str, object]:
    return signed_post(config.execution_url, config.shared_secret, payload, timeout)


def candle_is_complete(candle: Candle, interval: str) -> bool:
    interval_seconds = {
        "minute": 60, "3minute": 180, "5minute": 300, "10minute": 600,
        "15minute": 900, "30minute": 1800, "60minute": 3600,
    }.get(interval)
    if interval_seconds is None:
        return True
    try:
        timestamp = datetime.fromisoformat(candle["timestamp"])
        if timestamp.tzinfo is None:
            timestamp = timestamp.replace(tzinfo=timezone.utc)
        return datetime.now(timezone.utc).timestamp() >= timestamp.timestamp() + interval_seconds
    except ValueError:
        return False


def run_once(config: Config, state: StateStore) -> None:
    candles, position_quantity, allocation_rupees = fetch_strategy_market(config, state)
    if config.market_data_url:
        candles = [candle for candle in candles if candle_is_complete(candle, config.interval)]
    if not candles:
        raise ValueError("price feed returned no completed candles")
    signal = crossover_signal(candles, config.fast_window, config.slow_window)
    latest = candles[-1]
    log("signal_evaluated", strategy_id=config.strategy_id, signal=signal, candle=latest["timestamp"], position_quantity=position_quantity)
    if signal == "HOLD" or (signal == "BUY" and position_quantity > 0) or (signal == "SELL" and position_quantity <= 0):
        return
    client_order_id = make_client_order_id(config, latest, signal)
    if not state.claim(client_order_id):
        log("duplicate_suppressed", client_order_id=client_order_id)
        return
    price = latest["close"]
    quantity = int(allocation_rupees // price) if signal == "BUY" else position_quantity
    if quantity <= 0:
        log("signal_skipped", reason="allocation_below_one_share", price=price, allocation_rupees=allocation_rupees)
        return
    payload: dict[str, object] = {
        "clientOrderId": client_order_id,
        "userId": config.user_id,
        "strategyId": config.strategy_id,
        "symbol": config.symbol,
        "exchange": config.exchange,
        "side": signal,
        "quantity": quantity,
        "estimatedPrice": price,
        "orderType": config.order_type,
        "signalTimestamp": latest["timestamp"],
        "mode": config.mode,
    }
    result = submit_intent(config, payload)
    order = result.get("order") if isinstance(result.get("order"), dict) else {}
    if config.mode == "paper" and order.get("status") == "COMPLETE":
        state.set_position_quantity(position_quantity + quantity if signal == "BUY" else position_quantity - quantity)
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
            time.sleep(config.poll_seconds)
        except (urllib.error.URLError, TimeoutError, ValueError, RuntimeError) as error:
            failures += 1
            delay = min(60, 2 ** min(failures, 6))
            detail = str(error)
            if isinstance(error, urllib.error.HTTPError):
                try:
                    detail = error.read().decode()
                except Exception:
                    pass
            log("runner_error", error=type(error).__name__, detail=detail, retry_seconds=delay)
            time.sleep(delay)


if __name__ == "__main__":
    main()
