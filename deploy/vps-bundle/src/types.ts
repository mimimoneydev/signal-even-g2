export interface IncomingMessage {
  id: string
  chatId: string
  chatTitle: string
  sender: string
  text: string
  ts: number
  replyToSender?: string
}

export interface MarketQuote {
  symbol: string
  price: number
  changePct: number
  source: string
  fetchedAt: number
  stale?: boolean
}

export interface Candidate {
  id: string
  message: IncomingMessage
  score: number
  reasons: string[]
  draft: string
  variants: string[]
  draftSource: 'ai' | 'template'
  threadCount: number
  market?: MarketQuote
}

export interface QueueResponse {
  paired: boolean
  deviceId: string
  deviceSuffix: string
  mode: 'mock' | 'real'
  candidates: Candidate[]
  digest: string[]
  stats: {
    pending: number
    sent: number
    dismissed: number
  }
}

export interface SendResult {
  ok: boolean
  messageId?: string
}

export interface MessagingAdapter {
  mode: 'mock' | 'real'
  sendMessage(chatId: string, text: string): Promise<SendResult>
  deleteMessage?(chatId: string, messageId: string): Promise<boolean>
}

export interface AppConfig {
  port: number
  mode: 'mock' | 'real'
  botToken: string
  webhookSecret: string
  meHandle: string
  chatIds: string[]
  openRouterKey: string
  openRouterModel: string
  sttKey: string
  pairingTtlMs: number
  dbFile: string
  binanceBaseUrl: string
  marketTtlMs: number
  paperclipSecret: string
}
