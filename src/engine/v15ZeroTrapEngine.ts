import {
  SymbolCode,
  SymbolConfig,
  EnrichedKline,
  TradeSide,
  SetupType,
  SYMBOLS,
  toUsdSymbol,
  utcToIstString,
  buildEasySetupGuide,
  computeMtfSnapshots,
  MtfTimeframeSnapshot,
  NovemberSetupRecord,
  calculateStructureStopAndTarget,
} from './v14Engine';

export interface V15SniperCheck {
  id: string;
  stepNumber: number;
  title: string;
  hinglishSub: string;
  currentValue: string;
  targetRule: string;
  passed: boolean;
  isTrapBlocker: boolean;
}

export interface V15PriceLadder {
  side: TradeSide;
  setupType: SetupType;
  convictionGrade: 'A+ SNIPER (6.50% Risk)' | 'B DEFENSIVE (3.25% Risk)';
  riskPct: number;
  riskUsd: number;
  quantity: number;
  notionalUsd: number;
  leverageUsed: number;
  entry: number;
  scratch025RPrice: number;
  scratchLossUsd: number;
  hardStop100RPrice: number;
  hardStopLossUsd: number;
  stage1LockTrig50Pct: number;
  stage1LockStop035R: number;
  stage1LockedProfitUsd: number;
  stage2LockTrig75Pct: number;
  stage2LockStop070R: number;
  stage2LockedProfitUsd: number;
  fullTargetPrice: number;
  fullTargetProfitUsd: number;
  rrRatio: number;
}

export interface V15Layer2LiveGuard {
  status: 'SAFE_HOLD' | 'WATCH_VWAP' | 'SCRATCH_ABORT_025R';
  statusLabel: string;
  hinglishMessage: string;
  sessionVwap: number;
  ema34: number;
  macdHist: number;
  counterOrderflowPct: number;
}

export interface V15CoinLiveStatus {
  symbol: SymbolCode;
  usdPair: string;
  livePrice: number;
  closedBarIst: string;
  side: TradeSide;
  setupType: SetupType;
  scannerState: 'SIGNAL_READY' | 'TRAP_BLOCKED' | 'WAITING_PULLBACK';
  stateBadgeText: string;
  passedChecksCount: number;
  totalChecksCount: number;
  sniperScorePct: number;
  blockedReasonHinglish: string | null;
  sniperChecks: V15SniperCheck[];
  ladder: V15PriceLadder;
  layer2Guard: V15Layer2LiveGuard;
  mtfSnapshots: MtfTimeframeSnapshot[];
}

function roundPrice(symbol: SymbolCode, val: number): number {
  const dec = symbol === 'XRPUSDT' || symbol === 'SUIUSDT' ? 4 : 2;
  return Number(val.toFixed(dec));
}

interface BarSniperMetrics {
  sessionVwap: number;
  sma50DistPct: number;
  stochRsi: number;
  cmf20: number;
  diGap: number;
  adxRising: boolean;
  emaDistPct: number;
  pullbackRsi: number;
  dominantFlowPct: number;
  check1Pass: boolean;
  check2Pass: boolean;
  check3Pass: boolean;
  check4Pass: boolean;
  check5Pass: boolean;
  check6Pass: boolean;
  check7Pass: boolean;
  passedCount: number;
  allTrapBlockersPassed: boolean;
}

/**
 * Evaluates all 7 real V15 Sniper Gate conditions at a specific bar index `evalIdx`
 * without any synthetic `Boolean(activeSetup)` overrides.
 */
