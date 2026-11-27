import React, { useState } from 'react';
import { RefreshCw, Sliders } from 'lucide-react';
import {
  CalibrationResult,
  LongMode,
  ShortFilter,
  SYMBOLS,
  SymbolCode,
  SymbolConfig,
} from '../engine/v14Engine';

interface CalibrationViewProps {
  calibrations: Record<SymbolCode, CalibrationResult>;
  configs: Record<SymbolCode, SymbolConfig>;
  onUpdateConfig: (symbol: SymbolCode, newConfig: SymbolConfig) => void;
  onRecalibrateAll: () => void;
  isCalibrating: boolean;
}

export const CalibrationView: React.FC<CalibrationViewProps> = ({
  calibrations,
  configs,
  onUpdateConfig,
  onRecalibrateAll,
  isCalibrating,
}) => {
  const [selectedSymbol, setSelectedSymbol] = useState<SymbolCode>('SOLUSDT');
  const currentCal = calibrations[selectedSymbol];
  const currentCfg = configs[selectedSymbol];

  const trades = currentCal?.trades || [];

  // Build SVG Equity Curve for selected symbol
  const width = 760;
  const height = 210;
  const padX = 24;
  const padY = 20;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const eqPoints = [0, ...trades.map((t) => t.cumulativePnlUsd)];
  const minEq = Math.min(0, ...eqPoints);
  const maxEq = Math.max(100, ...eqPoints);
  const eqRange = maxEq - minEq || 1;

  const polylinePoints = eqPoints
    .map((val, idx) => {
      const x = padX + (idx / Math.max(1, eqPoints.length - 1)) * plotW;
      const y = padY + plotH - ((val - minEq) / eqRange) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="space-y-6">
      {/* Header & Global Recalibrate Action */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-slate-800 rounded-lg bg-slate-900/50 p-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Step 1 · Multi-Parameter Grid Search Auto-Calibration (216 Combinations / Coin)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Evaluates Long Modes, Short Filters, ADX Thresholds, ADX Rising Filter, and R:R Profiles on closed candles (`df.iloc[:-1]`). Score = Total PnL − 1.2 × MaxDD + 1500 × ProfitFactor.
          </p>
        </div>
        <button
          type="button"
          onClick={onRecalibrateAll}
          disabled={isCalibrating}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isCalibrating ? 'animate-spin' : ''}`} />
          {isCalibrating ? 'Calibrating 5 Coins...' : 'Recalibrate All 5 Coins'}
        </button>
      </div>

      {/* 5-Coin Calibrated Summary Grid */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
        {SYMBOLS.map((sym) => {
          const cal = calibrations[sym];
          const cfg = configs[sym];
          const isSelected = sym === selectedSymbol;
          return (
            <button
              key={sym}
              type="button"
              onClick={() => setSelectedSymbol(sym)}
              className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-slate-800/90 border-emerald-500/60'
                  : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-100">{sym}</span>
                <span className="text-xs font-mono text-emerald-400 tabular-nums">
                  PF {cal?.profitFactor.toFixed(2)}
                </span>
              </div>
              <div className="mt-2 space-y-1 text-xs font-mono tabular-nums">
                <div className="flex justify-between text-slate-300">
                  <span className="text-slate-400">Net PnL:</span>
                  <span className={cal?.totalPnl >= 0 ? 'text-emerald-300' : 'text-rose-400'}>
                    ${cal?.totalPnl.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                  </span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span className="text-slate-400">Win Rate:</span>
                  <span>
                    {cal?.winRate}% ({cal?.totalTrades}t)
                  </span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span className="text-slate-400">Long Mode:</span>
                  <span className="whitespace-nowrap">{cfg.long_mode}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span className="text-slate-400">Short Filter:</span>
                  <span className="whitespace-nowrap">{cfg.short_filter}</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Symbol Parameter Override & Equity Curve */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Parameter Tuning Form */}
        <div className="lg:col-span-5 border border-slate-800 rounded-lg bg-slate-900/50 p-4 space-y-4">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-sky-400" />
              <h3 className="text-sm font-semibold text-slate-100">
                {selectedSymbol} Calibrated Parameters
              </h3>
            </div>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              Score: {currentCal?.score.toFixed(0)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label
                htmlFor="cfg-long-mode"
                className="block text-slate-400 mb-1 font-medium"
              >
                Long Mode
              </label>
              <select
                id="cfg-long-mode"
                value={currentCfg.long_mode}
                onChange={(e) => {
                  const long_mode = e.target.value as LongMode;
                  onUpdateConfig(selectedSymbol, {
                    ...currentCfg,
                    long_mode,
                    adx_long: long_mode !== 'STANDARD' ? 24.0 : 20.0,
                  });
                }}
                className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-1.5 text-slate-100 font-mono"
              >
                <option value="MACRO_600">MACRO_600</option>
                <option value="EMA55_ONLY">EMA55_ONLY</option>
                <option value="STANDARD">STANDARD</option>
                <option value="OFF">OFF</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="cfg-short-filter"
                className="block text-slate-400 mb-1 font-medium"
              >
                Short Filter
              </label>
              <select
                id="cfg-short-filter"
                value={currentCfg.short_filter}
                onChange={(e) =>
                  onUpdateConfig(selectedSymbol, {
                    ...currentCfg,
                    short_filter: e.target.value as ShortFilter,
                  })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-1.5 text-slate-100 font-mono"
              >
                <option value="EMA200_SLOPE">EMA200_SLOPE</option>
                <option value="MACRO_600">MACRO_600</option>
                <option value="STRONG_34">STRONG_34</option>
                <option value="V10_BASE">V10_BASE</option>
                <option value="EMA55_ONLY">EMA55_ONLY</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="cfg-adx-short"
                className="block text-slate-400 mb-1 font-medium"
              >
                ADX Short Min
              </label>
              <select
                id="cfg-adx-short"
                value={currentCfg.adx_short}
                onChange={(e) =>
                  onUpdateConfig(selectedSymbol, {
                    ...currentCfg,
                    adx_short: Number(e.target.value),
                  })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-1.5 text-slate-100 font-mono"
              >
                <option value={19.5}>19.5</option>
                <option value={22.0}>22.0</option>
                <option value={24.0}>24.0</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="cfg-sl-mult"
                className="block text-slate-400 mb-1 font-medium"
              >
                R:R Profile (SL / TP)
              </label>
              <select
                id="cfg-sl-mult"
                value={String(currentCfg.sl_mult)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (val === 1.55) {
                    onUpdateConfig(selectedSymbol, {
                      ...currentCfg,
                      sl_mult: 1.55,
                      tp_long: 2.40,
                      tp_short: 2.75,
                      be_trig: null,
                    });
                  } else if (val === 1.75) {
                    onUpdateConfig(selectedSymbol, {
                      ...currentCfg,
                      sl_mult: 1.75,
                      tp_long: 2.35,
                      tp_short: 2.55,
                      be_trig: 1.75,
                    });
                  } else {
                    onUpdateConfig(selectedSymbol, {
                      ...currentCfg,
                      sl_mult: 1.65,
                      tp_long: 2.35,
                      tp_short: 2.65,
                      be_trig: null,
                    });
                  }
                }}
                className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-1.5 text-slate-100 font-mono"
              >
                <option value="1.65">SL 1.65x / TP 2.35L·2.65S (No BE)</option>
                <option value="1.55">SL 1.55x / TP 2.40L·2.75S (No BE)</option>
                <option value="1.75">SL 1.75x / TP 2.35L·2.55S (BE 1.75x)</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-xs">
            <label htmlFor="cfg-adx-rising" className="text-slate-300 font-medium">
              Require ADX Rising (or ADX &gt;= 26.0)
            </label>
            <input
              id="cfg-adx-rising"
              type="checkbox"
              checked={currentCfg.adx_rising_filter}
              onChange={(e) =>
                onUpdateConfig(selectedSymbol, {
                  ...currentCfg,
                  adx_rising_filter: e.target.checked,
                })
              }
              className="h-4 w-4 rounded border-slate-700 bg-slate-950 text-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800 text-xs font-mono tabular-nums">
            <div className="bg-slate-950 p-2.5 rounded border border-slate-800/80">
              <span className="text-slate-400 block">Max Drawdown</span>
              <span className="text-rose-400 text-sm font-semibold">
                ${currentCal?.maxDrawdown.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="bg-slate-950 p-2.5 rounded border border-slate-800/80">
              <span className="text-slate-400 block">Profit Factor</span>
              <span className="text-emerald-400 text-sm font-semibold">
                {currentCal?.profitFactor.toFixed(2)}x
              </span>
            </div>
          </div>
        </div>

        {/* Equity Curve & Trade Breakdown */}
        <div className="lg:col-span-7 border border-slate-800 rounded-lg bg-slate-900/50 p-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <h3 className="text-sm font-semibold text-slate-100">
              {selectedSymbol} Calibration Backtest Equity Curve (Closed-Candle Simulation)
            </h3>
            <span className="text-xs font-mono text-emerald-400 tabular-nums">
              {trades.length} Simulated Trades · Net ${currentCal?.totalPnl.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
          </div>

          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-48 mt-2">
            <line
              x1={padX}
              y1={padY + plotH - ((0 - minEq) / eqRange) * plotH}
              x2={width - padX}
              y2={padY + plotH - ((0 - minEq) / eqRange) * plotH}
              stroke="#334155"
              strokeDasharray="4 4"
            />
            <polyline
              fill="none"
              stroke="#10b981"
              strokeWidth="2"
              points={polylinePoints}
            />
          </svg>

          {/* Recent Calibration Trades Table */}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-1.5 pr-3">Entry Time (UTC)</th>
                  <th className="py-1.5 px-2">Side</th>
                  <th className="py-1.5 px-2">Setup</th>
                  <th className="py-1.5 px-2 text-right">Entry</th>
                  <th className="py-1.5 px-2 text-right">Exit</th>
                  <th className="py-1.5 px-2">Reason</th>
                  <th className="py-1.5 pl-2 text-right">Net PnL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {trades.slice(-6).map((t, i) => (
                  <tr key={i} className="hover:bg-slate-800/40">
                    <td className="py-1.5 pr-3 text-slate-300">{t.entryTime.slice(0, 16)}</td>
                    <td
                      className={`py-1.5 px-2 font-semibold ${
                        t.side === 'LONG' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {t.side}
                    </td>
                    <td className="py-1.5 px-2 text-slate-300">{t.setupType}</td>
                    <td className="py-1.5 px-2 text-right text-slate-200">{t.entry}</td>
                    <td className="py-1.5 px-2 text-right text-slate-200">{t.exitPrice}</td>
                    <td className="py-1.5 px-2 text-slate-300">{t.reason}</td>
                    <td
                      className={`py-1.5 pl-2 text-right font-semibold ${
                        t.pnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {t.pnlUsd >= 0 ? '+' : ''}${t.pnlUsd.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
