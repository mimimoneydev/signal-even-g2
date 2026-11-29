import 'dotenv/config'
import type { AppConfig } from './types.js'

function str(name: string, fallback = ''): string {
  const value = process.env[name]
  return value === undefined || value === '' ? fallback : value
}

export function loadConfig(): AppConfig {
  const mode = str('TELEGRAM_MODE', 'mock').toLowerCase() === 'real' ? 'real' : 'mock'
  return {
    port: Number(str('PORT', '8787')),
    mode,
    botToken: str('TELEGRAM_BOT_TOKEN'),
    webhookSecret: str('TELEGRAM_WEBHOOK_SECRET'),
    meHandle: str('TELEGRAM_ME_HANDLE', 'mike').replace(/^@/, '').toLowerCase(),
    chatIds: str('TELEGRAM_CHAT_IDS').split(',').map((s) => s.trim()).filter(Boolean),
    openRouterKey: str('OPENROUTER_API_KEY'),
    openRouterModel: str('OPENROUTER_MODEL', 'deepseek/deepseek-v4.1-flash-1017'),
    sttKey: str('STT_API_KEY'),
    pairingTtlMs: Number(str('PAIRING_CODE_TTL_MS', '600000')),
    dbFile: str('SIGNAL_DB', 'data/signal.sqlite'),
    binanceBaseUrl: str('BINANCE_BASE_URL', 'https://api.binance.com').replace(/\/$/, ''),
    marketTtlMs: Number(str('MARKET_TTL_MS', '30000')),
    paperclipSecret: str('PAPERCLIP_SECRET'),
  }
}