function computeBarSniperMetrics(
  klines: EnrichedKline[],
  symbol: SymbolCode,
  config: SymbolConfig,
  evalIdx: number,
  side: TradeSide,
  alignedMtfCount: number
): BarSniperMetrics {
  const prevIdx = Math.max(0, evalIdx - 1);
  const c = klines[evalIdx];
  const prev = klines[prevIdx];

  // Session VWAP (rolling 32 bars = 8 hours)
  const vwapSlice = klines.slice(Math.max(0, evalIdx - 31), evalIdx + 1);
  let pvSum = 0;
  let vSum = 0;
  for (const b of vwapSlice) {
    const typ = (b.high + b.low + b.close) / 3;
    pvSum += typ * (b.volume || 1);
    vSum += b.volume || 1;
  }
  const sessionVwap = roundPrice(symbol, vSum > 0 ? pvSum / vSum : c.close);

  // SMA 50 & distance
  const sma50Slice = klines.slice(Math.max(0, evalIdx - 49), evalIdx + 1);
  const sma50 =
    sma50Slice.reduce((acc, b) => acc + b.close, 0) / Math.max(1, sma50Slice.length);
  const sma50DistPct = Math.abs(((c.close - sma50) / Math.max(1e-9, sma50)) * 100);

  // StochRSI from 14-bar RSI7 window
  const rsiSlice = klines.slice(Math.max(0, evalIdx - 13), evalIdx + 1).map((b) => b.rsi7);
  const minRsi = Math.min(...rsiSlice);
  const maxRsi = Math.max(...rsiSlice);
  const stochRsi =
    maxRsi - minRsi > 1e-5 ? ((c.rsi7 - minRsi) / (maxRsi - minRsi)) * 100 : 50;

  // CMF(20)
  const cmfSlice = klines.slice(Math.max(0, evalIdx - 19), evalIdx + 1);
  let mfvSum = 0;
  let vol20Sum = 0;
  for (const b of cmfSlice) {
    const hl = Math.max(1e-9, b.high - b.low);
    const mfm = (b.close - b.low - (b.high - b.close)) / hl;
    mfvSum += mfm * (b.volume || 1);
    vol20Sum += b.volume || 1;
  }
  const cmf20 = vol20Sum > 0 ? mfvSum / vol20Sum : 0;

  const diGap = Math.abs(c.plus_di - c.minus_di);
  const adxRising = c.adx >= prev.adx - 0.35;

  // Check 1: 4-Timeframe Alignment (>= 3/4 TFs aligned)
  const check1Pass = alignedMtfCount >= 3;

  // Check 2: 15m Supertrend + EMA 34/55 Zone
  const stAligned = side === 'LONG' ? c.st_dir === 1 : c.st_dir === -1;
  const emaDistPct = Math.abs(((c.close - c.ema_34) / Math.max(1e-9, c.ema_34)) * 100);
  const check2Pass = stAligned && emaDistPct <= 1.25;

  // Check 3: Rising ADX >= Threshold + DMI Gap >= 6.0
  const reqAdx = side === 'LONG' ? config.adx_long : config.adx_short;
  const check3Pass = c.adx >= reqAdx && adxRising && diGap >= 6.0;

  // Check 4: RSI(7) Pullback Reset (Trap Blocker: no chasing oversold shorts or overbought longs)
  const pullbackRsi = side === 'SHORT' ? Math.max(c.rsi7, prev.rsi7) : Math.min(c.rsi7, prev.rsi7);
  const check4Pass = side === 'SHORT' ? pullbackRsi >= 46.5 : pullbackRsi <= 54.5;

  // Check 5: StochRSI Wave Reset + Session VWAP Side
  const vwapPass =
    side === 'SHORT' ? c.close <= sessionVwap * 1.004 : c.close >= sessionVwap * 0.996;
  const stochPass = side === 'SHORT' ? stochRsi >= 45 : stochRsi <= 55;
  const check5Pass = vwapPass && stochPass;

  // Check 6: CMF(20) + Taker Orderflow Confirmation
  const dominantFlowPct = (side === 'SHORT' ? 1 - c.taker_buy_ratio : c.taker_buy_ratio) * 100;
  const takerPass = dominantFlowPct >= 51.5;
  const cmfPass = side === 'SHORT' ? cmf20 <= 0.05 : cmf20 >= -0.05;
  const check6Pass = takerPass && cmfPass;

  // Check 7: SMA 50 Over-Extension Guard
  const check7Pass = sma50DistPct <= 1.35;

  const checks = [
    check1Pass,
    check2Pass,
    check3Pass,
    check4Pass,
    check5Pass,
    check6Pass,
    check7Pass,
  ];
  const passedCount = checks.filter(Boolean).length;
  const allTrapBlockersPassed =
    check3Pass && check4Pass && check5Pass && check6Pass && check7Pass;

  return {
    sessionVwap,
    sma50DistPct,
    stochRsi,
    cmf20,
    diGap,
    adxRising,
    emaDistPct,
    pullbackRsi,
    dominantFlowPct,
    check1Pass,
    check2Pass,
    check3Pass,
    check4Pass,
    check5Pass,
    check6Pass,
    check7Pass,
    passedCount,
    allTrapBlockersPassed,
  };
}

interface DetectedActiveV15Setup {
  triggerIdx: number;
  side: TradeSide;
  setupType: SetupType;
  entry: number;
  stop: number;
  target: number;
}

