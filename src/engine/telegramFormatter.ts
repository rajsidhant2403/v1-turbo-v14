import type { SymbolCode, SetupType } from './v14Engine.ts';

export type TelegramAlertEventType = 'SIGNAL_READY' | 'TRADE_CLOSED' | 'TEST';

export interface TelegramAlertPayload {
  eventType: TelegramAlertEventType;
  symbol?: SymbolCode;
  side?: 'LONG' | 'SHORT';
  setupType?: SetupType;
  convictionGrade?: string;
  entry?: number;
  scratch025R?: number;
  hardStop?: number;
  stage1Trig?: number;
  stage1Stop?: number;
  stage2Trig?: number;
  stage2Stop?: number;
  target?: number;
  quantity?: number;
  leverageUsed?: number;
  riskUsd?: number;
  passedChecks?: number;
  totalChecks?: number;
  closedBarIst?: string;
  exitPrice?: number;
  exitReason?: string;
  pnlUsd?: number;
  dedupeKey?: string;
  isDemo?: boolean;
}

const VALID_EVENT_TYPES = new Set<TelegramAlertEventType>(['SIGNAL_READY', 'TRADE_CLOSED', 'TEST']);
const VALID_SYMBOLS = new Set<string>(['SOLUSDT', 'ETHUSDT', 'XRPUSDT', 'SUIUSDT', 'BTCUSDT']);
const VALID_SETUP_TYPES = new Set<SetupType>([
  '4H_SR_BREAKDOWN',
  '1H_SR_EMA55',
  '15M_SR_EMA34',
  '5M_SR_SWEEP',
]);

function toUsdSymbol(symbol: SymbolCode): string {
  return symbol.replace('USDT', 'USD');
}

export function escapeTelegramHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function isValidTelegramBotToken(token: string): boolean {
  return /^\d{5,20}:[A-Za-z0-9_-]{20,100}$/.test(token.trim());
}

export function isValidTelegramChatId(chatId: string): boolean {
  return /^-?\d{4,25}$/.test(chatId.trim()) || /^@[A-Za-z0-9_]{5,64}$/.test(chatId.trim());
}

function asFiniteNumber(val: unknown): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  return val;
}

function asSafeString(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

export function validateTelegramAlertPayload(
  raw: unknown
): { ok: true; data: TelegramAlertPayload } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid JSON body' };
  }

  const obj = raw as Record<string, unknown>;
  const eventType = obj.eventType as TelegramAlertEventType;
  if (!VALID_EVENT_TYPES.has(eventType)) {
    return { ok: false, error: 'Unsupported alert eventType' };
  }

  if (eventType === 'TEST') {
    return {
      ok: true,
      data: {
        eventType: 'TEST',
        closedBarIst: asSafeString(obj.closedBarIst, 40),
      },
    };
  }

  const symbol = obj.symbol;
  if (typeof symbol !== 'string' || !VALID_SYMBOLS.has(symbol)) {
    return { ok: false, error: 'Invalid or unsupported symbol' };
  }

  const side = obj.side;
  if (side !== 'LONG' && side !== 'SHORT') {
    return { ok: false, error: 'Invalid trade side' };
  }

  const entry = asFiniteNumber(obj.entry);
  const hardStop = asFiniteNumber(obj.hardStop);
  const target = asFiniteNumber(obj.target);
  if (!entry || entry <= 0 || !hardStop || hardStop <= 0 || !target || target <= 0) {
    return { ok: false, error: 'Valid positive entry, hardStop, and target are required' };
  }

  const setupType = VALID_SETUP_TYPES.has(obj.setupType as SetupType)
    ? (obj.setupType as SetupType)
    : '15M_SR_EMA34';

  const payload: TelegramAlertPayload = {
    eventType,
    symbol: symbol as SymbolCode,
    side,
    setupType,
    convictionGrade: asSafeString(obj.convictionGrade, 48),
    entry,
    scratch025R: asFiniteNumber(obj.scratch025R),
    hardStop,
    stage1Trig: asFiniteNumber(obj.stage1Trig),
    stage1Stop: asFiniteNumber(obj.stage1Stop),
    stage2Trig: asFiniteNumber(obj.stage2Trig),
    stage2Stop: asFiniteNumber(obj.stage2Stop),
    target,
    quantity: asFiniteNumber(obj.quantity),
    leverageUsed: asFiniteNumber(obj.leverageUsed),
    riskUsd: asFiniteNumber(obj.riskUsd),
    passedChecks: asFiniteNumber(obj.passedChecks),
    totalChecks: asFiniteNumber(obj.totalChecks),
    closedBarIst: asSafeString(obj.closedBarIst, 40),
    exitPrice: asFiniteNumber(obj.exitPrice),
    exitReason: asSafeString(obj.exitReason, 64),
    pnlUsd: asFiniteNumber(obj.pnlUsd),
    dedupeKey: asSafeString(obj.dedupeKey, 120),
    isDemo: obj.isDemo === true,
  };

  if (eventType === 'TRADE_CLOSED' && (payload.exitPrice === undefined || payload.exitPrice <= 0)) {
    return { ok: false, error: 'Valid exitPrice is required for TRADE_CLOSED alerts' };
  }

  return { ok: true, data: payload };
}

