import type { AppConfig, IncomingMessage, MessagingAdapter, SendResult } from './types.js'
import type { Store } from './store.js'

export interface SentTelegramMessage {
  chatId: string
  text: string
  ts: number
}

export interface AdapterWithUpdates extends MessagingAdapter {
  handleUpdate(body: unknown): void
  inject?(message: IncomingMessage, deviceToken?: string): void
  sent?: SentTelegramMessage[]
}

class RealTelegramAdapter implements AdapterWithUpdates {
  readonly mode = 'real' as const

  constructor(private config: AppConfig, private store: Store) {}

  private async call(method: string, payload: Record<string, unknown>): Promise<Record<string, any> | null> {
    if (!this.config.botToken) return null
    try {
      const response = await fetch(`https://api.telegram.org/bot${this.config.botToken}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8000),
      })
      if (!response.ok) return null
      return (await response.json()) as Record<string, any>
    } catch {
      return null
    }
  }

  async sendMessage(chatId: string, text: string): Promise<SendResult> {
    const body = await this.call('sendMessage', { chat_id: chatId, text })
    if (!body?.ok) return { ok: false }
    return { ok: true, messageId: String(body.result?.message_id ?? '') }
  }

  async deleteMessage(chatId: string, messageId: string): Promise<boolean> {
    if (!messageId) return false
    const body = await this.call('deleteMessage', {
      chat_id: chatId,
      message_id: Number(messageId),
    })
    return body?.ok === true
  }

  handleUpdate(body: unknown): void {
    const update = body as {
      message?: Record<string, unknown>
      channel_post?: Record<string, unknown>
      edited_message?: Record<string, unknown>
    }
    const raw = update.message ?? update.channel_post ?? update.edited_message
    if (!raw) return

    const chat = raw.chat as { id?: number | string; title?: string; username?: string }
    const chatId = String(chat?.id ?? '')
    const text = String(raw.text ?? raw.caption ?? '')
    if (!chatId || !text) return

    if (text.startsWith('/pair')) {
      const pairing = this.store.requestPair(chatId)
      void this.sendMessage(
        chatId,
        `Signal pairing code: ${pairing.code}\nOpen Signal on your glasses to see the code and your device suffix, then enter both on the companion page.`,
      )
      return
    }

    const from = raw.from as { username?: string; first_name?: string } | undefined
    const reply = raw.reply_to_message as { from?: { username?: string } } | undefined
    this.store.addMessage({
      id: `${chatId}:${String(raw.message_id ?? Date.now())}`,
      chatId,
      chatTitle: chat.title || chat.username || chatId,
      sender: from?.username || from?.first_name || 'unknown',
      text,
      ts: Number(raw.date ?? Date.now() / 1000) * 1000,
      replyToSender: reply?.from?.username,
    })
  }
}

class MockTelegramAdapter implements AdapterWithUpdates {
  readonly mode = 'mock' as const
  readonly sent: SentTelegramMessage[] = []

  constructor(private store: Store) {}

  async sendMessage(chatId = '*', text = ''): Promise<SendResult> {
    this.sent.push({ chatId, text, ts: Date.now() })
    return { ok: true, messageId: `mock-${Date.now()}` }
  }

  async deleteMessage(): Promise<boolean> {
    return true
  }

  inject(message: IncomingMessage, deviceToken?: string): void {
    this.store.addMessage(message, deviceToken)
  }

  handleUpdate(): void {
    return
  }
}

export function createAdapter(config: AppConfig, store: Store): AdapterWithUpdates {
  return config.mode === 'real' ? new RealTelegramAdapter(config, store) : new MockTelegramAdapter(store)
}