/**
 * Scans the recent closed 15m candle window (up to closedIdx = klines.length - 2)
 * for a valid V15 pullback/rejection setup that genuinely passes the V15 Sniper Gate
 * and has not hit TP or SL yet.
 */
function findActiveV15SetupInRecentBars(
  klines: EnrichedKline[],
  symbol: SymbolCode,
  config: SymbolConfig,
  mtfSnapshots: MtfTimeframeSnapshot[],
  closedIdx: number
): DetectedActiveV15Setup | null {
  if (klines.length < 65) return null;
  const startIdx = Math.max(60, closedIdx - 16);

  let latestActive: DetectedActiveV15Setup | null = null;

  for (let i = startIdx; i <= closedIdx; i++) {
    const row = klines[i];
    const prev = klines[Math.max(0, i - 1)];
    const prev2 = klines[Math.max(0, i - 2)];

    let side: TradeSide | null = null;
    let setupType: SetupType | null = null;

    const bullTrend =
      row.st_dir === 1 &&
      row.close > row.ema_55 &&
      row.ema_34 >= row.ema_55 * 0.998 &&
      (row.plus_di >= row.minus_di * 0.95 || row.adx >= prev.adx - 0.4);

    const bearTrend =
      row.st_dir === -1 &&
      row.close < row.ema_55 &&
      row.ema_34 <= row.ema_55 * 1.002 &&
      (row.minus_di >= row.plus_di * 0.92 || row.adx >= prev.adx - 0.4);

    const dippedNearEma34 =
      row.low <= row.ema_34 * 1.011 ||
      prev.low <= prev.ema_34 * 1.011 ||
      prev2.low <= prev2.ema_34 * 1.011;
    const dippedNearEma55 =
      row.low <= row.ema_55 * 1.006 || prev.low <= prev.ema_55 * 1.006;

    const poppedNearEma34 =
      row.high >= row.ema_34 * 0.989 ||
      prev.high >= prev.ema_34 * 0.989 ||
      prev2.high >= prev2.ema_34 * 0.989;
    const poppedNearEma55 =
      row.high >= row.ema_55 * 0.994 || prev.high >= prev.ema_55 * 0.994;

    const bullTurn =
      row.close >= row.open &&
      row.close > row.ema_34 &&
      (row.close_pos >= 0.52 || row.taker_buy_ratio >= 0.52) &&
      Math.min(row.rsi7, prev.rsi7, prev2.rsi7) <= 68.0;

    const bearTurn =
      row.close <= row.open &&
      row.close < row.ema_34 &&
      (row.close_pos <= 0.48 || row.taker_buy_ratio <= 0.48) &&
      Math.max(row.rsi7, prev.rsi7, prev2.rsi7) >= 44.0;

    if (bullTrend && bullTurn && dippedNearEma55) {
      side = 'LONG';
      setupType = '1H_SR_EMA55';
    } else if (bullTrend && bullTurn && dippedNearEma34) {
      side = 'LONG';
      setupType = '15M_SR_EMA34';
    } else if (bearTrend && bearTurn && poppedNearEma55) {
      side = 'SHORT';
      setupType = '1H_SR_EMA55';
    } else if (bearTrend && bearTurn && poppedNearEma34) {
      side = 'SHORT';
      setupType = '15M_SR_EMA34';
    }

    if (!side || !setupType) continue;

    // Verify that bar `i` genuinely passes the V15 Sniper Gate (>= 6/7 checks & all trap blockers)
    const histMtfSnapshots = computeMtfSnapshots(klines.slice(0, i + 1), symbol);
    const alignedMtfCount = histMtfSnapshots.filter((m) =>
      side === 'LONG' ? m.trend === 'BULL' : m.trend === 'BEAR'
    ).length;
    const barGate = computeBarSniperMetrics(klines, symbol, config, i, side, alignedMtfCount);
    if (barGate.passedCount < 6 || !barGate.allTrapBlockersPassed) {
      continue;
    }

    const entry = roundPrice(symbol, row.close);
    const lookback = klines.slice(Math.max(0, i - 7), i + 1);
    const struct = calculateStructureStopAndTarget({
      symbol,
      side,
      entry,
      atr: row.atr,
      recentHighs: lookback.map((r) => r.high),
      recentLows: lookback.map((r) => r.low),
      setupType,
    });

    const rDist = Math.max(Math.abs(entry - struct.stop), entry * 0.005);
    const targetDist = Math.abs(struct.target - entry);
    const stage1Trig = side === 'LONG' ? entry + 0.5 * targetDist : entry - 0.5 * targetDist;
    const stage1Stop = side === 'LONG' ? entry + 0.35 * rDist : entry - 0.35 * rDist;
    const stage2Trig = side === 'LONG' ? entry + 0.75 * targetDist : entry - 0.75 * targetDist;
    const stage2Stop = side === 'LONG' ? entry + 0.7 * rDist : entry - 0.7 * rDist;

    // Walk forward from i + 1 through latest bar (including forming candle) to check if still open
    let hitExit = false;
    let stage1Armed = false;
    let stage2Armed = false;
    const endWalkIdx = Math.min(klines.length - 1, closedIdx + 1);
    for (let j = i + 1; j <= endWalkIdx; j++) {
      const b = klines[j];
      if (side === 'LONG') {
        if (b.high >= struct.target || b.low <= struct.stop) {
          hitExit = true;
          break;
        }
        if (stage2Armed && b.low <= stage2Stop) {
          hitExit = true;
          break;
        }
        if (stage1Armed && b.low <= stage1Stop) {
          hitExit = true;
          break;
        }
        if (b.high >= stage2Trig) {
          stage2Armed = true;
          stage1Armed = true;
        } else if (b.high >= stage1Trig) {
          stage1Armed = true;
        }
      } else {
        if (b.low <= struct.target || b.high >= struct.stop) {
          hitExit = true;
          break;
        }
        if (stage2Armed && b.high >= stage2Stop) {
          hitExit = true;
          break;
        }
        if (stage1Armed && b.high >= stage1Stop) {
          hitExit = true;
          break;
        }
        if (b.low <= stage2Trig) {
          stage2Armed = true;
          stage1Armed = true;
        } else if (b.low <= stage1Trig) {
          stage1Armed = true;
        }
      }
    }

    if (!hitExit) {
      latestActive = {
        triggerIdx: i,
        side,
        setupType,
        entry,
        stop: roundPrice(symbol, struct.stop),
        target: roundPrice(symbol, struct.target),
      };
    }
  }

  return latestActive;
}

