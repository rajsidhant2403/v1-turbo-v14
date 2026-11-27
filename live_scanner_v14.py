#!/usr/bin/env python3
"""
V14 BUG-FREE LIVE 15M FUTURES SCANNER (5 COINS - IST & USD VPS EDITION)
=======================================================================
- Coins: SOLUSD, ETHUSD, XRPUSD, SUIUSD, BTCUSD
- Timezone: India Standard Time (IST = UTC + 5:30)
- Closed-Candle Entry: Strictly evaluates df.iloc[-2] for new signals
- Real-Time Intrabar Exit: Checks df.iloc[-2] and df.iloc[-1] for SL/TP/BE/Time-Exit
- Smart Slot Risk: 1.50% Risk on Slots 1-2 | 0.75% Risk on Slots 3-5
- State & CSV Persistence: Saves active trades (JSON) and trade history (CSV)
"""

import csv
import json
import time
from datetime import datetime, timezone, timedelta
from itertools import product
from pathlib import Path

import numpy as np
import pandas as pd
import requests

pd.set_option("display.max_columns", 20)
pd.set_option("display.width", 1000)

IST = timezone(timedelta(hours=5, minutes=30))

SYMBOLS = ["SOLUSDT", "ETHUSDT", "XRPUSDT", "SUIUSDT", "BTCUSDT"]
SYMBOL_PRIORITY = {
    "SOLUSDT": 1,
    "ETHUSDT": 2,
    "XRPUSDT": 3,
    "SUIUSDT": 4,
    "BTCUSDT": 5,
}

INTERVAL = "15m"
CALIBRATION_CANDLES = 15000      # ~5 Months recent structure for startup calibration
LIVE_FETCH_CANDLES = 1000        # 1000 candles (>600 needed for exact EMA 600 & slopes)

WALLET_BALANCE = 50000.0
SLOT_1_2_RISK = 0.0150           # 1.5% Risk on 1st & 2nd open trade
SLOT_3_5_RISK = 0.0075           # 0.75% Half-Risk on 3rd, 4th, 5th open trade
MAX_SINGLE_TRADE_LEV = 3.0

TAKER_FEE = 0.0004
MAKER_FEE = 0.0002
SLIPPAGE_RATE = 0.0002

EMA_21 = 21
EMA_34 = 34
EMA_55 = 55
EMA_200 = 200
EMA_600 = 600
SUPERTREND_PERIOD = 10
SUPERTREND_MULT = 3.0
FAST_RSI_PERIOD = 7
ADX_PERIOD = 14

MAX_BARS_IN_TRADE = 44
COOLDOWN_BARS = 2

OUTPUT_DIR = Path("output_scalp")
LIVE_LOG_FILE = OUTPUT_DIR / "live_signals_v14.csv"
ACTIVE_STATE_FILE = OUTPUT_DIR / "active_trades_v14.json"


def to_usd(symbol: str) -> str:
    return symbol.replace("USDT", "USD")


def to_ist_str(dt_val, include_sec: bool = False) -> str:
    if isinstance(dt_val, pd.Timestamp):
        dt_ist = dt_val.tz_convert(IST) if dt_val.tzinfo else dt_val.tz_localize(timezone.utc).tz_convert(IST)
    elif isinstance(dt_val, datetime):
        dt_ist = dt_val.astimezone(IST)
    else:
        dt_ist = pd.to_datetime(dt_val, utc=True).tz_convert(IST)
    return dt_ist.strftime("%Y-%m-%d %H:%M:%S IST" if include_sec else "%Y-%m-%d %H:%M IST")


def to_ist_date(dt_val) -> str:
    if isinstance(dt_val, pd.Timestamp):
        dt_ist = dt_val.tz_convert(IST) if dt_val.tzinfo else dt_val.tz_localize(timezone.utc).tz_convert(IST)
    else:
        dt_ist = pd.to_datetime(dt_val, utc=True).tz_convert(IST)
    return dt_ist.strftime("%Y-%m-%d")


def load_scanner_state():
    """Restores active trades and seen signal keys from disk on VPS restart."""
    if not ACTIVE_STATE_FILE.exists():
        return {}, set()
    try:
        data = json.loads(ACTIVE_STATE_FILE.read_text(encoding="utf-8"))
        active_trades = data.get("active_trades", {})
        seen_list = data.get("seen_signals", [])
        seen_signals = {tuple(item) for item in seen_list if isinstance(item, list) and len(item) == 2}
        return active_trades, seen_signals
    except Exception as err:
        print(f"[State Warning] Could not load previous state ({err}), starting fresh.")
        return {}, set()


def save_scanner_state(active_trades, seen_signals):
    """Persists active trades and seen signals to JSON so restarts never lose open slots."""
    try:
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        payload = {
            "updated_at_ist": to_ist_str(datetime.now(IST), include_sec=True),
            "active_trades": active_trades,
            "seen_signals": [list(k) for k in sorted(seen_signals)][-500:],
        }
        ACTIVE_STATE_FILE.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    except Exception as err:
        print(f"[State Warning] Failed to save state: {err}")


