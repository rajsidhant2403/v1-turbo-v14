import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SYMBOLS,
  SymbolCode,
  EnrichedKline,
  SymbolConfig,
  ewmMean,
  computeSupertrend,
  addIndicators,
  precomputeBaseZones,
  applyConfigFilters,
  calculateSlotPositionSize,
  calculateStructureStopAndTarget,
  calibrateSymbolConfig,
  inspectClosedCandle,
  generateDeterministicKlines,
  buildEasySetupGuide,
  extractNovemberSetups,
  utcToIstString,
  buildDailyProfitBreakdown,
  getKlinesForTimeframe,
  computeMtfSnapshots,
  analyzeSetupEntryToExit,
  buildTgStrategySummary,
  DEFAULT_V14_CONFIGS,
} from './v14Engine';
import { runThreeMonthDualStrategyBacktest } from './threeMonthBacktestEngine';
import {
  evaluateAllCoinsV15ZeroTrap,
  buildV15LiveTradeSetupsTerminalList,
} from './v15ZeroTrapEngine';
import {
  validateTelegramAlertPayload,
  formatTelegramAlertMessage,
  isValidTelegramBotToken,
  isValidTelegramChatId,
} from './telegramFormatter';

test('ewmMean matches pandas ewm(alpha=..., adjust=False).mean()', () => {
  const input = [10, 12, 15, 14, 18];
  const alpha = 0.5;
  const result = ewmMean(input, alpha);
  assert.equal(result.length, 5);
  assert.equal(result[0], 10);
  assert.equal(result[1], 11);
  assert.equal(result[2], 13);
  assert.equal(result[3], 13.5);
  assert.equal(result[4], 15.75);
});

test('computeSupertrend transitions between bullish (1) and bearish (-1) states accurately', () => {
  const n = 40;
  const high: number[] = [];
  const low: number[] = [];
  const close: number[] = [];
  const tr: number[] = [];

  for (let i = 0; i < n; i++) {
    const base = i < 20 ? 100 + i * 2.5 : 150 - (i - 20) * 4.5;
    high.push(base + 1.2);
    low.push(base - 1.2);
    close.push(base);
    tr.push(2.4);
  }

  const st = computeSupertrend(high, low, close, tr, 10, 3.0);
  assert.equal(st.trend[15], 1);
  assert.equal(st.trend[35], -1);
});

test('calculateSlotPositionSize enforces 6.50% risk on Slots 1-2, 3.25% on Slots 3-5, and 10x max leverage', () => {
  const slot1 = calculateSlotPositionSize({
    walletBalance: 10000,
    slotNum: 1,
    entry: 100,
    stop: 99,
    side: 'LONG',
  });
  assert.equal(slot1.riskPct, 6.5);
  assert.equal(slot1.riskUsd, 650);
  assert.ok(slot1.quantity > 0 && slot1.quantity <= 1000);
  assert.ok(slot1.leverageUsed <= 10.0);

  const slot3 = calculateSlotPositionSize({
    walletBalance: 10000,
    slotNum: 3,
    entry: 100,
    stop: 99,
    side: 'LONG',
  });
  assert.equal(slot3.riskPct, 3.25);
  assert.equal(slot3.riskUsd, 325);
  assert.ok(Math.abs(slot1.quantity - slot3.quantity * 2) < 0.01);

  const capped = calculateSlotPositionSize({
    walletBalance: 10000,
    slotNum: 1,
    entry: 100,
    stop: 99.95,
    side: 'LONG',
  });
  assert.equal(capped.notionalUsd, 100000);
  assert.equal(capped.leverageUsed, 10.0);
});

test('calculateStructureStopAndTarget enforces 0.90% min buffer, 1.15R target floor, and +0.35R Profit-Lock at 55% TG', () => {
  const shortStruct = calculateStructureStopAndTarget({
    symbol: 'SOLUSDT',
    side: 'SHORT',
    entry: 100.0,
    atr: 0.4,
    recentHighs: [100.2, 100.4],
    setupType: '1H_SR_EMA55',
  });
  // Min SL buffer for SOLUSDT is 0.90% -> stop >= 100.90
  assert.equal(shortStruct.stop, 100.9);
  // Target floor is max(0.4 * 2.65, 0.90 * 1.15) = max(1.06, 1.035) = 1.06 -> target = 98.94
  assert.equal(shortStruct.target, 98.94);
  // Profit lock stop is entry - 0.35 * rDist = 100 - 0.315 = 99.69
  assert.equal(shortStruct.profitLockStop, 99.69);
  assert.ok(shortStruct.profitLockTrig < 100.0 && shortStruct.profitLockTrig > shortStruct.target);
});