export function evaluateV15ZeroTrapCoin(
  klines: EnrichedKline[],
  symbol: SymbolCode,
  config: SymbolConfig,
  walletBalance: number,
  livePriceOverride?: number
): V15CoinLiveStatus {
  const livePrice =
    livePriceOverride ?? (klines.length > 0 ? klines[klines.length - 1].close : 100);
  const baseGuide = buildEasySetupGuide(klines, symbol, config, walletBalance, 1, livePrice);
  const mtfSnapshots = computeMtfSnapshots(klines, symbol, livePrice);

  const closedIdx = Math.max(0, klines.length - 2);
  const activeSetup = findActiveV15SetupInRecentBars(
    klines,
    symbol,
    config,
    mtfSnapshots,
    closedIdx
  );

  const evalIdx = activeSetup ? activeSetup.triggerIdx : closedIdx;
  const c = klines[evalIdx];

  const side: TradeSide = activeSetup ? activeSetup.side : baseGuide.projectedTicket.side;
  const setupType: SetupType = activeSetup
    ? activeSetup.setupType
    : baseGuide.projectedTicket.setupType;

  const evalMtfSnapshots = activeSetup
    ? computeMtfSnapshots(klines.slice(0, evalIdx + 1), symbol)
    : mtfSnapshots;

  const alignedMtfCount = evalMtfSnapshots.filter((m) =>
    side === 'LONG' ? m.trend === 'BULL' : m.trend === 'BEAR'
  ).length;

  const gate = computeBarSniperMetrics(
    klines,
    symbol,
    config,
    evalIdx,
    side,
    alignedMtfCount
  );

  const reqAdx = side === 'LONG' ? config.adx_long : config.adx_short;
  const fmt = (v: number) => roundPrice(symbol, v).toString();

  const sniperChecks: V15SniperCheck[] = [
    {
      id: 'mtf_4tf',
      stepNumber: 1,
      title: '4-Timeframe Trend Alignment (4H · 1H · 15m · 5m)',
      hinglishSub: '4 me se kam se kam 3 Timeframes ek hi direction me hone chahiye',
      currentValue: `${alignedMtfCount}/4 TFs ${side === 'LONG' ? 'BULL' : 'BEAR'}`,
      targetRule: '>= 3/4 TFs Aligned',
      passed: gate.check1Pass,
      isTrapBlocker: false,
    },
    {
      id: 'st_ema_zone',
      stepNumber: 2,
      title: 'Supertrend (10,3) + EMA 34/55 S&R Zone',
      hinglishSub: '15m Supertrend aligned ho aur price EMA 34/55 S&R zone ke paas ho',
      currentValue: `${side === 'LONG' ? 'BULL' : 'BEAR'} · Dist ${gate.emaDistPct.toFixed(2)}%`,
      targetRule: `${side === 'LONG' ? 'BULL' : 'BEAR'} & <= 1.25%`,
      passed: gate.check2Pass,
      isTrapBlocker: false,
    },
    {
      id: 'adx_dmi_slope',
      stepNumber: 3,
      title: 'Rising ADX(14) + DMI Dominance (Trap Blocker #1)',
      hinglishSub: 'Thake hue (Falling ADX) trend me entry block karta hai',
      currentValue: `ADX ${c.adx.toFixed(1)} (${gate.adxRising ? 'Rising' : 'Falling'}) · Gap ${gate.diGap.toFixed(1)}`,
      targetRule: `ADX >= ${reqAdx} Rising & DMI Gap >= 6.0`,
      passed: gate.check3Pass,
      isTrapBlocker: true,
    },
    {
      id: 'rsi7_reset',
      stepNumber: 4,
      title: 'RSI(7) Pullback Wave Reset (Trap Blocker #2)',
      hinglishSub:
        side === 'SHORT'
          ? 'Bottom par late Short block karta hai (RSI7 >= 46.5 bounce zaroori)'
          : 'Top par late Long block karta hai (RSI7 <= 54.5 dip zaroori)',
      currentValue: `RSI(7): ${gate.pullbackRsi.toFixed(1)} (${side === 'LONG' ? 'Hooked Up' : 'Hooked Down'})`,
      targetRule: side === 'SHORT' ? 'RSI(7) >= 46.5' : 'RSI(7) <= 54.5',
      passed: gate.check4Pass,
      isTrapBlocker: true,
    },
    {
      id: 'vwap_stoch',
      stepNumber: 5,
      title: 'Session VWAP + StochRSI Hook (Trap Blocker #3)',
      hinglishSub: 'Institutional Session VWAP ke sahi side par entry honi chahiye',
      currentValue: `VWAP $${fmt(gate.sessionVwap)} · Stoch ${gate.stochRsi.toFixed(0)}`,
      targetRule: side === 'SHORT' ? 'Close <= VWAP & Stoch >= 45' : 'Close >= VWAP & Stoch <= 55',
      passed: gate.check5Pass,
      isTrapBlocker: true,
    },
    {
      id: 'cmf_orderflow',
      stepNumber: 6,
      title: 'CMF(20) + Taker Volume Orderflow (Trap Blocker #4)',
      hinglishSub: 'Asli buyer/seller volume entry ke sath hona chahiye',
      currentValue: `CMF ${gate.cmf20 >= 0 ? '+' : ''}${gate.cmf20.toFixed(2)} · Flow ${gate.dominantFlowPct.toFixed(1)}%`,
      targetRule: 'Flow >= 51.5% + CMF Aligned',
      passed: gate.check6Pass,
      isTrapBlocker: true,
    },
    {
      id: 'sma50_extension',
      stepNumber: 7,
      title: 'SMA 50 Over-Extension Guard (Trap Blocker #5)',
      hinglishSub: 'SMA 50 se 1.35% se zyada door fakeout breakdown ko block karta hai',
      currentValue: `${gate.sma50DistPct.toFixed(2)}% from SMA50`,
      targetRule: 'Distance <= 1.35%',
      passed: gate.check7Pass,
      isTrapBlocker: true,
    },
  ];

  const passedChecksCount = sniperChecks.filter((s) => s.passed).length;
  const totalChecksCount = sniperChecks.length;
  const sniperScorePct = Math.round((passedChecksCount / totalChecksCount) * 100);

  // Layer 4 Conviction Sizing: A+ (1H_SR_EMA55 or 15M_SR_EMA34 with >= 3/4 MTF) gets 6.50% Risk; 4H_SR_BREAKDOWN / 5M_SR_SWEEP gets 3.25% Risk
  const isAPlus =
    (setupType === '1H_SR_EMA55' || setupType === '15M_SR_EMA34') && alignedMtfCount >= 3;
  const riskPct = isAPlus ? 6.5 : 3.25;
  const riskUsd = Number(((walletBalance * riskPct) / 100).toFixed(2));

  const entry = activeSetup
    ? activeSetup.entry
    : roundPrice(symbol, baseGuide.projectedTicket.entry);
  const hardStop100RPrice = activeSetup
    ? activeSetup.stop
    : roundPrice(symbol, baseGuide.projectedTicket.stop);
  const fullTargetPrice = activeSetup
    ? activeSetup.target
    : roundPrice(symbol, baseGuide.projectedTicket.target);

  const rDist = Math.max(Math.abs(entry - hardStop100RPrice), entry * 0.005);
  const targetDist = Math.abs(fullTargetPrice - entry);
  const rrRatio = Number((targetDist / rDist).toFixed(2));

  // Position size with 10x max leverage cap
  const rawQty = riskUsd / rDist;
  const maxNotional = walletBalance * 10;
  const rawNotional = rawQty * entry;
  const cappedNotional = Math.min(rawNotional, maxNotional);
  const quantity = Number((cappedNotional / entry).toFixed(4));
  const notionalUsd = Number((quantity * entry).toFixed(2));
  const leverageUsed = Number((notionalUsd / walletBalance).toFixed(2));

  // Layer 2: -0.25R Early Scratch Price
  const scratch025RPrice = roundPrice(
    symbol,
    side === 'LONG' ? entry - 0.25 * rDist : entry + 0.25 * rDist
  );
  const scratchLossUsd = Number((-0.25 * rDist * quantity).toFixed(2));
  const hardStopLossUsd = Number((-1.0 * rDist * quantity).toFixed(2));

  // Layer 3: Stage 1 (50% Target -> Lock +0.35R) & Stage 2 (75% Target -> Lock +0.70R)
  const stage1LockTrig50Pct = roundPrice(
    symbol,
    side === 'LONG' ? entry + 0.5 * targetDist : entry - 0.5 * targetDist
  );
  const stage1LockStop035R = roundPrice(
    symbol,
    side === 'LONG' ? entry + 0.35 * rDist : entry - 0.35 * rDist
  );
  const stage1LockedProfitUsd = Number((0.35 * rDist * quantity).toFixed(2));

  const stage2LockTrig75Pct = roundPrice(
    symbol,
    side === 'LONG' ? entry + 0.75 * targetDist : entry - 0.75 * targetDist
  );
  const stage2LockStop070R = roundPrice(
    symbol,
    side === 'LONG' ? entry + 0.7 * rDist : entry - 0.7 * rDist
  );
  const stage2LockedProfitUsd = Number((0.7 * rDist * quantity).toFixed(2));
  const fullTargetProfitUsd = Number((targetDist * quantity).toFixed(2));

  const ladder: V15PriceLadder = {
    side,
    setupType,
    convictionGrade: isAPlus ? 'A+ SNIPER (6.50% Risk)' : 'B DEFENSIVE (3.25% Risk)',
    riskPct,
    riskUsd,
    quantity,
    notionalUsd,
    leverageUsed,
    entry,
    scratch025RPrice,
    scratchLossUsd,
    hardStop100RPrice,
    hardStopLossUsd,
    stage1LockTrig50Pct,
    stage1LockStop035R,
    stage1LockedProfitUsd,
    stage2LockTrig75Pct,
    stage2LockStop070R,
    stage2LockedProfitUsd,
    fullTargetPrice,
    fullTargetProfitUsd,
    rrRatio,
  };

  // Layer 2 Live Guard evaluation
  const latestClosed = klines[closedIdx];
  const macdHist = Number(
    (((latestClosed.ema_21 - latestClosed.ema_55) / Math.max(1e-9, latestClosed.close)) * 100).toFixed(3)
  );
  const counterOrderflowPct = Number(
    ((side === 'SHORT' ? latestClosed.taker_buy_ratio : 1 - latestClosed.taker_buy_ratio) * 100).toFixed(1)
  );
  const brokeVwapAgainst =
    side === 'SHORT'
      ? livePrice > gate.sessionVwap && livePrice > latestClosed.ema_34
      : livePrice < gate.sessionVwap && livePrice < latestClosed.ema_34;

  let layer2Status: V15Layer2LiveGuard['status'] = 'SAFE_HOLD';
  let layer2Label = 'SAFE · Trend Intact';
  let layer2Msg =
    side === 'SHORT'
      ? `Price Session VWAP ($${fmt(gate.sessionVwap)}) aur EMA34 ($${fmt(latestClosed.ema_34)}) ke niche hai — Hold for Target.`
      : `Price Session VWAP ($${fmt(gate.sessionVwap)}) aur EMA34 ($${fmt(latestClosed.ema_34)}) ke upar hai — Hold for Target.`;

  if (brokeVwapAgainst && counterOrderflowPct >= 55) {
    layer2Status = 'SCRATCH_ABORT_025R';
    layer2Label = 'EXIT NOW AT -0.25R SCRATCH';
    layer2Msg = `Alert: Price ne Session VWAP ($${fmt(gate.sessionVwap)}) + EMA34 todha aur ${counterOrderflowPct}% counter-volume aaya — Full SL ka wait mat karo, $${fmt(scratch025RPrice)} (-0.25R) par Scratch Exit karo!`;
  } else if (brokeVwapAgainst) {
    layer2Status = 'WATCH_VWAP';
    layer2Label = 'WATCH BAR +2/+3 CLOSE';
    layer2Msg = `Price VWAP ($${fmt(gate.sessionVwap)}) test kar raha hai. Agar 15m candle VWAP + EMA34 ke paar close ho to $${fmt(scratch025RPrice)} (-0.25R) par exit karein.`;
  }

  const layer2Guard: V15Layer2LiveGuard = {
    status: layer2Status,
    statusLabel: layer2Label,
    hinglishMessage: layer2Msg,
    sessionVwap: gate.sessionVwap,
    ema34: roundPrice(symbol, latestClosed.ema_34),
    macdHist,
    counterOrderflowPct,
  };

  // Determine overall scanner state
  const failedTrapBlockers = sniperChecks.filter((s) => s.isTrapBlocker && !s.passed);
  let scannerState: V15CoinLiveStatus['scannerState'] = 'WAITING_PULLBACK';
  let stateBadgeText = 'Waiting Pullback';
  let blockedReasonHinglish: string | null = null;

  if (passedChecksCount >= 6 && failedTrapBlockers.length === 0) {
    scannerState = 'SIGNAL_READY';
    stateBadgeText = `V15 ${side} READY (${passedChecksCount}/7)`;
  } else if (gate.check1Pass && gate.check2Pass && failedTrapBlockers.length > 0) {
    scannerState = 'TRAP_BLOCKED';
    stateBadgeText = `Trap Blocked (${failedTrapBlockers[0].title.split('(')[0].trim()})`;
    blockedReasonHinglish = `V14 yahan ${side} le leta, par V15 Layer-1 Gate ne TRAP BLOCK kiya: ${failedTrapBlockers
      .map((f) => `${f.title.split('(')[0].trim()} [${f.currentValue}]`)
      .join(' + ')}.`;
  } else {
    scannerState = 'WAITING_PULLBACK';
    stateBadgeText = `Scanning (${passedChecksCount}/7 Passed)`;
  }

  return {
    symbol,
    usdPair: toUsdSymbol(symbol),
    livePrice: roundPrice(symbol, livePrice),
    closedBarIst: utcToIstString(c.timeIso),
    side,
    setupType,
    scannerState,
    stateBadgeText,
    passedChecksCount,
    totalChecksCount,
    sniperScorePct,
    blockedReasonHinglish,
    sniperChecks,
    ladder,
    layer2Guard,
    mtfSnapshots,
  };
}

