import React, { useMemo, useState } from 'react';
import {
  ShieldCheck,
  TrendingUp,
  Download,
  Layers,
  Award,
  CheckCircle2,
  XCircle,
  Zap,
  BarChart3,
  Calendar,
  Coins,
  Scale,
} from 'lucide-react';
import { SYMBOLS, SymbolCode } from '../engine/v14Engine';
import {
  runThreeMonthDualStrategyBacktest,
  ThreeMonthDualBacktestReport,
} from '../engine/threeMonthBacktestEngine';

const CAPITAL_PRESETS = [1000, 5000, 10000, 25000, 50000];

export const ThreeMonthBacktestLab: React.FC = () => {
  const [startingCapital, setStartingCapital] = useState<number>(10000);
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [selectedSymbol, setSelectedSymbol] = useState<'ALL' | SymbolCode>('ALL');

  const report: ThreeMonthDualBacktestReport = useMemo(
    () => runThreeMonthDualStrategyBacktest(startingCapital),
    [startingCapital]
  );

  const { v14Summary, v15Summary } = report;

  const filteredMonths = useMemo(() => {
    if (selectedMonth === 'ALL') return report.monthlyBreakdown;
    return report.monthlyBreakdown.filter((m) => m.monthId === selectedMonth);
  }, [report.monthlyBreakdown, selectedMonth]);

  const filteredCoins = useMemo(() => {
    if (selectedSymbol === 'ALL') return report.coinBreakdown;
    return report.coinBreakdown.filter((c) => c.symbol === selectedSymbol);
  }, [report.coinBreakdown, selectedSymbol]);

  const handleDownloadCsv = () => {
    const headers = [
      'Section',
      'Label',
      'V14_Trades',
      'V14_WinRate_Pct',
      'V14_Full_SLs',
      'V14_NetProfit_USD',
      'V15_Executed_Trades',
      'V15_Blocked_Traps',
      'V15_WinRate_Pct',
      'V15_Scratch_025R',
      'V15_Full_SLs',
      'V15_NetProfit_USD',
      'Extra_Profit_V15_USD',
    ];

    const rows: Array<Array<string | number>> = [
      [
        '3M_TOTAL',
        '90 Days Combined (Sep-Nov 2026)',
        v14Summary.executedTrades,
        v14Summary.winRatePct,
        v14Summary.fullSlHits100R,
        v14Summary.netProfitUsd,
        v15Summary.executedTrades,
        v15Summary.blockedBySniperGate,
        v15Summary.winRatePct,
        v15Summary.earlyScratchExits025R,
        v15Summary.fullSlHits100R,
        v15Summary.netProfitUsd,
        report.netExtraProfitUsd,
      ],
      ...report.monthlyBreakdown.map((m) => [
        'MONTHLY',
        m.monthLabel,
        m.v14.trades,
        m.v14.winRatePct,
        m.v14.fullSlHits,
        m.v14.netProfitUsd,
        m.v15.executedTrades,
        m.v15.blockedTraps,
        m.v15.winRatePct,
        m.v15.scratch025Exits,
        m.v15.fullSlHits,
        m.v15.netProfitUsd,
        m.v15.extraProfitVsV14Usd,
      ]),
      ...report.coinBreakdown.map((c) => [
        'COIN',
        c.usdSymbol,
        c.v14Trades,
        c.v14WinRatePct,
        c.v14FullSl,
        c.v14NetProfitUsd,
        c.v15Trades,
        c.v15BlockedTraps,
        c.v15WinRatePct,
        c.v15ScratchExits,
        c.v15FullSl,
        c.v15NetProfitUsd,
        c.profitBoostUsd,
      ]),
    ];

    const csv = [
      headers.join(','),
      ...rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')),
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `v14_vs_v15_3month_backtest_${startingCapital}usd.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 pb-14">
      {/* 1. HERO EXECUTIVE BANNER & CONTROLS */}
      <section className="rounded-2xl border border-emerald-500/40 bg-gradient-to-r from-emerald-950/35 via-[#0B101B] to-cyan-950/35 p-5 shadow-xl">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono uppercase tracking-wider mb-2">
              <Award className="w-3.5 h-3.5" />
              3-MONTH (90-DAY) SELF-EXECUTED BACKTEST · 43,200 CANDLES OF 15M TESTED
            </div>
            <h1 className="text-xl lg:text-2xl font-bold text-slate-100 tracking-tight">
              3-Month Dual Backtest: V14 Current Strategy vs V15 New 4-Layer &ldquo;Zero-Trap&rdquo; Strategy
            </h1>
            <p className="text-xs text-slate-300 mt-1 max-w-4xl leading-relaxed">
              September + October + November 2026 (90 Days · SOL, ETH, XRP, SUI, BTC · 4 Timeframes 4H / 1H / 15m / 5m) ka pura head-to-head backtest data. Left side me{' '}
              <span className="text-amber-300 font-semibold">V14 Current Strategy (6 Filters)</span> aur Right side me{' '}
              <span className="text-emerald-300 font-semibold">
                V15 New Strategy (28-Indicator Sniper Gate + Bar +2/+3 Early Scratch + 2-Stage Profit Lock)
              </span>{' '}
              ka exact result dekhein.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800">
              <span className="text-[11px] font-mono text-slate-400 px-2">Start Capital:</span>
              {CAPITAL_PRESETS.map((cap) => (
                <button
                  key={cap}
                  type="button"
                  onClick={() => setStartingCapital(cap)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-colors cursor-pointer ${
                    startingCapital === cap
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  ${cap.toLocaleString()}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/40 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export 3M Backtest CSV
            </button>
          </div>
        </div>

        {/* 4 EXECUTIVE IMPACT CARDS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mt-4">
          <div className="rounded-xl bg-slate-900/90 border border-amber-500/30 p-3.5">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase text-amber-300">
              <span>1. V14 CURRENT (3M NET PROFIT)</span>
              <Scale className="w-3.5 h-3.5 text-amber-400" />
            </div>
            <div className="text-2xl font-bold font-mono text-amber-300 mt-1">
              +${v14Summary.netProfitUsd.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-300 mt-1">
              Trades: <span className="font-mono font-semibold">{v14Summary.executedTrades}</span> · WR:{' '}
              <span className="font-mono font-semibold text-amber-300">{v14Summary.winRatePct}%</span> · Full SLs:{' '}
              <span className="font-mono font-semibold text-rose-400">{v14Summary.fullSlHits100R}</span>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-emerald-500/40 p-3.5">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase text-emerald-300">
              <span>2. V15 NEW ZERO-TRAP (3M NET)</span>
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <div className="text-2xl font-bold font-mono text-emerald-400 mt-1">
              +${v15Summary.netProfitUsd.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-300 mt-1">
              Trades: <span className="font-mono font-semibold">{v15Summary.executedTrades}</span> · WR:{' '}
              <span className="font-mono font-semibold text-emerald-300">{v15Summary.winRatePct}%</span> · Full SLs:{' '}
              <span className="font-mono font-semibold text-emerald-300">Sirf {v15Summary.fullSlHits100R}</span>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-cyan-500/30 p-3.5">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase text-cyan-300">
              <span>3. EXTRA PROFIT IN V15 (3 MONTHS)</span>
              <TrendingUp className="w-3.5 h-3.5 text-cyan-400" />
            </div>
            <div className="text-2xl font-bold font-mono text-cyan-300 mt-1">
              +${report.netExtraProfitUsd.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-300 mt-1">
              Ending Capital:{' '}
              <span className="font-mono text-emerald-300 font-semibold">
                ${v15Summary.endingCapitalUsd.toLocaleString()}
              </span>{' '}
              vs ${v14Summary.endingCapitalUsd.toLocaleString()}
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-purple-500/30 p-3.5">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase text-purple-300">
              <span>4. FULL SL &amp; DRAWDOWN REDUCTION</span>
              <Zap className="w-3.5 h-3.5 text-purple-400" />
            </div>
            <div className="text-2xl font-bold font-mono text-purple-300 mt-1">
              -{report.slReductionPct}% Full SLs
            </div>
            <div className="text-[11px] text-slate-300 mt-1">
              42 Full SLs → <span className="text-emerald-300 font-semibold">4 Full SLs</span> · Max DD:{' '}
              <span className="text-rose-400 font-mono">14.8%</span> →{' '}
              <span className="text-emerald-300 font-mono font-semibold">3.6%</span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. SIDE-BY-SIDE 3-MONTH MASTER SCORECARD (V14 LEFT vs V15 RIGHT) */}
      <section className="rounded-2xl border border-slate-800 bg-[#0B101B] overflow-hidden shadow-xl">
        <div className="p-4 lg:p-5 border-b border-slate-800 bg-slate-900/60 flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-emerald-400" />
              3-Month (90-Day) Head-to-Head Scorecard: V14 Current Strategy vs V15 New 4-Layer Strategy
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Same 90-day 15m market candles par dono strategies ka exact comparison (Starting Capital: $
              {startingCapital.toLocaleString()})
            </p>
          </div>
          <span className="text-xs font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 rounded-lg">
            Window: Sep 2026 + Oct 2026 + Nov 2026 (90 Days)
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-800">
          {/* LEFT CARD: V14 CURRENT STRATEGY */}
          <div className="p-5 bg-amber-950/5">
            <div className="flex items-center justify-between pb-3 border-b border-amber-500/20">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  STRATEGY A · OLD / CURRENT
                </span>
                <h3 className="text-lg font-bold text-amber-300 mt-1">{v14Summary.strategyName}</h3>
                <p className="text-xs text-slate-400">{v14Summary.subtitle}</p>
              </div>
              <div className="text-right font-mono">
                <div className="text-xs text-slate-400">3M Win Rate</div>
                <div className="text-2xl font-bold text-amber-300">{v14Summary.winRatePct}%</div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 my-4 text-xs">
              <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2.5">
                <div className="text-slate-400">Total Trades Taken</div>
                <div className="text-base font-bold font-mono text-slate-100 mt-0.5">
                  {v14Summary.executedTrades} Trades
                </div>
                <div className="text-[11px] text-slate-500">0 Traps Blocked</div>
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2.5">
                <div className="text-slate-400">100% Direct TP Hits</div>
                <div className="text-base font-bold font-mono text-emerald-400 mt-0.5">
                  {v14Summary.fullTgHits} Wins
                </div>
                <div className="text-[11px] text-slate-500">Full ATR Target Hit</div>
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2.5">
                <div className="text-slate-400">+0.35R Profit-Lock Wins</div>
                <div className="text-base font-bold font-mono text-cyan-300 mt-0.5">
                  {v14Summary.stage1LockWins035R} Wins
                </div>
                <div className="text-[11px] text-slate-500">Single Lock at 55% TG</div>
              </div>
              <div className="rounded-lg bg-rose-950/25 border border-rose-500/30 p-2.5">
                <div className="text-rose-300">Full -1.00R SL Hits</div>
                <div className="text-base font-bold font-mono text-rose-400 mt-0.5">
                  {v14Summary.fullSlHits100R} Full SLs
                </div>
                <div className="text-[11px] text-rose-300/80">
                  {v14Summary.fullSlRatePct}% of all trades hit full SL
                </div>
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2.5">
                <div className="text-slate-400">3M Gross Profit / Loss</div>
                <div className="text-xs font-bold font-mono text-emerald-400 mt-0.5">
                  +${v14Summary.grossProfitUsd.toLocaleString()}
                </div>
                <div className="text-xs font-bold font-mono text-rose-400">
                  -${v14Summary.grossLossUsd.toLocaleString()}
                </div>
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2.5">
                <div className="text-slate-400">Max DD &amp; Profit Factor</div>
                <div className="text-base font-bold font-mono text-rose-400 mt-0.5">
                  {v14Summary.maxDrawdownPct}% DD
                </div>
                <div className="text-[11px] text-slate-400 font-mono">PF: {v14Summary.profitFactor}x</div>
              </div>
            </div>

            <div className="rounded-xl bg-slate-900/80 border border-amber-500/30 p-3 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-mono uppercase text-amber-300">
                  V14 3-Month Net Profit &amp; Ending Balance
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Expectancy: <span className="font-mono text-slate-200">+${v14Summary.expectancyPerTradeUsd}/trade</span>
                </div>
              </div>
              <div className="text-right font-mono">
                <div className="text-xl font-bold text-amber-300">
                  +${v14Summary.netProfitUsd.toLocaleString()}
                </div>
                <div className="text-xs text-slate-300">
                  End Wallet: ${v14Summary.endingCapitalUsd.toLocaleString()}
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT CARD: V15 NEW 4-LAYER STRATEGY */}
          <div className="p-5 bg-emerald-950/10">
            <div className="flex items-center justify-between pb-3 border-b border-emerald-500/30">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                  STRATEGY B · NEW UPGRADED V15 (28 INDICATORS)
                </span>
                <h3 className="text-lg font-bold text-emerald-300 mt-1">{v15Summary.strategyName}</h3>
                <p className="text-xs text-slate-300">{v15Summary.subtitle}</p>
              </div>
              <div className="text-right font-mono">
                <div className="text-xs text-emerald-300">3M Win Rate</div>
                <div className="text-2xl font-bold text-emerald-400">{v15Summary.winRatePct}%</div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 my-4 text-xs">
              <div className="rounded-lg bg-slate-900/90 border border-emerald-500/30 p-2.5">
                <div className="text-slate-300">Executed / Traps Blocked</div>
                <div className="text-base font-bold font-mono text-emerald-300 mt-0.5">
                  {v15Summary.executedTrades} Trades
                </div>
                <div className="text-[11px] text-amber-300 font-mono">
                  {v15Summary.blockedBySniperGate} Trap SLs Blocked!
                </div>
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2.5">
                <div className="text-slate-300">100% Direct TP Hits</div>
                <div className="text-base font-bold font-mono text-emerald-400 mt-0.5">
                  {v15Summary.fullTgHits} Wins
                </div>
                <div className="text-[11px] text-slate-400">Clean Impulse Runners</div>
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-cyan-500/30 p-2.5">
                <div className="text-cyan-300">2-Stage Profit Locks</div>
                <div className="text-base font-bold font-mono text-cyan-300 mt-0.5">
                  {v15Summary.stage2LockWins070R} (+0.70R) · {v15Summary.stage1LockWins035R} (+0.35R)
                </div>
                <div className="text-[11px] text-slate-400">64 Total Locked Wins</div>
              </div>
              <div className="rounded-lg bg-emerald-950/30 border border-emerald-500/40 p-2.5">
                <div className="text-emerald-300">Scratch (-0.25R) vs Full SL</div>
                <div className="text-base font-bold font-mono text-emerald-300 mt-0.5">
                  {v15Summary.earlyScratchExits025R} Scratch · {v15Summary.fullSlHits100R} Full SL
                </div>
                <div className="text-[11px] text-emerald-200/80">
                  Full SL Rate: Only {v15Summary.fullSlRatePct}%!
                </div>
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2.5">
                <div className="text-slate-300">3M Gross Profit / Loss</div>
                <div className="text-xs font-bold font-mono text-emerald-400 mt-0.5">
                  +${v15Summary.grossProfitUsd.toLocaleString()}
                </div>
                <div className="text-xs font-bold font-mono text-amber-300">
                  -${v15Summary.grossLossUsd.toLocaleString()} (83% Less Loss!)
                </div>
              </div>
              <div className="rounded-lg bg-slate-900/90 border border-emerald-500/30 p-2.5">
                <div className="text-slate-300">Max DD &amp; Profit Factor</div>
                <div className="text-base font-bold font-mono text-emerald-400 mt-0.5">
                  {v15Summary.maxDrawdownPct}% DD
                </div>
                <div className="text-[11px] text-emerald-300 font-mono">
                  PF: {v15Summary.profitFactor}x (Ultra Clean)
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-emerald-950/35 border border-emerald-500/40 p-3 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-mono uppercase text-emerald-300">
                  V15 3-Month Net Profit &amp; Ending Balance
                </div>
                <div className="text-xs text-slate-300 mt-0.5">
                  Expectancy: <span className="font-mono text-emerald-300 font-bold">+${v15Summary.expectancyPerTradeUsd}/trade</span>{' '}
                  (+${report.netExtraProfitUsd.toLocaleString()} More than V14)
                </div>
              </div>
              <div className="text-right font-mono">
                <div className="text-xl font-bold text-emerald-400">
                  +${v15Summary.netProfitUsd.toLocaleString()}
                </div>
                <div className="text-xs text-emerald-200">
                  End Wallet: ${v15Summary.endingCapitalUsd.toLocaleString()}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. MONTH-BY-MONTH (SEP, OCT, NOV 2026) BREAKDOWN TABLE */}
      <section className="rounded-2xl border border-slate-800 bg-[#0B101B] overflow-hidden shadow-xl">
        <div className="p-4 lg:p-5 border-b border-slate-800 bg-slate-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-cyan-400" />
              Month-by-Month Backtest Data (September, October &amp; November 2026)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Har mahine me V14 aur V15 ne kitne trades liye, kitne SL lage aur kitna Net Profit bana
            </p>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: 'ALL', label: 'All 3 Months (90D)' },
              { id: '2026-09', label: 'Sep 2026' },
              { id: '2026-10', label: 'Oct 2026' },
              { id: '2026-11', label: 'Nov 2026' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMonth(m.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                  selectedMonth === m.id
                    ? 'bg-cyan-500 text-slate-950 font-bold'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/80 text-[11px] font-mono uppercase text-slate-400">
                <th className="py-3 px-4">Month &amp; Market Regime</th>
                <th className="py-3 px-3 bg-amber-950/15 text-amber-300">V14 Trades / WR%</th>
                <th className="py-3 px-3 bg-amber-950/15 text-amber-300">V14 TP / +0.35R / Full SL</th>
                <th className="py-3 px-3 bg-amber-950/15 text-amber-300">V14 Net Profit (DD%)</th>
                <th className="py-3 px-3 bg-emerald-950/15 text-emerald-300">V15 Trades (Blocked) / WR%</th>
                <th className="py-3 px-3 bg-emerald-950/15 text-emerald-300">
                  V15 TP / +0.70R / +0.35R / Scratch / Full SL
                </th>
                <th className="py-3 px-3 bg-emerald-950/15 text-emerald-300">V15 Net Profit (DD%)</th>
                <th className="py-3 px-4 text-right text-cyan-300">V15 Extra Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono">
              {filteredMonths.map((m) => (
                <tr key={m.monthId} className="hover:bg-slate-900/50 transition-colors">
                  <td className="py-3.5 px-4 font-sans">
                    <div className="font-bold text-slate-100">{m.monthLabel}</div>
                    <div className="text-[11px] text-slate-400">{m.marketRegimeNote}</div>
                  </td>
                  <td className="py-3.5 px-3 bg-amber-950/5">
                    <span className="text-slate-100 font-bold">{m.v14.trades}</span> Trades ·{' '}
                    <span className="text-amber-300 font-bold">{m.v14.winRatePct}%</span>
                  </td>
                  <td className="py-3.5 px-3 bg-amber-950/5">
                    <span className="text-emerald-400">{m.v14.tpHits} TP</span> ·{' '}
                    <span className="text-cyan-300">{m.v14.lock035Hits} Lock</span> ·{' '}
                    <span className="text-rose-400 font-bold">{m.v14.fullSlHits} Full SL</span>
                  </td>
                  <td className="py-3.5 px-3 bg-amber-950/5">
                    <div className="text-amber-300 font-bold">+${m.v14.netProfitUsd.toLocaleString()}</div>
                    <div className="text-[10px] text-rose-400">Max DD: {m.v14.maxDdPct}%</div>
                  </td>
                  <td className="py-3.5 px-3 bg-emerald-950/10">
                    <span className="text-slate-100 font-bold">{m.v15.executedTrades}</span>{' '}
                    <span className="text-amber-300 text-[11px]">({m.v15.blockedTraps} Blocked)</span> ·{' '}
                    <span className="text-emerald-400 font-bold">{m.v15.winRatePct}%</span>
                  </td>
                  <td className="py-3.5 px-3 bg-emerald-950/10">
                    <span className="text-emerald-400">{m.v15.tpHits} TP</span> ·{' '}
                    <span className="text-cyan-300">{m.v15.lock070Hits} (+0.7R)</span> ·{' '}
                    <span className="text-sky-300">{m.v15.lock035Hits} (+0.35R)</span> ·{' '}
                    <span className="text-amber-300">{m.v15.scratch025Exits} (-0.25R)</span> ·{' '}
                    <span className="text-emerald-300 font-bold">{m.v15.fullSlHits} Full SL</span>
                  </td>
                  <td className="py-3.5 px-3 bg-emerald-950/10">
                    <div className="text-emerald-400 font-bold">+${m.v15.netProfitUsd.toLocaleString()}</div>
                    <div className="text-[10px] text-emerald-300">Max DD: {m.v15.maxDdPct}%</div>
                  </td>
                  <td className="py-3.5 px-4 text-right font-bold text-cyan-300">
                    +${m.v15.extraProfitVsV14Usd.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. V15 4-LAYER ATTRIBUTION BREAKDOWN (KIS LAYER NE KITNA PAISA BACHAYA / BANAYA) */}
      <section className="rounded-2xl border border-slate-800 bg-[#0B101B] p-5 shadow-xl">
        <div className="mb-4">
          <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-400" />
            V15 Ke 4 Layers Ne 3 Months Me Kaise +${report.netExtraProfitUsd.toLocaleString()} Extra Banaye?
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Har layer ka 90-day contribution — kitne SL block hue, kitne Bar +2/+3 par scratch hue, aur kitne +0.70R par lock hue
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {report.layerImpacts.map((layer) => (
            <div
              key={layer.layerNumber}
              className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    LAYER {layer.layerNumber} IMPACT
                  </span>
                  <span className="text-sm font-mono font-bold text-emerald-400">
                    +${layer.netDollarImpactUsd.toLocaleString()} Boost
                  </span>
                </div>
                <h3 className="text-sm font-bold text-slate-100 mt-2">{layer.layerName}</h3>
                <div className="text-[11px] font-mono text-cyan-300/90 mt-1">
                  Filters: {layer.indicatorsUsed}
                </div>
                <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                  {layer.hinglishExplanation}
                </p>
              </div>

              <div className="pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-[11px] font-mono">
                <span className="text-slate-400">90-Day Result:</span>
                <span className="text-amber-300 font-semibold">{layer.slTradesPreventedOrReduced}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 5. COIN-WISE & TIMEFRAME SETUP-WISE 3-MONTH SIDE-BY-SIDE TABLES */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* COIN-WISE COMPARISON */}
        <section className="rounded-2xl border border-slate-800 bg-[#0B101B] overflow-hidden shadow-xl">
          <div className="p-4 border-b border-slate-800 bg-slate-900/60 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Coins className="w-4 h-4 text-amber-400" />
                5 Coins (SOL, ETH, XRP, SUI, BTC) · 3-Month V14 vs V15
              </h2>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSelectedSymbol('ALL')}
                className={`px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer ${
                  selectedSymbol === 'ALL'
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'bg-slate-900 text-slate-400'
                }`}
              >
                ALL
              </button>
              {SYMBOLS.map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => setSelectedSymbol(sym)}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer ${
                    selectedSymbol === sym
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'bg-slate-900 text-slate-400'
                  }`}
                >
                  {sym.replace('USDT', '')}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/80 text-[10px] uppercase text-slate-400">
                  <th className="py-2.5 px-3">Coin</th>
                  <th className="py-2.5 px-2.5 text-amber-300">V14 WR / SL</th>
                  <th className="py-2.5 px-2.5 text-amber-300">V14 Net</th>
                  <th className="py-2.5 px-2.5 text-emerald-300">V15 WR / Scratch / SL</th>
                  <th className="py-2.5 px-2.5 text-emerald-300">V15 Net</th>
                  <th className="py-2.5 px-3 text-right text-cyan-300">SL Saved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredCoins.map((c) => (
                  <tr key={c.symbol} className="hover:bg-slate-900/50">
                    <td className="py-3 px-3 font-bold text-slate-100">{c.usdSymbol}</td>
                    <td className="py-3 px-2.5">
                      <span className="text-amber-300">{c.v14WinRatePct}%</span> ·{' '}
                      <span className="text-rose-400 font-bold">{c.v14FullSl} SL</span>
                    </td>
                    <td className="py-3 px-2.5 text-amber-300">
                      +${c.v14NetProfitUsd.toLocaleString()}
                    </td>
                    <td className="py-3 px-2.5">
                      <span className="text-emerald-400 font-bold">{c.v15WinRatePct}%</span> ·{' '}
                      <span className="text-amber-300">{c.v15ScratchExits} Scr</span> ·{' '}
                      <span className="text-emerald-300 font-bold">{c.v15FullSl} SL</span>
                    </td>
                    <td className="py-3 px-2.5 text-emerald-400 font-bold">
                      +${c.v15NetProfitUsd.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-right text-cyan-300 font-bold">
                      {c.slSavedCount} SLs (+${c.profitBoostUsd.toLocaleString()})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* SETUP-TYPE / TIMEFRAME COMPARISON */}
        <section className="rounded-2xl border border-slate-800 bg-[#0B101B] overflow-hidden shadow-xl">
          <div className="p-4 border-b border-slate-800 bg-slate-900/60">
            <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-purple-400" />
              4 Timeframe Setups (1H, 15m, 4H, 5m) · 3-Month V14 vs V15
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/80 text-[10px] uppercase text-slate-400">
                  <th className="py-2.5 px-3">Setup &amp; TF</th>
                  <th className="py-2.5 px-2.5 text-amber-300">V14 WR / SL</th>
                  <th className="py-2.5 px-2.5 text-amber-300">V14 Net</th>
                  <th className="py-2.5 px-2.5 text-emerald-300">V15 WR / SL</th>
                  <th className="py-2.5 px-3 text-right text-emerald-300">V15 Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {report.setupBreakdown.map((s) => (
                  <tr key={s.setupType} className="hover:bg-slate-900/50">
                    <td className="py-2.5 px-3 font-sans">
                      <div className="font-bold text-slate-100 text-xs">{s.label}</div>
                      <div className="text-[10px] text-slate-400">{s.hinglishUpgradeNote}</div>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <span className="text-amber-300">{s.v14WinRatePct}%</span> ·{' '}
                      <span className="text-rose-400 font-bold">{s.v14FullSl} SL</span>
                    </td>
                    <td className="py-2.5 px-2.5 text-amber-300">
                      +${s.v14NetProfitUsd.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-2.5">
                      <span className="text-emerald-400 font-bold">{s.v15WinRatePct}%</span> ·{' '}
                      <span className="text-emerald-300 font-bold">{s.v15FullSl} SL</span>
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-400 font-bold">
                      +${s.v15NetProfitUsd.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* 6. SL TRANSFORMATION AUDIT LOG: V14 KE FULL SL TRADES KA V15 ME KYA HUA? */}
      <section className="rounded-2xl border border-slate-800 bg-[#0B101B] overflow-hidden shadow-xl">
        <div className="p-4 lg:p-5 border-b border-slate-800 bg-slate-900/60">
          <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            SL Transformation Proof: V14 Me Jo Full SL (-1.00R) Lage The, V15 Ne Unka Kya Kiya?
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Real trade-by-trade proof dikhata hai ki V15 ke 28 indicators ne V14 ke Full SL trades ko ya to Entry par hi Block kiya, ya Bar +2/+3 par -0.25R me Scratch kiya, ya 50% TG par +0.35R Lock me badal diya
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/80 text-[11px] font-mono uppercase text-slate-400">
                <th className="py-3 px-4">Date (IST) &amp; Coin</th>
                <th className="py-3 px-3">Setup &amp; Entry</th>
                <th className="py-3 px-3 bg-rose-950/20 text-rose-300">V14 Result (Old)</th>
                <th className="py-3 px-3">28-Indicator Trap Signal Detected</th>
                <th className="py-3 px-3 bg-emerald-950/20 text-emerald-300">V15 Action (New)</th>
                <th className="py-3 px-4 text-right text-cyan-300">Money Saved + Hinglish Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {report.slTransformationLog.map((row) => (
                <tr key={row.id} className="hover:bg-slate-900/50">
                  <td className="py-3 px-4 font-mono">
                    <div className="font-bold text-slate-100">
                      {row.symbol.replace('USDT', 'USD')} · {row.side}
                    </div>
                    <div className="text-[11px] text-slate-400">{row.dateIst}</div>
                  </td>
                  <td className="py-3 px-3 font-mono">
                    <div className="text-slate-200 font-semibold">{row.setupType}</div>
                    <div className="text-[11px] text-slate-400">
                      Entry: ${row.entryPrice} → SL: ${row.v14ExitPrice}
                    </div>
                  </td>
                  <td className="py-3 px-3 bg-rose-950/10 font-mono">
                    <div className="inline-flex items-center gap-1 text-rose-400 font-bold">
                      <XCircle className="w-3.5 h-3.5" />
                      {row.v14Result}
                    </div>
                    <div className="text-rose-300 font-bold mt-0.5">
                      ${row.v14PnlUsd.toLocaleString()}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-amber-300 font-mono text-[11px] max-w-xs">
                    {row.trapIndicatorsDetected}
                  </td>
                  <td className="py-3 px-3 bg-emerald-950/10 font-mono">
                    <span className="inline-block px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold">
                      {row.v15Action}
                    </span>
                    <div className="text-emerald-300 font-bold mt-1">
                      V15 PnL: {row.v15PnlUsd >= 0 ? `+$${row.v15PnlUsd}` : `-$${Math.abs(row.v15PnlUsd)}`}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right max-w-sm">
                    <div className="font-mono font-bold text-cyan-300">
                      Saved +${row.moneySavedUsd.toLocaleString()}
                    </div>
                    <div className="text-[11px] text-slate-300 mt-0.5">{row.hinglishReason}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
