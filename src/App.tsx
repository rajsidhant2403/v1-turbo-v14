import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  RefreshCw,
  ShieldAlert,
  ListChecks,
  Scale,
  Award,
  Activity,
  Wifi,
  Download,
} from 'lucide-react';
import {
  SYMBOLS,
  SymbolCode,
  SymbolConfig,
  EnrichedKline,
  DEFAULT_V14_CONFIGS,
  DEFAULT_WALLET_BALANCE,
  generateDeterministicKlines,
  addIndicators,
  fetchLiveOrFallbackKlines,
  extractNovemberSetups,
  utcToIstString,
} from './engine/v14Engine';
import { TgStrategyAnalysisView, TgViewSection } from './components/TgStrategyAnalysisView';
import { SlStrategyAnalysisLab } from './components/SlStrategyAnalysisLab';
import { EntryToSlVsTgSideBySideLab } from './components/EntryToSlVsTgSideBySideLab';
import { ThreeMonthBacktestLab } from './components/ThreeMonthBacktestLab';
import { V15LiveScannerTerminal } from './components/V15LiveScannerTerminal';

function getNext15mCloseSeconds(): number {
  const nowSec = Math.floor(Date.now() / 1000);
  const rem = 900 - (nowSec % 900);
  return rem === 900 ? 0 : rem;
}

const BINANCE_FUTURES_WS_URL =
  'wss://fstream.binance.com/stream?streams=solusdt@aggTrade/ethusdt@aggTrade/xrpusdt@aggTrade/suiusdt@aggTrade/btcusdt@aggTrade/solusdt@kline_15m/ethusdt@kline_15m/xrpusdt@kline_15m/suiusdt@kline_15m/btcusdt@kline_15m';

