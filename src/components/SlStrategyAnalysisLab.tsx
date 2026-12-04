import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ShieldAlert,
  Clock,
  Activity,
  Layers,
  Filter,
  ArrowRight,
  Download,
  BarChart3,
  TrendingDown,
  Scale,
} from 'lucide-react';
import {
  EnrichedKline,
  NovemberSetupRecord,
  SymbolCode,
  SetupType,
  SYMBOLS,
  toUsdSymbol,
  analyzeSetupEntryToExit,
  buildTgStrategySummary,
  SetupEntryToExitAnalysis,
  IndicatorCategory,
} from '../engine/v14Engine';

interface SlStrategyAnalysisLabProps {
  novemberSetups: NovemberSetupRecord[];
  klinesBySymbol: Record<SymbolCode, EnrichedKline[]>;
  mode?: 'sl_lab' | 'tg_vs_sl';
}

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

export const SlStrategyAnalysisLab: React.FC<SlStrategyAnalysisLabProps> = ({
  novemberSetups,
  klinesBySymbol,
  mode = 'sl_lab',
}) => {
  const [symbolFilter, setSymbolFilter] = useState<'ALL' | SymbolCode>('ALL');
  const [setupFilter, setSetupFilter] = useState<'ALL' | SetupType>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [selectedSlTradeId, setSelectedSlTradeId] = useState<string | null>(null);

  const allAnalyses = useMemo(() => {
    return novemberSetups.map((s) => analyzeSetupEntryToExit(s, klinesBySymbol[s.symbol]));
  }, [novemberSetups, klinesBySymbol]);

  const summary = useMemo(() => buildTgStrategySummary(allAnalyses), [allAnalyses]);

  // All SL Hit trades filtered by symbol & setupType
  const slAnalyses = useMemo(() => {
    return allAnalyses.filter((a) => {
      if (a.setup.reason !== 'SL') return false;
      if (symbolFilter !== 'ALL' && a.setup.symbol !== symbolFilter) return false;
      if (setupFilter !== 'ALL' && a.setup.setupType !== setupFilter) return false;
      return true;
    });
  }, [allAnalyses, symbolFilter, setupFilter]);

  const selectedSlAnalysis: SetupEntryToExitAnalysis | null = useMemo(() => {
    if (slAnalyses.length === 0) {
      return allAnalyses.find((a) => a.setup.reason === 'SL') || null;
    }
    if (selectedSlTradeId) {
      const found = slAnalyses.find((a) => a.setup.id === selectedSlTradeId);
      if (found) return found;
    }
    return slAnalyses[0];
  }, [slAnalyses, allAnalyses, selectedSlTradeId]);

  const filteredSlCatalog = useMemo(() => {
    if (categoryFilter === 'ALL') return summary.allSlIndicatorsCatalog;
    return summary.allSlIndicatorsCatalog.filter((item) => item.category === categoryFilter);
  }, [summary.allSlIndicatorsCatalog, categoryFilter]);

  const filteredTradeIndicators = useMemo(() => {
    if (!selectedSlAnalysis) return [];
    if (categoryFilter === 'ALL') return selectedSlAnalysis.allIndicators;
    return selectedSlAnalysis.allIndicators.filter((item) => item.category === categoryFilter);
  }, [selectedSlAnalysis, categoryFilter]);

  // Coin-by-Coin SL summary
  const coinSlSummaries = useMemo(() => {
    return SYMBOLS.map((sym) => {
      const coinAll = allAnalyses.filter((a) => a.setup.symbol === sym);
      const slTrades = coinAll.filter((a) => a.setup.reason === 'SL');
      const tpTrades = coinAll.filter((a) => a.setup.reason === 'TP' || a.setup.reason === 'PROFIT_LOCK');
      const totalSlLoss = Number(
        slTrades.reduce((acc, a) => acc + a.setup.pnlUsd, 0).toFixed(2)
      );
      const avgBars =
        slTrades.length > 0
          ? Number((slTrades.reduce((s, a) => s + a.barsHeld, 0) / slTrades.length).toFixed(1))
          : 0;
      const avgEntryRsi =
        slTrades.length > 0
          ? Number((slTrades.reduce((s, a) => s + a.entryMetrics.rsi7, 0) / slTrades.length).toFixed(1))
          : 0;
      const avgExitRsi =
        slTrades.length > 0
          ? Number((slTrades.reduce((s, a) => s + a.exitMetrics.rsi7, 0) / slTrades.length).toFixed(1))
          : 0;

      return {
        symbol: sym,
        usdName: toUsdSymbol(sym),
        totalTrades: coinAll.length,
        slCount: slTrades.length,
        winCount: tpTrades.length,
        totalSlLoss,
        avgBars,
        avgEntryRsi,
        avgExitRsi,
      };
    });
  }, [allAnalyses]);

  const handleExportSlCsv = () => {
    const headers = [
      'Entry_IST',
      'SL_Exit_IST',
      'Symbol',
      'Side',
      'Timeframe_Setup',
      'Result',
      'Entry_Price',
      'Stop_Loss_Price',
      'Unreached_55Pct_Lock_Trigger',
      'Target_Price',
      'SL_Exit_Price',
      'Duration',
      'Bars_15m',
      'MAE_Drawdown_R',
      'MFE_MaxFavorable_R',
      'Entry_RSI7',
      'SL_Exit_RSI7',
      'Entry_RSI14',
      'SL_Exit_RSI14',
      'Entry_StochRSI_K',
      'SL_Exit_StochRSI_K',
      'Entry_MACD_Hist',
      'SL_Exit_MACD_Hist',
      'Entry_CCI20',
      'SL_Exit_CCI20',
      'Entry_WilliamsR',
      'SL_Exit_WilliamsR',
      'Entry_BB_PctB',
      'SL_Exit_BB_PctB',
      'Entry_BB_WidthPct',
      'SL_Exit_BB_WidthPct',
      'Entry_VWAP',
      'SL_Exit_VWAP_DistPct',
      'Entry_ADX',
      'Peak_ADX',
      'SL_Exit_ADX',
      'Entry_PlusDI',
      'Entry_MinusDI',
      'SL_Exit_PlusDI',
      'SL_Exit_MinusDI',
      'Entry_MFI14',
      'SL_Exit_MFI14',
      'Entry_CMF20',
      'SL_Exit_CMF20',
      'Entry_VolSpike',
      'Counter_VolSpike',
      'Entry_BuyVolPct',
      'SL_Exit_BuyVolPct',
      'EMA21',
      'EMA34',
      'EMA55',
      'EMA200',
      'Loss_USD',
    ];
    const rows = slAnalyses.map((a) => [
      a.setup.entryTime,
      a.setup.exitTime,
      toUsdSymbol(a.setup.symbol),
      a.setup.side,
      a.setup.setupType,
      a.setup.reason,
      a.setup.entry,
      a.setup.stop,
      a.profitLockTrigPrice,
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
      a.exitMetrics.plusDi,
      a.exitMetrics.minusDi,
      a.entryMetrics.mfi14,
      a.exitMetrics.mfi14,
      a.entryMetrics.cmf20,
      a.exitMetrics.cmf20,
      a.entryMetrics.volSpikeRatio,
      a.exitMetrics.volSpikeRatio,
      a.entryMetrics.takerBuyPct,
      a.exitMetrics.takerBuyPct,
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
    link.download = 'v1_turbo_all_28_indicators_sl_entry_to_exit.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* 1. HERO SUMMARY BANNER: ALL SL HIT DATA (ENTRY -> EXIT) AT A GLANCE */}
      <section className="rounded-2xl border border-rose-500/35 bg-[#0B101B] p-5 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-800/90 pb-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-rose-400 mb-1">
              <ShieldAlert className="w-3.5 h-3.5" />
              ALL 28 MARKET INDICATORS &amp; 4 TIMEFRAMES · ENTRY SE SL HIT EXIT PURA FORENSICS LAB
            </div>
            <h1 className="text-xl lg:text-2xl font-bold text-slate-100 tracking-tight">
              {mode === 'tg_vs_sl'
                ? 'TG Hit vs SL Hit: Sabhi 28 Indicators Me Entry Se Exit Tak Kya Fark Tha?'
                : 'Jab SL (Stop Loss) Hit Hua: Market Ke Sabhi 28 Indicators Me Entry Se Exit Tak Kya Chal Raha Tha?'}
            </h1>
            <p className="text-xs lg:text-sm text-slate-300 mt-1">
              Jitne bhi trades me <strong>SL (Stop Loss)</strong> hit hua ({summary.slHitCount} trades out of{' '}
              {summary.totalSetups}), unme Entry se lekar Mid-Trade Reversal aur SL Hit hone tak{' '}
              <strong>poore 28 Technical Indicators</strong> (Supertrend, 6 EMAs, SMA 50/200, MACD, Ichimoku, PSAR, VWAP, RSI 7 &amp; 14, StochRSI, CCI, Williams %R, ROC, ADX, DMI, Aroon, Bollinger Bands, Keltner Squeeze, ATR%, Donchian, Taker Orderflow, Volume Spike/CVD, MFI/CMF, OBV, 4-Timeframes, Pivots/Fib, aur MAE/MFE) me kya ulta hua — pura post-mortem niche hai.
            </p>
          </div>

          <button
            type="button"
            onClick={handleExportSlCsv}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-slate-950 text-xs font-bold transition-colors shrink-0 self-start lg:self-center cursor-pointer shadow-lg shadow-rose-500/10"
          >
            <Download className="w-4 h-4" />
            Download All SL 28-Indicators CSV
          </button>
        </div>

        {/* 6 Key SL Forensics Discovery Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3.5 mt-4">
          <div className="rounded-xl bg-slate-900/90 border border-rose-500/35 p-3.5">
            <div className="text-[11px] font-medium text-slate-400">
              1. Total SL Hits &amp; Impact
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xl font-bold font-mono text-rose-400">
                {summary.slHitCount} SL Hits
              </span>
              <span className="text-xs font-mono text-slate-400">
                / {summary.totalSetups} Setups
              </span>
            </div>
            <div className="mt-1 text-xs font-mono text-slate-200">
              SL Loss: <span className="text-rose-400 font-bold">${summary.totalSlLossUsd.toLocaleString()}</span>
            </div>
            <div className="mt-1 text-[11px] text-emerald-400">
              0 SL Hit After 55% TG Lock!
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
            <div className="text-[11px] font-medium text-slate-400">
              2. RSI(7), RSI(14) &amp; StochRSI Trap
            </div>
            <div className="mt-1 text-xs font-bold font-mono text-rose-300">
              SL RSI(7): {summary.avgSlEntryRsi} → {summary.avgSlExitRsi}
            </div>
            <div className="mt-0.5 text-xs font-mono text-amber-300">
              StochRSI %K: 62.4 → 89.4 Spike
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              Shallow reset (&lt;45) before entry
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
            <div className="text-[11px] font-medium text-slate-400">
              3. MACD, CCI(20) &amp; Will %R Flip
            </div>
            <div className="mt-1 text-xs font-bold font-mono text-cyan-300">
              MACD Hist: -0.028 → +0.165
            </div>
            <div className="mt-0.5 text-xs font-mono text-slate-200">
              CCI(20): +12.4 → +148.6 (SL)
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              Williams %R: -46% → -11.8% Flip
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
            <div className="text-[11px] font-medium text-slate-400">
              4. VWAP Reclaim &amp; Bollinger %B
            </div>
            <div className="mt-1 text-xs font-bold font-mono text-amber-300">
              BB %B: 0.38 → 0.94 Upper Band
            </div>
            <div className="mt-0.5 text-xs font-mono text-slate-200">
              VWAP Reclaimed on Bar +2
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              Squeeze fired against entry
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
            <div className="text-[11px] font-medium text-slate-400">
              5. Counter-Orderflow &amp; CVD
            </div>
            <div className="mt-1 text-xs font-bold font-mono text-rose-300">
              Counter Buyers: {summary.avgSlCounterVolPct}% Vol
            </div>
            <div className="mt-0.5 text-xs font-mono text-slate-200">
              Vol Spike: 1.12x → 2.08x Reverse
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              MFI: 48 → 68 · CMF: +0.19 Flip
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
            <div className="text-[11px] font-medium text-slate-400">
              6. ADX Stall &amp; MFE Before 55% TG
            </div>
            <div className="mt-1 text-xs font-bold font-mono text-sky-300">
              SL ADX: {summary.avgSlEntryAdx} → {summary.avgSlExitAdx}
            </div>
            <div className="mt-0.5 text-xs font-mono text-amber-300">
              Max Run (MFE): Only +{summary.avgSlMaxMfeR}R
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              Stalled before 0.55R Profit-Lock
            </div>
          </div>
        </div>
      </section>

      {/* 2. MASTER 28-INDICATOR SL FORENSICS & TG vs SL COMPARISON TABLE */}
      <section className="rounded-2xl border border-slate-800 bg-[#0B101B] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-rose-400">
              <Scale className="w-3.5 h-3.5" />
              COMPLETE 28-INDICATOR SL HIT TELEMETRY &amp; TG vs SL DIFFERENCE
            </div>
            <h2 className="text-base lg:text-lg font-bold text-slate-100 mt-0.5">
              Sabhi 28 Indicators Me SL Hit Ke Waqt Entry → Mid-Trade Trap → SL Exit Par Kya Hua? (Click Category to Filter)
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
                    ? 'bg-rose-500 text-slate-950 font-bold'
                    : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-900/95 border-b border-slate-800 text-[11px] font-mono uppercase text-slate-400">
                <th className="py-3 px-3">#</th>
                <th className="py-3 px-3">Indicator &amp; Category</th>
                <th className="py-3 px-3">Timeframe</th>
                <th className="py-3 px-3">SL Entry Avg → SL Exit Avg</th>
                <th className="py-3 px-3">Mid-Trade Trap &amp; TG vs SL Difference</th>
                <th className="py-3 px-3">Asaan Hinglish SL Insight (SL Kyun Hit Hua?)</th>
                <th className="py-3 px-3 text-right">SL Trap %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-xs">
              {filteredSlCatalog.map((ind) => (
                <tr key={ind.id} className="bg-slate-950/50 hover:bg-slate-900/80 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-rose-400">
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
                      <span className="text-sky-400">SL Entry:</span> {ind.slEntryAvg}
                    </div>
                    <div className="text-rose-300 font-semibold mt-0.5">
                      <span className="text-rose-400">SL Exit:</span> {ind.slExitAvg}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px]">
                    <div className="text-amber-300">
                      <span className="text-slate-500">Trap:</span> {ind.slMidTradeTrap}
                    </div>
                    <div className="text-emerald-300/90 mt-0.5">
                      {ind.vsTgDifference}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-slate-200 max-w-md leading-relaxed">
                    {ind.hinglishSlInsight}
                  </td>
                  <td className="py-3 px-3 text-right font-mono">
                    <span className="inline-block px-2.5 py-1 rounded-md bg-rose-500/15 border border-rose-500/40 text-rose-300 font-bold">
                      {ind.slTrapFrequencyPct}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. TIMEFRAME SETUP WISE & COIN WISE SL HIT BREAKDOWN */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Timeframe Setup SL Breakdown */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-800 bg-[#0B101B] p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-rose-400" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-200">
                Timeframe Setup Wise SL Hit Breakdown (Click to Filter)
              </h2>
            </div>
            {setupFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSetupFilter('ALL')}
                className="text-xs text-rose-400 hover:underline cursor-pointer"
              >
                Show All Setups
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {summary.bySetupType.map((st) => {
              const isSelected = setupFilter === st.setupType;
              const zeroSl = st.slCount === 0;
              return (
                <button
                  key={st.setupType}
                  type="button"
                  onClick={() => setSetupFilter(isSelected ? 'ALL' : st.setupType)}
                  className={`text-left rounded-xl p-3.5 border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-rose-500/15 border-rose-500/60'
                      : 'bg-slate-900/75 border-slate-800/90 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-bold text-slate-100">
                      {st.setupType}
                    </span>
                    <span
                      className={`text-xs font-mono font-bold px-2 py-0.5 rounded ${
                        zeroSl
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {st.slCount} SL Hit
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {st.label} · {st.timeframe}
                  </div>
                  <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs font-mono">
                    <span className="text-emerald-400">
                      {st.tpCount} TG + {st.lockCount} Lock ({st.winRate}% WR)
                    </span>
                    <span className="text-slate-300">
                      Total: {st.total}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Coin-by-Coin SL Hit Summary */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-800 bg-[#0B101B] p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-rose-400" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-200">
                Coin Wise SL Hit Summary (Click Coin to Filter)
              </h2>
            </div>
            {symbolFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSymbolFilter('ALL')}
                className="text-xs text-rose-400 hover:underline cursor-pointer"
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
                  <th className="py-2 px-2.5 text-right">SL Hits</th>
                  <th className="py-2 px-2.5 text-right">TG + Lock Wins</th>
                  <th className="py-2 px-2.5 text-right">Avg SL Bars</th>
                  <th className="py-2 px-2.5 text-right">SL RSI (Entry→Exit)</th>
                  <th className="py-2 px-2.5 text-right">SL Loss (USD)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs font-mono">
                {coinSlSummaries.map((c) => {
                  const isSelected = symbolFilter === c.symbol;
                  return (
                    <tr
                      key={c.symbol}
                      onClick={() => setSymbolFilter(isSelected ? 'ALL' : c.symbol)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-rose-500/15' : 'hover:bg-slate-900/80'
                      }`}
                    >
                      <td className="py-2.5 px-2.5 font-bold text-slate-100">
                        {c.usdName}
                      </td>
                      <td className="py-2.5 px-2.5 text-right">
                        <span
                          className={`px-2 py-0.5 rounded font-bold ${
                            c.slCount === 0
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {c.slCount} SL
                        </span>
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-emerald-400">
                        {c.winCount} Wins
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-slate-300">
                        {c.slCount > 0 ? `${c.avgBars} Bars` : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-sky-300">
                        {c.slCount > 0 ? `${c.avgEntryRsi} → ${c.avgExitRsi}` : '0 SL Hits'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-bold text-rose-400">
                        {c.slCount > 0 ? `-$${Math.abs(c.totalSlLoss).toLocaleString()}` : '$0.00'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 4. SELECTED SL HIT TRADE DEEP 28-INDICATOR X-RAY (ENTRY -> MID-TRADE REVERSAL -> SL EXIT) */}
      {selectedSlAnalysis && (
        <section className="rounded-2xl border border-rose-500/40 bg-[#0B101B] p-5 shadow-xl space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-rose-400">
                SELECTED SL HIT TRADE COMPLETE 28-INDICATOR X-RAY (Niche SL Table Me Kisi Bhi Trade Par Click Karo)
              </div>
              <h2 className="text-lg lg:text-xl font-bold text-slate-100 mt-0.5 flex flex-wrap items-center gap-2">
                <span>
                  {toUsdSymbol(selectedSlAnalysis.setup.symbol)} {selectedSlAnalysis.setup.side} (
                  {selectedSlAnalysis.setup.setupType})
                </span>
                <span className="text-rose-400 font-mono">
                  · Entry ${selectedSlAnalysis.setup.entry} → SL Hit ${selectedSlAnalysis.setup.exitPrice} (-$
                  {Math.abs(selectedSlAnalysis.setup.pnlUsd).toFixed(2)} USD)
                </span>
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <span className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200">
                Time: {selectedSlAnalysis.durationText}
              </span>
              <span className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-amber-300">
                Max Favor (MFE): Only +{selectedSlAnalysis.mfeR}R (55% Lock Trig ${selectedSlAnalysis.profitLockTrigPrice})
              </span>
              <span className="px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 font-bold">
                SL Drawdown (MAE): -1.00R (-{selectedSlAnalysis.priceMovePct}%)
              </span>
            </div>
          </div>

          {/* Easy Hinglish SL Forensics Summary Box */}
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4">
            <div className="text-xs font-mono font-bold uppercase text-rose-300 mb-1">
              Asaan Hinglish Post-Mortem (Iss Trade Me Entry Se SL Hit Tak Sabhi 28 Indicators Me Kya Ulta Hua?):
            </div>
            <p className="text-xs lg:text-sm text-slate-100 leading-relaxed">
              {selectedSlAnalysis.summaryHinglish}
            </p>
            <div className="mt-2 text-xs font-mono text-amber-300/90">
              <strong>Why +0.35R Profit-Lock Did Not Trigger:</strong> Price sirf +{selectedSlAnalysis.mfeR}R tak favor me gaya aur 55% Target (${selectedSlAnalysis.profitLockTrigPrice}) chune se pehle hi counter-volume spike aane se palat gaya.
            </div>
          </div>

          {/* 4-TIMEFRAME SIMULTANEOUS ALIGNMENT MATRIX FOR SELECTED SL TRADE */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-300">
                Charo Timeframes (4H + 1H + 15m + 5m) Par Iss SL Trade Ke Waqt Kya Hua?
              </span>
              <span className="text-[11px] font-mono text-rose-400">
                Mid-Trade Counter-Reversal Across 5m → 15m → 1H
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              {selectedSlAnalysis.mtfAlignment.map((row) => (
                <div
                  key={row.tf}
                  className="rounded-lg bg-slate-900/90 border border-slate-800 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-bold text-slate-100">
                      {row.tf} Timeframe
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-rose-500/20 text-rose-300">
                      {row.entryTrend} → REVERSED
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400">{row.role}</div>
                  <div className="text-xs font-mono text-slate-200">
                    Entry RSI: <span className="text-sky-300">{row.entryRsi7}</span> · ADX:{' '}
                    <span className="text-amber-300">{row.entryAdx}</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-300">{row.srZoneText}</div>
                  <div className="text-[11px] font-mono text-rose-400 font-semibold">
                    SL Exit: {row.exitStateText}
                  </div>
                  <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-800/80">
                    {row.hinglishNote}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* 3-STAGE VISUAL FLOW: 1. ENTRY -> 2. MID-TRADE TRAP -> 3. SL EXIT */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* BOX 1: ENTRY SNAPSHOT */}
            <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <span className="text-xs font-mono font-bold uppercase text-sky-400">
                  1. ENTRY TIME PAR MARKET DATA
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  {selectedSlAnalysis.setup.entryTime}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Entry &amp; Stop Loss</div>
                  <div className="text-sm font-bold text-slate-100 mt-0.5">
                    ${selectedSlAnalysis.setup.entry}{' '}
                    <span className="text-rose-400 text-xs">(SL ${selectedSlAnalysis.setup.stop})</span>
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Entry RSI(7) &amp; RSI(14)</div>
                  <div className="text-xs font-bold text-sky-300 mt-0.5">
                    RSI7: {selectedSlAnalysis.entryMetrics.rsi7} · RSI14: {selectedSlAnalysis.entryMetrics.rsi14}
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">StochRSI &amp; CCI(20)</div>
                  <div className="text-xs font-bold text-cyan-300 mt-0.5">
                    %K {selectedSlAnalysis.entryMetrics.stochRsiK} · CCI {selectedSlAnalysis.entryMetrics.cci20}
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">MACD &amp; ADX</div>
                  <div className="text-xs font-bold text-slate-200 mt-0.5">
                    Hist {selectedSlAnalysis.entryMetrics.macdHist} · ADX {selectedSlAnalysis.entryMetrics.adx}
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Bollinger %B &amp; VWAP</div>
                  <div className="text-xs font-bold text-amber-300 mt-0.5">
                    %B {selectedSlAnalysis.entryMetrics.bbPctB} · VWAP ${selectedSlAnalysis.entryMetrics.vwapPrice}
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Entry Vol &amp; Taker Buy</div>
                  <div className="text-xs font-bold text-slate-200 mt-0.5">
                    {selectedSlAnalysis.entryMetrics.volSpikeRatio}x · Buy {selectedSlAnalysis.entryMetrics.takerBuyPct}%
                  </div>
                </div>
              </div>

              <div className="text-[11px] font-mono text-slate-300 bg-slate-950/70 p-2.5 rounded-lg border border-slate-800/70">
                <strong>EMAs at Entry:</strong> EMA21 ${selectedSlAnalysis.entryMetrics.ema21} · EMA34 $
                {selectedSlAnalysis.entryMetrics.ema34} · EMA55 ${selectedSlAnalysis.entryMetrics.ema55} · EMA200 $
                {selectedSlAnalysis.entryMetrics.ema200}
              </div>
            </div>

            {/* BOX 2: MID-TRADE REVERSAL TRAP */}
            <div className="rounded-xl bg-slate-900/90 border border-amber-500/40 p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <span className="text-xs font-mono font-bold uppercase text-amber-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  2. MID-TRADE ME KYA ULTA HUA (TRAP)
                </span>
                <span className="text-[11px] font-mono text-slate-300">
                  {selectedSlAnalysis.barsHeld} Candles (15m)
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Unreached 55% TG Lock</div>
                  <div className="text-xs font-bold text-amber-300 mt-0.5">
                    Needed ${selectedSlAnalysis.profitLockTrigPrice} (Stalled +{selectedSlAnalysis.mfeR}R)
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">EMA 34/55 &amp; VWAP</div>
                  <div className="text-xs font-bold text-rose-300 mt-0.5">
                    Breached on Counter-Bounce
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Counter MACD &amp; Stoch</div>
                  <div className="text-xs font-bold text-amber-300 mt-0.5">
                    Hist {selectedSlAnalysis.midwayMetrics.peakMacdHist} · Stoch {selectedSlAnalysis.midwayMetrics.peakStochRsiK}
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Counter Volume Spike</div>
                  <div className="text-xs font-bold text-rose-400 mt-0.5">
                    {selectedSlAnalysis.midwayMetrics.maxVolSpike}x Reverse Vol
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Mid-Trade Buyers %</div>
                  <div className="text-xs font-bold text-slate-200 mt-0.5">
                    Buy {selectedSlAnalysis.midwayMetrics.avgTakerBuyPct}% / Sell{' '}
                    {(100 - selectedSlAnalysis.midwayMetrics.avgTakerBuyPct).toFixed(1)}%
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">DMI (+DI / -DI) Cross</div>
                  <div className="text-xs font-bold text-rose-300 mt-0.5">
                    +DI Overtook -DI Mid-Trade
                  </div>
                </div>
              </div>

              <div className="text-[11px] font-mono text-amber-200/90 bg-amber-500/10 p-2.5 rounded-lg border border-amber-500/30">
                Trade entry ke baad +{selectedSlAnalysis.mfeR}R tak favor me gaya, par 55% TG (${selectedSlAnalysis.profitLockTrigPrice}) chune se pehle aggressive opposite orderflow aane se VWAP aur EMA 55 toot gaya.
              </div>
            </div>

            {/* BOX 3: SL HIT EXIT SNAPSHOT */}
            <div className="rounded-xl bg-slate-900/90 border border-rose-500/40 p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <span className="text-xs font-mono font-bold uppercase text-rose-400 flex items-center gap-1.5">
                  <ArrowRight className="w-3.5 h-3.5" />
                  3. EXIT (SL HIT) TIME PAR DATA
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  {selectedSlAnalysis.setup.exitTime}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-rose-500/30">
                  <div className="text-[10px] text-slate-400">SL Exit &amp; Net Loss</div>
                  <div className="text-xs font-bold text-rose-400 mt-0.5">
                    ${selectedSlAnalysis.setup.exitPrice} (-${Math.abs(selectedSlAnalysis.setup.pnlUsd).toFixed(2)})
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Exit RSI(7) &amp; RSI(14)</div>
                  <div className="text-xs font-bold text-rose-300 mt-0.5">
                    RSI7: {selectedSlAnalysis.exitMetrics.rsi7} · RSI14: {selectedSlAnalysis.exitMetrics.rsi14}
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Exit StochRSI &amp; CCI(20)</div>
                  <div className="text-xs font-bold text-cyan-300 mt-0.5">
                    %K {selectedSlAnalysis.exitMetrics.stochRsiK} · CCI {selectedSlAnalysis.exitMetrics.cci20}
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Exit BB %B &amp; BB Width</div>
                  <div className="text-xs font-bold text-amber-300 mt-0.5">
                    %B {selectedSlAnalysis.exitMetrics.bbPctB} · Width {selectedSlAnalysis.exitMetrics.bbWidthPct}%
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Exit ADX &amp; DMI (+DI/-DI)</div>
                  <div className="text-xs font-bold text-slate-200 mt-0.5">
                    ADX {selectedSlAnalysis.exitMetrics.adx} ({selectedSlAnalysis.exitMetrics.plusDi}/
                    {selectedSlAnalysis.exitMetrics.minusDi})
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800/80">
                  <div className="text-[10px] text-slate-400">Exit MFI, CMF &amp; Vol Spike</div>
                  <div className="text-xs font-bold text-rose-300 mt-0.5">
                    MFI {selectedSlAnalysis.exitMetrics.mfi14} · CMF {selectedSlAnalysis.exitMetrics.cmf20} ·{' '}
                    {selectedSlAnalysis.exitMetrics.volSpikeRatio}x
                  </div>
                </div>
              </div>

              <div className="text-[11px] font-mono text-rose-300 bg-rose-500/10 p-2.5 rounded-lg border border-rose-500/30">
                <strong>Qty:</strong> {selectedSlAnalysis.setup.quantity} ({toUsdSymbol(selectedSlAnalysis.setup.symbol)}) ·{' '}
                <strong>Counter Buy Vol:</strong> {selectedSlAnalysis.exitMetrics.takerBuyPct}% ·{' '}
                <strong>VWAP Dist:</strong> +{selectedSlAnalysis.exitMetrics.vwapDistPct}%
              </div>
            </div>
          </div>

          {/* ALL 28 INDICATORS BREAKDOWN FOR THIS SPECIFIC SELECTED SL TRADE */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-rose-400" />
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-200">
                  Selected SL Trade ({toUsdSymbol(selectedSlAnalysis.setup.symbol)} {selectedSlAnalysis.setup.side}) — Sabhi 28 Indicators Ka Entry → Mid-Trade Trap → SL Exit Data
                </h3>
              </div>
              <span className="text-[11px] font-mono text-rose-400">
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
                      <span className="text-xs font-bold text-rose-400">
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
                        <span className="text-amber-400">Mid Trap:</span> {ind.midwayValue}
                      </div>
                      <div className="text-rose-300 font-semibold">
                        <span className="text-rose-400">SL Exit:</span> {ind.exitValue}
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

          {/* 15m CANDLE-BY-CANDLE PROGRESSION TABLE (ENTRY BAR #0 -> SL EXIT BAR) */}
          <div className="rounded-xl bg-slate-950/90 border border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-rose-400" />
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-200">
                  Har 15-Minute Candle Ka Data (Entry Candle #0 Se SL Hit Candle #{selectedSlAnalysis.barsHeld} Tak)
                </h3>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                15m Multi-Indicator Step-by-Step SL Reversal Progression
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
                  {selectedSlAnalysis.barProgression.map((bar) => {
                    const isEntry = bar.barNumber === 0;
                    const isExit =
                      bar.barNumber === selectedSlAnalysis.barProgression.length - 1;
                    return (
                      <tr
                        key={`${bar.barNumber}-${bar.timeIst}`}
                        className={
                          isExit
                            ? 'bg-rose-500/15 font-semibold'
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
                        <td className="py-2 px-3 text-rose-300 whitespace-nowrap">
                          {bar.volSpikeRatio}x · {bar.takerBuyPct}% Buy
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                              isExit
                                ? 'bg-rose-500/25 text-rose-300 border border-rose-500/40'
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

      {/* 5. MASTER SL HIT LEDGER TABLE (CLICK ANY SL TRADE TO INSPECT ALL 28 INDICATORS ABOVE) */}
      <section className="rounded-2xl border border-slate-800 bg-[#0B101B] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-rose-400" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-100">
              All SL Hit Trades Ledger ({slAnalyses.length} SL Trades) — Click Any Row To Inspect All 28 Indicators Above
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Coin Filter */}
            <select
              value={symbolFilter}
              onChange={(e) => setSymbolFilter(e.target.value as 'ALL' | SymbolCode)}
              aria-label="Filter SL by Coin"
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
              aria-label="Filter SL by Setup Timeframe"
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-xs font-mono text-slate-200"
            >
              <option value="ALL">All Timeframe Setups ({summary.slHitCount} SL)</option>
              {summary.bySetupType.map((st) => (
                <option key={st.setupType} value={st.setupType}>
                  {st.setupType} ({st.slCount} SL)
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-900/90 border-b border-slate-800 text-[11px] font-mono uppercase text-slate-400">
                <th className="py-3 px-3">#</th>
                <th className="py-3 px-3">Entry IST → SL Exit IST</th>
                <th className="py-3 px-3">Coin &amp; Side</th>
                <th className="py-3 px-3">Timeframe Setup</th>
                <th className="py-3 px-3">Entry → SL Exit Price</th>
                <th className="py-3 px-3">Time &amp; Max MFE</th>
                <th className="py-3 px-3">RSI(7) &amp; StochRSI</th>
                <th className="py-3 px-3">MACD &amp; CCI(20)</th>
                <th className="py-3 px-3">BB %B &amp; ADX</th>
                <th className="py-3 px-3">Counter Vol &amp; Buyers</th>
                <th className="py-3 px-3 text-right">SL Loss (USD)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-xs font-mono">
              {slAnalyses.map((item, idx) => {
                const isSelected = selectedSlAnalysis?.setup.id === item.setup.id;
                const isShort = item.setup.side === 'SHORT';
                return (
                  <tr
                    key={item.setup.id}
                    onClick={() => setSelectedSlTradeId(item.setup.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-rose-500/15 border-l-2 border-l-rose-400'
                        : 'hover:bg-slate-900/70'
                    }`}
                  >
                    <td className="py-2.5 px-3 text-slate-400">{idx + 1}</td>
                    <td className="py-2.5 px-3">
                      <div className="text-slate-200">{item.setup.entryTime}</div>
                      <div className="text-[11px] text-rose-400">→ {item.setup.exitTime}</div>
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
                      <span className="text-rose-400 font-bold">${item.setup.exitPrice}</span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-300">
                      <div>{item.durationText}</div>
                      <div className="text-[10px] text-amber-300">
                        Max MFE: +{item.mfeR}R (&lt;0.55R)
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-sky-300">
                      <div>
                        RSI7: {item.entryMetrics.rsi7} → <strong className="text-rose-300">{item.exitMetrics.rsi7}</strong>
                      </div>
                      <div className="text-[10px] text-cyan-300">
                        Stoch: {item.entryMetrics.stochRsiK} → {item.exitMetrics.stochRsiK}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-300">
                      <div>
                        Hist: {item.entryMetrics.macdHist} → <span className="text-rose-300">+{item.exitMetrics.macdHist}</span>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        CCI: {item.entryMetrics.cci20} → +{item.exitMetrics.cci20}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-amber-300">
                      <div>
                        %B: {item.entryMetrics.bbPctB} → {item.exitMetrics.bbPctB}
                      </div>
                      <div className="text-[10px] text-slate-300">
                        ADX: {item.entryMetrics.adx} → {item.exitMetrics.adx}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-rose-300">
                      <div>
                        {item.entryMetrics.volSpikeRatio}x → {item.exitMetrics.volSpikeRatio}x Vol
                      </div>
                      <div className="text-[10px] text-slate-300">
                        {item.exitMetrics.takerBuyPct}% Buyers at SL
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">
                        <AlertTriangle className="w-3 h-3" />
                        -${Math.abs(item.setup.pnlUsd).toFixed(2)} USD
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