def append_signal_csv(record: dict, event_type: str, exit_price=None, exit_reason=None, pnl_usd=None):
    """Appends every new signal and trade close event to output_scalp/live_signals_v14.csv."""
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    file_exists = LIVE_LOG_FILE.exists()
    fieldnames = [
        "logged_at_ist",
        "event_type",
        "signal_time_ist",
        "symbol",
        "side",
        "setup_type",
        "slot",
        "risk_pct",
        "risk_usd",
        "entry",
        "stop",
        "be_trig",
        "be_stop",
        "target",
        "quantity",
        "notional_usd",
        "exit_price",
        "exit_reason",
        "pnl_usd",
    ]
    row = {
        "logged_at_ist": to_ist_str(datetime.now(IST), include_sec=True),
        "event_type": event_type,
        "signal_time_ist": record.get("signal_time_ist", ""),
        "symbol": record.get("symbol", ""),
        "side": record.get("side", ""),
        "setup_type": record.get("setup_type", ""),
        "slot": record.get("slot", ""),
        "risk_pct": record.get("risk_pct", ""),
        "risk_usd": record.get("risk_usd", ""),
        "entry": record.get("entry", ""),
        "stop": record.get("stop", ""),
        "be_trig": record.get("be_trig", ""),
        "be_stop": record.get("be_stop", ""),
        "target": record.get("target", ""),
        "quantity": record.get("quantity", ""),
        "notional_usd": record.get("notional_usd", ""),
        "exit_price": exit_price if exit_price is not None else "",
        "exit_reason": exit_reason if exit_reason is not None else "",
        "pnl_usd": pnl_usd if pnl_usd is not None else "",
    }
    with LIVE_LOG_FILE.open("a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        if not file_exists:
            writer.writeheader()
        writer.writerow(row)


def fetch_klines(symbol, interval, total_candles):
    url = "https://fapi.binance.com/fapi/v1/klines"
    collected = []
    end_time = None

    while len(collected) < total_candles:
        remaining = total_candles - len(collected)
        limit = min(1500, remaining)
        params = {"symbol": symbol, "interval": interval, "limit": limit}
        if end_time is not None:
            params["endTime"] = end_time

        rows = None
        for attempt in range(3):
            try:
                response = requests.get(url, params=params, timeout=20)
                response.raise_for_status()
                rows = response.json()
                break
            except Exception as err:
                if attempt == 2:
                    raise err
                time.sleep(1.0)

        if not rows:
            break

        collected = rows + collected
        end_time = int(rows[0][0]) - 1
        if len(rows) < limit:
            break
        time.sleep(0.08)

    unique_rows = {int(row[0]): row for row in collected}
    rows = sorted(unique_rows.values(), key=lambda row: int(row[0]))[-total_candles:]

    columns = [
        "open_time", "open", "high", "low", "close", "volume",
        "close_time", "quote_volume", "trades", "taker_buy_base",
        "taker_buy_quote", "ignore",
    ]
    df = pd.DataFrame(rows, columns=columns)
    for col in ["open", "high", "low", "close", "volume", "quote_volume", "trades", "taker_buy_base"]:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    df["time"] = pd.to_datetime(df["open_time"], unit="ms", utc=True)
    df["close_time_dt"] = pd.to_datetime(df["close_time"], unit="ms", utc=True)
    df = df[["time", "close_time_dt", "open", "high", "low", "close", "volume", "taker_buy_base", "trades"]]
    df = df.dropna().drop_duplicates("time").sort_values("time").reset_index(drop=True)
    return df


def compute_supertrend(df, period=10, multiplier=3.0):
    hl2 = (df["high"] + df["low"]) / 2.0
    atr = df["tr"].ewm(alpha=1.0 / period, adjust=False).mean()

    up = (hl2 - multiplier * atr).to_numpy()
    dn = (hl2 + multiplier * atr).to_numpy()
    close = df["close"].to_numpy()

    n = len(df)
    trend = np.ones(n, dtype=int)
    final_up = np.copy(up)
    final_dn = np.copy(dn)

    for i in range(1, n):
        if close[i - 1] > final_up[i - 1]:
            final_up[i] = max(up[i], final_up[i - 1])
        else:
            final_up[i] = up[i]

        if close[i - 1] < final_dn[i - 1]:
            final_dn[i] = min(dn[i], final_dn[i - 1])
        else:
            final_dn[i] = dn[i]

        if trend[i - 1] == -1 and close[i] > final_dn[i - 1]:
            trend[i] = 1
        elif trend[i - 1] == 1 and close[i] < final_up[i - 1]:
            trend[i] = -1
        else:
            trend[i] = trend[i - 1]

    return trend, final_up, final_dn


def add_indicators(df):
    df = df.copy()

    df["range"] = (df["high"] - df["low"]).replace(0, np.nan)
    df["body"] = (df["close"] - df["open"]).abs()
    df["body_ratio"] = df["body"] / df["range"]
    df["close_pos"] = (df["close"] - df["low"]) / df["range"]

    df["ema_21"] = df["close"].ewm(span=EMA_21, adjust=False).mean()
    df["ema_34"] = df["close"].ewm(span=EMA_34, adjust=False).mean()
    df["ema_55"] = df["close"].ewm(span=EMA_55, adjust=False).mean()
    df["ema_200"] = df["close"].ewm(span=EMA_200, adjust=False).mean()
    df["ema_600"] = df["close"].ewm(span=EMA_600, adjust=False).mean()

    df["ema_55_slope"] = df["ema_55"] - df["ema_55"].shift(8)
    df["ema_200_slope"] = df["ema_200"] - df["ema_200"].shift(12)
    df["ema_600_slope"] = df["ema_600"] - df["ema_600"].shift(24)

    prev_close = df["close"].shift(1)
    df["tr"] = pd.concat(
        [
            df["high"] - df["low"],
            (df["high"] - prev_close).abs(),
            (df["low"] - prev_close).abs(),
        ],
        axis=1,
    ).max(axis=1)
    df["atr"] = df["tr"].ewm(alpha=1.0 / 14, adjust=False).mean()
    df["atr_pct"] = df["atr"] / df["close"]

    st_dir, _, _ = compute_supertrend(df, SUPERTREND_PERIOD, SUPERTREND_MULT)
    df["st_dir"] = st_dir

    up_move = df["high"].diff()
    down_move = -df["low"].diff()
    plus_dm = np.where((up_move > down_move) & (up_move > 0), up_move, 0.0)
    minus_dm = np.where((down_move > up_move) & (down_move > 0), down_move, 0.0)

    atr_adx = df["tr"].ewm(alpha=1.0 / ADX_PERIOD, adjust=False).mean()
    df["plus_di"] = 100 * pd.Series(plus_dm, index=df.index).ewm(alpha=1.0 / ADX_PERIOD, adjust=False).mean() / atr_adx
    df["minus_di"] = 100 * pd.Series(minus_dm, index=df.index).ewm(alpha=1.0 / ADX_PERIOD, adjust=False).mean() / atr_adx

    di_sum = (df["plus_di"] + df["minus_di"]).replace(0, np.nan)
    dx = 100 * (df["plus_di"] - df["minus_di"]).abs() / di_sum
    df["adx"] = dx.ewm(alpha=1.0 / ADX_PERIOD, adjust=False).mean()
    df["adx_rising"] = df["adx"] > df["adx"].shift(3)

    delta = df["close"].diff()
    gain = delta.clip(lower=0.0)
    loss = -delta.clip(upper=0.0)
    avg_gain = gain.ewm(alpha=1.0 / FAST_RSI_PERIOD, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1.0 / FAST_RSI_PERIOD, adjust=False).mean().replace(0, np.nan)
    rs = avg_gain / avg_loss
    df["rsi7"] = 100.0 - (100.0 / (1.0 + rs))

    df["taker_buy_ratio"] = np.where(df["volume"] > 0, df["taker_buy_base"] / df["volume"], 0.5)

    return df


def precompute_base_zones(df, symbol):
    min_atr = 0.0021 if "BTC" in symbol else 0.0025
    max_atr = 0.0220 if ("BTC" in symbol or "ETH" in symbol) else 0.0280
    vol_ok = (df["atr_pct"] >= min_atr) & (df["atr_pct"] <= max_atr)

    low = df["low"]
    high = df["high"]
    close = df["close"]
    open_ = df["open"]
    ema21 = df["ema_21"]
    ema34 = df["ema_34"]
    ema55 = df["ema_55"]
    ema200 = df["ema_200"]
    ema600 = df["ema_600"]
    atr = df["atr"]
    rsi = df["rsi7"]
    tbr = df["taker_buy_ratio"]
    cpos = df["close_pos"]

    prev_low = low.shift(1)
    prev2_low = low.shift(2)
    prev_high = high.shift(1)
    prev2_high = high.shift(2)
    prev_ema34 = ema34.shift(1)
    prev2_ema34 = ema34.shift(2)
    prev_ema55 = ema55.shift(1)
    prev_rsi = rsi.shift(1)
    prev2_rsi = rsi.shift(2)

    bull_base = (
        vol_ok
        & (df["st_dir"] == 1)
        & (ema21 > ema34)
        & (ema34 > ema55)
        & (ema55 > ema200)
        & (df["ema_55_slope"] > 0)
        & (df["ema_200_slope"] > 0)
        & (df["plus_di"] > df["minus_di"])
    )

    bear_base = (
        vol_ok
        & (df["st_dir"] == -1)
        & (ema34 < ema55)
        & (ema55 < ema200)
        & (df["ema_55_slope"] < 0)
        & (df["minus_di"] > df["plus_di"])
    )

    # LONG Zone 1: EMA 34 Pullback
    dipped_34 = (low <= ema34 * 1.0020) | (prev_low <= prev_ema34 * 1.0020) | (prev2_low <= prev2_ema34 * 1.0020)
    held_55 = np.minimum(low, prev_low) >= ema55 * 0.9980
    rsi_cool_34 = (prev_rsi <= 40.0) | (prev2_rsi <= 40.0)
    turn_34 = (
        (close > open_)
        & (close > ema34)
        & (close < ema34 + atr * 1.10)
        & (cpos >= 0.62)
        & (rsi > prev_rsi)
        & (tbr >= 0.53)
    )
    long_ema34 = bull_base & dipped_34 & held_55 & rsi_cool_34 & turn_34

    # LONG Zone 2: EMA 55 Pullback
    dipped_55 = ((low <= ema55 * 1.0030) | (prev_low <= prev_ema55 * 1.0030)) & (low >= ema55 * 0.9940)
    rsi_cool_55 = (prev_rsi <= 36.0) | (prev2_rsi <= 36.0)
    turn_55 = (
        (close > open_)
        & (close > ema55)
        & (cpos >= 0.62)
        & (rsi > prev_rsi)
        & (tbr >= 0.53)
    )
    long_ema55 = bull_base & dipped_55 & rsi_cool_55 & turn_55

    # SHORT Zone 1: EMA 34 Pullback
    popped_34 = (high >= ema34 * 0.9980) | (prev_high >= prev_ema34 * 0.9980) | (prev2_high >= prev2_ema34 * 0.9980)
    held_below_55 = np.maximum(high, prev_high) <= ema55 * 1.0020
    rsi_reset_34 = (prev_rsi >= 60.0) | (prev2_rsi >= 60.0)
    turn_34_s = (
        (close < open_)
        & (close < ema34)
        & (close > ema34 - atr * 1.10)
        & (cpos <= 0.40)
        & (rsi < prev_rsi)
        & (tbr <= 0.48)
    )
    short_ema34 = bear_base & popped_34 & held_below_55 & rsi_reset_34 & turn_34_s

    # SHORT Zone 2: EMA 55 Pullback
    popped_55 = ((high >= ema55 * 0.9965) | (prev_high >= prev_ema55 * 0.9965)) & (high <= ema55 * 1.0065)
    rsi_reset_55 = (prev_rsi >= 63.0) | (prev2_rsi >= 63.0)
    turn_55_s = (
        (close < open_)
        & (close < ema55)
        & (cpos <= 0.40)
        & (rsi < prev_rsi)
        & (tbr <= 0.48)
    )
    short_ema55 = bear_base & popped_55 & rsi_reset_55 & turn_55_s

    return {
        "long_ema34": long_ema34.to_numpy(),
        "long_ema55": long_ema55.to_numpy(),
        "short_ema34": short_ema34.to_numpy(),
        "short_ema55": short_ema55.to_numpy(),
        "adx": df["adx"].to_numpy(),
        "adx_rising": df["adx_rising"].to_numpy(),
        "ema200_slope": df["ema_200_slope"].to_numpy(),
        "ema600_slope": df["ema_600_slope"].to_numpy(),
        "above_ema600": (close > ema600).to_numpy(),
        "below_ema600": (close < ema600).to_numpy(),
        "tbr": tbr.to_numpy(),
        "rsi7": rsi.to_numpy(),
        "close": close.to_numpy(),
        "high": high.to_numpy(),
        "low": low.to_numpy(),
        "atr": atr.to_numpy(),
        "time": df["time"].tolist(),
    }


def apply_config_filters(arrays, cfg):
    long_34 = arrays["long_ema34"].copy()
    long_55 = arrays["long_ema55"].copy()
    short_34 = arrays["short_ema34"].copy()
    short_55 = arrays["short_ema55"].copy()

    adx = arrays["adx"]
    adx_rising = arrays["adx_rising"]
    ema200_slope = arrays["ema200_slope"]
    ema600_slope = arrays["ema_600_slope"] if "ema_600_slope" in arrays else arrays["ema600_slope"]
    above_600 = arrays["above_ema600"]
    below_600 = arrays["below_ema600"]
    tbr = arrays["tbr"]

    adx_ok_long = adx >= cfg["adx_long"]
    adx_ok_short = adx >= cfg["adx_short"]
    if cfg["adx_rising_filter"]:
        adx_ok_long = adx_ok_long & (adx_rising | (adx >= 26.0))
        adx_ok_short = adx_ok_short & (adx_rising | (adx >= 26.0))

    if cfg["long_mode"] == "OFF":
        long_34[:] = False
        long_55[:] = False
    elif cfg["long_mode"] == "EMA55_ONLY":
        long_34[:] = False
        long_55 = long_55 & adx_ok_long & above_600
    elif cfg["long_mode"] == "MACRO_600":
        macro_bull = adx_ok_long & above_600 & (ema600_slope > 0) & (tbr >= 0.53)
        long_34 = long_34 & macro_bull
        long_55 = long_55 & macro_bull
    else:
        long_34 = long_34 & adx_ok_long
        long_55 = long_55 & adx_ok_long

    if cfg["short_filter"] == "EMA200_SLOPE":
        macro_bear = adx_ok_short & (ema200_slope < 0)
    elif cfg["short_filter"] == "MACRO_600":
        macro_bear = adx_ok_short & below_600 & (ema200_slope < 0)
    elif cfg["short_filter"] == "EMA55_ONLY":
        macro_bear = adx_ok_short & (ema200_slope < 0)
        short_34[:] = False
    elif cfg["short_filter"] == "STRONG_34":
        macro_bear = adx_ok_short
        short_34 = short_34 & (ema200_slope < 0) & (tbr <= 0.46)
    else:
        macro_bear = adx_ok_short

    short_34 = short_34 & macro_bear
    short_55 = short_55 & macro_bear

    return long_34, long_55, short_34, short_55


def calibrate_symbol_config(df, symbol):
    closed_df = df.iloc[:-1].reset_index(drop=True)
    arrays = precompute_base_zones(closed_df, symbol)

    long_modes = ["MACRO_600", "EMA55_ONLY", "STANDARD"]
    short_filters = ["V10_BASE", "EMA200_SLOPE", "STRONG_34", "MACRO_600"]
    adx_shorts = [19.5, 22.0, 24.0]
    adx_risings = [False, True]
    rr_profiles = [
        {"sl_mult": 1.65, "tp_long": 2.35, "tp_short": 2.65, "be_trig": None},
        {"sl_mult": 1.55, "tp_long": 2.40, "tp_short": 2.75, "be_trig": None},
        {"sl_mult": 1.75, "tp_long": 2.35, "tp_short": 2.55, "be_trig": 1.75},
    ]

    close_arr = arrays["close"]
    high_arr = arrays["high"]
    low_arr = arrays["low"]
    atr_arr = arrays["atr"]
    n = len(close_arr)

    best_score = -1e18
    best_cfg = None

    for l_mode, s_filt, adx_s, adx_r, rr in product(
        long_modes, short_filters, adx_shorts, adx_risings, rr_profiles
    ):
        cfg = {
            "long_mode": l_mode,
            "short_filter": s_filt,
            "adx_long": 24.0 if l_mode != "STANDARD" else 20.0,
            "adx_short": adx_s,
            "adx_rising_filter": adx_r,
            **rr,
        }

        long_34, long_55, short_34, short_55 = apply_config_filters(arrays, cfg)
        sl_mult = cfg["sl_mult"]
        tp_l_mult = cfg["tp_long"]
        tp_s_mult = cfg["tp_short"]
        be_trig_mult = cfg["be_trig"]

        index = 610
        pnls = []

        while index < n - 2:
            side = None
            if long_34[index] or long_55[index]:
                side = "LONG"
            elif short_34[index] or short_55[index]:
                side = "SHORT"

            if side is None:
                index += 1
                continue

            atr = float(atr_arr[index])
            raw_entry = float(close_arr[index])
            entry = raw_entry * (1.0 + SLIPPAGE_RATE) if side == "LONG" else raw_entry * (1.0 - SLIPPAGE_RATE)

            if side == "LONG":
                stop = entry - (atr * sl_mult)
                target = entry + (atr * tp_l_mult)
                be_trig = entry + (atr * be_trig_mult) if be_trig_mult is not None else None
                be_stop = entry + (atr * 0.28)
                price_risk = entry - stop
            else:
                stop = entry + (atr * sl_mult)
                target = entry - (atr * tp_s_mult)
                be_trig = entry - (atr * be_trig_mult) if be_trig_mult is not None else None
                be_stop = entry - (atr * 0.28)
                price_risk = stop - entry

            if price_risk <= 0:
                index += 1
                continue

            last_index = min(n - 1, index + 1 + MAX_BARS_IN_TRADE)
            active_stop = stop
            be_armed = False
            exit_price = None
            reason = None
            exit_index = last_index

            for j in range(index + 1, last_index + 1):
                c_high = float(high_arr[j])
                c_low = float(low_arr[j])
                c_close = float(close_arr[j])

                if side == "LONG":
                    stop_hit = c_low <= active_stop
                    target_hit = c_high >= target
                    trig_hit = (be_trig is not None) and (c_high >= be_trig) and (c_close > be_stop)
                else:
                    stop_hit = c_high >= active_stop
                    target_hit = c_low <= target
                    trig_hit = (be_trig is not None) and (c_low <= be_trig) and (c_close < be_stop)

                if stop_hit:
                    exit_price = active_stop * (1.0 - SLIPPAGE_RATE) if side == "LONG" else active_stop * (1.0 + SLIPPAGE_RATE)
                    reason = "BE_WIN" if be_armed else "SL"
                    exit_index = j
                    break
                if target_hit:
                    exit_price = target
                    reason = "TP"
                    exit_index = j
                    break
                if not be_armed and trig_hit:
                    be_armed = True
                    active_stop = be_stop

            if reason is None:
                raw_exit = float(close_arr[last_index])
                exit_price = raw_exit * (1.0 - SLIPPAGE_RATE) if side == "LONG" else raw_exit * (1.0 + SLIPPAGE_RATE)
                reason = "TIME_EXIT"

            qty_by_risk = (WALLET_BALANCE * SLOT_1_2_RISK) / (price_risk + entry * (TAKER_FEE * 2 + SLIPPAGE_RATE))
            qty_by_lev = (WALLET_BALANCE * MAX_SINGLE_TRADE_LEV) / entry
            qty = min(qty_by_risk, qty_by_lev)
            gross = (exit_price - entry) * qty if side == "LONG" else (entry - exit_price) * qty
            fee = qty * entry * TAKER_FEE + qty * exit_price * (MAKER_FEE if reason == "TP" else TAKER_FEE)
            pnls.append(gross - fee)
            index = exit_index + COOLDOWN_BARS

        if len(pnls) < 8:
            continue

        pnl_arr = np.array(pnls, dtype=float)
        total_pnl = float(pnl_arr.sum())
        if total_pnl <= 0:
            continue

        wins = pnl_arr[pnl_arr > 0].sum()
        losses = abs(pnl_arr[pnl_arr < 0].sum())
        pf = wins / losses if losses > 0 else 5.0
        eq = np.cumsum(pnl_arr)
        max_dd = float(np.max(np.maximum.accumulate(eq) - eq))

        score = total_pnl - (max_dd * 1.2) + (pf * 1500.0)
        if score > best_score:
            best_score = score
            best_cfg = cfg

    if best_cfg is None:
        best_cfg = {
            "long_mode": "MACRO_600",
            "short_filter": "EMA200_SLOPE",
            "adx_long": 24.0,
            "adx_short": 22.0,
            "adx_rising_filter": False,
            "sl_mult": 1.65,
            "tp_long": 2.35,
            "tp_short": 2.65,
            "be_trig": None,
        }
    return best_cfg


def extract_november_trades(df, symbol, cfg):
    """Extracts all November setups (since 2026-11-01 IST) with exact BE_WIN, TIME_EXIT, TG, and SL rules."""
    closed_df = df.iloc[:-1].reset_index(drop=True)
    arrays = precompute_base_zones(closed_df, symbol)
    long_34, long_55, short_34, short_55 = apply_config_filters(arrays, cfg)

    close_arr = arrays["close"]
    high_arr = arrays["high"]
    low_arr = arrays["low"]
    atr_arr = arrays["atr"]
    time_arr = arrays["time"]
    n = len(close_arr)

    be_trig_mult = cfg.get("be_trig")
    index = 610 if n > 650 else 200
    trades = []
    dec = 4 if symbol in ("XRPUSDT", "SUIUSDT") else 2

    while index < n - 2:
        side = None
        setup_type = "EMA34_PULLBACK"
        if long_34[index]:
            side, setup_type = "LONG", "EMA34_PULLBACK"
        elif long_55[index]:
            side, setup_type = "LONG", "EMA55_PULLBACK"
        elif short_34[index]:
            side, setup_type = "SHORT", "EMA34_PULLBACK"
        elif short_55[index]:
            side, setup_type = "SHORT", "EMA55_PULLBACK"

        if side is None:
            index += 1
            continue

        atr = float(atr_arr[index])
        raw_entry = float(close_arr[index])
        entry = raw_entry * (1.0 + SLIPPAGE_RATE) if side == "LONG" else raw_entry * (1.0 - SLIPPAGE_RATE)

        if side == "LONG":
            stop = entry - (atr * cfg["sl_mult"])
            target = entry + (atr * cfg["tp_long"])
            be_trig = entry + (atr * be_trig_mult) if be_trig_mult is not None else None
            be_stop = entry + (atr * 0.28)
            price_risk = entry - stop
        else:
            stop = entry + (atr * cfg["sl_mult"])
            target = entry - (atr * cfg["tp_short"])
            be_trig = entry - (atr * be_trig_mult) if be_trig_mult is not None else None
            be_stop = entry - (atr * 0.28)
            price_risk = stop - entry

        if price_risk <= 0:
            index += 1
            continue

        last_index = min(n - 1, index + 1 + MAX_BARS_IN_TRADE)
        active_stop = stop
        be_armed = False
        exit_price = None
        reason = None
        exit_index = last_index

        for j in range(index + 1, last_index + 1):
            c_high = float(high_arr[j])
            c_low = float(low_arr[j])
            c_close = float(close_arr[j])

            if side == "LONG":
                stop_hit = c_low <= active_stop
                target_hit = c_high >= target
                trig_hit = (be_trig is not None) and (c_high >= be_trig) and (c_close > be_stop)
            else:
                stop_hit = c_high >= active_stop
                target_hit = c_low <= target
                trig_hit = (be_trig is not None) and (c_low <= be_trig) and (c_close < be_stop)

            if stop_hit:
                exit_price = active_stop * (1.0 - SLIPPAGE_RATE) if side == "LONG" else active_stop * (1.0 + SLIPPAGE_RATE)
                reason = "BE_WIN" if be_armed else "SL"
                exit_index = j
                break
            if target_hit:
                exit_price = target
                reason = "TG"
                exit_index = j
                break
            if not be_armed and trig_hit:
                be_armed = True
                active_stop = be_stop

        if reason is None:
            raw_exit = float(close_arr[last_index])
            exit_price = raw_exit * (1.0 - SLIPPAGE_RATE) if side == "LONG" else raw_exit * (1.0 + SLIPPAGE_RATE)
            reason = "TIME_EXIT"

        qty_by_risk = (WALLET_BALANCE * SLOT_1_2_RISK) / (price_risk + entry * (TAKER_FEE * 2 + SLIPPAGE_RATE))
        qty_by_lev = (WALLET_BALANCE * MAX_SINGLE_TRADE_LEV) / entry
        qty = min(qty_by_risk, qty_by_lev)
        gross = (exit_price - entry) * qty if side == "LONG" else (entry - exit_price) * qty
        fee = qty * entry * TAKER_FEE + qty * exit_price * (MAKER_FEE if reason == "TG" else TAKER_FEE)
        pnl_usd = round(gross - fee, 2)

        date_ist = to_ist_date(time_arr[index])
        if date_ist >= "2026-11-01":
            trades.append({
                "date_ist": date_ist,
                "entry_time_ist": to_ist_str(time_arr[index]),
                "exit_time_ist": to_ist_str(time_arr[exit_index]),
                "coin": to_usd(symbol),
                "side": side,
                "setup": setup_type,
                "entry": round(entry, dec),
                "sl": round(stop, dec),
                "tg": round(target, dec),
                "result": reason,
                "pnl_usd": pnl_usd,
            })

        index = exit_index + COOLDOWN_BARS

    return trades


def print_today_and_november_summary(configs):
    all_nov = []
    for sym in SYMBOLS:
        df = add_indicators(fetch_klines(sym, INTERVAL, LIVE_FETCH_CANDLES))
        all_nov.extend(extract_november_trades(df, sym, configs[sym]))

    all_nov.sort(key=lambda x: x["entry_time_ist"], reverse=True)
    today_ist = datetime.now(IST).strftime("%Y-%m-%d")
    today_list = [t for t in all_nov if t["date_ist"] == today_ist]

    print("\n" + "=" * 105)
    print(f"TODAY ({today_ist} IST) & NOVEMBER DAILY BREAKDOWN (LONG / SHORT / TG / BE / SL)")
    print("=" * 105)
    print(
        f"Today ({today_ist} IST) -> Total Setups: {len(today_list)} | "
        f"LONG: {sum(1 for t in today_list if t['side'] == 'LONG')} | "
        f"SHORT: {sum(1 for t in today_list if t['side'] == 'SHORT')} | "
        f"TG Hit: {sum(1 for t in today_list if t['result'] == 'TG')} | "
        f"BE Win: {sum(1 for t in today_list if t['result'] == 'BE_WIN')} | "
        f"SL Hit: {sum(1 for t in today_list if t['result'] == 'SL')}"
    )

    by_day = {}
    for t in all_nov:
        by_day.setdefault(t["date_ist"], []).append(t)

    daily_rows = []
    for d in sorted(by_day.keys(), reverse=True):
        d_list = by_day[d]
        net = round(sum(x["pnl_usd"] for x in d_list), 2)
        daily_rows.append({
            "Date (IST)": f"{d} IST",
            "Total Setups": len(d_list),
            "LONG": sum(1 for x in d_list if x["side"] == "LONG"),
            "SHORT": sum(1 for x in d_list if x["side"] == "SHORT"),
            "TG Hit": sum(1 for x in d_list if x["result"] == "TG"),
            "BE Win": sum(1 for x in d_list if x["result"] == "BE_WIN"),
            "SL Hit": sum(1 for x in d_list if x["result"] == "SL"),
            "1-Day Profit (USD)": f"{'+' if net >= 0 else ''}${net:,.2f} USD",
        })

    if daily_rows:
        print(pd.DataFrame(daily_rows).to_string(index=False))
    if all_nov:
        print("\n--- NOVEMBER TRADE-BY-TRADE LOG (IST) ---")
        print(pd.DataFrame(all_nov).to_string(index=False))
    print("=" * 105)


def scan_once(configs, active_trades, seen_signals):
    rows_summary = []
    new_signals = []
    state_dirty = False

    now_ist = datetime.now(IST)

    for symbol in SYMBOLS:
        df = fetch_klines(symbol, INTERVAL, LIVE_FETCH_CANDLES)
        df = add_indicators(df)
        arrays = precompute_base_zones(df, symbol)
        cfg = configs[symbol]
        long_34, long_55, short_34, short_55 = apply_config_filters(arrays, cfg)

        # Strictly inspect iloc[-2] for entry signals (last 100% CLOSED 15m candle)
        idx = len(df) - 2
        closed_row = df.iloc[idx]
        live_row = df.iloc[-1]
        live_price = float(live_row["close"])
        candle_time = closed_row["time"]
        candle_ist = to_ist_str(candle_time)

        # Manage open trade using both closed bar and running intrabar high/low
        if symbol in active_trades:
            tr = active_trades[symbol]
            c_high = max(float(closed_row["high"]), float(live_row["high"]))
            c_low = min(float(closed_row["low"]), float(live_row["low"]))
            closed_high = float(closed_row["high"])
            closed_low = float(closed_row["low"])
            closed_close = float(closed_row["close"])

            active_stop = float(tr.get("active_stop", tr["stop"]))
            be_armed = bool(tr.get("be_armed", False))
            be_trig = tr.get("be_trig")
            be_stop = tr.get("be_stop")

            # Compute bars held since signal open
            opened_ts = pd.to_datetime(tr.get("signal_time_utc", str(candle_time)), utc=True)
            bars_held = max(0, int((candle_time - opened_ts).total_seconds() // 900))

            exit_reason = None
            exit_price = None

            if tr["side"] == "LONG":
                if c_low <= active_stop:
                    exit_price = active_stop * (1.0 - SLIPPAGE_RATE)
                    exit_reason = "BE_WIN" if be_armed else "SL"
                elif c_high >= tr["target"]:
                    exit_price = float(tr["target"])
                    exit_reason = "TG"
                elif not be_armed and be_trig is not None and closed_high >= float(be_trig) and closed_close > float(be_stop):
                    tr["be_armed"] = True
                    tr["active_stop"] = round(float(be_stop), 4)
                    state_dirty = True
                    print(f"\n[BE ARMED] {to_usd(symbol)} LONG moved SL to Break-Even +{tr['active_stop']:.4f}")
                elif bars_held >= MAX_BARS_IN_TRADE:
                    exit_price = closed_close * (1.0 - SLIPPAGE_RATE)
                    exit_reason = "TIME_EXIT"
            else:
                if c_high >= active_stop:
                    exit_price = active_stop * (1.0 + SLIPPAGE_RATE)
                    exit_reason = "BE_WIN" if be_armed else "SL"
                elif c_low <= tr["target"]:
                    exit_price = float(tr["target"])
                    exit_reason = "TG"
                elif not be_armed and be_trig is not None and closed_low <= float(be_trig) and closed_close < float(be_stop):
                    tr["be_armed"] = True
                    tr["active_stop"] = round(float(be_stop), 4)
                    state_dirty = True
                    print(f"\n[BE ARMED] {to_usd(symbol)} SHORT moved SL to Break-Even {tr['active_stop']:.4f}")
                elif bars_held >= MAX_BARS_IN_TRADE:
                    exit_price = closed_close * (1.0 + SLIPPAGE_RATE)
                    exit_reason = "TIME_EXIT"

            if exit_reason is not None and exit_price is not None:
                entry_p = float(tr["entry"])
                qty = float(tr["quantity"])
                gross = (exit_price - entry_p) * qty if tr["side"] == "LONG" else (entry_p - exit_price) * qty
                fee = qty * entry_p * TAKER_FEE + qty * exit_price * (MAKER_FEE if exit_reason == "TG" else TAKER_FEE)
                net_pnl = round(gross - fee, 2)
                print(
                    f"\n[TRADE CLOSED] {to_usd(symbol)} {tr['side']} hit {exit_reason} at {exit_price:.4f} | "
                    f"Net PnL: {'+' if net_pnl >= 0 else ''}${net_pnl:,.2f} USD"
                )
                append_signal_csv(tr, event_type="CLOSED", exit_price=round(exit_price, 4), exit_reason=exit_reason, pnl_usd=net_pnl)
                del active_trades[symbol]
                state_dirty = True

        side = None
        setup_type = None
        if long_34[idx]:
            side, setup_type = "LONG", "EMA34_PULLBACK"
        elif long_55[idx]:
            side, setup_type = "LONG", "EMA55_PULLBACK"
        elif short_34[idx]:
            side, setup_type = "SHORT", "EMA34_PULLBACK"
        elif short_55[idx]:
            side, setup_type = "SHORT", "EMA55_PULLBACK"

        trend_label = "BULL" if int(closed_row["st_dir"]) == 1 else "BEAR"
        macro_label = "ABOVE_600" if closed_row["close"] > closed_row["ema_600"] else "BELOW_600"
        dist_ema34_pct = ((closed_row["close"] - closed_row["ema_34"]) / closed_row["ema_34"]) * 100.0
        status_str = f"ACTIVE_{active_trades[symbol]['side']}" if symbol in active_trades else (side if side else "WAITING")

        rows_summary.append(
            {
                "symbol": to_usd(symbol),
                "closed_bar_ist": candle_ist,
                "price_usd": round(live_price, 4),
                "supertrend": trend_label,
                "macro_600": macro_label,
                "adx": round(float(closed_row["adx"]), 1),
                "rsi7": round(float(closed_row["rsi7"]), 1),
                "taker_buy%": round(float(closed_row["taker_buy_ratio"] * 100), 1),
                "ema34_dist%": round(float(dist_ema34_pct), 2),
                "status": status_str,
            }
        )

        sig_key = (symbol, str(candle_time))
        if side is not None and symbol not in active_trades and sig_key not in seen_signals:
            seen_signals.add(sig_key)

            atr = float(closed_row["atr"])
            raw_entry = float(closed_row["close"])
            entry = raw_entry * (1.0 + SLIPPAGE_RATE) if side == "LONG" else raw_entry * (1.0 - SLIPPAGE_RATE)
            be_trig_mult = cfg.get("be_trig")

            if side == "LONG":
                stop = entry - (atr * cfg["sl_mult"])
                target = entry + (atr * cfg["tp_long"])
                be_trig = round(entry + (atr * be_trig_mult), 4) if be_trig_mult is not None else None
                be_stop = round(entry + (atr * 0.28), 4)
                price_risk = entry - stop
            else:
                stop = entry + (atr * cfg["sl_mult"])
                target = entry - (atr * cfg["tp_short"])
                be_trig = round(entry - (atr * be_trig_mult), 4) if be_trig_mult is not None else None
                be_stop = round(entry - (atr * 0.28), 4)
                price_risk = stop - entry

            slot_num = len(active_trades) + 1
            risk_pct = SLOT_1_2_RISK if slot_num <= 2 else SLOT_3_5_RISK
            risk_usd = WALLET_BALANCE * risk_pct

            fee_per_unit = entry * (TAKER_FEE * 2 + SLIPPAGE_RATE)
            qty_by_risk = risk_usd / (price_risk + fee_per_unit)
            qty_by_lev = (WALLET_BALANCE * MAX_SINGLE_TRADE_LEV) / entry
            quantity = min(qty_by_risk, qty_by_lev)
            notional = quantity * entry

            sig_record = {
                "signal_time_ist": candle_ist,
                "signal_time_utc": str(candle_time),
                "symbol": to_usd(symbol),
                "side": side,
                "setup_type": setup_type,
                "slot": slot_num,
                "risk_pct": round(risk_pct * 100, 2),
                "risk_usd": round(risk_usd, 2),
                "entry": round(entry, 4),
                "stop": round(stop, 4),
                "active_stop": round(stop, 4),
                "be_trig": be_trig,
                "be_stop": be_stop,
                "be_armed": False,
                "target": round(target, 4),
                "quantity": round(quantity, 4),
                "notional_usd": round(notional, 2),
            }
            active_trades[symbol] = sig_record
            new_signals.append(sig_record)
            append_signal_csv(sig_record, event_type="OPEN")
            state_dirty = True

    if state_dirty:
        save_scanner_state(active_trades, seen_signals)

    print("\n" + "=" * 105)
    print(f"LIVE 15M MARKET DASHBOARD | IST Time: {now_ist.strftime('%Y-%m-%d %H:%M:%S IST')} | Open Trades: {len(active_trades)}/5")
    print("=" * 105)
    print(pd.DataFrame(rows_summary).to_string(index=False))

    if new_signals:
        for sig in new_signals:
            print("\n" + "#" * 80)
            print(f"NEW LIVE {sig['side']} SIGNAL TRIGGERED: {sig['symbol']} ({sig['setup_type']})")
            print("#" * 80)
            print(f"Candle Close (IST) : {sig['signal_time_ist']}")
            print(f"Direction & Setup  : {sig['side']} | {sig['setup_type']}")
            print(f"Slot & Risk Used   : Slot #{sig['slot']} ({sig['risk_pct']}% Risk = ${sig['risk_usd']:,.2f})")
            print(f"Entry Price (USD)  : {sig['entry']}")
            print(f"Stop Loss (SL)     : {sig['stop']}")
            if sig["be_trig"] is not None:
                print(f"Break-Even Trigger : {sig['be_trig']} -> Moves SL to {sig['be_stop']}")
            print(f"Take Profit (TG)   : {sig['target']}")
            print(f"Position Size      : {sig['quantity']} (${sig['notional_usd']:,.2f} USD)")
            print(f"CSV Log Saved To   : {LIVE_LOG_FILE}")
            print("#" * 80 + "\n")
    else:
        print("\n[Status] No new closed-candle entry signal on this scan. Waiting for next 15m close...")


def main():
    print("=" * 95)
    print("V14 BUG-FREE LIVE 15M FUTURES SCANNER STARTING UP (IST TIME + USD FORMAT)...")
    print("=" * 95)

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    configs = {}

    print("\nStep 1: Auto-Calibrating Bug-Free Parameters for All 5 Coins...")
    for sym in SYMBOLS:
        df_cal = fetch_klines(sym, INTERVAL, CALIBRATION_CANDLES)
        df_cal = add_indicators(df_cal)
        cfg = calibrate_symbol_config(df_cal, sym)
        configs[sym] = cfg
        print(f"  -> [{to_usd(sym)}] Calibrated Config: {cfg}")

    print_today_and_november_summary(configs)

    active_trades, seen_signals = load_scanner_state()
    if active_trades:
        print(f"\n[State Restored] Loaded {len(active_trades)} active open trade(s) from {ACTIVE_STATE_FILE}")

    print("\nStep 2: Running Immediate Live Market Scan...")
    scan_once(configs, active_trades, seen_signals)

    print("\nStep 3: Entering Continuous 15m Live Scanner Loop (Press Ctrl+C to Stop)...")
    while True:
        try:
            time.sleep(60)
            scan_once(configs, active_trades, seen_signals)
        except KeyboardInterrupt:
            print("\n[Scanner Stopped by User]")
            break
        except Exception as err:
            print(f"\n[Network/Scanner Warning] {err} — Retrying in 15 seconds...")
            time.sleep(15)


if __name__ == "__main__":
    main()