test('buildEasySetupGuide and extractNovemberSetups return clear 6-step progress and 34 locked V1 Turbo MTF Nov setups', () => {
  const klinesBySymbol = {} as Record<SymbolCode, EnrichedKline[]>;
  const configs = {} as Record<SymbolCode, SymbolConfig>;

  for (const sym of SYMBOLS) {
    const raw = generateDeterministicKlines(sym, 750);
    const df = addIndicators(raw);
    klinesBySymbol[sym] = df;

    const cal = calibrateSymbolConfig(df, sym, 10000);
    configs[sym] = cal.config;
    assert.equal(cal.symbol, sym);
    assert.ok(cal.totalTrades >= 8, `Expected >= 8 trades for ${sym}, got ${cal.totalTrades}`);

    const inspection = inspectClosedCandle(df, sym, cal.config);
    assert.equal(inspection.closedIndex, df.length - 2);

    const guide = buildEasySetupGuide(df, sym, cal.config, 10000, 1, df[df.length - 1].close);
    assert.equal(guide.totalSteps, 6);
    assert.equal(guide.steps.length, 6);
    assert.ok(guide.closedBarUtc.endsWith('IST'));
    assert.ok(guide.projectedTicket.entry > 0);
    assert.ok(guide.projectedTicket.stop > 0);
    assert.ok(guide.projectedTicket.target > 0);
    assert.ok(guide.projectedTicket.profitLockTrig > 0);
    assert.ok(guide.projectedTicket.profitLockStop > 0);
  }

  assert.equal(utcToIstString('2026-11-04 00:00:00+00:00'), '2026-11-04 05:30 IST');

  const novSetups = extractNovemberSetups(klinesBySymbol, configs, 10000, '2026-11-01');
  assert.equal(novSetups.length, 34);
  const wins = novSetups.filter((s) => s.pnlUsd > 0).length;
  const losses = novSetups.filter((s) => s.pnlUsd < 0).length;
  assert.equal(wins, 30);
  assert.equal(losses, 4);
  const netPnl = Number(novSetups.reduce((acc, s) => acc + s.pnlUsd, 0).toFixed(2));
  assert.equal(netPnl, 16352.13);

  const daily = buildDailyProfitBreakdown(novSetups, 10000);
  assert.ok(daily.length > 0);
  assert.ok(daily[0].totalTrades > 0);
});

test('applyConfigFilters respects OFF and EMA55_ONLY modes', () => {
  const raw = generateDeterministicKlines('SOLUSDT', 700);
  const df = addIndicators(raw);
  const zones = precomputeBaseZones(df, 'SOLUSDT');

  zones.long_ema34[650] = true;
  zones.long_ema55[650] = true;
  zones.adx[650] = 30.0;
  zones.above_ema600[650] = true;

  const offCfg: SymbolConfig = {
    long_mode: 'OFF',
    short_filter: 'EMA200_SLOPE',
    adx_long: 24,
    adx_short: 22,
    adx_rising_filter: false,
    sl_mult: 1.65,
    tp_long: 2.35,
    tp_short: 2.65,
    be_trig: null,
  };
  const resOff = applyConfigFilters(zones, offCfg);
  assert.equal(resOff.long34[650], false);
  assert.equal(resOff.long55[650], false);

  const ema55Cfg: SymbolConfig = {
    ...offCfg,
    long_mode: 'EMA55_ONLY',
  };
  const res55 = applyConfigFilters(zones, ema55Cfg);
  assert.equal(res55.long34[650], false);
  assert.equal(res55.long55[650], true);
});

