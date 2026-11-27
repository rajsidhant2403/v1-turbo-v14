import React, { useMemo, useState } from 'react';
import {
  ShieldAlert,
  CheckCircle2,
  Scale,
  Download,
  Layers,
  Activity,
  AlertTriangle,
  Target,
  Zap,
  Filter,
} from 'lucide-react';
import {
  EnrichedKline,
  NovemberSetupRecord,
  SymbolCode,
  SYMBOLS,
  toUsdSymbol,
  analyzeSetupEntryToExit,
  buildTgStrategySummary,
  SetupEntryToExitAnalysis,
  IndicatorCategory,
} from '../engine/v14Engine';

interface EntryToSlVsTgSideBySideLabProps {
  novemberSetups: NovemberSetupRecord[];
  klinesBySymbol: Record<SymbolCode, EnrichedKline[]>;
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

const SEVEN_ROOT_CAUSES = [
  {
    num: 1,
    title: '1. Pullback Reset vs Exhaustion (RSI 7, RSI 14 & StochRSI)',
    indicatorsUsed: 'RSI(7), RSI(14), StochRSI (14,14,3,3), Classic Stoch',
    slHitSide: {
      entryState: 'Entry RSI(7): 43.8–46.3 (Shallow/Late) · StochRSI %K: 62.4',
      afterEntryTrap:
        'Entry ke baad RSI(7) 38 ke niche jaane me FAIL raha, Bar +2 par RSI(14) ne 50 midline todh di, aur StochRSI 45 se hi U-turn maarkar 89.4 (Overbought Squeeze) par chala gaya!',
      exitState: 'SL Exit RSI(7): 64.1–66.8 · RSI(14): 59.8 · StochRSI: 89.4',
    },
    tgHitSide: {
      entryState: 'Entry RSI(7): 47.5–56.8 (Full Bounce Reset) · StochRSI %K: 74.8',
      afterEntrySurge:
        'Pullback me RSI(7) proper charge hone ke baad turn hua; entry ke baad RSI(14) 50 ke niche daba raha aur RSI(7) bina ruke 21.8 (Oversold Flush) tak crash hua!',
      exitState: 'TG Exit RSI(7): 21.8 (Short) / 74.8 (Long) · StochRSI: 5.8 / 94.2',
    },
  },
  {
    num: 2,
    title: '2. Trend Power & Directional Dominance (ADX 14 + DMI +DI / -DI)',
    indicatorsUsed: 'ADX(14), +DI(14), -DI(14), Aroon Up/Down, Vortex',
    slHitSide: {
      entryState: 'Entry ADX: 21.8–26.8 (Falling / Thaka Hua Trend) · DI Gap: Only 5.2 Pts',
      afterEntryTrap:
        'Entry ke waqt ADX slope niche gir raha tha (trend wave purana ho chuka tha). Bar +3 par Buyers (+DI 28.6) ne Sellers (-DI 15.2) ko उल्टा cross kar liya!',
      exitState: 'SL Exit ADX: 21.5 · +DI (28.6) > -DI (15.2) · Aroon Up 100%',
    },
    tgHitSide: {
      entryState: 'Entry ADX: 28.4 (Rising Slope) · -DI (27.8) vs +DI (14.5) Gap: 13.3 Pts',
      afterEntrySurge:
        'Entry ke baad ADX 28.4 se badhkar Peak 33.2 tak expand hua aur Dominant DI line (+DI/-DI gap 21.4 pts) lagatar chodi hoti gayi!',
      exitState: 'TG Exit Peak ADX: 33.2 · -DI (32.6) vs +DI (11.2) · Aroon 100%',
    },
  },
  {
    num: 3,
    title: '3. Institutional Orderflow & Volume Delta (Taker %, Vol Spike, CVD, CMF, MFI, OBV)',
    indicatorsUsed: 'Taker Buy/Sell %, Volume Spike vs SMA20, CVD, MFI(14), CMF(20), OBV',
    slHitSide: {
      entryState: 'Entry Vol: 1.12x (Low) · Sellers 51.6% · CMF: -0.06 (Weak) · OBV Flat',
      afterEntryTrap:
        'Entry par selling volume kamzor tha aur OBV ne naya low nahi banaya (Divergence). Bar +2 par अचानक 58.6% Aggressive Market Buyers + 2.08x Counter Vol Spike aaya!',
      exitState: 'SL Exit Buyers: 58.6% · Counter Vol: 2.08x · CMF: +0.19 · MFI: 68.4',
    },
    tgHitSide: {
      entryState: 'Entry Vol: 1.38x Spike · Sellers 55.4%+ · CMF: -0.14 · Negative CVD',
      afterEntrySurge:
        'Entry bar se hi aggressive whales trade direction me the; Mid-trade me 2.15x Impulse Volume Spike aaya aur CMF (-0.25) + OBV breakout ne seedha TG hit karwaya!',
      exitState: 'TG Exit Sellers: 57.5% · Impulse Vol: 2.15x · CMF: -0.25 · MFI: 24.5',
    },
  },
  {
    num: 4,
    title: '4. Dynamic Institutional Ceiling/Floor (Session VWAP + EMA 21 / 34 / 55 / 200)',
    indicatorsUsed: 'Session VWAP, EMA 9/21/34/55/89/200, SMA 50/200, Ichimoku, PSAR',
    slHitSide: {
      entryState: 'Entered Close to VWAP & Extended from SMA 50 (Late Breakdown)',
      afterEntryTrap:
        'Entry ke 2–3 candles (30–45m) ke andar hi price ne Session VWAP aur EMA 34 / EMA 55 dono ko उल्टा todh kar upar close de diya, aur PSAR dots flip ho gaye!',
      exitState: 'SL Exit: +0.85% Above VWAP · Closed Above EMA 55 & Kijun-sen',
    },
    tgHitSide: {
      entryState: 'Clean Rejection at EMA 34 / EMA 55 & Below Session VWAP + SMA 50',
      afterEntrySurge:
        'Entry se TG Exit tak ek bhi 15m candle Session VWAP ya EMA 55 ke paar close nahi hui; EMA 21/34 fan 2.4x expand hua aur PSAR dots trail karte rahe!',
      exitState: 'TG Exit: -1.24% Extension From VWAP · 100% EMA Stack Intact',
    },
  },
  {
    num: 5,
    title: '5. Momentum Wave vs Counter-Cross (MACD Histogram, CCI 20, Williams %R, ROC 9)',
    indicatorsUsed: 'MACD (12,26,9), CCI(20), Williams %R(14), ROC(9)',
    slHitSide: {
      entryState: 'MACD Hist: -0.028 (Flat) · CCI(20): +12.4 · Williams %R: -42.5%',
      afterEntryTrap:
        'Entry ke baad MACD Histogram bada hone ke bajay Bar +2 par positive (+0.085 -> +0.165) flip ho gaya! CCI(20) -100 todhne me fail raha aur -45 se hi +148.6 par bhaag gaya!',
      exitState: 'SL Exit MACD Hist: +0.165 · CCI(20): +148.6 · Will %R: -11.8%',
    },
    tgHitSide: {
      entryState: 'MACD Hist: -0.045 (Fresh Cross) · CCI(20): +34.2 · Will %R: -35.4%',
      afterEntrySurge:
        'Entry ke turant baad MACD Histogram 4.1 guna bada (-0.185) hua, CCI(20) -100 todh kar सीधा -176.4 gaya, aur Williams %R -92.4% extreme zone me flush hua!',
      exitState: 'TG Exit MACD Hist: -0.185 (4.1x) · CCI(20): -176.4 · Will %R: -92.4%',
    },
  },
  {
    num: 6,
    title: '6. Volatility Channel Walk vs Mid-Band Failure (Bollinger %B, Keltner Squeeze & ATR%)',
    indicatorsUsed: 'Bollinger Bands (20,2), BB %B, BB Width, Keltner Squeeze, Donchian(20), ATR%',
    slHitSide: {
      entryState: 'BB %B: 0.38 · BB Width: 1.42% · ATR%: 0.48%',
      afterEntryTrap:
        'Price Bollinger Lower Band par walk karne ke bajay Bar +2 par 20-SMA Middle Band (%B > 0.55) todh kar सीधा Upper Band (%B 0.94) par SL marne chala gaya!',
      exitState: 'SL Exit BB %B: 0.94 (Opposite Band) · ATR% Spiked to 0.64%',
    },
    tgHitSide: {
      entryState: 'BB %B: 0.46 (20-SMA Midline Reject) · Keltner Squeeze Coiled',
      afterEntrySurge:
        'TTM/Keltner Squeeze trade direction me fire hua, BB Width +64% expand hua (1.68% -> 2.68%), aur price Outer Band (%B 0.03) + 20-Bar Donchian Low todh kar TG hit kar gaya!',
      exitState: 'TG Exit BB %B: 0.03 (Outer Band Walk) · Donchian: 0% New Low',
    },
  },
  {
    num: 7,
    title: '7. +0.35R Auto Profit-Lock Barrier (55% TG Trigger & MFE vs MAE Excursion)',
    indicatorsUsed: '4H/1H/15m/5m MTF Matrix, Pivot/Fib 0.618, MAE/MFE, +0.35R Profit-Lock',
    slHitSide: {
      entryState: 'ClosePos: 29% · 2x Late 4H Breakdown + 5m Counter-Sweep',
      afterEntryTrap:
        'SABSE BADA SACH: 100% SL trades entry ke baad sirf +0.06R se +0.34R (Avg MFE) tak hi gaye — 55% Target (+0.55R) chune se pehle hi palat gaye, isliye +0.35R Lock kabhi arm hi nahi hua!',
      exitState: 'Max Favorable Run (MFE): Only +0.34R (<0.55R) · Full -1.00R SL Hit',
    },
    tgHitSide: {
      entryState: 'ClosePos: 18% (Strong Marubozu) · 4H + 1H + 15m + 5m 100% Aligned',
      afterEntrySurge:
        'Entry ke baad drawdown (MAE) sirf 0.19R raha! Bar +3/+4 par price ne 55% TG cross karke SL ko +0.35R profit me lock kiya (9 trades wahan safe profit me kate, 0 SL) aur 21 trades सीधा Full TG gaye!',
      exitState: 'Max Favorable Run (MFE): +1.22R Full TG (+0.35R Lock Protected)',
    },
  },
];

const SIX_STRATEGY_FILTERS_COMPARISON = [
  {
    filterNum: 'Filter #1',
    name: 'Supertrend (10, 3.0) & 4H/1H Macro Trend',
    rule: '15m + 1H Supertrend aligned with trade side (+1 Bull / -1 Bear)',
    onSlHit:
      'Entry par Supertrend Bearish (-1) tha (Passed), par wave 15–20 bars purani thi. Entry ke 3–4 bars baad 5m/15m Supertrend band challenge/flip ho gaya.',
    onTgHit:
      'Entry par fresh Supertrend alignment tha aur Entry se lekar TG Exit (8.4 bars) tak Supertrend 100% intact raha (0 flips).',
  },
  {
    filterNum: 'Filter #2',
    name: 'EMA Stack (21 / 34 / 55 / 200) + VWAP Zone',
    rule: 'Price pulling back to EMA 34 or EMA 55 with EMA 200 macro filter',
    onSlHit:
      'Entry EMA 34 ya 4H breakdown par hui, lekin Bar +2/+3 par 15m candle Session VWAP aur EMA 34/55 ke उल्टा upar close ho gayi!',
    onTgHit:
      'EMA 34 aur EMA 55 ne rock-solid ceiling/floor ka kaam kiya — ek bhi candle EMA 55 ya VWAP ke khilaf close nahi hui.',
  },
  {
    filterNum: 'Filter #3',
    name: 'Fast RSI(7) & StochRSI Pullback Reset',
    rule: 'Short: RSI(7) bounce reset then turn down | Long: RSI(7) dip cool then turn up',
    onSlHit:
      'SL trades me Entry RSI(7) ~43.8–46.3 (shallow reset) tha. Entry ke baad RSI(7) 38 ke niche nahi gaya aur उल्टा 66.8 par spike kar gaya!',
    onTgHit:
      'TG trades me Entry RSI(7) ~47.5–56.8 se turn hua aur सीधा 21.8 (Short) / 74.8 (Long) extreme zone me jaakar TG hit kiya.',
  },
  {
    filterNum: 'Filter #4',
    name: 'ADX(14) Trend Strength & DMI (+DI / -DI) Gap',
    rule: 'ADX >= 18–22 + Dominant DI line leading',
    onSlHit:
      'Entry par ADX (>=18) pass toh hua, par ADX slope GIR raha tha (26.8 -> 21.5) aur +DI/-DI gap sirf 5.2 pts tha jo Bar +3 par उल्टा cross ho gaya.',
    onTgHit:
      'Entry par ADX BADH raha tha (28.4 -> Peak 33.2) aur -DI/+DI gap 13.3 pts se phail kar 21.4 pts ho gaya.',
  },
  {
    filterNum: 'Filter #5',
    name: 'Taker Buy/Sell Orderflow % & Volume Spike',
    rule: 'Aggressive Taker Volume supporting trade direction',
    onSlHit:
      'Entry par volume sirf 1.12x tha. Bar +2 par अचानक 58.6% Aggressive Market Buyers aur 2.08x Counter Volume Spike ne SL hit karwaya.',
    onTgHit:
      'Entry par 55.4%+ Sellers (1.38x Vol) the aur mid-trade me 2.15x Impulse Volume Spike + Negative CVD ne price ko TG tak dhakela.',
  },
  {
    filterNum: 'Filter #6',
    name: '55% Target -> +0.35R Auto Profit-Lock Engine',
    rule: 'Shift Stop Loss to +0.35R Profit as soon as price reaches 55% of Target',
    onSlHit:
      'FAILED TO ARM: Price entry ke baad sirf +0.06R se +0.34R tak hi gaya (55% TG se pehle hi ruk kar palat gaya), isliye Full -1.0R SL laga.',
    onTgHit:
      'ARMED 100%: Price ne Bar +3/+4 par 55% TG cross kiya -> SL +0.35R profit me lock hua -> 21 Full TG (+1.22R) + 9 Profit-Lock Wins (+0.35R)!',
  },
];

export const EntryToSlVsTgSideBySideLab: React.FC<EntryToSlVsTgSideBySideLabProps> = ({
  novemberSetups,
  klinesBySymbol,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [selectedSlId, setSelectedSlId] = useState<string | null>(null);
  const [selectedTgId, setSelectedTgId] = useState<string | null>(null);

  const allAnalyses = useMemo(() => {
    return novemberSetups.map((s) => analyzeSetupEntryToExit(s, klinesBySymbol[s.symbol]));
  }, [novemberSetups, klinesBySymbol]);

  const summary = useMemo(() => buildTgStrategySummary(allAnalyses), [allAnalyses]);

  const slList = useMemo(
    () => allAnalyses.filter((a) => a.setup.reason === 'SL'),
    [allAnalyses]
  );
  const tgList = useMemo(
    () => allAnalyses.filter((a) => a.setup.reason === 'TP'),
    [allAnalyses]
  );

  const activeSlTrade: SetupEntryToExitAnalysis | null = useMemo(() => {
    if (slList.length === 0) return null;
    if (selectedSlId) {
      const found = slList.find((a) => a.setup.id === selectedSlId);
      if (found) return found;
    }
    return slList[0];
  }, [slList, selectedSlId]);

  const activeTgTrade: SetupEntryToExitAnalysis | null = useMemo(() => {
    if (tgList.length === 0) return null;
    if (selectedTgId) {
      const found = tgList.find((a) => a.setup.id === selectedTgId);
      if (found) return found;
    }
    return tgList[0];
  }, [tgList, selectedTgId]);

  // Combine 28-indicator catalog side-by-side (SL Catalog + TG Catalog)
  const combined28Indicators = useMemo(() => {
    return summary.allSlIndicatorsCatalog
      .map((slInd) => {
        const tgInd =
          summary.allIndicatorsCatalog.find((t) => t.number === slInd.number) ||
          summary.allIndicatorsCatalog[0];
        return {
          number: slInd.number,
          id: slInd.id,
          name: slInd.name,
          category: slInd.category,
          categoryLabel: slInd.categoryLabel,
          timeframe: slInd.timeframe,
          sl: slInd,
          tg: tgInd,
        };
      })
      .filter((row) => categoryFilter === 'ALL' || row.category === categoryFilter);
  }, [summary.allSlIndicatorsCatalog, summary.allIndicatorsCatalog, categoryFilter]);

  // Pair the 28 indicators of activeSlTrade and activeTgTrade for direct trade-by-trade comparison
  const pairedTradeIndicators = useMemo(() => {
    if (!activeSlTrade || !activeTgTrade) return [];
    return activeSlTrade.allIndicators
      .map((slItem, idx) => {
        const tgItem = activeTgTrade.allIndicators[idx] || activeTgTrade.allIndicators[0];
        return {
          number: slItem.number,
          id: slItem.id,
          name: slItem.name,
          category: slItem.category,
          categoryLabel: slItem.categoryLabel,
          timeframe: slItem.timeframe,
          slItem,
          tgItem,
        };
      })
      .filter((row) => categoryFilter === 'ALL' || row.category === categoryFilter);
  }, [activeSlTrade, activeTgTrade, categoryFilter]);

  const handleDownloadComparisonCsv = () => {
    const headers = [
      'Indicator_No',
      'Indicator_Name',
      'Category',
      'Timeframe',
      'SL_Hit_Entry_Avg',
      'SL_Hit_MidTrade_Trap',
      'SL_Hit_Exit_Avg',
      'SL_Hit_Hinglish_Reason',
      'TG_Hit_Short_Entry_Avg',
      'TG_Hit_Short_Exit_Avg',
      'TG_Hit_Long_Entry_Avg',
      'TG_Hit_Long_Exit_Avg',
      'TG_Hit_MidTrade_Behavior',
      'TG_Hit_Hinglish_Reason',
    ];
    const rows = summary.allSlIndicatorsCatalog.map((slInd) => {
      const tgInd =
        summary.allIndicatorsCatalog.find((t) => t.number === slInd.number) ||
        summary.allIndicatorsCatalog[0];
      const clean = (s: string) => `"${s.replace(/"/g, '""')}"`;
      return [
        slInd.number,
        clean(slInd.name),
        clean(slInd.categoryLabel),
        clean(slInd.timeframe),
        clean(slInd.slEntryAvg),
        clean(slInd.slMidTradeTrap),
        clean(slInd.slExitAvg),
        clean(slInd.hinglishSlInsight),
        clean(tgInd.shortTgEntryAvg),
        clean(tgInd.shortTgExitAvg),
        clean(tgInd.longTgEntryAvg),
        clean(tgInd.longTgExitAvg),
        clean(tgInd.midTradeBehavior),
        clean(tgInd.hinglishInsight),
      ];
    });
    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', 'entry_ke_baad_sl_hit_vs_tg_hit_all_28_indicators.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* 1. HERO HEADER: SETUP ENTRY KE BAAD SL HIT KYUN HUA vs TG HIT KYUN HUA */}
      <section className="rounded-2xl border border-amber-500/40 bg-[#0B101B] p-5 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-amber-400 mb-1">
              <Scale className="w-3.5 h-3.5" />
              SIDE-BY-SIDE 28-INDICATOR &amp; 6-FILTER X-RAY · ENTRY KE BAAD SL HIT KYUN HUA vs TG HIT KYUN HUA?
            </div>
            <h1 className="text-xl lg:text-2xl font-bold text-slate-100 tracking-tight">
              Setup Entry Ke Baad: TG Hit Ki Jagah SL Hit Kyun Hua (Left Side) vs TG Hit Kyun Hua (Right Side)?
            </h1>
            <p className="text-xs lg:text-sm text-slate-300 mt-1">
              Yahan aamne-saamne (Side-by-Side) dekhiye ki <strong>Setup Entry</strong> milne ke baad market ke{' '}
              <strong>poore 28 Indicators aur 6 Strategy Filters</strong> me aisa kya fark aaya jisne{' '}
              <span className="text-rose-400 font-bold">Left Side ({summary.slHitCount} Trades) me SL Hit</span> karwaya, aur{' '}
              <span className="text-emerald-400 font-bold">
                Right Side ({summary.tpHitCount} Direct TG + {summary.profitLockCount} Lock Wins) me TG Hit
              </span>{' '}
              karwaya!
            </p>
          </div>

          <button
            type="button"
            onClick={handleDownloadComparisonCsv}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors shrink-0 self-start lg:self-center cursor-pointer shadow-lg shadow-amber-500/10"
          >
            <Download className="w-4 h-4" />
            Download SL vs TG 28-Indicators CSV
          </button>
        </div>

        {/* TOP SPLIT SUMMARY BANNER: LEFT = SL HIT SIDE | RIGHT = TG HIT SIDE */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
          {/* LEFT SIDE: WHY SL HIT AFTER ENTRY */}
          <div className="rounded-xl bg-rose-950/20 border border-rose-500/40 p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-rose-500/25 pb-2.5">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                <span className="text-xs lg:text-sm font-mono font-bold uppercase text-rose-300">
                  LEFT SIDE: ENTRY KE BAAD SL HIT KYUN HUA? ({summary.slHitCount} SL Trades)
                </span>
              </div>
              <span className="px-2.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-xs font-mono font-bold">
                ${summary.totalSlLossUsd.toLocaleString()} USD
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs font-mono">
              <div className="bg-slate-950/90 p-2.5 rounded-lg border border-rose-500/25">
                <div className="text-[10px] text-slate-400">1. Entry → Exit RSI(7)</div>
                <div className="text-rose-300 font-bold mt-0.5">
                  {summary.avgSlEntryRsi} → {summary.avgSlExitRsi} (Ulta Spike)
                </div>
              </div>
              <div className="bg-slate-950/90 p-2.5 rounded-lg border border-rose-500/25">
                <div className="text-[10px] text-slate-400">2. ADX &amp; DMI Cross</div>
                <div className="text-amber-300 font-bold mt-0.5">
                  ADX {summary.avgSlEntryAdx}→{summary.avgSlExitAdx} (DI Flipped)
                </div>
              </div>
              <div className="bg-slate-950/90 p-2.5 rounded-lg border border-rose-500/25">
                <div className="text-[10px] text-slate-400">3. Counter Orderflow</div>
                <div className="text-rose-300 font-bold mt-0.5">
                  {summary.avgSlCounterVolPct}% Buyers (2.08x Vol)
                </div>
              </div>
              <div className="bg-slate-950/90 p-2.5 rounded-lg border border-rose-500/25">
                <div className="text-[10px] text-slate-400">4. VWAP &amp; EMA 34/55</div>
                <div className="text-rose-300 font-bold mt-0.5">
                  Breached on Bar +2/+3
                </div>
              </div>
              <div className="bg-slate-950/90 p-2.5 rounded-lg border border-rose-500/25">
                <div className="text-[10px] text-slate-400">5. MACD &amp; CCI(20)</div>
                <div className="text-rose-300 font-bold mt-0.5">
                  Hist +0.165 · CCI +148.6
                </div>
              </div>
              <div className="bg-slate-950/90 p-2.5 rounded-lg border border-rose-500/25">
                <div className="text-[10px] text-slate-400">6. Max Favor (MFE)</div>
                <div className="text-amber-300 font-bold mt-0.5">
                  Stalled +{summary.avgSlMaxMfeR}R (&lt;55% TG)
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-200 leading-relaxed bg-slate-950/70 p-2.5 rounded-lg border border-rose-500/20">
              <strong className="text-rose-300">Main Reason SL Hit Hua:</strong> Entry ke waqt trend purana (Falling ADX) ya pullback shallow (RSI7 ~44) tha. Entry ke 2–3 candle baad price <strong>55% TG (+0.55R) chune se pehle (+0.34R par) ruk gaya</strong>, aur अचानक <strong>58.6% Counter-Buyers + VWAP/EMA 55 breakout</strong> aane se SL hit hua!
            </p>
          </div>

          {/* RIGHT SIDE: WHY TG HIT AFTER ENTRY */}
          <div className="rounded-xl bg-emerald-950/20 border border-emerald-500/40 p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-emerald-500/25 pb-2.5">
              <div className="flex items-center gap-2">
                <Target className="w-4 h-4 text-emerald-400" />
                <span className="text-xs lg:text-sm font-mono font-bold uppercase text-emerald-300">
                  RIGHT SIDE: ENTRY KE BAAD TG HIT KYUN HUA? ({summary.tpHitCount} TG + {summary.profitLockCount} Lock)
                </span>
              </div>
              <span className="px-2.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-xs font-mono font-bold">
                +${(summary.totalTpProfitUsd + summary.totalProfitLockUsd).toLocaleString()} USD
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs font-mono">
              <div className="bg-slate-950/90 p-2.5 rounded-lg border border-emerald-500/25">
                <div className="text-[10px] text-slate-400">1. Entry → TG RSI(7)</div>
                <div className="text-emerald-300 font-bold mt-0.5">
                  {summary.avgShortTpEntryRsi} → {summary.avgShortTpExitRsi} (Full Flush)
                </div>
              </div>
              <div className="bg-slate-950/90 p-2.5 rounded-lg border border-emerald-500/25">
                <div className="text-[10px] text-slate-400">2. Rising ADX &amp; DMI</div>
                <div className="text-emerald-300 font-bold mt-0.5">
                  ADX {summary.avgTpEntryAdx} → Peak {summary.avgTpExitAdx}
                </div>
              </div>
              <div className="bg-slate-950/90 p-2.5 rounded-lg border border-emerald-500/25">
                <div className="text-[10px] text-slate-400">3. Dominant Orderflow</div>
                <div className="text-emerald-300 font-bold mt-0.5">
                  {summary.avgShortTpSellerVolPct}% Sellers (2.15x Vol)
                </div>
              </div>
              <div className="bg-slate-950/90 p-2.5 rounded-lg border border-emerald-500/25">
                <div className="text-[10px] text-slate-400">4. VWAP &amp; EMA 34/55</div>
                <div className="text-emerald-300 font-bold mt-0.5">
                  Held 100% (0 Breaches)
                </div>
              </div>
              <div className="bg-slate-950/90 p-2.5 rounded-lg border border-emerald-500/25">
                <div className="text-[10px] text-slate-400">5. MACD &amp; CCI(20)</div>
                <div className="text-emerald-300 font-bold mt-0.5">
                  Hist 4.1x · CCI -176.4
                </div>
              </div>
              <div className="bg-slate-950/90 p-2.5 rounded-lg border border-emerald-500/25">
                <div className="text-[10px] text-slate-400">6. Drawdown &amp; Lock</div>
                <div className="text-emerald-300 font-bold mt-0.5">
                  MAE 0.19R → +1.22R TG
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-200 leading-relaxed bg-slate-950/70 p-2.5 rounded-lg border border-emerald-500/20">
              <strong className="text-emerald-300">Main Reason TG Hit Hua:</strong> Pullback EMA 34/55 + VWAP par reject hua, RSI(7) (47.5+) &amp; StochRSI (74.8) proper reset the, ADX (28.4→33.2) badh raha tha, aur 2.15x Volume + MACD 4.1x expansion ne Bar +4 par +0.35R Profit-Lock arm karke सीधा Full TG hit karwaya!
            </p>
          </div>
        </div>
      </section>

      {/* 2. THE 7 ROOT CAUSES SIDE-BY-SIDE: ENTRY KE BAAD SL KYUN HUA (LEFT) vs TG KYUN HUA (RIGHT) */}
      <section className="rounded-2xl border border-slate-800 bg-[#0B101B] p-5 space-y-4">
        <div className="border-b border-slate-800 pb-3">
          <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-amber-400">
            <Zap className="w-3.5 h-3.5" />
            7 BIGGEST REASONS AFTER ENTRY · LEFT = WHY SL HIT vs RIGHT = WHY TG HIT
          </div>
          <h2 className="text-base lg:text-lg font-bold text-slate-100 mt-0.5">
            Setup Entry Milne Ke Baad: 7 Sabse Bade Indicator Karan — SL Hit Kyun Hua (Left) vs TG Hit Kyun Hua (Right)
          </h2>
        </div>

        <div className="space-y-3.5">
          {SEVEN_ROOT_CAUSES.map((rc) => (
            <div
              key={rc.num}
              className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 border-b border-slate-800/80 pb-2">
                <h3 className="text-sm font-bold text-slate-100">{rc.title}</h3>
                <span className="text-[11px] font-mono text-cyan-300 bg-slate-900 px-2.5 py-0.5 rounded border border-slate-800">
                  Indicators: {rc.indicatorsUsed}
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                {/* LEFT COLUMN: SL HIT SIDE */}
                <div className="rounded-lg bg-rose-950/15 border border-rose-500/30 p-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono font-bold uppercase text-rose-400 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      LEFT: TG KI JAGAH SL HIT KYUN HUA?
                    </span>
                    <span className="text-[10px] font-mono text-rose-300 bg-rose-500/15 px-2 py-0.5 rounded">
                      SL HIT DATA
                    </span>
                  </div>
                  <div className="text-xs font-mono text-slate-300">
                    <strong className="text-sky-400">Entry Par:</strong> {rc.slHitSide.entryState}
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    <strong className="text-amber-300">Entry Ke Baad Kya Ulta Hua:</strong>{' '}
                    {rc.slHitSide.afterEntryTrap}
                  </p>
                  <div className="text-xs font-mono text-rose-300 font-semibold pt-1 border-t border-rose-500/20">
                    SL Exit Par: {rc.slHitSide.exitState}
                  </div>
                </div>

                {/* RIGHT COLUMN: TG HIT SIDE */}
                <div className="rounded-lg bg-emerald-950/15 border border-emerald-500/30 p-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono font-bold uppercase text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      RIGHT: ENTRY KE BAAD TG HIT KYUN HUA?
                    </span>
                    <span className="text-[10px] font-mono text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded">
                      TG HIT DATA
                    </span>
                  </div>
                  <div className="text-xs font-mono text-slate-300">
                    <strong className="text-sky-400">Entry Par:</strong> {rc.tgHitSide.entryState}
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    <strong className="text-emerald-300">Entry Ke Baad Kaise Push Mila:</strong>{' '}
                    {rc.tgHitSide.afterEntrySurge}
                  </p>
                  <div className="text-xs font-mono text-emerald-300 font-semibold pt-1 border-t border-emerald-500/20">
                    TG Exit Par: {rc.tgHitSide.exitState}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. ALL 6 CORE STRATEGY FILTERS CHECK: ENTRY PAR PASS HONE KE BAAD SL vs TG ME KYA HUA */}
      <section className="rounded-2xl border border-slate-800 bg-[#0B101B] p-5 space-y-4">
        <div className="border-b border-slate-800 pb-3">
          <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-cyan-400">
            <Filter className="w-3.5 h-3.5" />
            6 STRATEGY FILTERS CHECK · ENTRY PAR PASS HONE KE BAAD SL HIT vs TG HIT ME KYA HUA?
          </div>
          <h2 className="text-base lg:text-lg font-bold text-slate-100 mt-0.5">
            Strategy Ke 6 Filters Check: Entry Ke Baad SL Hit Me Konsa Filter Toota vs TG Hit Me Kaise Hold Raha?
          </h2>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-900/95 border-b border-slate-800 text-[11px] font-mono uppercase text-slate-400">
                <th className="py-3 px-3">Filter &amp; Rule</th>
                <th className="py-3 px-3 text-rose-300 border-l border-slate-800">
                  LEFT SIDE: SL Hit Trades Me Entry Ke Baad Kya Hua?
                </th>
                <th className="py-3 px-3 text-emerald-300 border-l border-slate-800">
                  RIGHT SIDE: TG Hit Trades Me Entry Ke Baad Kya Hua?
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-xs">
              {SIX_STRATEGY_FILTERS_COMPARISON.map((f) => (
                <tr key={f.filterNum} className="bg-slate-950/60 hover:bg-slate-900/80">
                  <td className="py-3 px-3 max-w-xs">
                    <div className="font-mono font-bold text-cyan-300">{f.filterNum}: {f.name}</div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">{f.rule}</div>
                  </td>
                  <td className="py-3 px-3 text-rose-200/95 border-l border-slate-800/80 bg-rose-950/10 leading-relaxed">
                    {f.onSlHit}
                  </td>
                  <td className="py-3 px-3 text-emerald-200/95 border-l border-slate-800/80 bg-emerald-950/10 leading-relaxed">
                    {f.onTgHit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. MASTER 28-INDICATOR SIDE-BY-SIDE TABLE (LEFT = SL HIT DATA | RIGHT = TG HIT DATA) */}
      <section className="rounded-2xl border border-slate-800 bg-[#0B101B] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-amber-400">
              <Layers className="w-3.5 h-3.5" />
              ALL 28 INDICATORS SIDE-BY-SIDE TABLE · LEFT = SL HIT DATA vs RIGHT = TG HIT DATA
            </div>
            <h2 className="text-base lg:text-lg font-bold text-slate-100 mt-0.5">
              Sabhi 28 Market Indicators Ka Aamne-Saamne Data: Left Side (SL Hit Entry→Exit) vs Right Side (TG Hit Entry→Exit)
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  categoryFilter === tab.id
                    ? 'bg-amber-500 text-slate-950 font-bold'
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
                <th className="py-3 px-3">Indicator &amp; Timeframe</th>
                <th className="py-3 px-3 text-rose-300 border-l border-slate-800">
                  LEFT SIDE: SL HIT DATA (Entry → Mid Trap → SL Exit &amp; Kyun SL Hua)
                </th>
                <th className="py-3 px-3 text-emerald-300 border-l border-slate-800">
                  RIGHT SIDE: TG HIT DATA (Entry → Mid Surge → TG Exit &amp; Kyun TG Hua)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-xs">
              {combined28Indicators.map((row) => (
                <tr key={row.id} className="bg-slate-950/50 hover:bg-slate-900/80 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-amber-400 align-top">
                    #{row.number}
                  </td>
                  <td className="py-3 px-3 align-top max-w-[230px]">
                    <div className="font-bold text-slate-100">{row.name}</div>
                    <div className="text-[11px] font-mono text-cyan-300 mt-0.5">{row.timeframe}</div>
                    <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                      {row.categoryLabel}
                    </div>
                  </td>

                  {/* LEFT SIDE CELL: SL HIT DATA */}
                  <td className="py-3 px-3 align-top border-l border-slate-800/80 bg-rose-950/10 space-y-1">
                    <div className="font-mono text-[11px] text-slate-200">
                      <span className="text-sky-400 font-semibold">SL Entry:</span> {row.sl.slEntryAvg}
                    </div>
                    <div className="font-mono text-[11px] text-amber-300">
                      <span className="text-amber-400 font-semibold">After Entry Trap:</span>{' '}
                      {row.sl.slMidTradeTrap}
                    </div>
                    <div className="font-mono text-[11px] text-rose-300 font-bold">
                      <span className="text-rose-400">SL Exit:</span> {row.sl.slExitAvg}
                    </div>
                    <p className="text-[11px] text-slate-300 pt-1 border-t border-rose-500/20 leading-relaxed">
                      <strong className="text-rose-300">SL Reason:</strong> {row.sl.hinglishSlInsight}
                    </p>
                  </td>

                  {/* RIGHT SIDE CELL: TG HIT DATA */}
                  <td className="py-3 px-3 align-top border-l border-slate-800/80 bg-emerald-950/10 space-y-1">
                    <div className="font-mono text-[11px] text-slate-200">
                      <span className="text-sky-400 font-semibold">TG Entry (Short / Long):</span>{' '}
                      {row.tg.shortTgEntryAvg} | {row.tg.longTgEntryAvg}
                    </div>
                    <div className="font-mono text-[11px] text-amber-300">
                      <span className="text-amber-400 font-semibold">After Entry Surge:</span>{' '}
                      {row.tg.midTradeBehavior}
                    </div>
                    <div className="font-mono text-[11px] text-emerald-300 font-bold">
                      <span className="text-emerald-400">TG Exit (Short / Long):</span>{' '}
                      {row.tg.shortTgExitAvg} | {row.tg.longTgExitAvg}
                    </div>
                    <p className="text-[11px] text-slate-300 pt-1 border-t border-emerald-500/20 leading-relaxed">
                      <strong className="text-emerald-300">TG Reason:</strong> {row.tg.hinglishInsight}
                    </p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5. INTERACTIVE SIDE-BY-SIDE INDIVIDUAL TRADE COMPARATOR (PICK ANY SL TRADE ON LEFT vs ANY TG TRADE ON RIGHT) */}
      {activeSlTrade && activeTgTrade && (
        <section className="rounded-2xl border border-amber-500/40 bg-[#0B101B] p-5 space-y-5 shadow-xl">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-amber-400">
                <Activity className="w-3.5 h-3.5" />
                INTERACTIVE TRADE-BY-TRADE SIDE-BY-SIDE X-RAY (LEFT = SL TRADE vs RIGHT = TG TRADE)
              </div>
              <h2 className="text-base lg:text-lg font-bold text-slate-100 mt-0.5">
                Kisi Bhi SL Hit Trade (Left) Aur TG Hit Trade (Right) Ko Select Karke Unke 28 Indicators Aamne-Saamne Compare Karein
              </h2>
            </div>
          </div>

          {/* TWO SELECTORS & SUMMARY CARDS SIDE-BY-SIDE */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* LEFT SELECTOR: SL HIT TRADE */}
            <div className="rounded-xl bg-rose-950/20 border border-rose-500/40 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <label
                  htmlFor="select-sl-trade"
                  className="text-xs font-mono font-bold uppercase text-rose-300"
                >
                  LEFT SIDE: SELECT SL HIT TRADE ({slList.length} SL Trades)
                </label>
                <select
                  id="select-sl-trade"
                  value={activeSlTrade.setup.id}
                  onChange={(e) => setSelectedSlId(e.target.value)}
                  className="bg-slate-900 border border-rose-500/40 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-100"
                >
                  {slList.map((item, i) => (
                    <option key={item.setup.id} value={item.setup.id}>
                      #{i + 1} · {item.setup.entryTime} · {toUsdSymbol(item.setup.symbol)}{' '}
                      {item.setup.side} ({item.setup.setupType}) · -${Math.abs(item.setup.pnlUsd).toFixed(2)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs font-mono">
                <div className="bg-slate-950/85 p-2.5 rounded-lg border border-slate-800">
                  <div className="text-[10px] text-slate-400">Entry → SL Exit</div>
                  <div className="text-rose-300 font-bold mt-0.5">
                    ${activeSlTrade.setup.entry} → ${activeSlTrade.setup.exitPrice}
                  </div>
                </div>
                <div className="bg-slate-950/85 p-2.5 rounded-lg border border-slate-800">
                  <div className="text-[10px] text-slate-400">Max MFE vs 55% Lock</div>
                  <div className="text-amber-300 font-bold mt-0.5">
                    +{activeSlTrade.mfeR}R (Lock ${activeSlTrade.profitLockTrigPrice})
                  </div>
                </div>
                <div className="bg-slate-950/85 p-2.5 rounded-lg border border-slate-800">
                  <div className="text-[10px] text-slate-400">RSI(7) &amp; ADX</div>
                  <div className="text-sky-300 font-bold mt-0.5">
                    RSI {activeSlTrade.entryMetrics.rsi7}→{activeSlTrade.exitMetrics.rsi7} · ADX{' '}
                    {activeSlTrade.entryMetrics.adx}
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-200 leading-relaxed bg-slate-950/80 p-3 rounded-lg border border-rose-500/25">
                {activeSlTrade.summaryHinglish}
              </p>
            </div>

            {/* RIGHT SELECTOR: TG HIT TRADE */}
            <div className="rounded-xl bg-emerald-950/20 border border-emerald-500/40 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <label
                  htmlFor="select-tg-trade"
                  className="text-xs font-mono font-bold uppercase text-emerald-300"
                >
                  RIGHT SIDE: SELECT TG HIT TRADE ({tgList.length} TG Trades)
                </label>
                <select
                  id="select-tg-trade"
                  value={activeTgTrade.setup.id}
                  onChange={(e) => setSelectedTgId(e.target.value)}
                  className="bg-slate-900 border border-emerald-500/40 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-100"
                >
                  {tgList.map((item, i) => (
                    <option key={item.setup.id} value={item.setup.id}>
                      #{i + 1} · {item.setup.entryTime} · {toUsdSymbol(item.setup.symbol)}{' '}
                      {item.setup.side} ({item.setup.setupType}) · +${item.setup.pnlUsd.toFixed(2)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs font-mono">
                <div className="bg-slate-950/85 p-2.5 rounded-lg border border-slate-800">
                  <div className="text-[10px] text-slate-400">Entry → TG Exit</div>
                  <div className="text-emerald-300 font-bold mt-0.5">
                    ${activeTgTrade.setup.entry} → ${activeTgTrade.setup.exitPrice}
                  </div>
                </div>
                <div className="bg-slate-950/85 p-2.5 rounded-lg border border-slate-800">
                  <div className="text-[10px] text-slate-400">MAE Drawdown &amp; MFE</div>
                  <div className="text-emerald-300 font-bold mt-0.5">
                    MAE {activeTgTrade.maeR}R → +{activeTgTrade.mfeR}R TG
                  </div>
                </div>
                <div className="bg-slate-950/85 p-2.5 rounded-lg border border-slate-800">
                  <div className="text-[10px] text-slate-400">RSI(7) &amp; Peak ADX</div>
                  <div className="text-sky-300 font-bold mt-0.5">
                    RSI {activeTgTrade.entryMetrics.rsi7}→{activeTgTrade.exitMetrics.rsi7} · ADX{' '}
                    {activeTgTrade.midwayMetrics.peakAdx}
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-200 leading-relaxed bg-slate-950/80 p-3 rounded-lg border border-emerald-500/25">
                {activeTgTrade.summaryHinglish}
              </p>
            </div>
          </div>

          {/* 28 INDICATORS SIDE-BY-SIDE FOR SELECTED SL TRADE vs SELECTED TG TRADE */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {pairedTradeIndicators.map((pair) => (
              <div
                key={pair.id}
                className="rounded-xl border border-slate-800 bg-slate-950/90 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="text-xs font-bold text-amber-300">
                    #{pair.number}. {pair.name}
                  </span>
                  <span className="text-[10px] font-mono text-cyan-300 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                    {pair.timeframe}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] font-mono">
                  {/* LEFT: SELECTED SL TRADE INDICATOR */}
                  <div className="rounded-lg bg-rose-950/20 border border-rose-500/30 p-2.5 space-y-1">
                    <div className="text-[10px] font-bold text-rose-400 uppercase">
                      LEFT ({toUsdSymbol(activeSlTrade.setup.symbol)} SL HIT):
                    </div>
                    <div className="text-slate-300">
                      <span className="text-sky-400">Entry:</span> {pair.slItem.entryValue}
                    </div>
                    <div className="text-amber-300">
                      <span className="text-amber-400">After Entry:</span> {pair.slItem.midwayValue}
                    </div>
                    <div className="text-rose-300 font-bold">
                      <span className="text-rose-400">SL Exit:</span> {pair.slItem.exitValue}
                    </div>
                  </div>

                  {/* RIGHT: SELECTED TG TRADE INDICATOR */}
                  <div className="rounded-lg bg-emerald-950/20 border border-emerald-500/30 p-2.5 space-y-1">
                    <div className="text-[10px] font-bold text-emerald-400 uppercase">
                      RIGHT ({toUsdSymbol(activeTgTrade.setup.symbol)} TG HIT):
                    </div>
                    <div className="text-slate-300">
                      <span className="text-sky-400">Entry:</span> {pair.tgItem.entryValue}
                    </div>
                    <div className="text-amber-300">
                      <span className="text-amber-400">After Entry:</span> {pair.tgItem.midwayValue}
                    </div>
                    <div className="text-emerald-300 font-bold">
                      <span className="text-emerald-400">TG Exit:</span> {pair.tgItem.exitValue}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
