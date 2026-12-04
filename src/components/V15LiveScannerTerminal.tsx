import React, { useMemo, useState, useCallback } from 'react';
import {
  Check,
  Copy,
  Play,
  ShieldCheck,
  ShieldAlert,
  ArrowUpRight,
  ArrowDownRight,
  X,
  Volume2,
  VolumeX,
  BellRing,
  Wifi,
  Clock,
  Download,
  Send,
} from 'lucide-react';
import {
  SYMBOLS,
  SymbolCode,
  SymbolConfig,
  EnrichedKline,
  TimeframeCode,
  NovemberSetupRecord,
  SetupType,
  utcToIstString,
  toUsdSymbol,
} from '../engine/v14Engine';
import {
  evaluateAllCoinsV15ZeroTrap,
  V15CoinLiveStatus,
  buildV15LiveTradeSetupsTerminalList,
  V15LiveTradeSetupRecord,
} from '../engine/v15ZeroTrapEngine';
import type { TelegramAlertPayload } from '../engine/telegramFormatter';
import { KlineChart } from './KlineChart';

interface V15LiveScannerTerminalProps {
  klinesBySymbol: Record<SymbolCode, EnrichedKline[]>;
  configs: Record<SymbolCode, SymbolConfig>;
  walletBalance: number;
  onChangeWalletBalance: (val: number) => void;
  livePrices: Record<SymbolCode, number>;
  selectedSymbol: SymbolCode;
  onSelectSymbol: (sym: SymbolCode) => void;
  next15mCloseSec: number;
  isLiveBinance: boolean;
  wsConnected?: boolean;
  wsTickCount?: number;
  lastWsTickIst?: string;
  novemberSetups?: NovemberSetupRecord[];
}

interface TrackedV15Position {
  id: string;
  symbol: SymbolCode;
  side: 'LONG' | 'SHORT';
  setupType: SetupType;
  entry: number;
  scratch025R: number;
  hardStop: number;
  stage1Trig: number;
  stage1Stop: number;
  stage2Trig: number;
  stage2Stop: number;
  target: number;
  quantity: number;
  riskUsd: number;
  openedAtIst: string;
  stage1Armed?: boolean;
  stage2Armed?: boolean;
  setupKey?: string;
  isDemo?: boolean;
}

const WALLET_OPTIONS = [1000, 5000, 10000, 25000];

const STORAGE_KEY_TRACKED = 'v15_terminal_tracked_positions';
const STORAGE_KEY_CLOSED_BY_USER = 'v15_terminal_closed_by_user';
const STORAGE_KEY_USER_CLOSED_TRADES = 'v15_terminal_user_closed_trades';
const STORAGE_KEY_TELEGRAM_ENABLED = 'v15_terminal_telegram_enabled';
const STORAGE_KEY_TELEGRAM_SENT_KEYS = 'v15_terminal_telegram_sent_keys';

function readStoredJson<T>(key: string, fallback: T, isArrayExpected = false): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (isArrayExpected) {
      return Array.isArray(parsed) ? (parsed as T) : fallback;
    }
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as T)
      : fallback;
  } catch {
    return fallback;
  }
}

function writeStoredJson(key: string, value: unknown): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore localStorage quota or privacy mode errors
  }
}

function playV15SignalChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [587.33, 783.99, 1046.5]; // D5 -> G5 -> C6 institutional chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.14);
      gain.gain.setValueAtTime(0.14, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.14 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.3);
    });
  } catch {
    // Ignore audio context restrictions if not user-initiated
  }
}