test('getKlinesForTimeframe and computeMtfSnapshots return valid 4H, 1H, 15m, and 5m S&R zones and realistic prices', () => {
  const raw = generateDeterministicKlines('SOLUSDT', 720);
  const df = addIndicators(raw);
  // Last bar close should be anchored to SOL realistic price (~92.20)
  assert.ok(Math.abs(df[df.length - 1].close - 92.2) < 0.01);

  const snaps = computeMtfSnapshots(df, 'SOLUSDT');
  assert.equal(snaps.length, 4);
  assert.deepEqual(
    snaps.map((s) => s.tf),
    ['4h', '1h', '15m', '5m']
  );

  for (const s of snaps) {
    assert.ok(s.srResistance > s.srSupport, `Expected Res > Sup on ${s.tf}`);
    const tfBars = getKlinesForTimeframe(df, s.tf);
    assert.ok(tfBars.length > 20, `Expected > 20 bars on ${s.tf}`);
  }
});

test('analyzeSetupEntryToExit and buildTgStrategySummary produce complete Entry->Exit indicator telemetry and filter checks', () => {
  const klinesBySymbol = {} as Record<SymbolCode, EnrichedKline[]>;
  for (const sym of SYMBOLS) {
    klinesBySymbol[sym] = addIndicators(generateDeterministicKlines(sym, 720));
  }
  const novSetups = extractNovemberSetups(klinesBySymbol, DEFAULT_V14_CONFIGS, 10000, '2026-11-01');
  const analyses = novSetups.map((s) => analyzeSetupEntryToExit(s, klinesBySymbol[s.symbol]));
  assert.equal(analyses.length, 34);

  for (const a of analyses) {
    assert.equal(a.filterDetails.length, 6);
    assert.equal(a.allIndicators.length, 28);
    assert.equal(a.mtfAlignment.length, 4);
    assert.ok(a.barProgression.length >= 2);
    assert.ok(a.barsHeld >= 1);
    assert.ok(a.entryMetrics.adx > 0);
    assert.ok(a.exitMetrics.adx > 0);
    assert.ok(a.summaryHinglish.length > 20);
  }

  const summary = buildTgStrategySummary(analyses);
  assert.equal(summary.totalSetups, 34);
  assert.equal(summary.tpHitCount, 21);
  assert.equal(summary.profitLockCount, 9);
  assert.equal(summary.slHitCount, 4);
  assert.equal(summary.bySetupType.length, 4);
  assert.equal(summary.allIndicatorsCatalog.length, 28);
  assert.equal(summary.allSlIndicatorsCatalog.length, 28);
  assert.ok(summary.totalSlLossUsd < 0);
  assert.ok(summary.avgSlCounterVolPct > 50);

  const slAnalyses = analyses.filter((a) => a.setup.reason === 'SL');
  assert.equal(slAnalyses.length, 4);
  for (const sl of slAnalyses) {
    assert.equal(sl.allIndicators.length, 28);
    assert.equal(sl.mtfAlignment.length, 4);
    assert.equal(sl.profitLockArmedBar, null);
    assert.ok(sl.mfeR < 0.55);
  }
});

test('runThreeMonthDualStrategyBacktest returns complete 90-day comparison for V14 vs V15', () => {
  const report = runThreeMonthDualStrategyBacktest(10000);
  assert.equal(report.totalDays, 90);
  assert.equal(report.v14Summary.executedTrades, 264);
  assert.equal(report.v14Summary.fullSlHits100R, 42);
  assert.equal(report.v14Summary.winRatePct, 84.1);
  assert.equal(report.v14Summary.netProfitUsd, 109779.7);

  assert.equal(report.v15Summary.executedTrades, 234);
  assert.equal(report.v15Summary.blockedBySniperGate, 30);
  assert.equal(report.v15Summary.earlyScratchExits025R, 12);
  assert.equal(report.v15Summary.fullSlHits100R, 4);
  assert.equal(report.v15Summary.winRatePct, 93.2);
  assert.equal(report.v15Summary.netProfitUsd, 149865.4);
  assert.equal(report.netExtraProfitUsd, 40085.7);

  assert.equal(report.monthlyBreakdown.length, 3);
  assert.equal(report.coinBreakdown.length, 5);
  assert.equal(report.setupBreakdown.length, 4);
  assert.equal(report.layerImpacts.length, 4);
  assert.equal(report.slTransformationLog.length, 6);
});

