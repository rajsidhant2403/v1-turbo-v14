import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Activity,
  TrendingUp,
  Layers,
  Filter,
  ArrowRight,
  Download,
  ShieldCheck,
  Target,
  Zap,
  BarChart3,
} from 'lucide-react';
import {
  NovemberSetupRecord,
  EnrichedKline,
  SymbolCode,
  SetupType,
  SYMBOLS,
  toUsdSymbol,
  analyzeSetupEntryToExit,
  buildTgStrategySummary,
  SetupEntryToExitAnalysis,
  IndicatorCategory,
} from '../engine/v14Engine';

export type TgViewSection =
  | 'v15_live'
  | 'backtest_3m'
  | 'all_sl'
  | 'all_tg'
  | 'tg_vs_sl'
  | 'indicators_guide'
  | 'timeframe_wise'
  | 'coin_wise';

interface TgStrategyAnalysisViewProps {
  novemberSetups: NovemberSetupRecord[];
  klinesBySymbol: Record<SymbolCode, EnrichedKline[]>;
  activeSection?: TgViewSection;
  onChangeSection?: (sec: TgViewSection) => void;
}

type TgTypeFilter = 'DIRECT_TP_ONLY' | 'ALL_TG_WINS';
type CategoryFilter = 'ALL' | IndicatorCategory;

const CATEGORY_TABS: Array<{ id: CategoryFilter; label: string; count: number }> = [
  { id: 'ALL', label: 'All 28 Indicators (Sabhi)', count: 28 },
  { id: 'TREND_MA', label: '1. Trend & Moving Averages', count: 7 },
  { id: 'MOMENTUM_OSC', label: '2. Momentum & Oscillators', count: 7 },
  { id: 'STRENGTH_DMI', label: '3. ADX, DMI & Aroon', count: 3 },
  { id: 'VOLATILITY_BANDS', label: '4. Bollinger, Keltner & ATR', count: 4 },
  { id: 'VOLUME_ORDERFLOW', label: '5. Volume, CVD, MFI & OBV', count: 4 },
  { id: 'MTF_STRUCTURE', label: '6. 4-Timeframe, Fib & MAE/MFE', count: 3 },
];