export const V15LiveScannerTerminal: React.FC<V15LiveScannerTerminalProps> = ({
  klinesBySymbol,
  configs,
  walletBalance,
  onChangeWalletBalance,
  livePrices,
  selectedSymbol,
  onSelectSymbol,
  next15mCloseSec,
  wsConnected = false,
  wsTickCount = 0,
  lastWsTickIst = '',
  novemberSetups = [],
}) => {
  const [selectedTimeframe, setSelectedTimeframe] = useState<TimeframeCode>('15m');
  const [copiedTicket, setCopiedTicket] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [simulateSideDemo, setSimulateSideDemo] = useState<'LONG' | 'SHORT' | null>(null);
  const [lastAlertMessage, setLastAlertMessage] = useState<string | null>(null);
  const [terminalCoinFilter, setTerminalCoinFilter] = useState<SymbolCode | 'ALL'>('ALL');
  const [userClosedTrades, setUserClosedTrades] = useState<V15LiveTradeSetupRecord[]>(() =>
    readStoredJson<V15LiveTradeSetupRecord[]>(STORAGE_KEY_USER_CLOSED_TRADES, [], true)
  );

  const [trackedPositions, setTrackedPositions] = useState<
    Partial<Record<SymbolCode, TrackedV15Position>>
  >(() => readStoredJson<Partial<Record<SymbolCode, TrackedV15Position>>>(STORAGE_KEY_TRACKED, {}));
  const [closedByUserSymbols, setClosedByUserSymbols] = useState<Partial<Record<SymbolCode, string>>>(
    () => readStoredJson<Partial<Record<SymbolCode, string>>>(STORAGE_KEY_CLOSED_BY_USER, {})
  );
  const [telegramEnabled, setTelegramEnabled] = useState<boolean>(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY_TELEGRAM_ENABLED);
      return raw === null ? true : raw === 'true';
    } catch {
      return true;
    }
  });
  const [telegramConfigured, setTelegramConfigured] = useState<boolean | null>(null);
  const [telegramTesting, setTelegramTesting] = useState<boolean>(false);
  const [telegramFeedback, setTelegramFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  const alertedSignalKeysRef = React.useRef<Set<string>>(new Set());
  const sentTelegramKeysRef = React.useRef<Set<string>>(
    new Set(readStoredJson<string[]>(STORAGE_KEY_TELEGRAM_SENT_KEYS, [], true))
  );

  React.useEffect(() => {
    let cancelled = false;
    fetch('/api/telegram/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean } | null) => {
        if (!cancelled && data && typeof data.configured === 'boolean') {
          setTelegramConfigured(data.configured);
        }
      })
      .catch(() => {
        if (!cancelled) setTelegramConfigured(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const persistTelegramSentKey = useCallback((key: string) => {
    sentTelegramKeysRef.current.add(key);
    const trimmed = Array.from(sentTelegramKeysRef.current).slice(-100);
    sentTelegramKeysRef.current = new Set(trimmed);
    writeStoredJson(STORAGE_KEY_TELEGRAM_SENT_KEYS, trimmed);
  }, []);

  const sendTelegramAlert = useCallback(
    async (
      payload: TelegramAlertPayload,
      options?: { showFeedback?: boolean }
    ): Promise<{ ok: boolean; message?: string }> => {
      try {
        const res = await fetch('/api/telegram/send-alert', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          code?: string;
          message?: string;
          deduplicated?: boolean;
        } | null;

        if (res.ok && data?.ok) {
          setTelegramConfigured(true);
          if (options?.showFeedback) {
            setTelegramFeedback({
              ok: true,
              text: 'Telegram Test Alert Sent! Apna Telegram chat/channel check karein — live 7/7 setups aur exits ab auto-send honge.',
            });
          }
          return { ok: true };
        }

        if (data?.code === 'not_configured') {
          setTelegramConfigured(false);
        }
        const errMsg =
          data?.message ||
          'Telegram alert nahi bheja ja saka. Settings -> Secrets me TELEGRAM_BOT_TOKEN aur TELEGRAM_CHAT_ID check karein.';
        if (options?.showFeedback) {
          setTelegramFeedback({ ok: false, text: errMsg });
        }
        return { ok: false, message: errMsg };
      } catch {
        const errMsg = 'Telegram server se connect nahi ho paya.';
        if (options?.showFeedback) {
          setTelegramFeedback({ ok: false, text: errMsg });
        }
        return { ok: false, message: errMsg };
      }
    },
    []
  );

  const handleTestTelegram = useCallback(async () => {
    setTelegramTesting(true);
    try {
      const statusRes = await fetch('/api/telegram/status').catch(() => null);
      const statusJson = statusRes && statusRes.ok
        ? ((await statusRes.json().catch(() => null)) as { configured?: boolean } | null)
        : null;
      const isConfigured = Boolean(statusJson?.configured);
      setTelegramConfigured(isConfigured);

      if (!isConfigured) {
        setTelegramFeedback({
          ok: false,
          text: 'Telegram Bot abhi configure nahi hai. Settings -> Secrets me TELEGRAM_BOT_TOKEN (BotFather token) aur TELEGRAM_CHAT_ID add karein, phir Test Telegram dabayein.',
        });
        return;
      }

      await sendTelegramAlert(
        {
          eventType: 'TEST',
          closedBarIst: utcToIstString(Date.now(), true),
        },
        { showFeedback: true }
      );
    } finally {
      setTelegramTesting(false);
    }
  }, [sendTelegramAlert]);

  React.useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_TELEGRAM_ENABLED, String(telegramEnabled));
    } catch {
      // Ignore storage errors
    }
  }, [telegramEnabled]);

  React.useEffect(() => {
    writeStoredJson(STORAGE_KEY_TRACKED, trackedPositions);
  }, [trackedPositions]);

  React.useEffect(() => {
    writeStoredJson(STORAGE_KEY_CLOSED_BY_USER, closedByUserSymbols);
  }, [closedByUserSymbols]);

  React.useEffect(() => {
    writeStoredJson(STORAGE_KEY_USER_CLOSED_TRADES, userClosedTrades);
  }, [userClosedTrades]);

  const rawCoinStatuses = useMemo(
    () => evaluateAllCoinsV15ZeroTrap(klinesBySymbol, configs, walletBalance, livePrices),
    [klinesBySymbol, configs, walletBalance, livePrices]
  );

  // If user clicks Demo LONG 7/7 or Demo SHORT 7/7, show selected coin in full SIGNAL_READY 7/7 state for that side
  const allCoinStatuses = useMemo(() => {
    if (!simulateSideDemo) return rawCoinStatuses;
    const copy = { ...rawCoinStatuses };
    const target = copy[selectedSymbol];
    if (target) {
      const dec = selectedSymbol === 'XRPUSDT' || selectedSymbol === 'SUIUSDT' ? 4 : 2;
      const roundP = (v: number) => Number(v.toFixed(dec));
      const existingDemo = trackedPositions[selectedSymbol];
      const useFrozenDemo =
        existingDemo && existingDemo.isDemo && existingDemo.side === simulateSideDemo;
      const entry = useFrozenDemo ? existingDemo.entry : target.livePrice;
      const rDist = useFrozenDemo
        ? Math.max(Math.abs(existingDemo.entry - existingDemo.hardStop), entry * 0.005)
        : Math.max(Math.abs(target.ladder.entry - target.ladder.hardStop100RPrice), entry * 0.01);
      const targetDist = useFrozenDemo
        ? Math.abs(existingDemo.target - existingDemo.entry)
        : rDist * 1.65;
      const isLong = simulateSideDemo === 'LONG';

      const hardStop100RPrice = useFrozenDemo
        ? existingDemo.hardStop
        : roundP(isLong ? entry - rDist : entry + rDist);
      const scratch025RPrice = useFrozenDemo
        ? existingDemo.scratch025R
        : roundP(isLong ? entry - 0.25 * rDist : entry + 0.25 * rDist);
      const stage1LockTrig50Pct = useFrozenDemo
        ? existingDemo.stage1Trig
        : roundP(isLong ? entry + 0.5 * targetDist : entry - 0.5 * targetDist);
      const stage1LockStop035R = useFrozenDemo
        ? existingDemo.stage1Stop
        : roundP(isLong ? entry + 0.35 * rDist : entry - 0.35 * rDist);
      const stage2LockTrig75Pct = useFrozenDemo
        ? existingDemo.stage2Trig
        : roundP(isLong ? entry + 0.75 * targetDist : entry - 0.75 * targetDist);
      const stage2LockStop070R = useFrozenDemo
        ? existingDemo.stage2Stop
        : roundP(isLong ? entry + 0.7 * rDist : entry - 0.7 * rDist);
      const fullTargetPrice = useFrozenDemo
        ? existingDemo.target
        : roundP(isLong ? entry + targetDist : entry - targetDist);

      const riskUsd = Number(((walletBalance * 6.5) / 100).toFixed(2));
      const qty = Number((Math.min((riskUsd / rDist) * entry, walletBalance * 10) / entry).toFixed(4));

      copy[selectedSymbol] = {
        ...target,
        side: simulateSideDemo,
        setupType: '1H_SR_EMA55',
        scannerState: 'SIGNAL_READY',
        stateBadgeText: `V15 ${simulateSideDemo} READY (7/7)`,
        passedChecksCount: 7,
        sniperScorePct: 100,
        blockedReasonHinglish: null,
        ladder: {
          ...target.ladder,
          side: simulateSideDemo,
          setupType: '1H_SR_EMA55',
          convictionGrade: 'A+ SNIPER (6.50% Risk)',
          riskPct: 6.5,
          riskUsd,
          quantity: qty,
          notionalUsd: Number((qty * entry).toFixed(2)),
          leverageUsed: Number(((qty * entry) / walletBalance).toFixed(2)),
          entry,
          scratch025RPrice,
          scratchLossUsd: Number((-0.25 * rDist * qty).toFixed(2)),
          hardStop100RPrice,
          hardStopLossUsd: Number((-1.0 * rDist * qty).toFixed(2)),
          stage1LockTrig50Pct,
          stage1LockStop035R,
          stage1LockedProfitUsd: Number((0.35 * rDist * qty).toFixed(2)),
          stage2LockTrig75Pct,
          stage2LockStop070R,
          stage2LockedProfitUsd: Number((0.7 * rDist * qty).toFixed(2)),
          fullTargetPrice,
          fullTargetProfitUsd: Number((targetDist * qty).toFixed(2)),
          rrRatio: Number((targetDist / Math.max(1e-9, rDist)).toFixed(2)),
        },
        sniperChecks: [
          {
            id: 'mtf_4tf',
            stepNumber: 1,
            title: '4-Timeframe Trend Alignment (4H · 1H · 15m · 5m)',
            hinglishSub: '4 me se kam se kam 3 Timeframes ek hi direction me hone chahiye',
            currentValue: `4/4 TFs ${isLong ? 'BULL' : 'BEAR'}`,
            targetRule: '>= 3/4 TFs Aligned',
            passed: true,
            isTrapBlocker: false,
          },
          {
            id: 'st_ema_zone',
            stepNumber: 2,
            title: 'Supertrend (10,3) + EMA 34/55 S&R Zone',
            hinglishSub: isLong
              ? '15m Supertrend GREEN (BULL) ho aur price EMA 34/55 Support par bounce kare'
              : '15m Supertrend RED (BEAR) ho aur price EMA 34/55 Resistance se reject ho',
            currentValue: `${isLong ? 'BULL' : 'BEAR'} · Dist 0.24%`,
            targetRule: `${isLong ? 'BULL' : 'BEAR'} & <= 1.25%`,
            passed: true,
            isTrapBlocker: false,
          },
          {
            id: 'adx_dmi_slope',
            stepNumber: 3,
            title: 'Rising ADX(14) + DMI Gap >= 8.0 Pts (Trap Blocker #1)',
            hinglishSub: isLong
              ? 'ADX(14) >= 24 upar uth raha ho aur +DI, -DI se >= 8 pts upar ho'
              : 'ADX(14) >= 22 upar uth raha ho aur -DI, +DI se >= 8 pts upar ho',
            currentValue: `ADX 28.4 (Rising) · Gap 14.2`,
            targetRule: `ADX >= ${isLong ? 24 : 22} Rising & Gap >= 8`,
            passed: true,
            isTrapBlocker: true,
          },
          {
            id: 'rsi7_reset',
            stepNumber: 4,
            title: 'RSI(7) Pullback Wave Reset (Trap Blocker #2)',
            hinglishSub: isLong
              ? 'Top par late Long block karta hai (RSI7 <= 54.5 dip se upar hook zaroori)'
              : 'Bottom par late Short block karta hai (RSI7 >= 46.5 bounce zaroori)',
            currentValue: isLong ? 'RSI(7): 44.2 (Hooked Up)' : 'RSI(7): 53.8 (Hooked Down)',
            targetRule: isLong ? 'RSI(7) <= 54.5' : 'RSI(7) >= 46.5',
            passed: true,
            isTrapBlocker: true,
          },
          {
            id: 'vwap_stoch',
            stepNumber: 5,
            title: 'Session VWAP + StochRSI Hook (Trap Blocker #3)',
            hinglishSub: isLong
              ? 'Candle Session VWAP ke UPAR close ho aur StochRSI <= 45 oversold se upar mude'
              : 'Candle Session VWAP ke NICHE close ho aur StochRSI >= 55 se niche mude',
            currentValue: isLong
              ? `Close > VWAP ($${roundP(entry * 0.996)}) · Stoch 28`
              : `Close < VWAP ($${roundP(entry * 1.004)}) · Stoch 74`,
            targetRule: isLong ? 'Close >= VWAP & Stoch <= 45' : 'Close <= VWAP & Stoch >= 55',
            passed: true,
            isTrapBlocker: true,
          },
          {
            id: 'cmf_orderflow',
            stepNumber: 6,
            title: 'CMF(20) + Taker Volume Orderflow (Trap Blocker #4)',
            hinglishSub: isLong
              ? 'CMF >= +0.05 (Money Inflow) aur >= 53% Aggressive Taker Buyers hon'
              : 'CMF <= -0.05 (Money Outflow) aur >= 53% Aggressive Taker Sellers hon',
            currentValue: isLong ? 'CMF +0.12 · Buyers 57.8%' : 'CMF -0.14 · Sellers 58.4%',
            targetRule: 'Flow >= 51.5% + CMF Aligned',
            passed: true,
            isTrapBlocker: true,
          },
          {
            id: 'sma50_extension',
            stepNumber: 7,
            title: 'SMA 50 Over-Extension Guard (Trap Blocker #5)',
            hinglishSub: 'Price SMA 50 se 1.35% ke andar ho (thake hue top/bottom chase ko rokta hai)',
            currentValue: '0.42% from SMA50',
            targetRule: 'Distance <= 1.35%',
            passed: true,
            isTrapBlocker: true,
          },
        ],
      };
    }
    return copy;
  }, [rawCoinStatuses, simulateSideDemo, selectedSymbol, walletBalance, trackedPositions]);

  // Play chime alert & auto-dispatch Telegram alert when a live SIGNAL_READY setup triggers
  React.useEffect(() => {
    if (simulateSideDemo) return;
    let shouldPlayChime = false;
    for (const sym of SYMBOLS) {
      const st = rawCoinStatuses[sym];
      if (!st || st.scannerState !== 'SIGNAL_READY') continue;
      const setupKey = `${sym}-${st.closedBarIst}-${st.ladder.entry}`;
      if (closedByUserSymbols[sym] === setupKey) continue;

      const isAlreadyTracked = trackedPositions[sym]?.setupKey === setupKey;
      if (isAlreadyTracked) {
        alertedSignalKeysRef.current.add(setupKey);
      } else if (!alertedSignalKeysRef.current.has(setupKey)) {
        alertedSignalKeysRef.current.add(setupKey);
        shouldPlayChime = true;
      }

      if (telegramEnabled && telegramConfigured && !sentTelegramKeysRef.current.has(setupKey)) {
        persistTelegramSentKey(setupKey);
        const lad = st.ladder;
        void sendTelegramAlert({
          eventType: 'SIGNAL_READY',
          symbol: sym,
          side: lad.side,
          setupType: lad.setupType,
          convictionGrade: lad.convictionGrade,
          entry: lad.entry,
          scratch025R: lad.scratch025RPrice,
          hardStop: lad.hardStop100RPrice,
          stage1Trig: lad.stage1LockTrig50Pct,
          stage1Stop: lad.stage1LockStop035R,
          stage2Trig: lad.stage2LockTrig75Pct,
          stage2Stop: lad.stage2LockStop070R,
          target: lad.fullTargetPrice,
          quantity: lad.quantity,
          leverageUsed: lad.leverageUsed,
          riskUsd: lad.riskUsd,
          passedChecks: st.passedChecksCount,
          totalChecks: st.totalChecksCount,
          closedBarIst: st.closedBarIst,
          dedupeKey: setupKey,
          isDemo: false,
        });
      }
    }
    if (shouldPlayChime && soundEnabled) {
      playV15SignalChime();
    }
  }, [
    rawCoinStatuses,
    closedByUserSymbols,
    trackedPositions,
    soundEnabled,
    simulateSideDemo,
    telegramEnabled,
    telegramConfigured,
    persistTelegramSentKey,
    sendTelegramAlert,
  ]);

  // Automatically sync all SIGNAL_READY (7/7) setups from live 15m scanner into Active 24x7 Positions & Terminal Table
  React.useEffect(() => {
    setTrackedPositions((prev) => {
      const next = { ...prev };
      let changed = false;

      for (const sym of SYMBOLS) {
        const st = allCoinStatuses[sym];
        if (!st) continue;
        const setupKey = `${sym}-${st.closedBarIst}-${st.ladder.entry}`;
        if (closedByUserSymbols[sym] === setupKey) {
          continue;
        }

        const existing = next[sym];
        // If existing slot was created from initial fallback seed before live Binance prices arrived (>4% price regime jump), clear it first
        const isStaleSeedRegime =
          existing &&
          !existing.isDemo &&
          Math.abs(existing.entry - st.livePrice) / Math.max(1e-9, st.livePrice) > 0.04;

        // Preserve manually triggered Demo position levels; only rescale qty/riskUsd if walletBalance changed
        if (existing?.isDemo) {
          if (
            simulateSideDemo === existing.side &&
            sym === selectedSymbol &&
            (Math.abs(existing.quantity - st.ladder.quantity) > 0.0001 ||
              Math.abs(existing.riskUsd - st.ladder.riskUsd) > 0.01)
          ) {
            next[sym] = {
              ...existing,
              quantity: st.ladder.quantity,
              riskUsd: st.ladder.riskUsd,
            };
            changed = true;
          }
          continue;
        }

        if (st.scannerState === 'SIGNAL_READY') {
          const isSameSetup =
            existing &&
            !isStaleSeedRegime &&
            existing.side === st.ladder.side &&
            Math.abs(existing.entry - st.ladder.entry) <= 0.0001;

          if (!isSameSetup) {
            next[sym] = {
              id: `LIVE-${sym}-${st.closedBarIst.replace(/[^0-9]/g, '')}`,
              symbol: sym,
              side: st.ladder.side,
              setupType: st.ladder.setupType,
              entry: st.ladder.entry,
              scratch025R: st.ladder.scratch025RPrice,
              hardStop: st.ladder.hardStop100RPrice,
              stage1Trig: st.ladder.stage1LockTrig50Pct,
              stage1Stop: st.ladder.stage1LockStop035R,
              stage2Trig: st.ladder.stage2LockTrig75Pct,
              stage2Stop: st.ladder.stage2LockStop070R,
              target: st.ladder.fullTargetPrice,
              quantity: st.ladder.quantity,
              riskUsd: st.ladder.riskUsd,
              openedAtIst: st.closedBarIst,
              setupKey,
            };
            changed = true;
          } else if (
            Math.abs(existing.quantity - st.ladder.quantity) > 0.0001 ||
            Math.abs(existing.riskUsd - st.ladder.riskUsd) > 0.01 ||
            existing.setupKey !== setupKey
          ) {
            // Update position size when wallet balance changes without wiping id, openedAtIst, or trailing locks
            next[sym] = {
              ...existing,
              quantity: st.ladder.quantity,
              riskUsd: st.ladder.riskUsd,
              setupKey,
            };
            changed = true;
          }
        } else if (isStaleSeedRegime) {
          delete next[sym];
          changed = true;
        }
      }

      return changed ? next : prev;
    });
  }, [allCoinStatuses, closedByUserSymbols, simulateSideDemo, selectedSymbol]);

  const activeCoin: V15CoinLiveStatus = allCoinStatuses[selectedSymbol];
  const priceDec = selectedSymbol === 'XRPUSDT' || selectedSymbol === 'SUIUSDT' ? 4 : 2;
  const fmt = (n: number) => n.toFixed(priceDec);
  const fmtUsd2 = (n: number) =>
    n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const mins = Math.floor(next15mCloseSec / 60);
  const secs = next15mCloseSec % 60;
  const countdownText = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const trackedForSelected = trackedPositions[selectedSymbol];

  const activeCoinLivePnl = useMemo(() => {
    const lad = activeCoin.ladder;
    const cur = activeCoin.livePrice;
    let diff = lad.side === 'LONG' ? cur - lad.entry : lad.entry - cur;
    const pnl = Number((diff * lad.quantity).toFixed(2));
    const rDist = Math.max(Math.abs(lad.entry - lad.hardStop100RPrice), lad.entry * 0.005);
    const rMult = Number((diff / rDist).toFixed(2));
    return { pnl, rMult };
  }, [activeCoin]);

  const readyCoinsList = useMemo(
    () => SYMBOLS.map((s) => allCoinStatuses[s]).filter((st) => st.scannerState === 'SIGNAL_READY'),
    [allCoinStatuses]
  );

  const handleTriggerDemoSide = useCallback(
    (side: 'LONG' | 'SHORT') => {
      playV15SignalChime();
      if (simulateSideDemo === side) {
        setSimulateSideDemo(null);
        setLastAlertMessage(null);
        return;
      }
      setSimulateSideDemo(side);
      const c = rawCoinStatuses[selectedSymbol];
      const d = selectedSymbol === 'XRPUSDT' || selectedSymbol === 'SUIUSDT' ? 4 : 2;
      const roundP = (v: number) => Number(v.toFixed(d));
      const entry = c.livePrice;
      const rDist = Math.max(Math.abs(c.ladder.entry - c.ladder.hardStop100RPrice), entry * 0.01);
      const targetDist = rDist * 1.65;
      const isLong = side === 'LONG';
      const scratch = roundP(isLong ? entry - 0.25 * rDist : entry + 0.25 * rDist);
      const hardStop = roundP(isLong ? entry - rDist : entry + rDist);
      const stage1Trig = roundP(isLong ? entry + 0.5 * targetDist : entry - 0.5 * targetDist);
      const stage1Stop = roundP(isLong ? entry + 0.35 * rDist : entry - 0.35 * rDist);
      const stage2Trig = roundP(isLong ? entry + 0.75 * targetDist : entry - 0.75 * targetDist);
      const stage2Stop = roundP(isLong ? entry + 0.7 * rDist : entry - 0.7 * rDist);
      const tp = roundP(isLong ? entry + targetDist : entry - targetDist);
      const riskUsd = Number(((walletBalance * 6.5) / 100).toFixed(2));
      const qty = Number(
        (Math.min((riskUsd / rDist) * entry, walletBalance * 10) / entry).toFixed(4)
      );
      const nowIst = utcToIstString(new Date().toISOString());

      // Automatically register this live setup in the V15 Live Trade Setups Terminal Table
      setTrackedPositions((prev) => ({
        ...prev,
        [selectedSymbol]: {
          id: `DEMO-${selectedSymbol}-${Date.now()}`,
          symbol: selectedSymbol,
          side,
          setupType: '1H_SR_EMA55',
          entry,
          scratch025R: scratch,
          hardStop,
          stage1Trig,
          stage1Stop,
          stage2Trig,
          stage2Stop,
          target: tp,
          quantity: qty,
          riskUsd,
          openedAtIst: nowIst,
          isDemo: true,
        },
      }));

      setLastAlertMessage(
        `LIVE ${side} SIGNAL TRIGGERED: ${c.usdPair} ${side} (1H SR EMA55) — 7/7 Sniper Checks Passed! Entry $${entry.toFixed(d)} · Scratch -0.25R @ $${scratch.toFixed(d)} · Target $${tp.toFixed(d)} (Added to V15 Live Setups Table below)`
      );

      if (telegramEnabled && telegramConfigured) {
        const notional = qty * entry;
        const lev = Number((notional / Math.max(1, walletBalance)).toFixed(2));
        void sendTelegramAlert({
          eventType: 'SIGNAL_READY',
          symbol: selectedSymbol,
          side,
          setupType: '1H_SR_EMA55',
          convictionGrade: 'A+ SNIPER (6.50% Risk)',
          entry,
          scratch025R: scratch,
          hardStop,
          stage1Trig,
          stage1Stop,
          stage2Trig,
          stage2Stop,
          target: tp,
          quantity: qty,
          leverageUsed: lev,
          riskUsd,
          passedChecks: 7,
          totalChecks: 7,
          closedBarIst: nowIst,
          isDemo: true,
        });
      }
    },
    [
      simulateSideDemo,
      rawCoinStatuses,
      selectedSymbol,
      walletBalance,
      telegramEnabled,
      telegramConfigured,
      sendTelegramAlert,
    ]
  );

  const handleCopyTicket = () => {
    const lad = activeCoin.ladder;
    const text = [
      `V15 ZERO-TRAP 24x7 ORDER TICKET — ${activeCoin.usdPair} (${lad.side})`,
      `Setup: ${lad.setupType} | Grade: ${lad.convictionGrade}`,
      `Entry Price: $${fmt(lad.entry)} | Qty: ${lad.quantity} (${lad.leverageUsed}x)`,
      `Layer-2 Early Scratch (-0.25R): $${fmt(lad.scratch025RPrice)} (${lad.scratchLossUsd} USD)`,
      `Hard Structure Stop (-1.00R): $${fmt(lad.hardStop100RPrice)} (${lad.hardStopLossUsd} USD)`,
      `Stage-1 Lock (50% TG @ $${fmt(lad.stage1LockTrig50Pct)}): Move SL -> $${fmt(lad.stage1LockStop035R)} (+$${lad.stage1LockedProfitUsd})`,
      `Stage-2 Lock (75% TG @ $${fmt(lad.stage2LockTrig75Pct)}): Move SL -> $${fmt(lad.stage2LockStop070R)} (+$${lad.stage2LockedProfitUsd})`,
      `Full Target (100% TP): $${fmt(lad.fullTargetPrice)} (+$${lad.fullTargetProfitUsd})`,
    ].join('\n');
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedTicket(true);
    setTimeout(() => setCopiedTicket(false), 2000);
  };

  const handleTrackPosition = () => {
    if (soundEnabled) {
      playV15SignalChime();
    }
    const lad = activeCoin.ladder;
    const nowIst = utcToIstString(new Date().toISOString());
    const setupKey = `${selectedSymbol}-${activeCoin.closedBarIst}-${lad.entry}`;
    setClosedByUserSymbols((prev) => {
      if (!prev[selectedSymbol]) return prev;
      const next = { ...prev };
      delete next[selectedSymbol];
      return next;
    });
    setTrackedPositions((prev) => ({
      ...prev,
      [selectedSymbol]: {
        id: `LIVE-${selectedSymbol}-${Date.now()}`,
        symbol: selectedSymbol,
        side: lad.side,
        setupType: lad.setupType,
        entry: lad.entry,
        scratch025R: lad.scratch025RPrice,
        hardStop: lad.hardStop100RPrice,
        stage1Trig: lad.stage1LockTrig50Pct,
        stage1Stop: lad.stage1LockStop035R,
        stage2Trig: lad.stage2LockTrig75Pct,
        stage2Stop: lad.stage2LockStop070R,
        target: lad.fullTargetPrice,
        quantity: lad.quantity,
        riskUsd: lad.riskUsd,
        openedAtIst: nowIst,
        setupKey,
        isDemo: Boolean(simulateSideDemo),
      },
    }));
  };

  const handleCloseTrackedWithReason = useCallback((
    sym: SymbolCode,
    closeType: 'TP_HIT' | 'STAGE2_LOCK_070R' | 'STAGE1_LOCK_035R' | 'SCRATCH_025R' | 'FULL_SL' | 'MARKET_CLOSE'
  ) => {
    const pos = trackedPositions[sym];
    if (!pos) return;
    const closedIst = utcToIstString(new Date().toISOString());
    const curPrice = livePrices[sym] ?? pos.entry;

    let exitPrice = curPrice;
    let status: V15LiveTradeSetupRecord['v15Status'] = 'TP_HIT';
    let statusLabel = 'Full Target Hit (TP)';
    let rMult = 1.65;

    if (closeType === 'TP_HIT') {
      exitPrice = pos.target;
      status = 'TP_HIT';
      statusLabel = 'Full Target Hit (TP)';
      rMult = 1.65;
    } else if (closeType === 'STAGE2_LOCK_070R') {
      exitPrice = pos.stage2Stop;
      status = 'STAGE2_LOCK_070R';
      statusLabel = 'Stage-2 Lock (+0.70R)';
      rMult = 0.7;
    } else if (closeType === 'STAGE1_LOCK_035R') {
      exitPrice = pos.stage1Stop;
      status = 'STAGE1_LOCK_035R';
      statusLabel = 'Stage-1 Lock (+0.35R)';
      rMult = 0.35;
    } else if (closeType === 'FULL_SL') {
      exitPrice = pos.hardStop;
      status = 'FULL_SL';
      statusLabel = 'Hard Stop Hit (-1.00R)';
      rMult = -1.0;
    } else if (closeType === 'SCRATCH_025R') {
      exitPrice = pos.scratch025R;
      status = 'SCRATCH_025R';
      statusLabel = 'Layer-2 Scratch (-0.25R)';
      rMult = -0.25;
    } else {
      exitPrice = curPrice;
      const diff = pos.side === 'LONG' ? curPrice - pos.entry : pos.entry - curPrice;
      const rDist = Math.max(Math.abs(pos.entry - pos.hardStop), 0.0001);
      rMult = Number((diff / rDist).toFixed(2));
      status = 'MANUAL_CLOSE';
      statusLabel = diff >= 0 ? `Closed at Market (+${rMult}R)` : `Closed at Market (${rMult}R)`;
    }

    const diff = pos.side === 'LONG' ? exitPrice - pos.entry : pos.entry - exitPrice;
    const pnlUsd = Number((diff * pos.quantity).toFixed(2));

    const closedRecord: V15LiveTradeSetupRecord = {
      id: `${pos.id}-CLOSED`,
      dateIst: pos.openedAtIst.slice(0, 10),
      entryTimeIst: pos.openedAtIst,
      closedTimeIst: closedIst,
      symbol: pos.symbol,
      usdPair: toUsdSymbol(pos.symbol),
      side: pos.side,
      setupType: pos.setupType,
      entryPrice: pos.entry,
      scratch025RPrice: pos.scratch025R,
      stopLossPrice: pos.hardStop,
      stage1LockStop035R: pos.stage1Stop,
      stage2LockStop070R: pos.stage2Stop,
      targetPrice: pos.target,
      closedOrLivePrice: exitPrice,
      v15Status: status,
      v15StatusBadge: statusLabel,
      v15PnlUsd: pnlUsd,
      v14ComparisonNote: `Live WebSocket setup closed at ${closedIst} (${statusLabel})`,
      quantity: pos.quantity,
    };

    setClosedByUserSymbols((prev) => ({
      ...prev,
      [sym]: pos.setupKey ?? `${sym}-${pos.openedAtIst}-${pos.entry}`,
    }));
    setUserClosedTrades((prev) => [closedRecord, ...prev]);
    setTrackedPositions((prev) => {
      const next = { ...prev };
      delete next[sym];
      return next;
    });

    if (telegramEnabled && telegramConfigured) {
      void sendTelegramAlert({
        eventType: 'TRADE_CLOSED',
        symbol: pos.symbol,
        side: pos.side,
        setupType: pos.setupType,
        entry: pos.entry,
        hardStop: pos.hardStop,
        target: pos.target,
        exitPrice,
        exitReason: statusLabel,
        pnlUsd,
        closedBarIst: closedIst,
        dedupeKey: `CLOSE-${pos.id}-${closeType}`,
        isDemo: Boolean(pos.isDemo),
      });
    }
  }, [trackedPositions, livePrices, telegramEnabled, telegramConfigured, sendTelegramAlert]);

  // Auto-arm Stage-1/Stage-2 locks and auto-close tracked positions on TP / Locked SL / Hard SL hit
  React.useEffect(() => {
    for (const sym of SYMBOLS) {
      const pos = trackedPositions[sym];
      if (!pos) continue;
      const cur = livePrices[sym];
      if (!Number.isFinite(cur) || cur <= 0) continue;

      if (pos.side === 'LONG') {
        if (cur >= pos.target) {
          handleCloseTrackedWithReason(sym, 'TP_HIT');
          continue;
        }
        if (pos.stage2Armed && cur <= pos.stage2Stop) {
          handleCloseTrackedWithReason(sym, 'STAGE2_LOCK_070R');
          continue;
        }
        if (pos.stage1Armed && cur <= pos.stage1Stop) {
          handleCloseTrackedWithReason(sym, 'STAGE1_LOCK_035R');
          continue;
        }
        if (cur <= pos.hardStop) {
          handleCloseTrackedWithReason(sym, 'FULL_SL');
          continue;
        }
        const hitS2 = cur >= pos.stage2Trig && !pos.stage2Armed;
        const hitS1 = cur >= pos.stage1Trig && !pos.stage1Armed;
        if (hitS2 || hitS1) {
          setTrackedPositions((prev) => {
            const p = prev[sym];
            if (!p) return prev;
            return {
              ...prev,
              [sym]: {
                ...p,
                stage1Armed: p.stage1Armed || hitS1 || hitS2,
                stage2Armed: p.stage2Armed || hitS2,
              },
            };
          });
        }
      } else {
        if (cur <= pos.target) {
          handleCloseTrackedWithReason(sym, 'TP_HIT');
          continue;
        }
        if (pos.stage2Armed && cur >= pos.stage2Stop) {
          handleCloseTrackedWithReason(sym, 'STAGE2_LOCK_070R');
          continue;
        }
        if (pos.stage1Armed && cur >= pos.stage1Stop) {
          handleCloseTrackedWithReason(sym, 'STAGE1_LOCK_035R');
          continue;
        }
        if (cur >= pos.hardStop) {
          handleCloseTrackedWithReason(sym, 'FULL_SL');
          continue;
        }
        const hitS2 = cur <= pos.stage2Trig && !pos.stage2Armed;
        const hitS1 = cur <= pos.stage1Trig && !pos.stage1Armed;
        if (hitS2 || hitS1) {
          setTrackedPositions((prev) => {
            const p = prev[sym];
            if (!p) return prev;
            return {
              ...prev,
              [sym]: {
                ...p,
                stage1Armed: p.stage1Armed || hitS1 || hitS2,
                stage2Armed: p.stage2Armed || hitS2,
              },
            };
          });
        }
      }
    }
  }, [livePrices, trackedPositions, handleCloseTrackedWithReason]);

  // Build combined V15 Live Setups + Historical V15 Setups list
  const v15TerminalRows = useMemo(() => {
    const liveOpenRows: V15LiveTradeSetupRecord[] = (
      Object.values(trackedPositions).filter(Boolean) as TrackedV15Position[]
    ).map((pos) => {
      const cur = livePrices[pos.symbol] ?? pos.entry;
      let diff = pos.side === 'LONG' ? cur - pos.entry : pos.entry - cur;
      const uPnl = Number((diff * pos.quantity).toFixed(2));
      const rDist = Math.max(Math.abs(pos.entry - pos.hardStop), pos.entry * 0.005);
      const rMult = Number((diff / rDist).toFixed(2));
      const rSign = rMult >= 0 ? `+${rMult.toFixed(2)}R` : `${rMult.toFixed(2)}R`;

      const hitStage2 =
        Boolean(pos.stage2Armed) ||
        (pos.side === 'LONG' ? cur >= pos.stage2Trig : cur <= pos.stage2Trig);
      const hitStage1 =
        Boolean(pos.stage1Armed) ||
        (pos.side === 'LONG' ? cur >= pos.stage1Trig : cur <= pos.stage1Trig);

      const liveStatusBadge = hitStage2
        ? `LIVE · +0.70R LOCK (${rSign})`
        : hitStage1
          ? `LIVE · +0.35R LOCK (${rSign})`
          : `LIVE RUNNING (${rSign})`;

      return {
        id: pos.id,
        dateIst: pos.openedAtIst.slice(0, 10),
        entryTimeIst: pos.openedAtIst,
        closedTimeIst: 'LIVE RUNNING (WS)',
        symbol: pos.symbol,
        usdPair: toUsdSymbol(pos.symbol),
        side: pos.side,
        setupType: pos.setupType,
        entryPrice: pos.entry,
        scratch025RPrice: pos.scratch025R,
        stopLossPrice: pos.hardStop,
        stage1LockStop035R: pos.stage1Stop,
        stage2LockStop070R: pos.stage2Stop,
        targetPrice: pos.target,
        closedOrLivePrice: cur,
        v15Status: 'LIVE_RUNNING',
        v15StatusBadge: liveStatusBadge,
        v15PnlUsd: uPnl,
        v14ComparisonNote: 'Active 24×7 WebSocket Trade',
        quantity: pos.quantity,
      };
    });

    const historicalRows = buildV15LiveTradeSetupsTerminalList(novemberSetups, walletBalance);
    const allRows = [...liveOpenRows, ...userClosedTrades, ...historicalRows];

    if (terminalCoinFilter === 'ALL') return allRows;
    return allRows.filter((r) => r.symbol === terminalCoinFilter);
  }, [trackedPositions, livePrices, walletBalance, userClosedTrades, novemberSetups, terminalCoinFilter]);

  const terminalSummary = useMemo(() => {
    const executed = v15TerminalRows.filter((r) => r.v15Status !== 'TRAP_BLOCKED');
    const liveRows = v15TerminalRows.filter((r) => r.v15Status === 'LIVE_RUNNING');
    const liveCount = liveRows.length;
    const liveUnrealizedPnl = Number(
      liveRows.reduce((acc, r) => acc + r.v15PnlUsd, 0).toFixed(2)
    );
    const tpCount = v15TerminalRows.filter((r) => r.v15Status === 'TP_HIT').length;
    const lockCount = v15TerminalRows.filter(
      (r) => r.v15Status === 'STAGE1_LOCK_035R' || r.v15Status === 'STAGE2_LOCK_070R'
    ).length;
    const scratchCount = v15TerminalRows.filter((r) => r.v15Status === 'SCRATCH_025R').length;
    const blockedCount = v15TerminalRows.filter((r) => r.v15Status === 'TRAP_BLOCKED').length;
    const totalPnl = Number(executed.reduce((acc, r) => acc + r.v15PnlUsd, 0).toFixed(2));
    return {
      totalRows: v15TerminalRows.length,
      liveCount,
      liveUnrealizedPnl,
      tpCount,
      lockCount,
      scratchCount,
      blockedCount,
      totalPnl,
    };
  }, [v15TerminalRows]);

  const handleExportV15SetupsCsv = () => {
    const headers = [
      'Entry Time (IST)',
      'Closed Time (IST)',
      'Coin',
      'Side',
      'Setup Type',
      'Entry Price',
      'Scratch (-0.25R)',
      'Hard Stop (-1.00R)',
      'Stage-1 Lock (+0.35R)',
      'Stage-2 Lock (+0.70R)',
      'Target (TG)',
      'Exit / Live Price',
      'V15 Status',
      'Net PnL (USD)',
    ];
    const csvCell = (val: unknown) => `"${String(val).replace(/"/g, '""')}"`;
    const lines = v15TerminalRows.map((r) =>
      [
        r.entryTimeIst,
        r.closedTimeIst,
        r.usdPair,
        r.side,
        r.setupType,
        r.entryPrice,
        r.scratch025RPrice,
        r.stopLossPrice,
        r.stage1LockStop035R,
        r.stage2LockStop070R,
        r.targetPrice,
        r.closedOrLivePrice,
        r.v15StatusBadge,
        r.v15PnlUsd,
      ]
        .map(csvCell)
        .join(',')
    );
    const csv = [headers.map(csvCell).join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `v15_live_trade_setups_ist.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* TELEGRAM BOT STATUS / TEST FEEDBACK BANNER */}
      {telegramFeedback && (
        <section
          className={`border rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            telegramFeedback.ok
              ? 'border-sky-500/60 bg-sky-950/25'
              : 'border-amber-500/60 bg-amber-950/25'
          }`}
        >
          <div className="flex items-start sm:items-center gap-3">
            <Send
              className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${
                telegramFeedback.ok ? 'text-sky-400' : 'text-amber-400'
              }`}
            />
            <div>
              <div
                className={`text-xs font-mono font-bold ${
                  telegramFeedback.ok ? 'text-sky-300' : 'text-amber-300'
                }`}
              >
                {telegramFeedback.ok
                  ? 'TELEGRAM BOT CONNECTED · LIVE ALERTS ACTIVE'
                  : 'TELEGRAM BOT SETUP REQUIRED'}
              </div>
              <div className="text-xs text-slate-200 mt-0.5">{telegramFeedback.text}</div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Dismiss Telegram status banner"
            onClick={() => setTelegramFeedback(null)}
            className="p-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 text-slate-300 border border-slate-700 shrink-0 self-end sm:self-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </section>
      )}

      {/* LIVE SIGNAL TRIGGER BANNER (SHOWS WHEN ANY COIN HITS 6/7 OR 7/7 READY OR DEMO TRIGGERED) */}
      {(readyCoinsList.length > 0 || lastAlertMessage) && (
        <section className="border border-emerald-500/60 rounded-xl bg-emerald-950/25 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <BellRing className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
            <div>
              <div className="text-xs font-mono font-bold text-emerald-300">
                V15 SNIPER ENTRY SIGNAL TRIGGERED · AUTO-SYNCED TO LIVE SETUPS TERMINAL
              </div>
              <div className="text-xs text-slate-200 mt-0.5">
                {lastAlertMessage ??
                  `${readyCoinsList.map((c) => `${c.usdPair} ${c.side} (${c.passedChecksCount}/7)`).join(', ')} — Live PnL: ${terminalSummary.liveUnrealizedPnl >= 0 ? `+$${fmtUsd2(terminalSummary.liveUnrealizedPnl)}` : `-$${fmtUsd2(Math.abs(terminalSummary.liveUnrealizedPnl))}`} · Total Net PnL: ${terminalSummary.totalPnl >= 0 ? `+$${fmtUsd2(terminalSummary.totalPnl)}` : `-$${fmtUsd2(Math.abs(terminalSummary.totalPnl))}`}`}
              </div>
            </div>
          </div>
          {simulateSideDemo && (
            <button
              type="button"
              onClick={() => {
                setSimulateSideDemo(null);
                setLastAlertMessage(null);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 shrink-0 cursor-pointer"
            >
              Back to Live Market Scan
            </button>
          )}
        </section>
      )}

      {/* SECTION 1: CLEAN EXECUTIVE STATUS BAR, WEBSOCKET TELEMETRY, ALERT CONTROLS & 5-COIN 24x7 RADAR STRIP */}
      <section className="border border-slate-800/80 rounded-xl bg-[#0B0F17] p-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
              <span className="inline-flex items-center gap-1.5 text-emerald-400 font-semibold">
                <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                {wsConnected
                  ? `WS LIVE (wss://fstream.binance.com · Tick #${wsTickCount})`
                  : `WS AUTO-SYNC (Tick #${wsTickCount})`}
              </span>
              {lastWsTickIst && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-300">Last Tick: {lastWsTickIst}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span
                className={`font-semibold ${
                  terminalSummary.liveUnrealizedPnl >= 0 ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                Live Open PnL:{' '}
                {terminalSummary.liveUnrealizedPnl >= 0
                  ? `+$${fmtUsd2(terminalSummary.liveUnrealizedPnl)}`
                  : `-$${fmtUsd2(Math.abs(terminalSummary.liveUnrealizedPnl))}`}
              </span>
              <span aria-hidden="true">·</span>
              <span>Next 15m Close in {countdownText}</span>
            </div>
            <h1 className="text-xl font-semibold text-slate-100 tracking-tight mt-1">
              24×7 Live Multi-Timeframe Sniper Scanner &amp; V15 Live Trade Setups Terminal
            </h1>
          </div>

          {/* Sound Alarm + Demo LONG / Demo SHORT Trigger + Wallet Capital Selector */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next) playV15SignalChime();
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                soundEnabled
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-[#070A10] border-slate-800 text-slate-400'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-500" />
              )}
              Sound: {soundEnabled ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={() => setTelegramEnabled((prev) => !prev)}
              title="Auto-send Telegram Bot alerts when a live 7/7 setup triggers or closes"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                telegramEnabled
                  ? telegramConfigured
                    ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                    : 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                  : 'bg-[#070A10] border-slate-800 text-slate-400'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              Telegram: {telegramEnabled ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={() => void handleTestTelegram()}
              disabled={telegramTesting}
              title="Send a test alert to your configured Telegram Bot"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#101726] hover:bg-slate-800 text-sky-300 border border-sky-500/30 transition-colors cursor-pointer disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              {telegramTesting ? 'Sending...' : 'Test Telegram'}
            </button>

            <button
              type="button"
              onClick={() => handleTriggerDemoSide('LONG')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                simulateSideDemo === 'LONG'
                  ? 'bg-emerald-500 text-slate-950 font-semibold border-emerald-400'
                  : 'bg-[#101726] hover:bg-slate-800 text-emerald-300 border-emerald-500/30'
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              {simulateSideDemo === 'LONG' ? 'LONG 7/7 Active (Reset)' : 'Demo: LONG 7/7 Setup'}
            </button>

            <button
              type="button"
              onClick={() => handleTriggerDemoSide('SHORT')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                simulateSideDemo === 'SHORT'
                  ? 'bg-rose-500 text-slate-950 font-semibold border-rose-400'
                  : 'bg-[#101726] hover:bg-slate-800 text-rose-300 border-rose-500/30'
              }`}
            >
              <ArrowDownRight className="w-3.5 h-3.5" />
              {simulateSideDemo === 'SHORT' ? 'SHORT 7/7 Active (Reset)' : 'Demo: SHORT 7/7 Setup'}
            </button>

            <div className="flex items-center gap-1 bg-[#070A10] p-1 rounded-lg border border-slate-800">
              {WALLET_OPTIONS.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => onChangeWalletBalance(w)}
                  className={`px-2.5 py-1 rounded-md text-xs font-mono tabular-nums transition-colors cursor-pointer ${
                    walletBalance === w
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  ${w.toLocaleString()}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 3-SIGNAL VISUAL GUIDE: KAISE PATA CHALEGA MARKET ME SETUP BANA HAI */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 py-3.5 border-b border-slate-800/80 text-xs">
          <div className="flex items-start gap-2.5">
            <span className="font-mono font-bold text-emerald-400 shrink-0">01. GREEN (V15 READY 7/7):</span>
            <span className="text-slate-300">
              Jab 15m WebSocket candle close par 7/7 checks pass honge, <strong className="text-emerald-300">Sound Alarm bajega</strong> aur setup niche <strong className="text-emerald-300">V15 Live Setups Table</strong> me auto-sync ho jayega.
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <span className="font-mono font-bold text-amber-400 shrink-0">02. AMBER (TRAP BLOCKED):</span>
            <span className="text-slate-300">
              Chart par setup dikh raha hai par <strong className="text-amber-300">ADX/RSI/VWAP Trap</strong> hai — V15 ne SL bacha liya, yahan entry bilkul mat lein.
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <span className="font-mono font-bold text-cyan-300 shrink-0">03. LIVE AUTO-SYNC PNL:</span>
            <span className="text-slate-300">
              Har WebSocket tick par <strong className="text-cyan-300">Live Price, Unrealized PnL ($), Stage-1/2 Lock</strong> aur <strong className="text-emerald-300">Net PnL</strong> apne-aap real-time update hota hai.
            </span>
          </div>
        </div>

        {/* 5-COIN 24x7 LIVE RADAR BUTTONS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mt-4">
          {SYMBOLS.map((sym) => {
            const st = allCoinStatuses[sym];
            const isSelected = sym === selectedSymbol;
            const d = sym === 'XRPUSDT' || sym === 'SUIUSDT' ? 4 : 2;
            const isReady = st.scannerState === 'SIGNAL_READY';
            const isTrapBlocked = st.scannerState === 'TRAP_BLOCKED';
            const pos = trackedPositions[sym];
            const hasOpenSlot = Boolean(pos);
            let coinLivePnl = 0;
            if (pos) {
              let diff = pos.side === 'LONG' ? st.livePrice - pos.entry : pos.entry - st.livePrice;
              coinLivePnl = Number((diff * pos.quantity).toFixed(2));
            }

            return (
              <button
                key={sym}
                type="button"
                onClick={() => onSelectSymbol(sym)}
                className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
                  isReady
                    ? 'bg-emerald-950/25 border-emerald-500/80'
                    : isSelected
                      ? 'bg-[#101726] border-emerald-500/60'
                      : 'bg-[#070A10] border-slate-800/80 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-slate-100">{st.usdPair}</span>
                    <span className="text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span
                      className={`text-xs font-mono font-semibold ${
                        st.side === 'LONG' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {st.side}
                    </span>
                  </div>
                  <span className="text-sm font-mono font-semibold tabular-nums text-slate-100">
                    ${st.livePrice.toFixed(d)}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-800/60">
                  <span
                    className={`font-medium truncate ${
                      isReady
                        ? 'text-emerald-400 font-semibold'
                        : isTrapBlocked
                          ? 'text-amber-400'
                          : 'text-slate-400'
                    }`}
                  >
                    {isReady ? st.stateBadgeText : hasOpenSlot ? 'Active Trade Open' : st.stateBadgeText}
                  </span>
                  {hasOpenSlot ? (
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        coinLivePnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {coinLivePnl >= 0
                        ? `+$${fmtUsd2(coinLivePnl)}`
                        : `-$${fmtUsd2(Math.abs(coinLivePnl))}`}
                    </span>
                  ) : (
                    <span className="font-mono tabular-nums text-slate-400">
                      {st.passedChecksCount}/{st.totalChecksCount}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* SECTION 2: 12-COLUMN PREMIUM WORKSPACE (LEFT 7: MTF + CHART + 7 SNIPER GATES | RIGHT 5: V15 5-LEVEL TICKET) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT 7 COLUMNS */}
        <div className="xl:col-span-7 space-y-5">
          {/* 4-Timeframe (4H · 1H · 15m · 5m) S&R Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {activeCoin.mtfSnapshots.map((snap) => {
              const isSelectedTf = selectedTimeframe === snap.tf;
              const isBull = snap.trend === 'BULL';
              return (
                <button
                  key={snap.tf}
                  type="button"
                  onClick={() => setSelectedTimeframe(snap.tf)}
                  className={`text-left px-3.5 py-3 rounded-xl border transition-colors cursor-pointer ${
                    isSelectedTf
                      ? 'bg-[#101726] border-emerald-500/70'
                      : 'bg-[#0B0F17] border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-slate-100">
                      {snap.tf.toUpperCase()}
                    </span>
                    <span
                      className={`font-mono font-semibold ${
                        isBull ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {snap.trend}
                    </span>
                  </div>
                  <div className="mt-2 pt-2 border-t border-slate-800/60 flex items-center justify-between text-[11px] font-mono tabular-nums">
                    <div>
                      <span className="text-slate-500 block font-sans">Res</span>
                      <span className="text-rose-300">${fmt(snap.srResistance)}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-500 block font-sans">Sup</span>
                      <span className="text-emerald-300">${fmt(snap.srSupport)}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Interactive Candlestick Chart */}
          <KlineChart
            symbol={selectedSymbol}
            klines={klinesBySymbol[selectedSymbol]}
            selectedTimeframe={selectedTimeframe}
            onSelectTimeframe={setSelectedTimeframe}
            projectedTicket={{
              side: activeCoin.ladder.side,
              entry: activeCoin.ladder.entry,
              stop: activeCoin.ladder.hardStop100RPrice,
              target: activeCoin.ladder.fullTargetPrice,
              profitLockTrig: activeCoin.ladder.stage1LockTrig50Pct,
              profitLockStop: activeCoin.ladder.stage1LockStop035R,
            }}
          />

          {/* Layer 1: V15 7-Point Sniper Entry Gate Checklist */}
          <section className="border border-slate-800/80 rounded-xl bg-[#0B0F17] p-5">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-800/80">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  01. Layer-1 Sniper Entry Gate (28-Indicator Trap Blocker)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  3-Month backtest me is gate ne 42 me se 26 Full SL setups ko entry se pehle hi block kiya
                </p>
              </div>
              <div className="text-right font-mono tabular-nums">
                <span className="text-sm font-bold text-emerald-400">
                  {activeCoin.passedChecksCount}/{activeCoin.totalChecksCount} Passed
                </span>
                <span className="block text-[11px] text-slate-400">
                  Score: {activeCoin.sniperScorePct}%
                </span>
              </div>
            </div>

            {activeCoin.blockedReasonHinglish && (
              <div className="mt-3.5 p-3 rounded-lg border border-amber-500/30 bg-amber-950/15 text-xs text-amber-200 flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-amber-300">Trap Blocked by V15: </span>
                  {activeCoin.blockedReasonHinglish}
                </div>
              </div>
            )}

            <div className="divide-y divide-slate-800/60 mt-2">
              {activeCoin.sniperChecks.map((chk) => (
                <div
                  key={chk.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-medium text-slate-100">
                      {chk.stepNumber}. {chk.title}
                    </div>
                    <div className="text-slate-400 mt-0.5">{chk.hinglishSub}</div>
                  </div>
                  <div className="flex items-center gap-3 sm:text-right font-mono tabular-nums shrink-0">
                    <div>
                      <div className="text-slate-200">{chk.currentValue}</div>
                      <div className="text-[11px] text-slate-500">Req: {chk.targetRule}</div>
                    </div>
                    <span
                      className={`text-xs font-semibold w-16 text-right ${
                        chk.passed ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {chk.passed ? 'PASSED' : 'WAIT'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* RIGHT 5 COLUMNS: V15 EXECUTION TICKET + 5-LEVEL PRICE LADDER + LAYER 2 SCRATCH MONITOR */}
        <div className="xl:col-span-5 space-y-5">
          <section className="border border-slate-800/80 rounded-xl bg-[#0B0F17] p-5">
            {/* Ticket Header */}
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-800/80">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-400 font-mono">
                  <span>{activeCoin.usdPair} PERP</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeCoin.ladder.setupType.replace(/_/g, ' ')}</span>
                </div>
                <div className="flex items-center gap-2 mt-1">
                  {activeCoin.ladder.side === 'LONG' ? (
                    <ArrowUpRight className="w-5 h-5 text-emerald-400" />
                  ) : (
                    <ArrowDownRight className="w-5 h-5 text-rose-400" />
                  )}
                  <h2
                    className={`text-xl font-bold tracking-tight ${
                      activeCoin.ladder.side === 'LONG' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    V15 {activeCoin.ladder.side} EXECUTION TICKET
                  </h2>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  {activeCoin.ladder.convictionGrade} · Position: {activeCoin.ladder.quantity}{' '}
                  {activeCoin.usdPair.replace('USD', '')} ({activeCoin.ladder.leverageUsed}x)
                </p>
              </div>

              <div className="text-right font-mono tabular-nums">
                <div className="text-xs text-slate-400">Live Price · Net PnL</div>
                <div className="text-lg font-bold text-slate-100">
                  ${fmt(activeCoin.livePrice)}
                </div>
                <div
                  className={`text-xs font-bold ${
                    activeCoinLivePnl.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {activeCoinLivePnl.pnl >= 0
                    ? `+$${fmtUsd2(activeCoinLivePnl.pnl)}`
                    : `-$${fmtUsd2(Math.abs(activeCoinLivePnl.pnl))}`}{' '}
                  ({activeCoinLivePnl.rMult >= 0 ? `+${activeCoinLivePnl.rMult}R` : `${activeCoinLivePnl.rMult}R`})
                </div>
              </div>
            </div>

            {/* 5-LEVEL ZERO-TRAP PRICE LADDER */}
            <div className="py-4 space-y-2.5 border-b border-slate-800/80">
              <div className="text-xs font-semibold text-slate-300">
                02. V15 5-Level Zero-Trap Price Ladder (Entry → Scratch → 2-Stage Lock → TP)
              </div>

              <div className="divide-y divide-slate-800/70 border border-slate-800/80 rounded-lg bg-[#070A10] px-3.5">
                {/* 1. Entry */}
                <div className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-medium text-slate-200">1. Entry Price (Closed 15m)</span>
                    <span className="block text-[11px] text-slate-400">
                      Notional: ${activeCoin.ladder.notionalUsd.toLocaleString()}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-sm tabular-nums text-slate-100">
                    ${fmt(activeCoin.ladder.entry)}
                  </span>
                </div>

                {/* 2. Layer 2 Scratch (-0.25R) */}
                <div className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-medium text-amber-300">
                      2. Layer-2 Early Scratch (-0.25R Abort)
                    </span>
                    <span className="block text-[11px] text-slate-400">
                      Exit here if Bar +2/+3 closes across VWAP &amp; EMA34
                    </span>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <span className="font-bold text-sm text-amber-300 block">
                      ${fmt(activeCoin.ladder.scratch025RPrice)}
                    </span>
                    <span className="text-[11px] text-amber-400/90">
                      ${activeCoin.ladder.scratchLossUsd} (Saves 75% SL)
                    </span>
                  </div>
                </div>

                {/* 3. Hard Stop (-1.00R) */}
                <div className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-medium text-rose-300">
                      3. Hard Structure Stop (-1.00R Floor)
                    </span>
                    <span className="block text-[11px] text-slate-400">
                      Exchange protection stop loss
                    </span>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <span className="font-bold text-sm text-rose-400 block">
                      ${fmt(activeCoin.ladder.hardStop100RPrice)}
                    </span>
                    <span className="text-[11px] text-rose-400/80">
                      ${activeCoin.ladder.hardStopLossUsd} ({activeCoin.ladder.riskPct}% Risk)
                    </span>
                  </div>
                </div>

                {/* 4. Stage-1 Profit Lock (+0.35R at 50% TG) */}
                <div className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-medium text-cyan-300">
                      4. Stage-1 Lock (At 50% TG: ${fmt(activeCoin.ladder.stage1LockTrig50Pct)})
                    </span>
                    <span className="block text-[11px] text-slate-400">
                      Move SL to +0.35R (Trade becomes 100% risk-free)
                    </span>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <span className="font-bold text-sm text-cyan-300 block">
                      SL → ${fmt(activeCoin.ladder.stage1LockStop035R)}
                    </span>
                    <span className="text-[11px] text-emerald-400">
                      +${activeCoin.ladder.stage1LockedProfitUsd} Locked
                    </span>
                  </div>
                </div>

                {/* 5. Stage-2 Profit Lock (+0.70R at 75% TG) */}
                <div className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-medium text-sky-300">
                      5. Stage-2 Lock (At 75% TG: ${fmt(activeCoin.ladder.stage2LockTrig75Pct)})
                    </span>
                    <span className="block text-[11px] text-slate-400">
                      Trail SL to +0.70R (Doubles locked profit)
                    </span>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <span className="font-bold text-sm text-sky-300 block">
                      SL → ${fmt(activeCoin.ladder.stage2LockStop070R)}
                    </span>
                    <span className="text-[11px] text-emerald-400">
                      +${activeCoin.ladder.stage2LockedProfitUsd} Locked
                    </span>
                  </div>
                </div>

                {/* 6. Full 100% Target */}
                <div className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-medium text-emerald-300">
                      6. Full Target (100% ATR Take-Profit)
                    </span>
                    <span className="block text-[11px] text-slate-400">
                      Direct limit take-profit exit
                    </span>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <span className="font-bold text-sm text-emerald-400 block">
                      ${fmt(activeCoin.ladder.fullTargetPrice)}
                    </span>
                    <span className="text-[11px] text-emerald-300 font-semibold">
                      +${activeCoin.ladder.fullTargetProfitUsd} Net Win
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* LAYER 2 LIVE BAR +2/+3 MONITOR */}
            <div className="py-4 border-b border-slate-800/80">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-semibold text-slate-300">
                  03. Layer-2 Live Bar +2/+3 Scratch Monitor
                </span>
                <span
                  className={`font-mono font-semibold ${
                    activeCoin.layer2Guard.status === 'SAFE_HOLD'
                      ? 'text-emerald-400'
                      : activeCoin.layer2Guard.status === 'WATCH_VWAP'
                        ? 'text-amber-300'
                        : 'text-rose-400'
                  }`}
                >
                  {activeCoin.layer2Guard.statusLabel}
                </span>
              </div>

              <div className="p-3 rounded-lg border border-slate-800/80 bg-[#070A10] text-xs space-y-2">
                <p className="text-slate-300 leading-relaxed">
                  {activeCoin.layer2Guard.hinglishMessage}
                </p>
                <div className="flex items-center justify-between pt-2 border-t border-slate-800/60 font-mono text-[11px] text-slate-400 tabular-nums">
                  <span>Session VWAP: ${fmt(activeCoin.layer2Guard.sessionVwap)}</span>
                  <span aria-hidden="true">·</span>
                  <span>EMA34: ${fmt(activeCoin.layer2Guard.ema34)}</span>
                  <span aria-hidden="true">·</span>
                  <span>Counter-Vol: {activeCoin.layer2Guard.counterOrderflowPct}%</span>
                </div>
              </div>
            </div>

            {/* ACTION BUTTONS */}
            <div className="pt-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                onClick={handleTrackPosition}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {trackedForSelected
                  ? `Update Active ${activeCoin.usdPair} Slot`
                  : `Add Live ${activeCoin.usdPair} ${activeCoin.ladder.side} to Terminal`}
              </button>

              <button
                type="button"
                onClick={handleCopyTicket}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold bg-[#101726] hover:bg-slate-800 text-slate-200 border border-slate-700 transition-colors cursor-pointer"
              >
                {copiedTicket ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Copied Ticket
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy V15 Levels
                  </>
                )}
              </button>
            </div>
          </section>

          {/* ACTIVE 24x7 TRACKED SLOTS CARD */}
          <section className="border border-slate-800/80 rounded-xl bg-[#0B0F17] p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-slate-100">
                  Active 24×7 Live Positions ({Object.keys(trackedPositions).length}/5 Slots)
                </h3>
              </div>
              <span
                className={`text-xs font-mono font-bold tabular-nums ${
                  terminalSummary.liveUnrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                Live Total:{' '}
                {terminalSummary.liveUnrealizedPnl >= 0
                  ? `+$${fmtUsd2(terminalSummary.liveUnrealizedPnl)}`
                  : `-$${fmtUsd2(Math.abs(terminalSummary.liveUnrealizedPnl))}`}
              </span>
            </div>

            {Object.values(trackedPositions).length === 0 ? (
              <p className="text-xs text-slate-400 py-4">
                Koi active slot open nahi hai. Upar &ldquo;Add Live to Terminal&rdquo; ya &ldquo;Demo: LONG/SHORT 7/7&rdquo; dabayein.
              </p>
            ) : (
              <div className="divide-y divide-slate-800/70 mt-2">
                {Object.values(trackedPositions).map((pos) => {
                  if (!pos) return null;
                  const cur = livePrices[pos.symbol] ?? pos.entry;
                  const d = pos.symbol === 'XRPUSDT' || pos.symbol === 'SUIUSDT' ? 4 : 2;
                  let diff = pos.side === 'LONG' ? cur - pos.entry : pos.entry - cur;
                      const uPnl = Number((diff * pos.quantity).toFixed(2));
                  const rDist = Math.max(Math.abs(pos.entry - pos.hardStop), pos.entry * 0.005);
                  const rMult = Number((diff / rDist).toFixed(2));
                  return (
                    <div key={pos.symbol} className="py-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="font-semibold text-slate-100">
                            {pos.symbol.replace('USDT', 'USD')} · {pos.side} ({pos.setupType.replace(/_/g, ' ')})
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">
                            Entry ${pos.entry.toFixed(d)} · Scratch ${pos.scratch025R.toFixed(d)} · TP $
                            {pos.target.toFixed(d)}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          <div
                            className={`font-bold ${
                              uPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {uPnl >= 0
                              ? `+$${fmtUsd2(uPnl)}`
                              : `-$${fmtUsd2(Math.abs(uPnl))}`}{' '}
                            ({rMult >= 0 ? `+${rMult}R` : `${rMult}R`})
                          </div>
                          <div className="text-[11px] text-slate-400">Live ${cur.toFixed(d)}</div>
                        </div>
                      </div>

                      {/* Quick Close Buttons to Record Closed Time (IST) in Terminal Table */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-[11px] text-slate-400 mr-1">Close Trade:</span>
                        <button
                          type="button"
                          onClick={() => handleCloseTrackedWithReason(pos.symbol, 'TP_HIT')}
                          className="px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 font-mono text-[11px] cursor-pointer"
                        >
                          Close @ TP (${pos.target.toFixed(d)})
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCloseTrackedWithReason(pos.symbol, 'STAGE2_LOCK_070R')}
                          className="px-2 py-1 rounded bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 font-mono text-[11px] cursor-pointer"
                        >
                          Close @ +0.70R Lock
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCloseTrackedWithReason(pos.symbol, 'SCRATCH_025R')}
                          className="px-2 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-mono text-[11px] cursor-pointer"
                        >
                          Scratch @ -0.25R
                        </button>
                        <button
                          type="button"
                          aria-label={`Close ${pos.symbol} tracked slot at market`}
                          onClick={() => handleCloseTrackedWithReason(pos.symbol, 'MARKET_CLOSE')}
                          className="ml-auto p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* SECTION 3: V15 LIVE TRADE SETUPS TERMINAL TABLE (JUST LIKE V14 TERMINAL + V15 SCRATCH & 2-STAGE LOCK) */}
      <section className="border border-slate-800/80 rounded-xl bg-[#0B0F17] p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
              <Clock className="w-3.5 h-3.5" />
              <span>V15 LIVE TRADE SETUPS TERMINAL (WEBSOCKET AUTO-LOG · IST TIMEZONE)</span>
            </div>
            <h2 className="text-lg font-semibold text-slate-100 mt-1">
              04. V15 Live &amp; Closed Trade Setups Ledger — Entry Time, Closed Kab Hua, Entry, Scratch (-0.25R), SL, Lock &amp; Target (TG)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Jab bhi live market me 15m candle close par setup banta hai, wo seedha is terminal table me <strong className="text-emerald-300">LIVE RUNNING (WS)</strong> ke sath aata hai aur har second uska <strong className="text-emerald-300">Live Price &amp; Net PnL</strong> auto-sync hota hai.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Coin Filter */}
            <div className="flex flex-wrap items-center gap-1 bg-[#070A10] p-1 rounded-lg border border-slate-800">
              <button
                type="button"
                onClick={() => setTerminalCoinFilter('ALL')}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                  terminalCoinFilter === 'ALL'
                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                All 5 Coins
              </button>
              {SYMBOLS.map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => setTerminalCoinFilter(sym)}
                  className={`px-2.5 py-1 rounded text-xs font-mono transition-colors cursor-pointer ${
                    terminalCoinFilter === sym
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {toUsdSymbol(sym)}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportV15SetupsCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#101726] hover:bg-slate-800 text-slate-200 border border-slate-700 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 py-3.5 border-b border-slate-800/80 text-xs font-mono tabular-nums">
          <div className="p-2.5 rounded-lg bg-[#070A10] border border-slate-800/80">
            <span className="text-slate-400 block font-sans text-[11px]">Live Running (WS)</span>
            <span className="text-sm font-bold text-emerald-400">
              {terminalSummary.liveCount} Active (
              {terminalSummary.liveUnrealizedPnl >= 0
                ? `+$${fmtUsd2(terminalSummary.liveUnrealizedPnl)}`
                : `-$${fmtUsd2(Math.abs(terminalSummary.liveUnrealizedPnl))}`}
              )
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-[#070A10] border border-slate-800/80">
            <span className="text-slate-400 block font-sans text-[11px]">Full Target (TP Hit)</span>
            <span className="text-sm font-bold text-emerald-300">{terminalSummary.tpCount} Setups</span>
          </div>
          <div className="p-2.5 rounded-lg bg-[#070A10] border border-slate-800/80">
            <span className="text-slate-400 block font-sans text-[11px]">Stage-1/2 Profit Lock</span>
            <span className="text-sm font-bold text-cyan-300">{terminalSummary.lockCount} Setups</span>
          </div>
          <div className="p-2.5 rounded-lg bg-[#070A10] border border-slate-800/80">
            <span className="text-slate-400 block font-sans text-[11px]">Scratch Exit (-0.25R)</span>
            <span className="text-sm font-bold text-amber-300">{terminalSummary.scratchCount} Saved</span>
          </div>
          <div className="p-2.5 rounded-lg bg-[#070A10] border border-slate-800/80">
            <span className="text-slate-400 block font-sans text-[11px]">Trap Blocked ($0 Loss)</span>
            <span className="text-sm font-bold text-slate-300">{terminalSummary.blockedCount} Blocked</span>
          </div>
          <div className="p-2.5 rounded-lg bg-[#070A10] border border-slate-800/80">
            <span className="text-slate-400 block font-sans text-[11px]">V15 Net Realized + Live PnL</span>
            <span
              className={`text-sm font-bold ${
                terminalSummary.totalPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {terminalSummary.totalPnl >= 0
                ? `+$${fmtUsd2(terminalSummary.totalPnl)}`
                : `-$${fmtUsd2(Math.abs(terminalSummary.totalPnl))}`}
            </span>
          </div>
        </div>

        {/* Full Terminal Table */}
        <div className="overflow-x-auto mt-3">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="border-b border-slate-800 text-[10px] font-mono uppercase text-slate-400 bg-[#070A10]">
                <th className="py-2.5 px-1.5 whitespace-nowrap">Entry Time (IST)</th>
                <th className="py-2.5 px-1.5 whitespace-nowrap">Closed Kab Hua</th>
                <th className="py-2.5 px-1.5 whitespace-nowrap">Coin</th>
                <th className="py-2.5 px-1.5 whitespace-nowrap">Side &amp; Setup</th>
                <th className="py-2.5 px-1.5 text-right whitespace-nowrap">Entry</th>
                <th className="py-2.5 px-1.5 text-right whitespace-nowrap">Scratch (-0.25R)</th>
                <th className="py-2.5 px-1.5 text-right whitespace-nowrap">SL (-1.0R)</th>
                <th className="py-2.5 px-1.5 text-right whitespace-nowrap">Lock (+0.35/+0.70R)</th>
                <th className="py-2.5 px-1.5 text-right whitespace-nowrap">Target (TG)</th>
                <th className="py-2.5 px-1.5 text-right whitespace-nowrap">Exit / Live</th>
                <th className="py-2.5 px-1.5 whitespace-nowrap">V15 Result</th>
                <th className="py-2.5 px-1.5 text-right whitespace-nowrap">Net PnL (USD)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
              {v15TerminalRows.map((row) => {
                const dec = row.symbol === 'XRPUSDT' || row.symbol === 'SUIUSDT' ? 4 : 2;
                const isLiveOpen = row.v15Status === 'LIVE_RUNNING';
                const isBlocked = row.v15Status === 'TRAP_BLOCKED';
                const isPositive = row.v15PnlUsd > 0;
                const isZero = row.v15PnlUsd === 0;
                const shortEntryTime = row.entryTimeIst.replace(/^2026-/, '');
                const shortClosedTime = row.closedTimeIst.replace(/^2026-/, '');

                return (
                  <tr
                    key={row.id}
                    className={
                      isLiveOpen
                        ? 'bg-emerald-950/20 hover:bg-emerald-950/30'
                        : isBlocked
                          ? 'bg-slate-900/30 text-slate-400 hover:bg-slate-900/50'
                          : 'hover:bg-slate-900/40'
                    }
                  >
                    <td className="py-2.5 px-1.5 whitespace-nowrap text-slate-200">
                      {shortEntryTime}
                    </td>
                    <td className="py-2.5 px-1.5 whitespace-nowrap">
                      {isLiveOpen ? (
                        <span className="inline-flex items-center gap-1.5 text-emerald-400 font-semibold">
                          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                          LIVE RUNNING (WS)
                        </span>
                      ) : isBlocked ? (
                        <span className="text-amber-300/90">SKIPPED AT ENTRY</span>
                      ) : (
                        <span className="text-slate-300">{shortClosedTime}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-1.5 font-bold text-slate-100 whitespace-nowrap">
                      {row.usdPair}
                    </td>
                    <td className="py-2.5 px-1.5 whitespace-nowrap font-sans">
                      <span
                        className={`font-mono font-bold mr-1 ${
                          row.side === 'LONG' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {row.side}
                      </span>
                      <span className="text-slate-400">{row.setupType.replace(/_/g, ' ')}</span>
                    </td>
                    <td className="py-2.5 px-1.5 text-right text-slate-100 font-semibold whitespace-nowrap">
                      ${row.entryPrice.toFixed(dec)}
                    </td>
                    <td className="py-2.5 px-1.5 text-right text-amber-300 whitespace-nowrap">
                      ${row.scratch025RPrice.toFixed(dec)}
                    </td>
                    <td className="py-2.5 px-1.5 text-right text-rose-400 whitespace-nowrap">
                      ${row.stopLossPrice.toFixed(dec)}
                    </td>
                    <td className="py-2.5 px-1.5 text-right text-cyan-300 whitespace-nowrap">
                      ${row.stage1LockStop035R.toFixed(dec)} / ${row.stage2LockStop070R.toFixed(dec)}
                    </td>
                    <td className="py-2.5 px-1.5 text-right text-emerald-400 font-semibold whitespace-nowrap">
                      ${row.targetPrice.toFixed(dec)}
                    </td>
                    <td className="py-2.5 px-1.5 text-right text-slate-100 font-semibold whitespace-nowrap">
                      ${row.closedOrLivePrice.toFixed(dec)}
                    </td>
                    <td className="py-2.5 px-1.5 whitespace-nowrap font-sans">
                      <span
                        className={`font-medium ${
                          row.v15Status === 'TP_HIT' || isLiveOpen
                            ? 'text-emerald-400 font-semibold'
                            : row.v15Status === 'STAGE1_LOCK_035R' ||
                                row.v15Status === 'STAGE2_LOCK_070R'
                              ? 'text-cyan-300'
                              : row.v15Status === 'SCRATCH_025R'
                                ? 'text-amber-300'
                                : row.v15Status === 'MANUAL_CLOSE'
                                  ? isPositive
                                    ? 'text-emerald-300'
                                    : 'text-rose-300'
                                  : 'text-slate-400'
                        }`}
                      >
                        {row.v15StatusBadge}
                      </span>
                    </td>
                    <td
                      className={`py-2.5 px-1.5 text-right font-bold whitespace-nowrap ${
                        isPositive || (isLiveOpen && isZero)
                          ? 'text-emerald-400'
                          : isZero
                            ? 'text-slate-400'
                            : 'text-amber-300'
                      }`}
                    >
                      {isPositive
                        ? `+$${fmtUsd2(row.v15PnlUsd)}`
                        : isLiveOpen && isZero
                          ? '$0.00 (0.00R)'
                          : isZero
                            ? '$0.00 (Saved)'
                            : `-$${fmtUsd2(Math.abs(row.v15PnlUsd))}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