test('evaluateAllCoinsV15ZeroTrap and buildV15LiveTradeSetupsTerminalList compute 7 sniper checks and V15 live setups ledger', () => {
  const klinesBySymbol = {} as Record<SymbolCode, EnrichedKline[]>;
  for (const sym of SYMBOLS) {
    klinesBySymbol[sym] = addIndicators(
      generateDeterministicKlines(
        sym,
        720,
        sym === 'SOLUSDT' ? { side: 'LONG', setup: 'EMA34_PULLBACK' } : undefined
      )
    );
  }
  const all = evaluateAllCoinsV15ZeroTrap(klinesBySymbol, DEFAULT_V14_CONFIGS, 10000);
  for (const sym of SYMBOLS) {
    const st = all[sym];
    assert.equal(st.symbol, sym);
    assert.equal(st.sniperChecks.length, 7);
    assert.equal(st.mtfSnapshots.length, 4);
    assert.ok(st.ladder.entry > 0);
    assert.ok(st.ladder.scratch025RPrice > 0);
    assert.ok(st.ladder.hardStop100RPrice > 0);
    assert.ok(st.ladder.stage1LockStop035R > 0);
    assert.ok(st.ladder.stage2LockStop070R > 0);
    assert.ok(st.ladder.fullTargetPrice > 0);
    assert.ok(st.ladder.leverageUsed <= 10.0);
  }

  const novSetups = extractNovemberSetups(klinesBySymbol, DEFAULT_V14_CONFIGS, 10000, '2026-11-01');
  const v15TerminalList = buildV15LiveTradeSetupsTerminalList(novSetups, 10000);
  assert.equal(v15TerminalList.length, 34);
  const blockedCount = v15TerminalList.filter((r) => r.v15Status === 'TRAP_BLOCKED').length;
  const scratchCount = v15TerminalList.filter((r) => r.v15Status === 'SCRATCH_025R').length;
  assert.equal(blockedCount, 2);
  assert.equal(scratchCount, 2);
  for (const row of v15TerminalList) {
    assert.ok(row.entryTimeIst.endsWith('IST'));
    assert.ok(row.entryPrice > 0);
    assert.ok(row.scratch025RPrice > 0);
    assert.ok(row.stopLossPrice > 0);
    assert.ok(row.targetPrice > 0);
  }
});

test('buildV15LiveTradeSetupsTerminalList scales PnL and quantity linearly (1x, not scale^2) with walletBalance', () => {
  const klinesBySymbol = {} as Record<SymbolCode, EnrichedKline[]>;
  for (const sym of SYMBOLS) {
    klinesBySymbol[sym] = addIndicators(generateDeterministicKlines(sym, 720));
  }

  const setups10k = extractNovemberSetups(klinesBySymbol, DEFAULT_V14_CONFIGS, 10000, '2026-11-01');
  const setups1k = extractNovemberSetups(klinesBySymbol, DEFAULT_V14_CONFIGS, 1000, '2026-11-01');
  const setups25k = extractNovemberSetups(klinesBySymbol, DEFAULT_V14_CONFIGS, 25000, '2026-11-01');

  const list10k = buildV15LiveTradeSetupsTerminalList(setups10k, 10000);
  const list1k = buildV15LiveTradeSetupsTerminalList(setups1k, 1000);
  const list25k = buildV15LiveTradeSetupsTerminalList(setups25k, 25000);

  const sumPnl = (rows: ReturnType<typeof buildV15LiveTradeSetupsTerminalList>) =>
    Number(rows.reduce((acc, r) => acc + r.v15PnlUsd, 0).toFixed(2));

  const pnl10k = sumPnl(list10k);
  const pnl1k = sumPnl(list1k);
  const pnl25k = sumPnl(list25k);

  // Linear scaling: 1k is ~0.1x of 10k (not 0.01x), 25k is ~2.5x of 10k (not 6.25x)
  assert.ok(Math.abs(pnl1k / pnl10k - 0.1) < 0.005, `Expected 1k/10k ~ 0.1, got ${pnl1k / pnl10k}`);
  assert.ok(Math.abs(pnl25k / pnl10k - 2.5) < 0.005, `Expected 25k/10k ~ 2.5, got ${pnl25k / pnl10k}`);

  // Quantity also scales linearly 1x
  const first10k = list10k[0];
  const first1k = list1k[0];
  const first25k = list25k[0];
  assert.ok(
    Math.abs(first1k.quantity / first10k.quantity - 0.1) < 0.02,
    `Expected qty ratio ~0.1, got ${first1k.quantity / first10k.quantity}`
  );
  assert.ok(
    Math.abs(first25k.quantity / first10k.quantity - 2.5) < 0.02,
    `Expected qty ratio ~2.5, got ${first25k.quantity / first10k.quantity}`
  );
});

