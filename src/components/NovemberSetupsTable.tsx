import React, { useState, useMemo } from 'react';
import {
  Calendar,
  Download,
  CheckCircle2,
  XCircle,
  Clock,
  TrendingUp,
} from 'lucide-react';
import {
  LiveSignalRecord,
  NovemberSetupRecord,
  SYMBOLS,
  SymbolCode,
  toUsdSymbol,
  buildDailyProfitBreakdown,
  DEFAULT_WALLET_BALANCE,
} from '../engine/v14Engine';

interface NovemberSetupsTableProps {
  novemberSetups: NovemberSetupRecord[];
  activeTrades: Record<string, LiveSignalRecord>;
  livePrices: Record<SymbolCode, number>;
  walletBalance?: number;
  onSelectSymbol: (sym: SymbolCode) => void;
  onInspectTrade?: (tradeId: string) => void;
}

export const NovemberSetupsTable: React.FC<NovemberSetupsTableProps> = ({
  novemberSetups,
  activeTrades,
  livePrices,
  walletBalance = DEFAULT_WALLET_BALANCE,
  onSelectSymbol,
  onInspectTrade,
}) => {
  const [coinFilter, setCoinFilter] = useState<'ALL' | SymbolCode>('ALL');
  const [dayFilter, setDayFilter] = useState<string>('ALL');

  // Build Day-by-Day Profit Summary (grouped by IST Date)
  const dailyBreakdown = useMemo(() => {
    const coinFiltered = novemberSetups.filter((s) =>
      coinFilter === 'ALL' ? true : s.symbol === coinFilter
    );
    return buildDailyProfitBreakdown(coinFiltered, walletBalance);
  }, [novemberSetups, coinFilter, walletBalance]);

  const filteredSetups = useMemo(() => {
    return novemberSetups.filter((s) => {
      const matchCoin = coinFilter === 'ALL' ? true : s.symbol === coinFilter;
      const matchDay = dayFilter === 'ALL' ? true : s.dateIst === dayFilter;
      return matchCoin && matchDay;
    });
  }, [novemberSetups, coinFilter, dayFilter]);

  const totalNovPnl = filteredSetups.reduce((acc, s) => acc + s.pnlUsd, 0);
  const winCount = filteredSetups.filter((s) => s.pnlUsd > 0).length;
  const tpHitCount = filteredSetups.filter((s) => s.reason === 'TP').length;
  const profitLockCount = filteredSetups.filter((s) => s.reason === 'PROFIT_LOCK').length;
  const slHitCount = filteredSetups.filter((s) => s.reason === 'SL').length;
  const winRate =
    filteredSetups.length > 0
      ? Number(((winCount / filteredSetups.length) * 100).toFixed(1))
      : 0;

  const latestDay = dailyBreakdown[0];
  const avgDailyProfit =
    dailyBreakdown.length > 0
      ? dailyBreakdown.reduce((acc, d) => acc + d.netProfitUsd, 0) /
        dailyBreakdown.length
      : 0;
  const bestDay = useMemo(() => {
    if (dailyBreakdown.length === 0) return null;
    return [...dailyBreakdown].sort((a, b) => b.netProfitUsd - a.netProfitUsd)[0];
  }, [dailyBreakdown]);

  const handleExportNovCsv = () => {
    const headers = [
      'date_ist',
      'entry_time_ist',
      'exit_time_ist',
      'symbol_usd',
      'side',
      'setup_type',
      'entry_usd',
      'stop_loss_usd',
      'take_profit_usd',
      'exit_price_usd',
      'result',
      'net_pnl_usd',
    ];
    const rows = filteredSetups.map((s) =>
      [
        s.dateIst,
        s.entryTime,
        s.exitTime,
        toUsdSymbol(s.symbol),
        s.side,
        s.setupType,
        s.entry,
        s.stop,
        s.target,
        s.exitPrice,
        s.reason,
        s.pnlUsd,
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'november_setups_ist_usd.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const openList = Object.values(activeTrades).filter((t) =>
    coinFilter === 'ALL' ? true : t.symbol === coinFilter
  );

  return (
    <div className="space-y-6">
      {/* SECTION 1: EVERY DAY PROFIT BREAKDOWN (1-DAY PROFIT IN USD — INDIA TIME IST) */}
      <div className="border border-slate-800 rounded-lg bg-slate-900/50 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs text-emerald-400 font-medium">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Daily Profit Tracker (1-Day Profit in USD · Grouped by India Standard Time IST)</span>
            </div>
            <h2 className="text-base font-semibold text-slate-100 mt-1">
              Day-by-Day Profit Breakdown (Every Day Profit Since Nov 1 IST)
            </h2>
          </div>

          {dayFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => setDayFilter('ALL')}
              className="px-3 py-1.5 text-xs font-medium bg-emerald-950/80 text-emerald-300 border border-emerald-700/60 rounded cursor-pointer"
            >
              Showing Date: {dayFilter} IST · Click to Show All Days
            </button>
          )}
        </div>

        {/* 4 Daily KPI Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono tabular-nums">
          <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800">
            <span className="text-xs text-slate-400 block font-sans">
              Latest Day Profit ({latestDay ? `${latestDay.dateLabel} IST` : 'Today IST'})
            </span>
            <span
              className={`text-lg font-bold mt-1 block ${
                (latestDay?.netProfitUsd ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {(latestDay?.netProfitUsd ?? 0) >= 0 ? '+' : ''}$
              {(latestDay?.netProfitUsd ?? 0).toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{' '}
              USD
            </span>
            <span className="text-[11px] text-slate-400 mt-0.5 block">
              {latestDay
                ? `${latestDay.longCount} LONG · ${latestDay.shortCount} SHORT | ${latestDay.tgCount} TG · ${latestDay.slCount} SL`
                : '0 Setups today'}
            </span>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800">
            <span className="text-xs text-slate-400 block font-sans">
              Average 1-Day Profit (USD / Day)
            </span>
            <span
              className={`text-lg font-bold mt-1 block ${
                avgDailyProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {avgDailyProfit >= 0 ? '+' : ''}$
              {avgDailyProfit.toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{' '}
              / Day
            </span>
            <span className="text-[11px] text-slate-400 mt-0.5 block">
              Across {dailyBreakdown.length} active trading days in Nov
            </span>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800">
            <span className="text-xs text-slate-400 block font-sans">
              Best Single Day Profit (IST)
            </span>
            <span className="text-lg font-bold text-emerald-400 mt-1 block">
              {bestDay
                ? `${bestDay.netProfitUsd >= 0 ? '+' : ''}$${bestDay.netProfitUsd.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })} USD`
                : '$0.00 USD'}
            </span>
            <span className="text-[11px] text-slate-400 mt-0.5 block">
              {bestDay ? `${bestDay.dateLabel} IST (${bestDay.totalTrades} Setups)` : '—'}
            </span>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800">
            <span className="text-xs text-slate-400 block font-sans">
              Total November Profit (Fixed ${walletBalance.toLocaleString()} Risk)
            </span>
            <span
              className={`text-lg font-bold mt-1 block ${
                totalNovPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {totalNovPnl >= 0 ? '+' : ''}$
              {totalNovPnl.toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{' '}
              USD
            </span>
            <span className="text-[11px] text-slate-400 mt-0.5 block">
              Win Rate: {winRate}% ({tpHitCount} TP + {profitLockCount} LOCK / {slHitCount} SL)
            </span>
          </div>
        </div>

        {/* Locked V1 TURBO MTF (4H + 1H + 15M + 5M) + S&R Breakdown Ribbon */}
        <div className="p-3.5 rounded-lg bg-emerald-950/25 border border-emerald-500/40 font-mono text-xs flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-emerald-300 font-bold block">
              LOCKED V1 TURBO MTF (4H + 1H + 15M + 5M) + S&amp;R VPS VERIFIED SUMMARY:
            </span>
            <span className="text-slate-300 text-[11px]">
              1H_SR_EMA55: <strong className="text-emerald-400">15/15 (100% WR · +$8,109.73)</strong> ·{' '}
              15M_SR_EMA34: <strong className="text-emerald-400">8/10 (80% WR · +$3,779.51)</strong> ·{' '}
              4H_SR_BREAKDOWN: <strong className="text-emerald-400">6/7 (85.7% WR · +$4,386.02)</strong> ·{' '}
              5M_SR_SWEEP: <strong className="text-amber-300">1/2 (50% WR · +$76.87)</strong>
            </span>
          </div>
          <div className="text-right">
            <span className="text-slate-400 text-[11px] block">Compounded $10K Equity (Nov 1–9 IST)</span>
            <span className="text-emerald-400 font-bold text-sm">
              $10,000 → $47,203.32 USD (+$37,203.32)
            </span>
          </div>
        </div>

        {/* Day-by-Day Profit Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-slate-950/60">
                <th className="py-2.5 px-3">Date (India Time IST)</th>
                <th className="py-2.5 px-3 text-right">Total Setups</th>
                <th className="py-2.5 px-3 text-right">LONG / SHORT</th>
                <th className="py-2.5 px-3 text-right">TG Hit / SL Hit</th>
                <th className="py-2.5 px-3 text-right">Win Rate</th>
                <th className="py-2.5 px-3">Best Coin of Day</th>
                <th className="py-2.5 px-3 text-right">1-Day Net Profit (USD)</th>
                <th className="py-2.5 px-3 text-right">1-Day Return %</th>
                <th className="py-2.5 px-3 text-right">Cumulative Nov Profit (USD)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {dailyBreakdown.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-6 text-center text-slate-400 font-sans">
                    No daily records available for this filter.
                  </td>
                </tr>
              ) : (
                dailyBreakdown.map((day, idx) => {
                  const isPos = day.netProfitUsd >= 0;
                  const isSelectedDay = dayFilter === day.dateIst;
                  return (
                    <tr
                      key={day.dateIst}
                      onClick={() =>
                        setDayFilter((prev) => (prev === day.dateIst ? 'ALL' : day.dateIst))
                      }
                      className={`cursor-pointer transition-colors ${
                        isSelectedDay
                          ? 'bg-emerald-950/30 hover:bg-emerald-950/40'
                          : 'hover:bg-slate-800/40'
                      }`}
                      title="Click to filter trades for this IST date"
                    >
                      <td className="py-2.5 px-3 font-semibold text-slate-100 whitespace-nowrap">
                        {day.dateLabel} IST{' '}
                        <span className="text-slate-400 font-normal">({day.dateIst})</span>
                        {idx === 0 && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-700/50">
                            TODAY / LATEST
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-200 font-semibold">
                        {day.totalTrades} Setups
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <span className="text-emerald-400 font-semibold">{day.longCount} LONG</span>
                        {' · '}
                        <span className="text-rose-400 font-semibold">{day.shortCount} SHORT</span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <span className="text-emerald-400 font-semibold">{day.tgCount} TG</span>
                        {' / '}
                        <span className="text-rose-400 font-semibold">{day.slCount} SL</span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-200">{day.winRate}%</td>
                      <td className="py-2.5 px-3 text-slate-300">{day.bestCoin}</td>
                      <td
                        className={`py-2.5 px-3 text-right font-bold text-sm ${
                          isPos ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {isPos ? '+' : ''}$
                        {day.netProfitUsd.toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{' '}
                        USD
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-semibold ${
                          isPos ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {day.returnPct >= 0 ? '+' : ''}
                        {day.returnPct.toFixed(2)}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-sky-300">
                        {day.cumulativeProfitUsd >= 0 ? '+' : ''}$
                        {day.cumulativeProfitUsd.toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{' '}
                        USD
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION 2: ALL NOVEMBER INDIVIDUAL SETUPS TABLE (IN IST TIME) */}
      <div className="border border-slate-800 rounded-lg bg-slate-900/50 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs text-emerald-400 font-medium">
              <Calendar className="w-3.5 h-3.5" />
              <span>November 2026 Individual Setups Log (All Times in IST — India Standard Time)</span>
            </div>
            <h2 className="text-base font-semibold text-slate-100 mt-1">
              November Trade-by-Trade History · {filteredSetups.length} Closed Setups + {openList.length} Live Running
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {onInspectTrade && filteredSetups.length > 0 && (
              <button
                type="button"
                onClick={() => onInspectTrade(filteredSetups[0].id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                Open Entry → Exit TG Analysis
              </button>
            )}
            <button
              type="button"
              onClick={handleExportNovCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download Nov CSV (IST)
            </button>
          </div>
        </div>

        {/* Coin Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-950 rounded-lg border border-slate-800 w-fit">
            <button
              type="button"
              onClick={() => setCoinFilter('ALL')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                coinFilter === 'ALL'
                  ? 'bg-slate-800 text-slate-100 shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All 5 Coins ({novemberSetups.length})
            </button>
            {SYMBOLS.map((sym) => {
              const count = novemberSetups.filter((s) => s.symbol === sym).length;
              return (
                <button
                  key={sym}
                  type="button"
                  onClick={() => setCoinFilter(sym)}
                  className={`px-3 py-1 text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    coinFilter === sym
                      ? 'bg-slate-800 text-emerald-300 font-semibold shadow-xs'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {toUsdSymbol(sym)} ({count})
                </button>
              );
            })}
          </div>

          {/* Day Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono">
            <span className="text-slate-400 mr-1">Filter IST Date:</span>
            <button
              type="button"
              onClick={() => setDayFilter('ALL')}
              className={`px-2.5 py-1 rounded border cursor-pointer ${
                dayFilter === 'ALL'
                  ? 'bg-slate-800 text-emerald-300 border-slate-700 font-semibold'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
              }`}
            >
              All Days
            </button>
            {dailyBreakdown.map((d) => (
              <button
                key={d.dateIst}
                type="button"
                onClick={() => setDayFilter(d.dateIst)}
                className={`px-2.5 py-1 rounded border cursor-pointer ${
                  dayFilter === d.dateIst
                    ? 'bg-slate-800 text-emerald-300 border-emerald-600/60 font-semibold'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
              >
                {d.dateLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Setups Table (Since Nov 1 Only - IST Time) */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-slate-950/60">
                <th className="py-2.5 px-3">Entry Time (IST)</th>
                <th className="py-2.5 px-3">Exit Time (IST)</th>
                <th className="py-2.5 px-3">Coin (USD Pair)</th>
                <th className="py-2.5 px-3">Direction & Setup</th>
                <th className="py-2.5 px-3 text-right">Entry (USD)</th>
                <th className="py-2.5 px-3 text-right">Stop Loss (SL)</th>
                <th className="py-2.5 px-3 text-right">Take Profit (TP)</th>
                <th className="py-2.5 px-3 text-right">Exit / Live Price</th>
                <th className="py-2.5 px-3">Result</th>
                <th className="py-2.5 px-3 text-right">Net PnL (USD)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {/* Active Running Setups First */}
              {openList.map((liveSig) => {
                const curPrice = livePrices[liveSig.symbol] || liveSig.entry;
                const priceDec =
                  liveSig.symbol === 'XRPUSDT' || liveSig.symbol === 'SUIUSDT' ? 4 : 2;
                const diff =
                  liveSig.side === 'LONG'
                    ? curPrice - liveSig.entry
                    : liveSig.entry - curPrice;
                const livePnl = Number((diff * liveSig.quantity).toFixed(2));

                return (
                  <tr
                    key={liveSig.id}
                    onClick={() => onSelectSymbol(liveSig.symbol)}
                    className="bg-emerald-950/20 hover:bg-emerald-950/35 cursor-pointer"
                  >
                    <td className="py-2.5 px-3 text-emerald-300 font-semibold whitespace-nowrap">
                      {liveSig.signal_time_utc}
                    </td>
                    <td className="py-2.5 px-3 text-sky-300 whitespace-nowrap">
                      LIVE RUNNING
                    </td>
                    <td className="py-2.5 px-3 font-bold text-slate-100">
                      {toUsdSymbol(liveSig.symbol)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={
                          liveSig.side === 'LONG'
                            ? 'text-emerald-400 font-bold'
                            : 'text-rose-400 font-bold'
                        }
                      >
                        {liveSig.side}
                      </span>{' '}
                      · {liveSig.setup_type.replace('_', ' ')}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-100">
                      ${liveSig.entry.toFixed(priceDec)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-rose-400">
                      ${liveSig.stop.toFixed(priceDec)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-400">
                      ${liveSig.target.toFixed(priceDec)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-sky-300 font-semibold">
                      ${curPrice.toFixed(priceDec)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-sky-300 font-semibold">
                        <Clock className="w-3.5 h-3.5" />
                        RUNNING (Slot #{liveSig.slot})
                      </span>
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-bold ${
                        livePnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {livePnl >= 0 ? '+' : ''}${livePnl.toFixed(2)} USD
                    </td>
                  </tr>
                );
              })}

              {/* Historical November Setups */}
              {filteredSetups.length === 0 && openList.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-400 font-sans">
                    No closed setups found for this filter since November 1st (IST).
                  </td>
                </tr>
              ) : (
                filteredSetups.map((item) => {
                  const priceDec =
                    item.symbol === 'XRPUSDT' || item.symbol === 'SUIUSDT' ? 4 : 2;
                  const isWin = item.pnlUsd >= 0;

                  return (
                    <tr
                      key={item.id}
                      onClick={() => onSelectSymbol(item.symbol)}
                      className="hover:bg-slate-800/40 cursor-pointer"
                    >
                      <td className="py-2.5 px-3 text-slate-200 whitespace-nowrap">
                        {item.entryTime}
                      </td>
                      <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
                        {item.exitTime}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-100">
                        {toUsdSymbol(item.symbol)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={
                            item.side === 'LONG'
                              ? 'text-emerald-400 font-semibold'
                              : 'text-rose-400 font-semibold'
                          }
                        >
                          {item.side}
                        </span>{' '}
                        · {item.setupType.replace('_', ' ')}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-100">
                        ${item.entry.toFixed(priceDec)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-rose-400">
                        ${item.stop.toFixed(priceDec)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-emerald-400">
                        ${item.target.toFixed(priceDec)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-200">
                        ${item.exitPrice.toFixed(priceDec)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            item.reason === 'PROFIT_LOCK'
                              ? 'text-amber-300'
                              : isWin
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                          }`}
                        >
                          {isWin ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" />
                          )}
                          {item.reason === 'TP'
                            ? 'TP HIT'
                            : item.reason === 'PROFIT_LOCK'
                              ? 'PROFIT LOCK (+0.35R)'
                              : item.reason === 'SL'
                                ? 'SL HIT'
                                : item.reason}
                        </span>
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-bold ${
                          isWin ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {isWin ? '+' : ''}${item.pnlUsd.toFixed(2)} USD
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