export default function App() {
  const [activeSection, setActiveSection] = useState<TgViewSection>('v15_live');
  const [selectedSymbol, setSelectedSymbol] = useState<SymbolCode>('SOLUSDT');
  const [walletBalance, setWalletBalance] = useState<number>(DEFAULT_WALLET_BALANCE);
  const [configs] = useState<Record<SymbolCode, SymbolConfig>>(() => ({
    ...DEFAULT_V14_CONFIGS,
  }));

  const [klinesBySymbol, setKlinesBySymbol] = useState<Record<SymbolCode, EnrichedKline[]>>(() => {
    const map = {} as Record<SymbolCode, EnrichedKline[]>;
    for (const sym of SYMBOLS) {
      const raw = generateDeterministicKlines(sym, 720);
      map[sym] = addIndicators(raw);
    }
    return map;
  });

  const [livePrices, setLivePrices] = useState<Record<SymbolCode, number>>(() => ({
    SOLUSDT: 92.28,
    ETHUSDT: 2281.45,
    XRPUSDT: 1.2742,
    SUIUSDT: 0.8876,
    BTCUSDT: 77185.5,
  }));

  const [next15mCloseSec, setNext15mCloseSec] = useState<number>(() => getNext15mCloseSeconds());
  const [isLiveSynced, setIsLiveSynced] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [wsTickCount, setWsTickCount] = useState<number>(0);
  const [lastWsTickIst, setLastWsTickIst] = useState<string>(() => utcToIstString(Date.now(), true));
  const wsConnectedRef = useRef<boolean>(false);
  const isSyncingRef = useRef<boolean>(false);
  const pendingCloseSyncRef = useRef<boolean>(false);

  const syncMarketKlines = useCallback(async (silent = false, forceAfterInFlight = false) => {
    if (isSyncingRef.current) {
      if (forceAfterInFlight) {
        pendingCloseSyncRef.current = true;
      }
      return;
    }
    isSyncingRef.current = true;
    if (!silent) setIsSyncing(true);
    try {
      const nextKlines = {} as Record<SymbolCode, EnrichedKline[]>;
      const nextPrices = {} as Record<SymbolCode, number>;
      let anyLive = false;
      await Promise.all(
        SYMBOLS.map(async (sym) => {
          const { klines, source } = await fetchLiveOrFallbackKlines(sym, 720);
          const enriched = addIndicators(klines);
          nextKlines[sym] = enriched;
          if (enriched.length > 0) {
            const lastBar = enriched[enriched.length - 1];
            nextPrices[sym] = lastBar.close;
          }
          if (source === 'BINANCE_FUTURES_LIVE') {
            anyLive = true;
          }
        })
      );
      setKlinesBySymbol(nextKlines);
      // Only seed livePrices from REST if WebSocket has not already delivered a fresher tick
      setLivePrices((prev) => (wsConnectedRef.current ? prev : { ...prev, ...nextPrices }));
      setIsLiveSynced(anyLive);
      setLastWsTickIst(utcToIstString(Date.now(), true));
    } finally {
      isSyncingRef.current = false;
      if (!silent) setIsSyncing(false);
      if (pendingCloseSyncRef.current) {
        pendingCloseSyncRef.current = false;
        void syncMarketKlines(true, false);
      }
    }
  }, []);

  useEffect(() => {
    syncMarketKlines(false);
  }, [syncMarketKlines]);

  // Connect Real-Time Binance Futures Multi-Stream WebSocket (@aggTrade + @kline_15m)
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let unmounted = false;

    const connectWs = () => {
      if (unmounted) return;
      try {
        ws = new WebSocket(BINANCE_FUTURES_WS_URL);
        ws.onopen = () => {
          if (unmounted) return;
          wsConnectedRef.current = true;
          setWsConnected(true);
        };
        ws.onmessage = (event) => {
          if (unmounted) return;
          try {
            const payload = JSON.parse(event.data);
            const data = payload?.data;
            if (!data) return;

            const sym = data.s as SymbolCode | undefined;
            if (!sym || !SYMBOLS.includes(sym)) return;

            // Handle @aggTrade sub-second trade price OR @kline_15m close price
            const rawPrice = data.p ?? data.k?.c;
            const closePrice = parseFloat(rawPrice);
            if (!Number.isFinite(closePrice) || closePrice <= 0) return;

            setLivePrices((prev) => {
              if (prev[sym] === closePrice) return prev;
              return {
                ...prev,
                [sym]: closePrice,
              };
            });
            setWsTickCount((c) => c + 1);
            setLastWsTickIst(utcToIstString(Date.now(), true));

            // Update the forming last kline bar in memory so chart & live metrics stay in sync
            setKlinesBySymbol((prevKlines) => {
              const arr = prevKlines[sym];
              if (!arr || arr.length === 0) return prevKlines;
              const lastIdx = arr.length - 1;
              const lastBar = arr[lastIdx];
              if (Math.abs(lastBar.close - closePrice) < 1e-8) return prevKlines;
              const updatedBar: EnrichedKline = {
                ...lastBar,
                close: closePrice,
                high: Math.max(lastBar.high, closePrice),
                low: Math.min(lastBar.low, closePrice),
              };
              const nextArr = arr.slice();
              nextArr[lastIdx] = updatedBar;
              return {
                ...prevKlines,
                [sym]: nextArr,
              };
            });

            // If 15m candle closed on WebSocket (k.x === true), re-sync klines & indicators immediately
            if (data.k?.x === true) {
              syncMarketKlines(true, true);
            }
          } catch {
            // Ignore malformed WS frame
          }
        };
        ws.onerror = () => {
          wsConnectedRef.current = false;
          setWsConnected(false);
        };
        ws.onclose = () => {
          wsConnectedRef.current = false;
          if (!unmounted) {
            setWsConnected(false);
            reconnectTimer = setTimeout(connectWs, 4000);
          }
        };
      } catch {
        wsConnectedRef.current = false;
        setWsConnected(false);
      }
    };

    connectWs();

    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [syncMarketKlines]);

  // 1-second countdown & periodic REST fallback sync (NO synthetic Math.sin price manipulation)
  useEffect(() => {
    let secCounter = 0;
    const timer = setInterval(() => {
      secCounter += 1;
      const rem = getNext15mCloseSeconds();
      setNext15mCloseSec(rem);

      // Auto-sync 15m klines right on 15m bar close, or every 15s as REST fallback when WS is disconnected
      if (rem === 0 || (!wsConnectedRef.current && secCounter % 15 === 0)) {
        syncMarketKlines(true);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [syncMarketKlines]);

  const novemberSetups = useMemo(() => {
    return extractNovemberSetups(
      klinesBySymbol,
      configs,
      walletBalance,
      '2026-11-01',
      true
    );
  }, [klinesBySymbol, configs, walletBalance]);

  return (
    <div className="min-h-screen bg-[#070A10] text-slate-100 flex flex-col selection:bg-emerald-500/30">
      {/* SIMPLE, PREMIUM 3-ZONE TOP BAR */}
      <header className="sticky top-0 z-30 h-14 border-b border-slate-800/80 bg-[#070A10]/95 backdrop-blur px-4 lg:px-6 flex items-center justify-between gap-4">
        {/* Zone 1: Brand Title + WebSocket Telemetry */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-emerald-500/15 border border-emerald-500/40 text-emerald-400">
            <Activity className="w-4 h-4" />
          </div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm tracking-tight text-slate-100 whitespace-nowrap">
              V15 Zero-Trap 24×7 Terminal
            </span>
            <span className="hidden md:inline text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-mono text-emerald-400">
              <Wifi className="w-3.5 h-3.5" />
              {wsConnected ? 'WS Connected (fstream.binance.com)' : 'REST Polling Fallback'}
            </span>
          </div>
        </div>

        {/* Zone 2: Clean Segmented View Switcher */}
        <nav
          className="flex items-center gap-1 bg-[#0B0F17] p-1 rounded-lg border border-slate-800/80 overflow-x-auto"
          aria-label="Workspace Views"
        >
          <button
            type="button"
            onClick={() => setActiveSection('v15_live')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'v15_live'
                ? 'bg-emerald-500 text-slate-950 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            V15 Live 24×7 Scanner &amp; Setups
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('backtest_3m')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'backtest_3m'
                ? 'bg-emerald-500 text-slate-950 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            3-Month Backtest (V14 vs V15)
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('tg_vs_sl')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'tg_vs_sl'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            SL vs TG (28 Ind)
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('all_sl')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'all_sl'
                ? 'bg-rose-500 text-slate-950 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            All SL Lab
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('all_tg')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'all_tg'
                ? 'bg-emerald-500 text-slate-950 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            All TG Lab
          </button>
        </nav>

        {/* Zone 3: Sync & Code ZIP Download */}
        <div className="flex items-center gap-2 shrink-0">
          <a
            href="/v15-full-code.zip"
            download="v15-full-code.zip"
            title="Download Full Source Code (.zip)"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Code ZIP
          </a>
          <button
            type="button"
            onClick={() => syncMarketKlines(false)}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#0B0F17] hover:bg-slate-800 text-slate-200 border border-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-emerald-400' : 'text-emerald-400'}`} />
            {isSyncing ? 'Syncing...' : 'Sync Live 15m'}
          </button>
        </div>
      </header>

      {/* MAIN WORKSPACE */}
      <main className="flex-1 max-w-[1480px] w-full mx-auto px-4 lg:px-6 py-6">
        {activeSection === 'v15_live' ? (
          <V15LiveScannerTerminal
            klinesBySymbol={klinesBySymbol}
            configs={configs}
            walletBalance={walletBalance}
            onChangeWalletBalance={setWalletBalance}
            livePrices={livePrices}
            selectedSymbol={selectedSymbol}
            onSelectSymbol={setSelectedSymbol}
            next15mCloseSec={next15mCloseSec}
            isLiveBinance={isLiveSynced}
            wsConnected={wsConnected}
            wsTickCount={wsTickCount}
            lastWsTickIst={lastWsTickIst}
            novemberSetups={novemberSetups}
          />
        ) : activeSection === 'backtest_3m' ? (
          <ThreeMonthBacktestLab />
        ) : activeSection === 'tg_vs_sl' ? (
          <EntryToSlVsTgSideBySideLab
            novemberSetups={novemberSetups}
            klinesBySymbol={klinesBySymbol}
          />
        ) : activeSection === 'all_sl' ? (
          <SlStrategyAnalysisLab
            novemberSetups={novemberSetups}
            klinesBySymbol={klinesBySymbol}
            mode="sl_lab"
          />
        ) : (
          <TgStrategyAnalysisView
            novemberSetups={novemberSetups}
            klinesBySymbol={klinesBySymbol}
            activeSection={activeSection}
            onChangeSection={setActiveSection}
          />
        )}
      </main>
    </div>
  );
}