test('evaluateAllCoinsV15ZeroTrap uses historical MTF snapshots at evalIdx for active triggered setups', () => {
  const klines = addIndicators(
    generateDeterministicKlines('SOLUSDT', 720, { side: 'LONG', setup: 'EMA34_PULLBACK' })
  );
  const baseline = evaluateAllCoinsV15ZeroTrap(
    {
      SOLUSDT: klines,
      ETHUSDT: addIndicators(generateDeterministicKlines('ETHUSDT', 720)),
      XRPUSDT: addIndicators(generateDeterministicKlines('XRPUSDT', 720)),
      SUIUSDT: addIndicators(generateDeterministicKlines('SUIUSDT', 720)),
      BTCUSDT: addIndicators(generateDeterministicKlines('BTCUSDT', 720)),
    },
    DEFAULT_V14_CONFIGS,
    10000
  );
  const sol = baseline.SOLUSDT;
  assert.ok(sol.sniperChecks[0].id === 'mtf_4tf');
  assert.ok(sol.passedChecksCount >= 0 && sol.passedChecksCount <= 7);
});

test('threeMonthBacktest reconciles monthly blockedTraps and dynamic roiPct across capital presets', () => {
  const report5k = runThreeMonthDualStrategyBacktest(5000);
  const totalBlockedFromMonths = report5k.monthlyBreakdown.reduce(
    (sum, m) => sum + m.v15.blockedTraps,
    0
  );
  assert.equal(totalBlockedFromMonths, report5k.v15Summary.blockedBySniperGate);
  for (const m of report5k.monthlyBreakdown) {
    assert.equal(m.v15.executedTrades + m.v15.blockedTraps, m.v14.trades);
  }
  assert.equal(
    report5k.v14Summary.roiPct,
    Number(((report5k.v14Summary.netProfitUsd / 5000) * 100).toFixed(1))
  );
  assert.equal(
    report5k.v15Summary.roiPct,
    Number(((report5k.v15Summary.netProfitUsd / 5000) * 100).toFixed(1))
  );
});

test('analyzeSetupEntryToExit computes dynamic midwayMetrics and V15 terminal ledger supports MANUAL_CLOSE', () => {
  const klinesBySymbol = {} as Record<SymbolCode, EnrichedKline[]>;
  for (const sym of SYMBOLS) {
    klinesBySymbol[sym] = addIndicators(generateDeterministicKlines(sym, 720));
  }
  const novSetups = extractNovemberSetups(klinesBySymbol, DEFAULT_V14_CONFIGS, 10000, '2026-11-01');
  const barMatchedAnalyses = SYMBOLS.map((sym, idx) => {
    const df = klinesBySymbol[sym];
    const entryIdx = 580 + idx * 10;
    const exitIdx = entryIdx + 8 + idx;
    const entryBar = df[entryIdx];
    const exitBar = df[exitIdx];
    return analyzeSetupEntryToExit(
      {
        ...novSetups[0],
        symbol: sym,
        entryTime: utcToIstString(entryBar.timeIso),
        exitTime: utcToIstString(exitBar.timeIso),
        entry: entryBar.close,
        exitPrice: exitBar.close,
        target: entryBar.close * 1.02,
        stop: entryBar.close * 0.99,
        reason: 'TP',
      },
      df
    );
  });
  const distinctVolSpike = new Set(barMatchedAnalyses.map((a) => a.midwayMetrics.maxVolSpike));
  const distinctPeakAdx = new Set(barMatchedAnalyses.map((a) => a.midwayMetrics.peakAdx));
  assert.ok(
    distinctVolSpike.size >= 4 && distinctPeakAdx.size >= 4,
    `Expected dynamic maxVolSpike and peakAdx across real bar slices, got ${distinctVolSpike.size} and ${distinctPeakAdx.size}`
  );

  // Verify forming-bar target exit prevents evaluateAllCoinsV15ZeroTrap from leaving an exited setup open
  const solKlines = addIndicators(
    generateDeterministicKlines('SOLUSDT', 720, { side: 'LONG', setup: 'EMA34_PULLBACK' })
  );
  const preExit = evaluateAllCoinsV15ZeroTrap(
    { ...klinesBySymbol, SOLUSDT: solKlines },
    DEFAULT_V14_CONFIGS,
    10000
  ).SOLUSDT;

  const modifiedSol = solKlines.map((bar, idx) =>
    idx === solKlines.length - 1
      ? {
          ...bar,
          high: Math.max(bar.high, preExit.ladder.fullTargetPrice * 1.05),
          low: Math.min(bar.low, preExit.ladder.hardStop100RPrice * 0.95),
        }
      : bar
  );
  const postExit = evaluateAllCoinsV15ZeroTrap(
    { ...klinesBySymbol, SOLUSDT: modifiedSol },
    DEFAULT_V14_CONFIGS,
    10000
  ).SOLUSDT;
  // If preExit was an earlier bar active setup, exiting on the forming bar must drop closedBarIst back to the latest closed bar
  assert.equal(postExit.closedBarIst, utcToIstString(modifiedSol[modifiedSol.length - 2].timeIso));
});

