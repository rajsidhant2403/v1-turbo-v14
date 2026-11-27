import React, { useState } from 'react';
import { CheckCircle2, XCircle, Play } from 'lucide-react';
import {
  ClosedCandleInspection,
  SetupType,
  SymbolConfig,
  TradeSide,
} from '../engine/v14Engine';

interface ConditionInspectorProps {
  inspection: ClosedCandleInspection;
  config: SymbolConfig;
  onSimulateSignal: (side: TradeSide, setup: SetupType) => void;
}

export const ConditionInspector: React.FC<ConditionInspectorProps> = ({
  inspection,
  config,
  onSimulateSignal,
}) => {
  const [selectedTab, setSelectedTab] = useState<
    'LONG_34' | 'LONG_55' | 'SHORT_34' | 'SHORT_55'
  >('LONG_34');

  const activeList =
    selectedTab === 'LONG_34'
      ? inspection.longEma34Checks
      : selectedTab === 'LONG_55'
        ? inspection.longEma55Checks
        : selectedTab === 'SHORT_34'
          ? inspection.shortEma34Checks
          : inspection.shortEma55Checks;

  const passedCount = activeList.filter((c) => c.passed).length;

  return (
    <div className="border border-slate-800 rounded-lg bg-slate-900/50 p-4 flex flex-col justify-between">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Closed-Candle (iloc[-2]) Zone Audit · {inspection.symbol}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Bar {inspection.closedBarUtc} UTC · Mode: {config.long_mode} / {config.short_filter}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              const side: TradeSide = selectedTab.startsWith('LONG') ? 'LONG' : 'SHORT';
              const setup: SetupType = selectedTab.endsWith('34')
                ? 'EMA34_PULLBACK'
                : 'EMA55_PULLBACK';
              onSimulateSignal(side, setup);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Trigger Test {selectedTab.replace('_', ' EMA')} Signal
          </button>
        </div>

        {/* Zone Selector Tabs */}
        <div className="grid grid-cols-4 gap-1 p-1 bg-slate-950 rounded-md border border-slate-800 my-3">
          {(
            [
              { id: 'LONG_34', label: 'Long EMA 34' },
              { id: 'LONG_55', label: 'Long EMA 55' },
              { id: 'SHORT_34', label: 'Short EMA 34' },
              { id: 'SHORT_55', label: 'Short EMA 55' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSelectedTab(tab.id)}
              className={`py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                selectedTab === tab.id
                  ? 'bg-slate-800 text-slate-100 shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Checklist Rows */}
        <div className="divide-y divide-slate-800/70">
          {activeList.map((item, idx) => (
            <div
              key={idx}
              className="py-2 flex items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                {item.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-slate-500 shrink-0" />
                )}
                <span className={item.passed ? 'text-slate-100 font-medium' : 'text-slate-400'}>
                  {item.label}
                </span>
              </div>
              <div className="text-right font-mono tabular-nums shrink-0">
                <span className={item.passed ? 'text-emerald-300' : 'text-slate-300'}>
                  {item.actual}
                </span>
                <span className="text-slate-500 block text-[11px]">
                  Req: {item.required}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-3 pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400 font-mono tabular-nums">
        <span>
          Checks Passed: {passedCount} / {activeList.length}
        </span>
        <span>
          SL {config.sl_mult}x ATR · TP {selectedTab.startsWith('LONG') ? config.tp_long : config.tp_short}x ATR
          {config.be_trig ? ` · BE ${config.be_trig}x` : ' · No BE'}
        </span>
      </div>
    </div>
  );
};
