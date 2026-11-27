import React, { useState, useMemo } from 'react';
import {
  EnrichedKline,
  LiveSignalRecord,
  SymbolCode,
  TimeframeCode,
  getKlinesForTimeframe,
  computeMtfSnapshots,
  toUsdSymbol,
  utcToIstString,
} from '../engine/v14Engine';

interface KlineChartProps {
  symbol: SymbolCode;
  klines: EnrichedKline[];
  activeTrade?: LiveSignalRecord;
  selectedTimeframe?: TimeframeCode;
  onSelectTimeframe?: (tf: TimeframeCode) => void;
  projectedTicket?: {
    side: 'LONG' | 'SHORT';
    entry: number;
    stop: number;
    target: number;
    profitLockTrig: number;
    profitLockStop: number;
  };
}

const TF_OPTIONS: Array<{ code: TimeframeCode; label: string; badge: string }> = [
  { code: '4h', label: '4H Macro', badge: 'S&R Major' },
  { code: '1h', label: '1H Structure', badge: 'EMA 55' },
  { code: '15m', label: '15m Trigger', badge: 'EMA 34' },
  { code: '5m', label: '5m Sweep', badge: 'Micro Entry' },
];

export const KlineChart: React.FC<KlineChartProps> = ({
  symbol,
  klines,
  activeTrade,
  selectedTimeframe = '15m',
  onSelectTimeframe,
  projectedTicket,
}) => {
  const [internalTf, setInternalTf] = useState<TimeframeCode>(selectedTimeframe);
  const activeTf = onSelectTimeframe ? selectedTimeframe : internalTf;

  const handleTfChange = (tf: TimeframeCode) => {
    setInternalTf(tf);
    if (onSelectTimeframe) onSelectTimeframe(tf);
  };

  const [visibleBars, setVisibleBars] = useState<number>(64);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [showSrZones, setShowSrZones] = useState<boolean>(true);
  const [showSupertrend, setShowSupertrend] = useState<boolean>(true);

  const tfKlines = useMemo(
    () => getKlinesForTimeframe(klines, activeTf),
    [klines, activeTf]
  );

  const mtfSnapshots = useMemo(
    () => computeMtfSnapshots(klines, symbol),
    [klines, symbol]
  );

  const currentSnap = useMemo(
    () => mtfSnapshots.find((s) => s.tf === activeTf) || mtfSnapshots[2],
    [mtfSnapshots, activeTf]
  );

  const slice = tfKlines.slice(-visibleBars);
  if (slice.length === 0) {
    return (
      <div className="h-80 flex items-center justify-center border border-slate-800/80 rounded-xl bg-[#0B0F17] text-sm text-slate-400">
        Loading multi-timeframe kline structure...
      </div>
    );
  }

  const closedIdxInSlice = Math.max(0, slice.length - 2);
  const inspectedBar =
    hoverIdx !== null && slice[hoverIdx]
      ? slice[hoverIdx]
      : slice[closedIdxInSlice] || slice[slice.length - 1];
  const isClosedCandleInspected = hoverIdx === null || hoverIdx === closedIdxInSlice;

  // Determine levels to display (either activeTrade or projectedTicket on 15m/5m)
  const displayOverlay = activeTrade
    ? {
        side: activeTrade.side,
        entry: activeTrade.entry,
        stop: activeTrade.stop,
        target: activeTrade.target,
        lockStop: activeTrade.profit_lock_stop,
        isLive: true,
      }
    : projectedTicket
      ? {
          side: projectedTicket.side,
          entry: projectedTicket.entry,
          stop: projectedTicket.stop,
          target: projectedTicket.target,
          lockStop: projectedTicket.profitLockStop,
          isLive: false,
        }
      : null;

  let minPrice = Infinity;
  let maxPrice = -Infinity;

  for (const k of slice) {
    if (k.low < minPrice) minPrice = k.low;
    if (k.high > maxPrice) maxPrice = k.high;
    if (k.ema_34 < minPrice) minPrice = k.ema_34;
    if (k.ema_34 > maxPrice) maxPrice = k.ema_34;
    if (k.ema_55 < minPrice) minPrice = k.ema_55;
    if (k.ema_55 > maxPrice) maxPrice = k.ema_55;
  }

  if (showSrZones && currentSnap) {
    minPrice = Math.min(minPrice, currentSnap.srSupport);
    maxPrice = Math.max(maxPrice, currentSnap.srResistance);
  }

  if (displayOverlay) {
    minPrice = Math.min(minPrice, displayOverlay.stop, displayOverlay.target, displayOverlay.entry);
    maxPrice = Math.max(maxPrice, displayOverlay.stop, displayOverlay.target, displayOverlay.entry);
  }

  const pad = (maxPrice - minPrice) * 0.08 || 1;
  const yMin = minPrice - pad;
  const yMax = maxPrice + pad;

  const width = 920;
  const height = 320;
  const padLeft = 12;
  const padRight = 82;
  const padTop = 16;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const toY = (price: number) => {
    return padTop + plotH - ((price - yMin) / (yMax - yMin)) * plotH;
  };

  const stepX = plotW / slice.length;
  const toX = (i: number) => padLeft + (i + 0.5) * stepX;

  const buildPolyline = (getter: (k: EnrichedKline) => number) => {
    return slice.map((k, i) => `${toX(i).toFixed(1)},${toY(getter(k)).toFixed(1)}`).join(' ');
  };

  const priceDecimals = symbol === 'XRPUSDT' || symbol === 'SUIUSDT' ? 4 : 2;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => yMin + t * (yMax - yMin));

  const srZoneThickness = Math.max(6, plotH * 0.035);

  return (
    <div className="border border-slate-800/80 rounded-xl bg-[#0B0F17] p-4 flex flex-col justify-between">
      {/* Header Bar with 4H / 1H / 15m / 5m Timeframe Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold tracking-tight text-slate-100 font-mono">
              {toUsdSymbol(symbol)}
            </span>
            <span className="text-xs px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 font-mono font-semibold">
              {activeTf.toUpperCase()} STRUCTURE
            </span>
          </div>

          {/* Interactive 4H / 1H / 15m / 5m Selector Pills */}
          <div
            className="flex items-center gap-1 bg-[#070A10] p-1 rounded-lg border border-slate-800"
            role="tablist"
            aria-label="Chart Timeframe Selector"
          >
            {TF_OPTIONS.map((tf) => {
              const isSelected = activeTf === tf.code;
              return (
                <button
                  key={tf.code}
                  type="button"
                  onClick={() => handleTfChange(tf.code)}
                  data-testid={`tf-btn-${tf.code}`}
                  className={`px-2.5 py-1 rounded text-xs font-mono transition-colors cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
                >
                  {tf.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Controls: S&R Zones, Supertrend, Bar Count */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSrZones((v) => !v)}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
              showSrZones
                ? 'bg-slate-800/90 text-sky-300 border-slate-700'
                : 'text-slate-400 hover:text-slate-200 border-transparent'
            }`}
          >
            S&amp;R Zones
          </button>
          <button
            type="button"
            onClick={() => setShowSupertrend((v) => !v)}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
              showSupertrend
                ? 'bg-slate-800/90 text-emerald-300 border-slate-700'
                : 'text-slate-400 hover:text-slate-200 border-transparent'
            }`}
          >
            Supertrend
          </button>
          <div className="flex items-center gap-1 bg-[#070A10] p-0.5 rounded border border-slate-800">
            {[48, 64, 96].map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => setVisibleBars(count)}
                className={`px-2 py-0.5 text-xs font-mono rounded transition-colors cursor-pointer ${
                  visibleBars === count
                    ? 'bg-slate-800 text-slate-100 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {count}b
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Compact Inspected Bar Telemetry Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 py-2.5 text-xs border-b border-slate-800/60 font-mono tabular-nums">
        <div className="min-w-0">
          <span className="text-slate-500 block text-[10px] uppercase">
            {isClosedCandleInspected ? `${activeTf.toUpperCase()} Closed Bar` : 'Inspected Bar'}
          </span>
          <span className="text-slate-200 block truncate">
            {utcToIstString(inspectedBar.timeIso).slice(5)}
          </span>
        </div>
        <div className="min-w-0">
          <span className="text-slate-500 block text-[10px] uppercase">Open / Close</span>
          <span className="text-slate-100 block truncate">
            ${inspectedBar.open.toFixed(priceDecimals)} / ${inspectedBar.close.toFixed(priceDecimals)}
          </span>
        </div>
        <div className="min-w-0">
          <span className="text-sky-400 block text-[10px] uppercase">EMA 34 / EMA 55</span>
          <span className="text-slate-200 block truncate">
            ${inspectedBar.ema_34.toFixed(priceDecimals)} / ${inspectedBar.ema_55.toFixed(priceDecimals)}
          </span>
        </div>
        <div className="min-w-0">
          <span className="text-rose-400 block text-[10px] uppercase">
            {activeTf.toUpperCase()} S&amp;R Resistance
          </span>
          <span className="text-rose-300 font-semibold block truncate">
            ${(currentSnap?.srResistance ?? inspectedBar.high).toFixed(priceDecimals)}
          </span>
        </div>
        <div className="min-w-0">
          <span className="text-emerald-400 block text-[10px] uppercase">
            {activeTf.toUpperCase()} S&amp;R Support
          </span>
          <span className="text-emerald-300 font-semibold block truncate">
            ${(currentSnap?.srSupport ?? inspectedBar.low).toFixed(priceDecimals)}
          </span>
        </div>
        <div className="min-w-0">
          <span className="text-slate-500 block text-[10px] uppercase">RSI(7) · ADX(14)</span>
          <span className="text-slate-100 block truncate">
            {inspectedBar.rsi7.toFixed(1)} · {inspectedBar.adx.toFixed(1)}{' '}
            {inspectedBar.adx_rising ? '↑' : '↓'}
          </span>
        </div>
      </div>

      {/* Interactive SVG Candlestick & S&R Zone Canvas */}
      <div className="relative mt-2 select-none">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-72 overflow-hidden"
          data-testid="kline-svg-chart"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <clipPath id="kline-plot-clip">
              <rect x={padLeft} y={padTop} width={plotW} height={plotH} />
            </clipPath>
          </defs>

          {/* Horizontal Price Grid */}
          {yTicks.map((val, idx) => {
            const y = toY(val);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#161F30"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text
                  x={width - padRight + 6}
                  y={y + 4}
                  fill="#64748b"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  ${val.toFixed(priceDecimals)}
                </text>
              </g>
            );
          })}

          {/* Shaded S&R Resistance & Support Zones */}
          {showSrZones && currentSnap && (
            <g clipPath="url(#kline-plot-clip)">
              {/* Resistance Zone Band */}
              <rect
                x={padLeft}
                y={toY(currentSnap.srResistance) - srZoneThickness / 2}
                width={plotW}
                height={srZoneThickness}
                fill="#f43f5e"
                fillOpacity="0.12"
              />
              <line
                x1={padLeft}
                y1={toY(currentSnap.srResistance)}
                x2={width - padRight}
                y2={toY(currentSnap.srResistance)}
                stroke="#f43f5e"
                strokeWidth="1"
                strokeDasharray="4 4"
                strokeOpacity="0.75"
              />
              <text
                x={width - padRight - 148}
                y={toY(currentSnap.srResistance) - 5}
                fill="#fda4af"
                fontSize="9.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {activeTf.toUpperCase()} RES ${currentSnap.srResistance.toFixed(priceDecimals)}
              </text>

              {/* Support Zone Band */}
              <rect
                x={padLeft}
                y={toY(currentSnap.srSupport) - srZoneThickness / 2}
                width={plotW}
                height={srZoneThickness}
                fill="#10b981"
                fillOpacity="0.12"
              />
              <line
                x1={padLeft}
                y1={toY(currentSnap.srSupport)}
                x2={width - padRight}
                y2={toY(currentSnap.srSupport)}
                stroke="#10b981"
                strokeWidth="1"
                strokeDasharray="4 4"
                strokeOpacity="0.75"
              />
              <text
                x={width - padRight - 148}
                y={toY(currentSnap.srSupport) + 12}
                fill="#6ee7b7"
                fontSize="9.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {activeTf.toUpperCase()} SUP ${currentSnap.srSupport.toFixed(priceDecimals)}
              </text>
            </g>
          )}

          {/* Highlight iloc[-2] Closed Candle Vertical Band */}
          {closedIdxInSlice >= 0 && (
            <g>
              <rect
                x={toX(closedIdxInSlice) - stepX * 0.48}
                y={padTop}
                width={stepX * 0.96}
                height={plotH}
                fill="#10b981"
                fillOpacity="0.06"
              />
              <line
                x1={toX(closedIdxInSlice)}
                y1={padTop}
                x2={toX(closedIdxInSlice)}
                y2={padTop + plotH}
                stroke="#10b981"
                strokeOpacity="0.4"
                strokeDasharray="2 2"
              />
              <text
                x={toX(closedIdxInSlice) - 18}
                y={padTop + plotH + 15}
                fill="#34d399"
                fontSize="9.5"
                fontWeight="600"
                fontFamily="JetBrains Mono, monospace"
              >
                CLOSED
              </text>
            </g>
          )}

          {/* Clipped EMA & Supertrend Lines */}
          <g clipPath="url(#kline-plot-clip)">
            <polyline
              fill="none"
              stroke="#64748b"
              strokeWidth="1.1"
              strokeDasharray="3 3"
              points={buildPolyline((k) => k.ema_200)}
            />
            <polyline
              fill="none"
              stroke="#818cf8"
              strokeWidth="1.5"
              points={buildPolyline((k) => k.ema_55)}
            />
            <polyline
              fill="none"
              stroke="#38bdf8"
              strokeWidth="1.6"
              points={buildPolyline((k) => k.ema_34)}
            />
            <polyline
              fill="none"
              stroke="#2dd4bf"
              strokeWidth="1.1"
              strokeOpacity="0.85"
              points={buildPolyline((k) => k.ema_21)}
            />

            {/* Supertrend Active Band */}
            {showSupertrend &&
              slice.map((k, i) => {
                if (i === 0) return null;
                const prev = slice[i - 1];
                if (prev.st_dir !== k.st_dir) return null;
                const y1 = toY(k.st_dir === 1 ? prev.st_up : prev.st_dn);
                const y2 = toY(k.st_dir === 1 ? k.st_up : k.st_dn);
                return (
                  <line
                    key={`st-${i}`}
                    x1={toX(i - 1)}
                    y1={y1}
                    x2={toX(i)}
                    y2={y2}
                    stroke={k.st_dir === 1 ? '#10b981' : '#f43f5e'}
                    strokeWidth="1.5"
                    strokeOpacity="0.65"
                  />
                );
              })}
          </g>

          {/* Trade / Signal Ticket Overlays (Entry, Structure SL, +0.35R Lock, Take Profit) */}
          {displayOverlay && (
            <g>
              <line
                x1={padLeft}
                y1={toY(displayOverlay.target)}
                x2={width - padRight}
                y2={toY(displayOverlay.target)}
                stroke="#10b981"
                strokeWidth="1.2"
                strokeDasharray="5 3"
              />
              <text
                x={padLeft + 6}
                y={toY(displayOverlay.target) - 4}
                fill="#34d399"
                fontSize="10"
                fontWeight="600"
                fontFamily="JetBrains Mono, monospace"
              >
                TP ${displayOverlay.target.toFixed(priceDecimals)}
              </text>

              {displayOverlay.lockStop && (
                <>
                  <line
                    x1={padLeft}
                    y1={toY(displayOverlay.lockStop)}
                    x2={width - padRight}
                    y2={toY(displayOverlay.lockStop)}
                    stroke="#f59e0b"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padLeft + 6}
                    y={toY(displayOverlay.lockStop) - 4}
                    fill="#fbbf24"
                    fontSize="9.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    +0.35R LOCK ${displayOverlay.lockStop.toFixed(priceDecimals)}
                  </text>
                </>
              )}

              <line
                x1={padLeft}
                y1={toY(displayOverlay.entry)}
                x2={width - padRight}
                y2={toY(displayOverlay.entry)}
                stroke="#38bdf8"
                strokeWidth="1.2"
              />
              <text
                x={padLeft + 6}
                y={toY(displayOverlay.entry) - 4}
                fill="#38bdf8"
                fontSize="10"
                fontWeight="600"
                fontFamily="JetBrains Mono, monospace"
              >
                {displayOverlay.isLive ? 'LIVE ENTRY' : 'PROJ ENTRY'} $
                {displayOverlay.entry.toFixed(priceDecimals)}
              </text>

              <line
                x1={padLeft}
                y1={toY(displayOverlay.stop)}
                x2={width - padRight}
                y2={toY(displayOverlay.stop)}
                stroke="#f43f5e"
                strokeWidth="1.2"
                strokeDasharray="5 3"
              />
              <text
                x={padLeft + 6}
                y={toY(displayOverlay.stop) - 4}
                fill="#fb7185"
                fontSize="10"
                fontWeight="600"
                fontFamily="JetBrains Mono, monospace"
              >
                SL (0.9% BUF) ${displayOverlay.stop.toFixed(priceDecimals)}
              </text>
            </g>
          )}

          {/* Candlesticks */}
          {slice.map((k, i) => {
            const x = toX(i);
            const isBull = k.close >= k.open;
            const isUnclosedLast = i === slice.length - 1;
            const color = isBull ? '#10b981' : '#f43f5e';
            const yHigh = toY(k.high);
            const yLow = toY(k.low);
            const yOpen = toY(k.open);
            const yClose = toY(k.close);
            const bodyTop = Math.min(yOpen, yClose);
            const bodyHeight = Math.max(1.5, Math.abs(yClose - yOpen));
            const candleW = Math.max(2.5, stepX * 0.62);

            return (
              <g
                key={k.time}
                onMouseEnter={() => setHoverIdx(i)}
                className="cursor-crosshair"
              >
                <rect
                  x={x - stepX / 2}
                  y={padTop}
                  width={stepX}
                  height={plotH}
                  fill="transparent"
                />
                <line
                  x1={x}
                  y1={yHigh}
                  x2={x}
                  y2={yLow}
                  stroke={color}
                  strokeWidth="1.15"
                  strokeOpacity={isUnclosedLast ? 0.45 : 0.92}
                />
                <rect
                  x={x - candleW / 2}
                  y={bodyTop}
                  width={candleW}
                  height={bodyHeight}
                  fill={color}
                  fillOpacity={isUnclosedLast ? 0.35 : 0.92}
                  stroke={isUnclosedLast ? color : 'none'}
                  strokeDasharray={isUnclosedLast ? '2 1' : undefined}
                />
              </g>
            );
          })}
        </svg>

        {/* Legend Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-[11px] text-slate-400 border-t border-slate-800/60">
          <div className="flex flex-wrap items-center gap-3.5 font-mono">
            <span className="text-teal-300">EMA 21</span>
            <span className="text-sky-400">EMA 34 (15m Zone)</span>
            <span className="text-indigo-400">EMA 55 (1H Zone)</span>
            <span className="text-rose-300">S&amp;R Res</span>
            <span className="text-emerald-300">S&amp;R Sup</span>
          </div>
          <span className="text-slate-500 font-mono">
            Closed Bar iloc[-2] Execution · +0.35R Profit-Lock Active
          </span>
        </div>
      </div>
    </div>
  );
};