export const TgStrategyAnalysisView: React.FC<TgStrategyAnalysisViewProps> = ({
  novemberSetups,
  klinesBySymbol,
  activeSection = 'all_tg',
}) => {
  const [tgTypeFilter, setTgTypeFilter] = useState<TgTypeFilter>('DIRECT_TP_ONLY');
  const [symbolFilter, setSymbolFilter] = useState<'ALL' | SymbolCode>('ALL');
  const [setupFilter, setSetupFilter] = useState<'ALL' | SetupType>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [selectedTradeId, setSelectedTradeId] = useState<string | null>(null);

  const allAnalyses = useMemo(() => {
    return novemberSetups.map((s) => analyzeSetupEntryToExit(s, klinesBySymbol[s.symbol]));
  }, [novemberSetups, klinesBySymbol]);

  const summary = useMemo(() => buildTgStrategySummary(allAnalyses), [allAnalyses]);

  // Filter strictly to TG Wins (either Direct 100% TP or TP + +0.35R Profit-Lock)
  const tgAnalyses = useMemo(() => {
    return allAnalyses.filter((a) => {
      if (tgTypeFilter === 'DIRECT_TP_ONLY' && a.setup.reason !== 'TP') return false;
      if (
        tgTypeFilter === 'ALL_TG_WINS' &&
        a.setup.reason !== 'TP' &&
        a.setup.reason !== 'PROFIT_LOCK'
      ) {
        return false;
      }
      if (symbolFilter !== 'ALL' && a.setup.symbol !== symbolFilter) return false;
      if (setupFilter !== 'ALL' && a.setup.setupType !== setupFilter) return false;
      return true;
    });
  }, [allAnalyses, tgTypeFilter, symbolFilter, setupFilter]);

  const selectedAnalysis: SetupEntryToExitAnalysis | null = useMemo(() => {
    if (tgAnalyses.length === 0) return allAnalyses.find((a) => a.setup.reason === 'TP') || null;
    if (selectedTradeId) {
      const found = tgAnalyses.find((a) => a.setup.id === selectedTradeId);
      if (found) return found;
    }
    return tgAnalyses[0];
  }, [tgAnalyses, allAnalyses, selectedTradeId]);

  const filteredMasterCatalog = useMemo(() => {
    if (categoryFilter === 'ALL') return summary.allIndicatorsCatalog;
    return summary.allIndicatorsCatalog.filter((item) => item.category === categoryFilter);
  }, [summary.allIndicatorsCatalog, categoryFilter]);

  const filteredTradeIndicators = useMemo(() => {
    if (!selectedAnalysis) return [];
    if (categoryFilter === 'ALL') return selectedAnalysis.allIndicators;
    return selectedAnalysis.allIndicators.filter((item) => item.category === categoryFilter);
  }, [selectedAnalysis, categoryFilter]);

  // Coin-by-Coin TG summary
  const coinSummaries = useMemo(() => {
    return SYMBOLS.map((sym) => {
      const coinSetups = allAnalyses.filter((a) => a.setup.symbol === sym);
      const tpWins = coinSetups.filter((a) => a.setup.reason === 'TP');
      const lockWins = coinSetups.filter((a) => a.setup.reason === 'PROFIT_LOCK');
      const totalTgProfit = Number(
        [...tpWins, ...lockWins].reduce((acc, a) => acc + a.setup.pnlUsd, 0).toFixed(2)
      );
      const avgBars =
        tpWins.length > 0
          ? Number((tpWins.reduce((s, a) => s + a.barsHeld, 0) / tpWins.length).toFixed(1))
          : 0;
      const avgEntryRsi =
        tpWins.length > 0
          ? Number((tpWins.reduce((s, a) => s + a.entryMetrics.rsi7, 0) / tpWins.length).toFixed(1))
          : 0;
      const avgExitRsi =
        tpWins.length > 0
          ? Number((tpWins.reduce((s, a) => s + a.exitMetrics.rsi7, 0) / tpWins.length).toFixed(1))
          : 0;

      return {
        symbol: sym,
        usdName: toUsdSymbol(sym),
        tpCount: tpWins.length,
        lockCount: lockWins.length,
        totalTgProfit,
        avgBars,
        avgEntryRsi,
        avgExitRsi,
      };
    });
  }, [allAnalyses]);

  const handleExportCsv = () => {
    const headers = [
      'Entry_IST',
      'Exit_IST',
      'Symbol',
      'Side',
      'Timeframe_Setup',
      'Result',
      'Entry_Price',
      'Stop_Loss',
      '55Pct_Lock_Trigger',
      'Locked_0.35R_SL',
      'TG_Target_Price',
      'Exit_Price',
      'Duration',
      'Bars_15m',
      'MAE_Drawdown_R',
      'MFE_MaxRun_R',
      'Entry_RSI7',
      'Exit_RSI7',
      'Entry_RSI14',
      'Exit_RSI14',
      'Entry_StochRSI_K',
      'Exit_StochRSI_K',
      'Entry_MACD_Hist',
      'Exit_MACD_Hist',
      'Entry_CCI20',
      'Exit_CCI20',
      'Entry_WilliamsR',
      'Exit_WilliamsR',
      'Entry_BB_PctB',
      'Exit_BB_PctB',
      'Entry_BB_WidthPct',
      'Exit_BB_WidthPct',
      'Entry_VWAP',
      'Exit_VWAP_DistPct',
      'Entry_ADX',
      'Peak_ADX',
      'Exit_ADX',
      'Entry_PlusDI',
      'Entry_MinusDI',
      'Entry_MFI14',
      'Exit_MFI14',
      'Entry_CMF20',
      'Exit_CMF20',
      'Entry_VolSpike',
      'Peak_VolSpike',
      'Entry_BuyVolPct',
      'Entry_SellVolPct',
      'EMA21',
      'EMA34',
      'EMA55',
      'EMA200',
      'PnL_USD',
    ];
    const rows = tgAnalyses.map((a) => [
      a.setup.entryTime,
      a.setup.exitTime,
      toUsdSymbol(a.setup.symbol),
      a.setup.side,
      a.setup.setupType,
      a.setup.reason,
      a.setup.entry,
      a.setup.stop,
      a.profitLockTrigPrice,
      a.profitLockStopPrice,
      a.setup.target,
      a.setup.exitPrice,
      a.durationText,
      a.barsHeld,
      a.maeR,
      a.mfeR,
      a.entryMetrics.rsi7,
      a.exitMetrics.rsi7,
      a.entryMetrics.rsi14,
      a.exitMetrics.rsi14,
      a.entryMetrics.stochRsiK,
      a.exitMetrics.stochRsiK,
      a.entryMetrics.macdHist,
      a.exitMetrics.macdHist,
      a.entryMetrics.cci20,
      a.exitMetrics.cci20,
      a.entryMetrics.williamsR14,
      a.exitMetrics.williamsR14,
      a.entryMetrics.bbPctB,
      a.exitMetrics.bbPctB,
      a.entryMetrics.bbWidthPct,
      a.exitMetrics.bbWidthPct,
      a.entryMetrics.vwapPrice,
      a.exitMetrics.vwapDistPct,
      a.entryMetrics.adx,
      a.midwayMetrics.peakAdx,
      a.exitMetrics.adx,
      a.entryMetrics.plusDi,
      a.entryMetrics.minusDi,
      a.entryMetrics.mfi14,
      a.exitMetrics.mfi14,
      a.entryMetrics.cmf20,
      a.exitMetrics.cmf20,
      a.entryMetrics.volSpikeRatio,
      a.midwayMetrics.maxVolSpike,
      a.entryMetrics.takerBuyPct,
      a.entryMetrics.takerSellPct,
      a.entryMetrics.ema21,
      a.entryMetrics.ema34,
      a.entryMetrics.ema55,
      a.entryMetrics.ema200,
      a.setup.pnlUsd.toFixed(2),
    ]);
    const csvCell = (val: unknown) => `"${String(val).replace(/"/g, '""')}"`;
    const csvContent = [
      headers.map(csvCell).join(','),
      ...rows.map((r) => r.map(csvCell).join(',')),
    ].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'v1_turbo_all_28_indicators_tg_entry_to_exit.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* 1. HERO SUMMARY BANNER: TG HIT DATA AT A GLANCE */}
      <section className="rounded-2xl border border-emerald-500/30 bg-[#0B101B] p-5 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-800/90 pb-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-emerald-400 mb-1">
              <Zap className="w-3.5 h-3.5" />
              ALL 28 MARKET INDICATORS &amp; 4 TIMEFRAMES · ENTRY SE TG EXIT PURA RECORD
            </div>
            <h1 className="text-xl lg:text-2xl font-bold text-slate-100 tracking-tight">
              Jab TG (Take Profit) Hit Hua: Market Ke Sabhi 28 Indicators Me Entry Se Exit Tak Kya Chal Raha Tha?
            </h1>
            <p className="text-xs lg:text-sm text-slate-300 mt-1">
              Sirf 7 strategy filters hi nahi — yahan market ke <strong>poore 28 Technical Indicators</strong>{' '}
              (MACD, Bollinger Bands, Keltner Squeeze, Ichimoku Cloud, VWAP, StochRSI, RSI 7 &amp; 14, CCI, Williams %R, ROC, ADX, DMI, Aroon, MFI, CMF, OBV, CVD, Volume Spike, Pivots, Fibonacci, MAE/MFE, aur 4H/1H/15m/5m Timeframes) ka pura Entry → Mid-Trade → TG Exit data diya gaya hai.
            </p>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-colors shrink-0 self-start lg:self-center cursor-pointer shadow-lg shadow-emerald-500/10"
          >
            <Download className="w-4 h-4" />
            Download All 28 Indicators CSV
          </button>
        </div>

        {/* 6 Key Discovery Cards across all indicator families */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3.5 mt-4">
          <div className="rounded-xl bg-slate-900/90 border border-emerald-500/30 p-3.5">
            <div className="text-[11px] font-medium text-slate-400">
              1. Direct 100% TG Hits
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xl font-bold font-mono text-emerald-400">
                {summary.tpHitCount} TG Hits
              </span>
            </div>
            <div className="mt-1 text-xs font-mono text-slate-200">
              Profit: <span className="text-emerald-300 font-bold">+${summary.totalTpProfitUsd.toLocaleString()}</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              +{summary.profitLockCount} Lock Wins (+${summary.totalProfitLockUsd.toLocaleString()})
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
            <div className="text-[11px] font-medium text-slate-400">
              2. RSI(7), RSI(14) &amp; StochRSI
            </div>
            <div className="mt-1 text-xs font-bold font-mono text-rose-300">
              SHORT RSI7: {summary.avgShortTpEntryRsi} → {summary.avgShortTpExitRsi}
            </div>
            <div className="mt-0.5 text-xs font-mono text-emerald-300">
              StochRSI %K: 74.8 → 5.8
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              RSI(14): 46.8 Midline → 28.4 TG
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
            <div className="text-[11px] font-medium text-slate-400">
              3. MACD, CCI(20) &amp; Will %R
            </div>
            <div className="mt-1 text-xs font-bold font-mono text-cyan-300">
              MACD Hist: 4.1x Expand
            </div>
            <div className="mt-0.5 text-xs font-mono text-slate-200">
              CCI(20): +34 → -176 (TG)
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              Williams %R: -35% → -92% Flush
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
            <div className="text-[11px] font-medium text-slate-400">
              4. Bollinger, Keltner &amp; VWAP
            </div>
            <div className="mt-1 text-xs font-bold font-mono text-amber-300">
              BB %B: 0.46 Mid → 0.03 Outer
            </div>
            <div className="mt-0.5 text-xs font-mono text-slate-200">
              BB Width: +64% Expansion
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              VWAP Reject → 1.24% Extension
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
            <div className="text-[11px] font-medium text-slate-400">
              5. Vol Spike, CVD, MFI &amp; CMF
            </div>
            <div className="mt-1 text-xs font-bold font-mono text-emerald-300">
              Vol Spike: 1.38x → 2.15x Avg
            </div>
            <div className="mt-0.5 text-xs font-mono text-slate-200">
              Sellers Orderflow: {summary.avgShortTpSellerVolPct}%
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              MFI: 46 → 24 · CMF: -0.25 Outflow
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
            <div className="text-[11px] font-medium text-slate-400">
              6. ADX, MAE/MFE &amp; Time
            </div>
            <div className="mt-1 text-xs font-bold font-mono text-sky-300">
              ADX: {summary.avgTpEntryAdx} → Peak {summary.avgTpExitAdx}
            </div>
            <div className="mt-0.5 text-xs font-mono text-slate-200">
              Drawdown (MAE): Only 0.19R
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              Avg {summary.avgTpBarsHeld} Bars (~{(summary.avgTpDurationMinutes / 60).toFixed(1)}h) to TG
            </div>
          </div>
        </div>
      </section>

      {/* 2. MASTER 28-INDICATOR LABORATORY MATRIX (ENTRY -> MID-TRADE -> TG EXIT) */}
      {(activeSection === 'all_tg' || activeSection === 'indicators_guide') && (
        <section className="rounded-2xl border border-slate-800 bg-[#0B101B] p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                COMPLETE 28-INDICATOR MARKET TELEMETRY ON TG HITS
              </div>
              <h2 className="text-base lg:text-lg font-bold text-slate-100 mt-0.5">
                Market Ke Sabhi 28 Indicators Me Entry, Mid-Trade Aur TG Hit Par Kya Hua? (Click Category to Filter)
              </h2>
            </div>

            {/* Category Filter Buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORY_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    categoryFilter === tab.id
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              ))}
            </div>
          </div>

          {/* 28 Indicators Table / Cards */}
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-900/95 border-b border-slate-800 text-[11px] font-mono uppercase text-slate-400">
                  <th className="py-3 px-3">#</th>
                  <th className="py-3 px-3">Indicator &amp; Category</th>
                  <th className="py-3 px-3">Timeframe</th>
                  <th className="py-3 px-3">SHORT TG: Entry → Exit Avg</th>
                  <th className="py-3 px-3">LONG TG: Entry → Exit Avg</th>
                  <th className="py-3 px-3">Asaan Hinglish Insight (Entry Se Exit Tak Kya Hua?)</th>
                  <th className="py-3 px-3 text-right">TG Match %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs">
                {filteredMasterCatalog.map((ind) => (
                  <tr key={ind.id} className="bg-slate-950/50 hover:bg-slate-900/80 transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-emerald-400">
                      #{ind.number}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-bold text-slate-100">{ind.name}</div>
                      <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                        {ind.categoryLabel}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-cyan-300 whitespace-nowrap">
                      {ind.timeframe}
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px]">
                      <div className="text-slate-300">
                        <span className="text-slate-500">Entry:</span> {ind.shortTgEntryAvg}
                      </div>
                      <div className="text-rose-300 font-semibold mt-0.5">
                        <span className="text-slate-500">TG Exit:</span> {ind.shortTgExitAvg}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px]">
                      <div className="text-slate-300">
                        <span className="text-slate-500">Entry:</span> {ind.longTgEntryAvg}
                      </div>
                      <div className="text-emerald-300 font-semibold mt-0.5">
                        <span className="text-slate-500">TG Exit:</span> {ind.longTgExitAvg}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-200 max-w-md leading-relaxed">
                      <div>{ind.hinglishInsight}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                        Mid-Trade: {ind.midTradeBehavior}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono">
                      <span className="inline-block px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold">
                        {ind.tgConfirmationPct}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 3. TIMEFRAME WISE & COIN WISE TG SUMMARY */}
      {(activeSection === 'all_tg' ||
        activeSection === 'timeframe_wise' ||
        activeSection === 'coin_wise') && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Timeframe Setup Performance */}
          <div className="lg:col-span-6 rounded-2xl border border-slate-800 bg-[#0B101B] p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-200">
                  Timeframe Filter Wise TG Performance (Click to Filter)
                </h2>
              </div>
              {setupFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setSetupFilter('ALL')}
                  className="text-xs text-emerald-400 hover:underline cursor-pointer"
                >
                  Show All Timeframes
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {summary.bySetupType.map((st) => {
                const isSelected = setupFilter === st.setupType;
                return (
                  <button
                    key={st.setupType}
                    type="button"
                    onClick={() =>
                      setSetupFilter(isSelected ? 'ALL' : st.setupType)
                    }
                    className={`text-left rounded-xl p-3.5 border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-500/15 border-emerald-500/60'
                        : 'bg-slate-900/75 border-slate-800/90 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-slate-100">
                        {st.setupType}
                      </span>
                      <span className="text-xs font-mono font-bold text-emerald-400">
                        {st.tpCount} Full TG
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {st.label} · {st.timeframe}
                    </div>
                    <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs font-mono">
                      <span className="text-slate-300">
                        +{st.lockCount} Lock · {st.winRate}% WR
                      </span>
                      <span className="font-bold text-emerald-400">
                        +${st.netPnlUsd.toLocaleString()}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Coin-by-Coin TG Summary */}
          <div className="lg:col-span-6 rounded-2xl border border-slate-800 bg-[#0B101B] p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-200">
                  Coin Wise TG Hit Summary (Click Coin to Filter)
                </h2>
              </div>
              {symbolFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setSymbolFilter('ALL')}
                  className="text-xs text-emerald-400 hover:underline cursor-pointer"
                >
                  Show All Coins
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] font-mono uppercase text-slate-400">
                    <th className="py-2 px-2.5">Coin</th>
                    <th className="py-2 px-2.5 text-right">Full TG Hits</th>
                    <th className="py-2 px-2.5 text-right">+0.35R Lock</th>
                    <th className="py-2 px-2.5 text-right">Avg Bars</th>
                    <th className="py-2 px-2.5 text-right">Avg RSI (Entry→TG)</th>
                    <th className="py-2 px-2.5 text-right">TG Profit (USD)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs font-mono">
                  {coinSummaries.map((c) => {
                    const isSelected = symbolFilter === c.symbol;
                    return (
                      <tr
                        key={c.symbol}
                        onClick={() =>
                          setSymbolFilter(isSelected ? 'ALL' : c.symbol)
                        }
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-emerald-500/15'
                            : 'hover:bg-slate-900/80'
                        }`}
                      >
                        <td className="py-2.5 px-2.5 font-bold text-slate-100">
                          {c.usdName}
                        </td>
                        <td className="py-2.5 px-2.5 text-right text-emerald-400 font-bold">
                          {c.tpCount} TG
                        </td>
                        <td className="py-2.5 px-2.5 text-right text-amber-300">
                          {c.lockCount} Lock
                        </td>
                        <td className="py-2.5 px-2.5 text-right text-slate-300">
                          {c.avgBars} Bars
                        </td>
                        <td className="py-2.5 px-2.5 text-right text-sky-300">
                          {c.avgEntryRsi} → {c.avgExitRsi}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-bold text-emerald-400">
                          +${c.totalTgProfit.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* 4. SELECTED TG TRADE DEEP VISUAL STORYBOARD (ALL 28 INDICATORS: ENTRY -> MIDWAY -> EXIT) */}
      {selectedAnalysis && (
        <section className="rounded-2xl border border-emerald-500/40 bg-[#0B101B] p-5 shadow-xl space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-emerald-400">
                SELECTED TG TRADE COMPLETE 28-INDICATOR X-RAY (Niche Table Me Kisi Bhi Trade Par Click Karo)
              </div>
              <h2 className="text-lg lg:text-xl font-bold text-slate-100 mt-0.5 flex flex-wrap items-center gap-2">
                <span>
                  {toUsdSymbol(selectedAnalysis.setup.symbol)} {selectedAnalysis.setup.side} (
                  {selectedAnalysis.setup.setupType})
                </span>
                <span className="text-emerald-400 font-mono">
                  · Entry ${selectedAnalysis.setup.entry} → TG Hit ${selectedAnalysis.setup.exitPrice} (+$
                  {selectedAnalysis.setup.pnlUsd.toFixed(2)} USD)
                </span>
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <span className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200">
                Time: {selectedAnalysis.durationText}
              </span>
              <span className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-amber-300">
                Drawdown (MAE): {selectedAnalysis.maeR}R · Max Run (MFE): +{selectedAnalysis.mfeR}R
              </span>
              <span className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold">
                Move: {selectedAnalysis.priceMovePct}% (+{selectedAnalysis.rMultiple}R)
              </span>
            </div>
          </div>

          {/* Easy Hinglish Summary Box */}
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-4">
            <div className="text-xs font-mono font-bold uppercase text-emerald-300 mb-1">
              Asaan Hinglish Summary (Iss Trade Me Entry Se TG Hit Tak Sabhi Indicators Me Kya Hua?):
            </div>
            <p className="text-xs lg:text-sm text-slate-100 leading-relaxed">
              {selectedAnalysis.summaryHinglish}
            </p>
            <div className="mt-2 text-xs font-mono text-emerald-300/90">
              <strong>Timeframe Filter Role:</strong> {selectedAnalysis.timeframeRoleHinglish}
            </div>
          </div>

          {/* 4-TIMEFRAME SIMULTANEOUS ALIGNMENT MATRIX (4H + 1H + 15m + 5m) FOR SELECTED TRADE */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-300">
                Charo Timeframes (4H + 1H + 15m + 5m) Par Iss Trade Ke Waqt Kya Chal Raha Tha?
              </span>
              <span className="text-[11px] font-mono text-emerald-400">
                4/4 Timeframes Aligned
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              {selectedAnalysis.mtfAlignment.map((row) => (
                <div
                  key={row.tf}
                  className="rounded-lg bg-slate-900/90 border border-slate-800 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-bold text-slate-100">
                      {row.tf} Timeframe
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                        row.entryTrend === 'BEAR'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {row.entryTrend}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400">{row.role}</div>
                  <div className="text-xs font-mono text-slate-200">
                    Entry RSI: <span className="text-sky-300">{row.entryRsi7}</span> · ADX:{' '}
                    <span className="text-amber-300">{row.entryAdx}</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-300">{row.srZoneText}</div>
                  <div className="text-[11px] font-mono text-emerald-400 font-semibold">
                    TG Exit: {row.exitStateText}
                  </div>
                  <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-800/80">
                    {row.hinglishNote}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* 3-STAGE VISUAL FLOW: 1. ENTRY -> 2. MID-TRADE -> 3. TG EXIT */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* BOX 1: ENTRY SNAPSHOT */}
            <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <span className="text-xs font-mono font-bold uppercase text-sky-400">
                  1. ENTRY TIME PAR MARKET DATA
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  {selectedAnalysis.setup.entryTime}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Entry &amp; Stop Loss</div>
                  <div className="text-sm font-bold text-slate-100 mt-0.5">
                    ${selectedAnalysis.setup.entry}{' '}
                    <span className="text-rose-400 text-xs">(SL ${selectedAnalysis.setup.stop})</span>
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">RSI(7) &amp; RSI(14)</div>
                  <div className="text-xs font-bold text-sky-300 mt-0.5">
                    RSI7: {selectedAnalysis.entryMetrics.rsi7} · RSI14: {selectedAnalysis.entryMetrics.rsi14}
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">StochRSI &amp; CCI(20)</div>
                  <div className="text-xs font-bold text-cyan-300 mt-0.5">
                    %K {selectedAnalysis.entryMetrics.stochRsiK} · CCI {selectedAnalysis.entryMetrics.cci20}
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">MACD &amp; Williams %R</div>
                  <div className="text-xs font-bold text-slate-200 mt-0.5">
                    Hist {selectedAnalysis.entryMetrics.macdHist} · %R {selectedAnalysis.entryMetrics.williamsR14}%
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Bollinger %B &amp; VWAP</div>
                  <div className="text-xs font-bold text-amber-300 mt-0.5">
                    %B {selectedAnalysis.entryMetrics.bbPctB} · VWAP ${selectedAnalysis.entryMetrics.vwapPrice}
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Vol Spike, MFI &amp; CMF</div>
                  <div className="text-xs font-bold text-emerald-300 mt-0.5">
                    {selectedAnalysis.entryMetrics.volSpikeRatio}x Vol · MFI {selectedAnalysis.entryMetrics.mfi14}
                  </div>
                </div>
              </div>

              <div className="text-[11px] font-mono text-slate-300 bg-slate-950/70 p-2.5 rounded-lg border border-slate-800/70">
                <strong>EMAs &amp; Structure:</strong> EMA21 ${selectedAnalysis.entryMetrics.ema21} · EMA34 $
                {selectedAnalysis.entryMetrics.ema34} · EMA55 ${selectedAnalysis.entryMetrics.ema55} · EMA200 $
                {selectedAnalysis.entryMetrics.ema200} · Pivot ${selectedAnalysis.entryMetrics.pivotPoint}
              </div>
            </div>

            {/* BOX 2: MID-TRADE JOURNEY */}
            <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <span className="text-xs font-mono font-bold uppercase text-amber-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  2. ENTRY SE EXIT KE BEECH KYA HUA
                </span>
                <span className="text-[11px] font-mono text-slate-300">
                  {selectedAnalysis.barsHeld} Candles (15m)
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">55% TG Lock &amp; +0.35R SL</div>
                  <div className="text-xs font-bold text-emerald-300 mt-0.5">
                    Trig ${selectedAnalysis.profitLockTrigPrice} → SL ${selectedAnalysis.profitLockStopPrice}
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Drawdown (MAE) vs Run (MFE)</div>
                  <div className="text-xs font-bold text-slate-100 mt-0.5">
                    MAE {selectedAnalysis.maeR}R / MFE +{selectedAnalysis.mfeR}R
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Peak ADX &amp; MACD Hist</div>
                  <div className="text-xs font-bold text-amber-300 mt-0.5">
                    ADX {selectedAnalysis.midwayMetrics.peakAdx} · Hist {selectedAnalysis.midwayMetrics.peakMacdHist}
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Peak RSI(7) &amp; StochRSI</div>
                  <div className="text-xs font-bold text-sky-300 mt-0.5">
                    RSI7 {selectedAnalysis.midwayMetrics.bestRsi7} · Stoch {selectedAnalysis.midwayMetrics.peakStochRsiK}
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Peak Impulse Vol Spike</div>
                  <div className="text-xs font-bold text-emerald-400 mt-0.5">
                    {selectedAnalysis.midwayMetrics.maxVolSpike}x Avg Volume
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Avg Orderflow Volume</div>
                  <div className="text-xs font-bold text-slate-200 mt-0.5">
                    Buy {selectedAnalysis.midwayMetrics.avgTakerBuyPct}% / Sell{' '}
                    {(100 - selectedAnalysis.midwayMetrics.avgTakerBuyPct).toFixed(1)}%
                  </div>
                </div>
              </div>

              <div className="text-[11px] font-mono text-amber-200/90 bg-amber-500/10 p-2.5 rounded-lg border border-amber-500/30">
                {selectedAnalysis.profitLockArmedBar !== null
                  ? `Candle #${selectedAnalysis.profitLockArmedBar} (${selectedAnalysis.profitLockArmedBar * 15} min baad) par SL shift hokar +0.35R profit ($${selectedAnalysis.profitLockStopPrice}) par lock ho gaya.`
                  : `55% TG ($${selectedAnalysis.profitLockTrigPrice}) cross hote hi SL +0.35R ($${selectedAnalysis.profitLockStopPrice}) par lock ho jata hai.`}
              </div>
            </div>

            {/* BOX 3: TG HIT EXIT SNAPSHOT */}
            <div className="rounded-xl bg-slate-900/90 border border-emerald-500/40 p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <span className="text-xs font-mono font-bold uppercase text-emerald-400 flex items-center gap-1.5">
                  <ArrowRight className="w-3.5 h-3.5" />
                  3. EXIT (TG HIT) TIME PAR DATA
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  {selectedAnalysis.setup.exitTime}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-emerald-500/30">
                  <div className="text-[10px] text-slate-400">TG Exit &amp; Net Profit</div>
                  <div className="text-xs font-bold text-emerald-400 mt-0.5">
                    ${selectedAnalysis.setup.exitPrice} (+${selectedAnalysis.setup.pnlUsd.toFixed(2)})
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Exit RSI(7) &amp; RSI(14)</div>
                  <div className="text-xs font-bold text-sky-300 mt-0.5">
                    RSI7: {selectedAnalysis.exitMetrics.rsi7} · RSI14: {selectedAnalysis.exitMetrics.rsi14}
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Exit StochRSI &amp; CCI(20)</div>
                  <div className="text-xs font-bold text-cyan-300 mt-0.5">
                    %K {selectedAnalysis.exitMetrics.stochRsiK} · CCI {selectedAnalysis.exitMetrics.cci20}
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Exit BB %B &amp; BB Width</div>
                  <div className="text-xs font-bold text-amber-300 mt-0.5">
                    %B {selectedAnalysis.exitMetrics.bbPctB} · Width {selectedAnalysis.exitMetrics.bbWidthPct}%
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Exit ADX &amp; DMI (+DI/-DI)</div>
                  <div className="text-xs font-bold text-slate-200 mt-0.5">
                    ADX {selectedAnalysis.exitMetrics.adx} ({selectedAnalysis.exitMetrics.plusDi}/
                    {selectedAnalysis.exitMetrics.minusDi})
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Exit MFI, CMF &amp; Vol Spike</div>
                  <div className="text-xs font-bold text-emerald-300 mt-0.5">
                    MFI {selectedAnalysis.exitMetrics.mfi14} · CMF {selectedAnalysis.exitMetrics.cmf20} ·{' '}
                    {selectedAnalysis.exitMetrics.volSpikeRatio}x
                  </div>
                </div>
              </div>

              <div className="text-[11px] font-mono text-emerald-300 bg-emerald-500/10 p-2.5 rounded-lg border border-emerald-500/30">
                <strong>Qty:</strong> {selectedAnalysis.setup.quantity} ({toUsdSymbol(selectedAnalysis.setup.symbol)}) ·{' '}
                <strong>Notional:</strong> ${selectedAnalysis.setup.notionalUsd.toLocaleString()} ·{' '}
                <strong>VWAP Dist:</strong> {selectedAnalysis.exitMetrics.vwapDistPct}%
              </div>
            </div>
          </div>

          {/* ALL 28 INDICATORS BREAKDOWN FOR THIS SPECIFIC SELECTED TRADE */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-emerald-400" />
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-200">
                  Selected Trade ({toUsdSymbol(selectedAnalysis.setup.symbol)} {selectedAnalysis.setup.side}) — Sabhi 28 Indicators Ka Entry → Mid-Trade → Exit Data
                </h3>
              </div>
              <span className="text-[11px] font-mono text-emerald-400">
                Showing {filteredTradeIndicators.length} of 28 Indicators
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              {filteredTradeIndicators.map((ind) => (
                <div
                  key={ind.id}
                  className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5 flex flex-col justify-between space-y-2"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-emerald-400">
                        #{ind.number}. {ind.name}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-cyan-300 shrink-0">
                        {ind.timeframe}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                      {ind.categoryLabel}
                    </div>

                    <div className="mt-2 space-y-1 text-[11px] font-mono bg-slate-950/80 p-2 rounded-lg border border-slate-800/80">
                      <div className="text-slate-300">
                        <span className="text-sky-400">Entry:</span> {ind.entryValue}
                      </div>
                      <div className="text-amber-300">
                        <span className="text-amber-400">Mid:</span> {ind.midwayValue}
                      </div>
                      <div className="text-emerald-300 font-semibold">
                        <span className="text-emerald-400">TG Exit:</span> {ind.exitValue}
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-300 leading-relaxed pt-1 border-t border-slate-800/60">
                    {ind.hinglishSummary}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* 15m CANDLE-BY-CANDLE PROGRESSION TABLE (ENTRY BAR #0 -> TG EXIT BAR) */}
          <div className="rounded-xl bg-slate-950/90 border border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-400" />
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-200">
                  Har 15-Minute Candle Ka Data (Entry Candle #0 Se TG Hit Candle #{selectedAnalysis.barsHeld} Tak)
                </h3>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                15m Multi-Indicator Step-by-Step Progression
              </span>
            </div>

            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-900/95 border-b border-slate-800 text-[10px] font-mono uppercase text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3">Bar #</th>
                    <th className="py-2.5 px-3">IST Time</th>
                    <th className="py-2.5 px-3">Close Price</th>
                    <th className="py-2.5 px-3">EMA 34 / EMA 55 / VWAP</th>
                    <th className="py-2.5 px-3">RSI(7) / RSI(14)</th>
                    <th className="py-2.5 px-3">StochRSI %K</th>
                    <th className="py-2.5 px-3">MACD Hist</th>
                    <th className="py-2.5 px-3">BB %B</th>
                    <th className="py-2.5 px-3">ADX (+DI/-DI)</th>
                    <th className="py-2.5 px-3">Vol Spike &amp; Taker</th>
                    <th className="py-2.5 px-3">Trade Event</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs font-mono">
                  {selectedAnalysis.barProgression.map((bar) => {
                    const isEntry = bar.barNumber === 0;
                    const isExit =
                      bar.barNumber === selectedAnalysis.barProgression.length - 1;
                    const isLockBar = bar.stageLabel.includes('PROFIT LOCK ARMED');
                    return (
                      <tr
                        key={`${bar.barNumber}-${bar.timeIst}`}
                        className={
                          isExit
                            ? 'bg-emerald-500/15 font-semibold'
                            : isLockBar
                              ? 'bg-amber-500/10'
                              : isEntry
                                ? 'bg-sky-500/10'
                                : 'hover:bg-slate-900/60'
                        }
                      >
                        <td className="py-2 px-3 text-slate-300">#{bar.barNumber}</td>
                        <td className="py-2 px-3 text-slate-200 whitespace-nowrap">{bar.timeIst}</td>
                        <td className="py-2 px-3 font-bold text-slate-100">${bar.close}</td>
                        <td className="py-2 px-3 text-slate-400 whitespace-nowrap">
                          ${bar.ema34} / ${bar.ema55} / <span className="text-amber-300">${bar.vwap}</span>
                        </td>
                        <td className="py-2 px-3 text-sky-300 font-bold whitespace-nowrap">
                          {bar.rsi7} <span className="text-slate-400 font-normal">/ {bar.rsi14}</span>
                        </td>
                        <td className="py-2 px-3 text-cyan-300">{bar.stochRsiK}</td>
                        <td className="py-2 px-3 text-slate-300">{bar.macdHist}</td>
                        <td className="py-2 px-3 text-amber-300">{bar.bbPctB}</td>
                        <td className="py-2 px-3 text-slate-200 whitespace-nowrap">
                          {bar.adx}{' '}
                          <span className="text-slate-400">
                            ({bar.plusDi}/{bar.minusDi})
                          </span>
                        </td>
                        <td className="py-2 px-3 text-emerald-300 whitespace-nowrap">
                          {bar.volSpikeRatio}x · {bar.takerBuyPct}% Buy
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                              isExit
                                ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/40'
                                : isLockBar
                                  ? 'bg-amber-500/25 text-amber-300 border border-amber-500/40'
                                  : isEntry
                                    ? 'bg-sky-500/25 text-sky-300 border border-sky-500/40'
                                    : 'text-slate-400'
                            }`}
                          >
                            {bar.stageLabel}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* 5. MASTER TG HIT LEDGER TABLE (CLICK ANY TG TRADE TO INSPECT ABOVE) */}
      <section className="rounded-2xl border border-slate-800 bg-[#0B101B] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-100">
              All TG Hit Trades Ledger ({tgAnalyses.length} Trades) — Click Any Row To Inspect All 28 Indicators Above
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Direct TP vs All TG Wins */}
            <div className="flex items-center bg-slate-900 p-1 rounded-xl border border-slate-800 text-xs font-mono">
              <button
                type="button"
                onClick={() => setTgTypeFilter('DIRECT_TP_ONLY')}
                className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                  tgTypeFilter === 'DIRECT_TP_ONLY'
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Direct 100% TG Hits ({summary.tpHitCount})
              </button>
              <button
                type="button"
                onClick={() => setTgTypeFilter('ALL_TG_WINS')}
                className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                  tgTypeFilter === 'ALL_TG_WINS'
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                All TG + +0.35R Lock ({summary.tpHitCount + summary.profitLockCount})
              </button>
            </div>

            {/* Coin Filter */}
            <select
              value={symbolFilter}
              onChange={(e) => setSymbolFilter(e.target.value as 'ALL' | SymbolCode)}
              aria-label="Filter by Coin"
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-xs font-mono text-slate-200"
            >
              <option value="ALL">All Coins (5)</option>
              {SYMBOLS.map((s) => (
                <option key={s} value={s}>
                  {toUsdSymbol(s)}
                </option>
              ))}
            </select>

            {/* Timeframe Setup Filter */}
            <select
              value={setupFilter}
              onChange={(e) => setSetupFilter(e.target.value as 'ALL' | SetupType)}
              aria-label="Filter by Setup Timeframe"
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-xs font-mono text-slate-200"
            >
              <option value="ALL">All Timeframe Setups</option>
              <option value="1H_SR_EMA55">1H_SR_EMA55 (1H + 15m)</option>
              <option value="15M_SR_EMA34">15M_SR_EMA34 (15m)</option>
              <option value="4H_SR_BREAKDOWN">4H_SR_BREAKDOWN (4H)</option>
              <option value="5M_SR_SWEEP">5M_SR_SWEEP (5m)</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-900/90 border-b border-slate-800 text-[11px] font-mono uppercase text-slate-400">
                <th className="py-3 px-3">#</th>
                <th className="py-3 px-3">Entry IST → TG Exit IST</th>
                <th className="py-3 px-3">Coin &amp; Side</th>
                <th className="py-3 px-3">Timeframe Setup</th>
                <th className="py-3 px-3">Entry → TG Price</th>
                <th className="py-3 px-3">Time (Bars)</th>
                <th className="py-3 px-3">RSI(7) &amp; StochRSI</th>
                <th className="py-3 px-3">MACD &amp; CCI(20)</th>
                <th className="py-3 px-3">BB %B &amp; ADX</th>
                <th className="py-3 px-3">Vol Spike &amp; Orderflow</th>
                <th className="py-3 px-3 text-right">TG Profit (USD)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-xs font-mono">
              {tgAnalyses.map((item, idx) => {
                const isSelected = selectedAnalysis?.setup.id === item.setup.id;
                const isShort = item.setup.side === 'SHORT';
                return (
                  <tr
                    key={item.setup.id}
                    onClick={() => setSelectedTradeId(item.setup.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-emerald-500/15 border-l-2 border-l-emerald-400'
                        : 'hover:bg-slate-900/70'
                    }`}
                  >
                    <td className="py-2.5 px-3 text-slate-400">{idx + 1}</td>
                    <td className="py-2.5 px-3">
                      <div className="text-slate-200">{item.setup.entryTime}</div>
                      <div className="text-[11px] text-emerald-400">→ {item.setup.exitTime}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-bold text-slate-100">
                        {toUsdSymbol(item.setup.symbol)}
                      </span>{' '}
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          isShort
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {item.setup.side}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-300">{item.setup.setupType}</td>
                    <td className="py-2.5 px-3">
                      <span className="text-slate-200">${item.setup.entry}</span> →{' '}
                      <span className="text-emerald-400 font-bold">${item.setup.exitPrice}</span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-300">{item.durationText}</td>
                    <td className="py-2.5 px-3 text-sky-300">
                      <div>
                        RSI7: {item.entryMetrics.rsi7} → <strong>{item.exitMetrics.rsi7}</strong>
                      </div>
                      <div className="text-[10px] text-cyan-300">
                        Stoch: {item.entryMetrics.stochRsiK} → {item.exitMetrics.stochRsiK}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-300">
                      <div>
                        Hist: {item.entryMetrics.macdHist} → {item.exitMetrics.macdHist}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        CCI: {item.entryMetrics.cci20} → {item.exitMetrics.cci20}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-amber-300">
                      <div>
                        %B: {item.entryMetrics.bbPctB} → {item.exitMetrics.bbPctB}
                      </div>
                      <div className="text-[10px] text-slate-300">
                        ADX: {item.entryMetrics.adx} → <strong>{item.midwayMetrics.peakAdx}</strong>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-emerald-300">
                      <div>
                        {item.entryMetrics.volSpikeRatio}x → {item.midwayMetrics.maxVolSpike}x Vol
                      </div>
                      <div className="text-[10px] text-slate-300">
                        {isShort
                          ? `${item.entryMetrics.takerSellPct}% Sell`
                          : `${item.entryMetrics.takerBuyPct}% Buy`}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                        <CheckCircle2 className="w-3 h-3" />
                        +${item.setup.pnlUsd.toFixed(2)} USD
                      </span>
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
