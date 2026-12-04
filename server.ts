import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  validateTelegramAlertPayload,
  formatTelegramAlertMessage,
  isValidTelegramBotToken,
  isValidTelegramChatId,
} from './src/engine/telegramFormatter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// In-memory rate limit & alert deduplication (prevents WS tick storms from spamming Telegram)
const DEDUPE_TTL_MS = 15 * 60 * 1000;
const RATE_WINDOW_MS = 60 * 1000;
const MAX_ALERTS_PER_MINUTE = 20;

const sentDedupeKeys = new Map<string, number>();
const rateTimestamps: number[] = [];

function getTelegramConfig(): { token: string; chatId: string; configured: boolean } {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  const configured = isValidTelegramBotToken(token) && isValidTelegramChatId(chatId);
  return { token, chatId, configured };
}

function isSameOriginRequest(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  const forwardedHost = req.headers['x-forwarded-host'];
  const hostHeader = (
    Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost || req.headers.host || ''
  )
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!hostHeader) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host.toLowerCase() === hostHeader;
  } catch {
    return false;
  }
}

function pruneMaps(now: number): void {
  for (const [k, expiresAt] of sentDedupeKeys.entries()) {
    if (expiresAt <= now) {
      sentDedupeKeys.delete(k);
    }
  }
  while (rateTimestamps.length > 0 && now - rateTimestamps[0] > RATE_WINDOW_MS) {
    rateTimestamps.shift();
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '32kb' }));

  // Public status check: returns only boolean configured state (never exposes token or chat ID)
  app.get('/api/telegram/status', (_req: Request, res: Response) => {
    const { configured } = getTelegramConfig();
    res.json({ configured });
  });

  // Server-side Telegram Bot alert proxy: validates structured signal payload & sends via Telegram Bot API
  app.post('/api/telegram/send-alert', async (req: Request, res: Response) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ ok: false, code: 'forbidden_origin', message: 'Cross-origin request rejected.' });
      return;
    }

    const { token, chatId, configured } = getTelegramConfig();
    if (!configured) {
      res.status(503).json({
        ok: false,
        code: 'not_configured',
        message:
          'Telegram Bot configure nahi hai. Settings -> Secrets me TELEGRAM_BOT_TOKEN aur TELEGRAM_CHAT_ID add karein.',
      });
      return;
    }

    const validation = validateTelegramAlertPayload(req.body);
    if (!validation.ok) {
      res.status(400).json({ ok: false, code: 'invalid_payload', message: validation.error });
      return;
    }

    const payload = validation.data;
    const now = Date.now();
    pruneMaps(now);

    if (rateTimestamps.length >= MAX_ALERTS_PER_MINUTE) {
      res.status(429).json({
        ok: false,
        code: 'rate_limited',
        message: 'Too many Telegram alerts sent in the last minute. Please wait briefly.',
      });
      return;
    }

    const shouldDedupe =
      payload.eventType !== 'TEST' && !payload.isDemo && Boolean(payload.dedupeKey);
    if (shouldDedupe && payload.dedupeKey && sentDedupeKeys.has(payload.dedupeKey)) {
      res.json({ ok: true, deduplicated: true });
      return;
    }

    const messageText = formatTelegramAlertMessage(payload);
    const telegramUrl = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
      const tgRes = await fetch(telegramUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: messageText,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
        signal: controller.signal,
      });

      const tgJson = (await tgRes.json().catch(() => null)) as {
        ok?: boolean;
        description?: string;
        result?: { message_id?: number };
      } | null;

      if (!tgRes.ok || !tgJson?.ok) {
        res.status(502).json({
          ok: false,
          code: 'telegram_api_error',
          message: tgJson?.description || `Telegram API returned HTTP ${tgRes.status}`,
        });
        return;
      }

      rateTimestamps.push(now);
      if (shouldDedupe && payload.dedupeKey) {
        sentDedupeKeys.set(payload.dedupeKey, now + DEDUPE_TTL_MS);
      }

      res.json({
        ok: true,
        deduplicated: false,
        messageId: tgJson.result?.message_id ?? null,
      });
    } catch {
      res.status(504).json({
        ok: false,
        code: 'telegram_network_error',
        message: 'Telegram API tak network request timeout/fail ho gayi.',
      });
    } finally {
      clearTimeout(timeout);
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`V15 Scanner server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