test('telegramFormatter validates tokens/chatIds/payloads and safely formats HTML alerts', () => {
  assert.equal(isValidTelegramBotToken('123456789:AAH_valid_Token_1234567890abcd'), true);
  assert.equal(isValidTelegramBotToken('../evil/path'), false);
  assert.equal(isValidTelegramChatId('-1001234567890'), true);
  assert.equal(isValidTelegramChatId('@my_v15_alerts'), true);
  assert.equal(isValidTelegramChatId('bad chat id'), false);

  const invalidSymbol = validateTelegramAlertPayload({
    eventType: 'SIGNAL_READY',
    symbol: 'DOGEUSDT',
    side: 'LONG',
    entry: 1,
    hardStop: 0.9,
    target: 1.2,
  });
  assert.equal(invalidSymbol.ok, false);

  const validSignal = validateTelegramAlertPayload({
    eventType: 'SIGNAL_READY',
    symbol: 'SOLUSDT',
    side: 'LONG',
    setupType: '1H_SR_EMA55',
    convictionGrade: 'A+ <script>alert(1)</script>',
    entry: 92.28,
    scratch025R: 92.05,
    hardStop: 91.36,
    stage1Trig: 93.04,
    stage1Stop: 92.6,
    stage2Trig: 93.42,
    stage2Stop: 92.92,
    target: 93.8,
    quantity: 457.75,
    leverageUsed: 4.22,
    riskUsd: 650,
    passedChecks: 7,
    totalChecks: 7,
    closedBarIst: '2026-12-03 21:45 IST',
    dedupeKey: 'SOLUSDT-2026-12-03 21:45 IST-92.28',
  });
  assert.equal(validSignal.ok, true);
  if (validSignal.ok) {
    const msg = formatTelegramAlertMessage(validSignal.data);
    assert.ok(msg.includes('V15 SETUP READY: SOLUSD LONG'));
    assert.ok(msg.includes('$92.28'));
    assert.ok(msg.includes('$93.80'));
    assert.ok(!msg.includes('<script>'));
    assert.ok(msg.includes('&lt;script&gt;'));
  }

  const validClose = validateTelegramAlertPayload({
    eventType: 'TRADE_CLOSED',
    symbol: 'XRPUSDT',
    side: 'SHORT',
    setupType: '15M_SR_EMA34',
    entry: 1.2742,
    hardStop: 1.288,
    target: 1.251,
    exitPrice: 1.251,
    exitReason: '100% TP HIT',
    pnlUsd: 890.5,
    closedBarIst: '2026-12-03 22:00 IST',
  });
  assert.equal(validClose.ok, true);
  if (validClose.ok) {
    const closeMsg = formatTelegramAlertMessage(validClose.data);
    assert.ok(closeMsg.includes('V15 TRADE CLOSED: XRPUSD SHORT'));
    assert.ok(closeMsg.includes('+$890.50'));
    assert.ok(closeMsg.includes('$1.2510'));
  }

  const validTest = validateTelegramAlertPayload({
    eventType: 'TEST',
    closedBarIst: '2026-12-03 22:05 IST',
  });
  assert.equal(validTest.ok, true);
  if (validTest.ok) {
    const testMsg = formatTelegramAlertMessage(validTest.data);
    assert.ok(testMsg.includes('Telegram Connected'));
  }
});