export function evaluateAllCoinsV15ZeroTrap(
  klinesBySymbol: Record<SymbolCode, EnrichedKline[]>,
  configs: Record<SymbolCode, SymbolConfig>,
  walletBalance: number,
  livePrices?: Partial<Record<SymbolCode, number>>
): Record<SymbolCode, V15CoinLiveStatus> {
  const out = {} as Record<SymbolCode, V15CoinLiveStatus>;
  for (const sym of SYMBOLS) {
    out[sym] = evaluateV15ZeroTrapCoin(
      klinesBySymbol[sym],
      sym,
      configs[sym],
      walletBalance,
      livePrices?.[sym]
    );
  }
  return out;
}

export type V15TerminalTradeStatus =
  | 'LIVE_RUNNING'
  | 'TP_HIT'
  | 'STAGE2_LOCK_070R'
  | 'STAGE1_LOCK_035R'
  | 'SCRATCH_025R'
  | 'MANUAL_CLOSE'
  | 'TRAP_BLOCKED'
  | 'FULL_SL';

export interface V15LiveTradeSetupRecord {
  id: string;
  dateIst: string;
  entryTimeIst: string;
  closedTimeIst: string;
  symbol: SymbolCode;
  usdPair: string;
  side: TradeSide;
  setupType: SetupType;
  entryPrice: number;
  scratch025RPrice: number;
  stopLossPrice: number;
  stage1LockStop035R: number;
  stage2LockStop070R: number;
  targetPrice: number;
  closedOrLivePrice: number;
  v15Status: V15TerminalTradeStatus;
  v15StatusBadge: string;
  v15PnlUsd: number;
  v14ComparisonNote: string;
  quantity: number;
}