function fmtPrice(symbol: SymbolCode, value?: number): string {
  if (value === undefined || !Number.isFinite(value)) return '—';
  const dec = symbol === 'XRPUSDT' || symbol === 'SUIUSDT' ? 4 : 2;
  return `$${value.toFixed(dec)}`;
}

function fmtUsdSigned(value?: number): string {
  if (value === undefined || !Number.isFinite(value)) return '$0.00';
  const abs = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return value >= 0 ? `+$${abs}` : `-$${abs}`;
}

export function formatTelegramAlertMessage(payload: TelegramAlertPayload): string {
  if (payload.eventType === 'TEST') {
    const ts = escapeTelegramHtml(payload.closedBarIst || new Date().toISOString());
    return [
      '<b>V15 Zero-Trap 24x7 Scanner — Telegram Connected</b>',
      '',
      'Aapka Telegram Bot successfully connect ho gaya hai.',
      'Jab bhi 15m candle close par <b>V15 SIGNAL READY (7/7)</b> setup banega ya tracked trade close hoga, aapko turant yahan alert mil jayega.',
      '',
      '<b>Watchlist:</b> SOLUSD · ETHUSD · XRPUSD · SUIUSD · BTCUSD',
      `<b>Time (IST):</b> <code>${ts}</code>`,
    ].join('\n');
  }

  const symbol = payload.symbol as SymbolCode;
  const pair = escapeTelegramHtml(toUsdSymbol(symbol));
  const side = payload.side === 'LONG' ? 'LONG' : 'SHORT';
  const sideEmoji = side === 'LONG' ? '🟢' : '🔴';
  const demoTag = payload.isDemo ? ' [DEMO]' : '';
  const setupLabel = escapeTelegramHtml((payload.setupType || '15M_SR_EMA34').replace(/_/g, ' '));
  const barTime = escapeTelegramHtml(payload.closedBarIst || 'Live IST');

  if (payload.eventType === 'TRADE_CLOSED') {
    const reason = escapeTelegramHtml(payload.exitReason || 'Closed');
    const pnlStr = fmtUsdSigned(payload.pnlUsd);
    const outcomeEmoji = (payload.pnlUsd ?? 0) >= 0 ? '✅' : '⚠️';
    return [
      `${outcomeEmoji} <b>V15 TRADE CLOSED${demoTag}: ${pair} ${side}</b>`,
      `<b>Setup:</b> ${setupLabel}`,
      `<b>Reason:</b> ${reason}`,
      '',
      `<b>Entry:</b> <code>${fmtPrice(symbol, payload.entry)}</code>`,
      `<b>Exit:</b> <code>${fmtPrice(symbol, payload.exitPrice)}</code>`,
      `<b>Realized PnL:</b> <b>${pnlStr}</b>`,
      `<b>Closed Time:</b> <code>${barTime}</code>`,
    ].join('\n');
  }

  const checksStr =
    payload.passedChecks !== undefined && payload.totalChecks !== undefined
      ? `${payload.passedChecks}/${payload.totalChecks} Sniper Checks Passed`
      : '7/7 Sniper Checks Passed';
  const gradeLine = payload.convictionGrade
    ? `<b>Grade:</b> ${escapeTelegramHtml(payload.convictionGrade)}`
    : null;
  const qtyLine =
    payload.quantity !== undefined
      ? `<b>Size:</b> <code>${payload.quantity.toFixed(4)} ${symbol.replace('USDT', '')}</code>${
          payload.leverageUsed !== undefined ? ` (${payload.leverageUsed.toFixed(2)}x)` : ''
        }${payload.riskUsd !== undefined ? ` · Risk $${payload.riskUsd.toFixed(2)}` : ''}`
      : null;

  return [
    `${sideEmoji} <b>V15 SETUP READY${demoTag}: ${pair} ${side}</b>`,
    `<b>Setup:</b> ${setupLabel} · ${escapeTelegramHtml(checksStr)}`,
    gradeLine,
    qtyLine,
    '',
    `<b>1. Entry (15m Close):</b> <code>${fmtPrice(symbol, payload.entry)}</code>`,
    `<b>2. Early Scratch (-0.25R):</b> <code>${fmtPrice(symbol, payload.scratch025R)}</code>`,
    `<b>3. Hard SL (-1.00R):</b> <code>${fmtPrice(symbol, payload.hardStop)}</code>`,
    `<b>4. Stage-1 Lock (+0.35R):</b> <code>${fmtPrice(symbol, payload.stage1Stop)}</code> (at ${fmtPrice(symbol, payload.stage1Trig)})`,
    `<b>5. Stage-2 Lock (+0.70R):</b> <code>${fmtPrice(symbol, payload.stage2Stop)}</code> (at ${fmtPrice(symbol, payload.stage2Trig)})`,
    `<b>6. Full Target (100% TP):</b> <code>${fmtPrice(symbol, payload.target)}</code>`,
    '',
    `<b>Candle Time:</b> <code>${barTime}</code>`,
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
}
