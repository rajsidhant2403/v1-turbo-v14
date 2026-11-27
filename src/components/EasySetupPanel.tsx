import React, { useMemo } from 'react';
import {
  CheckCircle2,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  ShieldCheck,
} from 'lucide-react';
import {
  EasySetupGuide,
  EnrichedKline,
  LiveSignalRecord,
  TimeframeCode,
  computeMtfSnapshots,
  toUsdSymbol,
} from '../engine/v14Engine';
import { KlineChart } from './KlineChart';

interface EasySetupPanelProps {
  guide: EasySetupGuide;
  klines: EnrichedKline[];
  activeTrade?: LiveSignalRecord;
  allActiveTrades?: Record<string, LiveSignalRecord>;
  selectedTimeframe: TimeframeCode;
  onSelectTimeframe: (tf: TimeframeCode) => void;
  onSelectSymbol?: (sym: LiveSignalRecord['symbol']) => void;
  onCloseActiveTrade: (outcome: 'TP_HIT' | 'SL_HIT') => void;
}

export const EasySetupPanel: React.FC<EasySetupPanelProps> = ({
  guide,
  klines,
  activeTrade,
  allActiveTrades = {},
  selectedTimeframe,
  onSelectTimeframe,
  onSelectSymbol,
  onCloseActiveTrade,
}) => {
  const priceDec = guide.symbol === 'XRPUSDT' || guide.symbol === 'SUIUSDT' ? 4 : 2;
  const fmt = (n: number) => n.toFixed(priceDec);
  const usdPair = toUsdSymbol(guide.symbol);

  const ticket = guide.projectedTicket;

  // Compute live 4H / 1H / 15m / 5m S&R and trend snapshots
  const mtfSnapshots = useMemo(
    () => computeMtfSnapshots(klines, guide.symbol, guide.livePrice),
    [klines, guide.symbol, guide.livePrice]
  );

  // Live Unrealized PnL if an active trade is open on this coin
  let liveUnrealizedPnl = 0;
  if (activeTrade) {
    const diff =
      activeTrade.side === 'LONG'
        ? guide.livePrice - activeTrade.entry
        : activeTrade.entry - guide.livePrice;
    liveUnrealizedPnl = Number((diff * activeTrade.quantity).toFixed(2));
  }

  const openTradesList = Object.values(allActiveTrades);
  const activeSide = activeTrade ? activeTrade.side : ticket.side;
  const activeSetupLabel = (activeTrade ? activeTrade.setup_type : ticket.setupType).replace(
    /_/g,
    ' '
  );

  return (
    <div className="space-y-5">
      {/* SECTION 1: SLEEK SINGLE-ELEVATION 4-TIMEFRAME (4H · 1H · 15M · 5M) S&R BAR */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {mtfSnapshots.map((snap) => {
          const isSelected = selectedTimeframe === snap.tf;
          const isBull = snap.trend === 'BULL';
          return (
            <button
              key={snap.tf}
              type="button"
              data-testid={`mtf-card-${snap.tf}`}
              onClick={() => onSelectTimeframe(snap.tf)}
              className={`text-left px-4 py-3.5 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between gap-2.5 ${
                isSelected
                  ? 'bg-[#0E1525] border-emerald-500/70'
                  : 'bg-[#0B0F17] border-slate-800/80 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`text-xs font-mono font-bold tracking-tight ${
                      isSelected ? 'text-emerald-400' : 'text-slate-100'
                    }`}
                  >
                    {snap.tf.toUpperCase()}
                  </span>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-xs font-medium text-slate-300 truncate">
                    {snap.roleTitle}
                  </span>
                </div>
                <span
                  className={`text-xs font-mono font-semibold ${
                    isBull ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {snap.trend}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-4 pt-1 border-t border-slate-800/70 font-mono tabular-nums text-xs">
                <div>
                  <span className="text-[11px] text-slate-400 block font-sans">Resistance</span>
                  <span className="text-rose-300 font-semibold mt-0.5 block">
                    ${fmt(snap.srResistance)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-slate-400 block font-sans">Support</span>
                  <span className="text-emerald-300 font-semibold mt-0.5 block">
                    ${fmt(snap.srSupport)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                <span>EMA34 ${fmt(snap.ema34)}</span>
                <span aria-hidden="true">·</span>
                <span>RSI {snap.rsi7.toFixed(1)}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* SECTION 2: 12-COLUMN INSTITUTIONAL WORKSPACE (LEFT 7: CHART + CONFLUENCE | RIGHT 5: EXECUTION TICKET) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* LEFT 7 COLUMNS: INTERACTIVE MTF CHART + CLEAN 6-STEP CONFLUENCE */}
        <div className="xl:col-span-7 flex flex-col justify-between gap-5">
          <KlineChart
            symbol={guide.symbol}
            klines={klines}
            activeTrade={activeTrade}
            selectedTimeframe={selectedTimeframe}
            onSelectTimeframe={onSelectTimeframe}
            projectedTicket={{
              side: ticket.side,
              entry: ticket.entry,
              stop: ticket.stop,
              target: ticket.target,
              profitLockTrig: ticket.profitLockTrig,
              profitLockStop: ticket.profitLockStop,
            }}
          />

          {/* Single-Elevation 6-Step MTF Confluence Table */}
          <div className="border border-slate-800/80 rounded-xl bg-[#0B0F17] p-5 flex-1 flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-800/80">
                <div className="flex items-center gap-2">
                  {guide.dominantSide === 'LONG' ? (
                    <ArrowUpRight className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <ArrowDownRight className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                  <h3 className="text-sm font-semibold text-slate-100">{guide.headlineText}</h3>
                </div>
                <span className="text-xs font-mono font-semibold text-emerald-400 tabular-nums">
                  {guide.stepsPassed}/{guide.totalSteps} Steps ({guide.readinessPct}%)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 mt-4">
                {guide.steps.map((step) => (
                  <div
                    key={step.stepNum}
                    className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-800/50 text-xs"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {step.passed ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="text-slate-200 font-medium truncate">{step.title}</div>
                        <div className="text-[11px] text-slate-400 truncate mt-0.5 font-mono tabular-nums">
                          {step.currentText}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-3 pt-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-400">
              <span className="text-emerald-400">{guide.mtfZoneSummary}</span>
              <span>Bar Close: {guide.closedBarUtc}</span>
            </div>
          </div>
        </div>

        {/* RIGHT 5 COLUMNS: CLEAN INSTITUTIONAL EXECUTION TICKET */}
        <div className="xl:col-span-5 border border-slate-800/80 rounded-xl bg-[#0B0F17] p-5 flex flex-col justify-between">
          <div className="space-y-5">
            {/* Active Open Trades Quick Switcher (if any live trades are open) */}
            {openTradesList.length > 0 && (
              <div className="pb-4 border-b border-slate-800/80 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="font-medium text-slate-200">
                    Active Running Setups ({openTradesList.length})
                  </span>
                  <span className="font-mono text-[11px] text-emerald-400">
                    Locked until TP / SL
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {openTradesList.map((liveSig) => {
                    const isCurrent = liveSig.symbol === guide.symbol;
                    return (
                      <button
                        key={liveSig.id}
                        type="button"
                        onClick={() => onSelectSymbol?.(liveSig.symbol)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-mono tabular-nums transition-colors cursor-pointer border ${
                          isCurrent
                            ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-300 font-semibold'
                            : 'bg-[#070A10] border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        {toUsdSymbol(liveSig.symbol)} {liveSig.side} · ${liveSig.entry}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Ticket Header */}
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-800/80">
              <div>
                <span className="text-xs font-mono text-slate-400 block">
                  {activeTrade ? 'Live Open Position' : 'Projected Setup Parameters'}
                </span>
                <h3 className="text-lg font-bold text-slate-100 mt-0.5 tracking-tight">
                  {usdPair} ·{' '}
                  <span className={activeSide === 'LONG' ? 'text-emerald-400' : 'text-rose-400'}>
                    {activeSide}
                  </span>
                </h3>
                <span className="text-xs font-mono text-slate-400 mt-0.5 block">
                  {activeSetupLabel} · Slot #{activeTrade ? activeTrade.slot : ticket.slotNum} (
                  {activeTrade ? activeTrade.risk_pct : ticket.riskPct}% Risk · $
                  {(activeTrade ? activeTrade.risk_usd : ticket.riskUsd).toLocaleString()})
                </span>
              </div>

              {activeTrade && (
                <div className="text-right font-mono tabular-nums">
                  <span className="text-xs text-slate-400 block font-sans">Live PnL</span>
                  <span
                    className={`text-base font-bold mt-0.5 block ${
                      liveUnrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {liveUnrealizedPnl >= 0 ? '+' : ''}${liveUnrealizedPnl.toFixed(2)}
                  </span>
                </div>
              )}
            </div>

            {/* Primary 3 Execution Levels: Entry, Structure SL, Take Profit */}
            <div className="grid grid-cols-3 gap-4 py-1 font-mono tabular-nums">
              <div>
                <span className="text-slate-400 block font-sans text-xs">Entry Price</span>
                <span className="text-slate-100 text-base font-bold mt-1 block">
                  ${fmt(activeTrade ? activeTrade.entry : ticket.entry)}
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5 block">15m Close</span>
              </div>

              <div className="border-l border-slate-800/80 pl-4">
                <span className="text-slate-400 block font-sans text-xs">Stop Loss (SL)</span>
                <span className="text-rose-400 text-base font-bold mt-1 block">
                  ${fmt(activeTrade ? activeTrade.stop : ticket.stop)}
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5 block">Structure + 0.9%</span>
              </div>

              <div className="border-l border-slate-800/80 pl-4">
                <span className="text-slate-400 block font-sans text-xs">Take Profit (TG)</span>
                <span className="text-emerald-400 text-base font-bold mt-1 block">
                  ${fmt(activeTrade ? activeTrade.target : ticket.target)}
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5 block">
                  1:{ticket.rrRatio}R Target
                </span>
              </div>
            </div>

            {/* +0.35R Auto Profit-Lock Rule */}
            <div className="py-3.5 border-y border-slate-800/80 flex items-center justify-between gap-3 font-mono tabular-nums">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-amber-300 font-sans font-medium text-xs">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>+0.35R Profit-Lock (At 55% Target)</span>
                </div>
                <p className="text-slate-300 text-xs mt-1">
                  At{' '}
                  <strong className="text-amber-300">
                    ${fmt(activeTrade?.profit_lock_trig ?? ticket.profitLockTrig)}
                  </strong>{' '}
                  → SL locks to{' '}
                  <strong className="text-emerald-300">
                    ${fmt(activeTrade?.profit_lock_stop ?? ticket.profitLockStop)}
                  </strong>
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="text-[11px] text-slate-400 block font-sans">Locked Floor</span>
                <span className="text-emerald-400 font-bold text-sm">
                  +${ticket.lockedProfitUsd.toFixed(2)}
                </span>
              </div>
            </div>

            {/* Clean Key-Value Execution Rows */}
            <div className="space-y-2.5 font-mono text-xs tabular-nums">
              <div className="flex items-center justify-between text-slate-300">
                <span className="font-sans text-slate-400">Position Size &amp; Notional</span>
                <span className="font-semibold text-slate-100">
                  {activeTrade ? activeTrade.quantity : ticket.quantity}{' '}
                  {guide.symbol.replace('USDT', '')} ($
                  {(activeTrade ? activeTrade.notional_usd : ticket.notionalUsd).toLocaleString()})
                </span>
              </div>

              <div className="flex items-center justify-between text-slate-300">
                <span className="font-sans text-slate-400">Expected TP / Lock / SL</span>
                <span>
                  <span className="text-emerald-400 font-semibold">
                    +${ticket.expectedProfitUsd.toFixed(0)}
                  </span>{' '}
                  ·{' '}
                  <span className="text-amber-300 font-semibold">
                    +${ticket.lockedProfitUsd.toFixed(0)}
                  </span>{' '}
                  ·{' '}
                  <span className="text-rose-400 font-semibold">
                    -${ticket.expectedLossUsd.toFixed(0)}
                  </span>
                </span>
              </div>

              <div className="flex items-center justify-between text-slate-300">
                <span className="font-sans text-slate-400">Live Mark Price</span>
                <span className="font-semibold text-slate-100">${fmt(guide.livePrice)} USD</span>
              </div>
            </div>

            {/* Clean Institutional Strategy & Risk Rules Summary */}
            <div className="pt-4 border-t border-slate-800/80 space-y-2.5 text-xs">
              <div className="flex items-center justify-between text-slate-400">
                <span className="font-medium text-slate-200">V14 Locked Execution Rules</span>
                <span className="font-mono text-[11px] text-emerald-400">iloc[-2] Closed Bar</span>
              </div>
              <div className="grid grid-cols-2 gap-3 font-mono tabular-nums text-[11px]">
                <div className="p-2.5 rounded-lg bg-[#070A10] border border-slate-800/80">
                  <span className="text-slate-400 block font-sans">Slot Risk Model</span>
                  <span className="text-slate-200 font-semibold mt-0.5 block">
                    S1–2: 6.5% · S3–5: 3.25%
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-[#070A10] border border-slate-800/80">
                  <span className="text-slate-400 block font-sans">Max Leverage Cap</span>
                  <span className="text-slate-200 font-semibold mt-0.5 block">
                    10.0x Isolated Perp
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Ticket Footer */}
          <div className="mt-4 pt-3.5 border-t border-slate-800/80 flex items-center justify-between text-xs">
            {activeTrade ? (
              <>
                <span className="text-emerald-400 font-mono text-[11px]">
                  Locked since {activeTrade.signal_time_utc}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onCloseActiveTrade('TP_HIT')}
                    className="px-3 py-1.5 bg-emerald-950/90 hover:bg-emerald-900 text-emerald-300 border border-emerald-500/40 rounded-lg font-mono text-xs cursor-pointer transition-colors"
                  >
                    Book TP
                  </button>
                  <button
                    type="button"
                    onClick={() => onCloseActiveTrade('SL_HIT')}
                    className="px-3 py-1.5 bg-rose-950/90 hover:bg-rose-900 text-rose-300 border border-rose-500/40 rounded-lg font-mono text-xs cursor-pointer transition-colors"
                  >
                    Close SL
                  </button>
                </div>
              </>
            ) : (
              <span className="text-slate-400 font-mono text-[11px]">
                Auto-triggers on 15m candle close when 6/6 steps align
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