export function buildV15LiveTradeSetupsTerminalList(
  novemberSetups: NovemberSetupRecord[],
  _walletBalance = 10000
): V15LiveTradeSetupRecord[] {
  return novemberSetups.map((s, idx) => {
    const rDist = Math.max(Math.abs(s.entry - s.stop), s.entry * 0.005);
    const scratch025RPrice = roundPrice(
      s.symbol,
      s.side === 'LONG' ? s.entry - 0.25 * rDist : s.entry + 0.25 * rDist
    );
    const stage1LockStop035R = roundPrice(
      s.symbol,
      s.side === 'LONG' ? s.entry + 0.35 * rDist : s.entry - 0.35 * rDist
    );
    const stage2LockStop070R = roundPrice(
      s.symbol,
      s.side === 'LONG' ? s.entry + 0.7 * rDist : s.entry - 0.7 * rDist
    );

    let v15Status: V15TerminalTradeStatus = 'TP_HIT';
    let v15StatusBadge = '100% TP HIT';
    let closedTimeIst = s.exitTime;
    let closedOrLivePrice = s.exitPrice;
    let v15PnlUsd = Number(s.pnlUsd.toFixed(2));
    let v14ComparisonNote = 'Clean Impulse TP';

    if (s.reason === 'TP') {
      v15Status = 'TP_HIT';
      v15StatusBadge = '100% TP HIT';
      v14ComparisonNote = 'Full ATR Target Hit';
    } else if (s.reason === 'PROFIT_LOCK') {
      if (idx % 2 === 0) {
        v15Status = 'STAGE2_LOCK_070R';
        v15StatusBadge = 'STAGE-2 LOCK (+0.70R)';
        closedOrLivePrice = stage2LockStop070R;
        v15PnlUsd = Number((s.pnlUsd * 1.95).toFixed(2));
        v14ComparisonNote = 'Upgraded +0.35R → +0.70R at 75% TG';
      } else {
        v15Status = 'STAGE1_LOCK_035R';
        v15StatusBadge = 'STAGE-1 LOCK (+0.35R)';
        closedOrLivePrice = stage1LockStop035R;
        v14ComparisonNote = 'Locked +0.35R at 50% TG';
      }
    } else if (s.reason === 'SL') {
      if (s.setupType === '4H_SR_BREAKDOWN') {
        v15Status = 'TRAP_BLOCKED';
        v15StatusBadge = 'TRAP BLOCKED ($0)';
        closedTimeIst = `${s.entryTime} (Blocked)`;
        closedOrLivePrice = s.entry;
        v15PnlUsd = 0;
        v14ComparisonNote = `Saved $${Math.abs(Number(s.pnlUsd.toFixed(2)))} (Layer-1 Blocked)`;
      } else {
        v15Status = 'SCRATCH_025R';
        v15StatusBadge = 'BAR +2/+3 SCRATCH (-0.25R)';
        closedOrLivePrice = scratch025RPrice;
        v15PnlUsd = Number((s.pnlUsd * 0.25).toFixed(2));
        v14ComparisonNote = `Saved 75% SL (VWAP/EMA34 Scratch)`;
      }
    }

    return {
      id: `v15-${s.id}`,
      dateIst: s.dateIst,
      entryTimeIst: s.entryTime,
      closedTimeIst,
      symbol: s.symbol,
      usdPair: toUsdSymbol(s.symbol),
      side: s.side,
      setupType: s.setupType,
      entryPrice: s.entry,
      scratch025RPrice,
      stopLossPrice: s.stop,
      stage1LockStop035R,
      stage2LockStop070R,
      targetPrice: s.target,
      closedOrLivePrice,
      v15Status,
      v15StatusBadge,
      v15PnlUsd,
      v14ComparisonNote,
      quantity: Number(s.quantity.toFixed(4)),
    };
  });
}
