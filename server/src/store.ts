import { randomInt } from 'node:crypto'
import { evaluateMessage, selectMessages } from './filter.js'
import { llmDraft, makeDraft, variantsFor, withMarket, type Variant } from './drafts.js'
import { detectMarketSignal, fetchQuote } from './market.js'
import type { BacktestMetrics } from './backtest.js'
import type { Interpretation, TradeOption } from './interpreter.js'
import { SignalDb } from './db.js'
import type { AppConfig, Candidate, IncomingMessage, MarketQuote, QueueResponse } from './types.js'

export interface PaperPosition {
  symbol: string
  qty: number
  avgPrice: number
}

export interface PaperOrder {
  id: string
  symbol: string
  side: string
  qty: number
  price: number
  ts: number
  undone: boolean
}

export interface PriceAlert {
  id: string
  symbol: string
  direction: 'above' | 'below'
  thresholdPct: number
  armed: boolean
  ts: number
}

export interface SavedInterpretation {
  id: string
  symbol: string
  prompt: string
  metrics: BacktestMetrics
  result: Interpretation
  chosen?: string
  orderId?: string
  ts: number
}


type Row = Record<string, any>

export type ItemStatus = 'pending' | 'sent' | 'dismissed'

export interface OutboxEntry {
  id: string
  itemId: string
  chatId: string
  text: string
  ts: number
  via: string
  providerMessageId: string
  undone: boolean
}

export interface VoiceEntry {
  id: number
  text: string
  ts: number
}

export class Store {
  readonly config: AppConfig
  readonly db: SignalDb

  private listeners = new Set<() => void>()

  constructor(config: AppConfig, dbFile = ':memory:') {
    this.config = config
    this.db = new SignalDb(dbFile)
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(): void {
    for (const listener of this.listeners) listener()
  }

  reset(): void {
    this.db.reset()
    this.emit()
  }

  ensureDevice(token: string): string {
    const safe = token || 'unknown'
    const suffix = safe.slice(-4).toUpperCase()
    const now = Date.now()
    const existing = this.db.get<Row>('SELECT token FROM devices WHERE token = ?', safe)
    if (existing) {
      this.db.run('UPDATE devices SET last_seen = ? WHERE token = ?', now, safe)
    } else {
      this.db.run(
        'INSERT INTO devices (token, suffix, paired, created_at, last_seen) VALUES (?, ?, 0, ?, ?)',
        safe,
        suffix,
        now,
        now,
      )
    }
    return suffix
  }

  getDeviceSuffix(token: string): string {
    this.ensureDevice(token)
    return this.db.get<Row>('SELECT suffix FROM devices WHERE token = ?', token)?.suffix ?? '????'
  }

  isPaired(token: string): boolean {
    this.ensureDevice(token)
    return this.db.get<Row>('SELECT paired FROM devices WHERE token = ?', token)?.paired === 1
  }

  pairDevice(token: string, chatId = '*'): void {
    this.ensureDevice(token)
    this.db.run('UPDATE devices SET paired = 1 WHERE token = ?', token)
    this.db.run('INSERT OR IGNORE INTO device_chats (device_token, chat_id) VALUES (?, ?)', token, chatId)
    this.db.run('INSERT OR IGNORE INTO device_chats (device_token, chat_id) VALUES (?, ?)', token, '*')
    this.emit()
  }

  requestPair(chatId = '*'): { code: string; expiresAt: number } {
    const code = String(randomInt(100000, 1000000))
    const expiresAt = Date.now() + this.config.pairingTtlMs
    this.db.run('INSERT INTO pairings (code, chat_id, expires_at) VALUES (?, ?, ?)', code, chatId, expiresAt)
    this.emit()
    return { code, expiresAt }
  }

  currentPair(deviceToken?: string): { code: string | null; paired: boolean; deviceSuffix: string | null } {
    const row = this.db.get<Row>(
      'SELECT code FROM pairings WHERE claimed = 0 AND expires_at > ? ORDER BY expires_at DESC LIMIT 1',
      Date.now(),
    )
    return {
      code: row?.code ?? null,
      paired: deviceToken ? this.isPaired(deviceToken) : false,
      deviceSuffix: deviceToken ? this.getDeviceSuffix(deviceToken) : null,
    }
  }

  claimPair(code: string, deviceTokenOrSuffix: string): { ok: boolean; deviceToken: string | null } {
    const pairing = this.db.get<Row>(
      'SELECT code, chat_id, expires_at FROM pairings WHERE code = ? AND claimed = 0',
      code,
    )
    if (!pairing || Number(pairing.expires_at) < Date.now()) return { ok: false, deviceToken: null }
    const device = this.db.get<Row>(
      'SELECT token FROM devices WHERE token = ? OR suffix = ? ORDER BY token = ? DESC LIMIT 1',
      deviceTokenOrSuffix,
      deviceTokenOrSuffix.toUpperCase(),
      deviceTokenOrSuffix,
    )
    if (!device) return { ok: false, deviceToken: null }
    const token = String(device.token)
    this.db.run('UPDATE pairings SET claimed = 1 WHERE code = ?', code)
    this.pairDevice(token, String(pairing.chat_id ?? '*'))
    return { ok: true, deviceToken: token }
  }

  listDevices(): { token: string; suffix: string; paired: boolean; lastSeen: number }[] {
    return this.db.all<Row>('SELECT token, suffix, paired, last_seen FROM devices ORDER BY last_seen DESC').map((row) => ({
      token: String(row.token),
      suffix: String(row.suffix),
      paired: row.paired === 1,
      lastSeen: Number(row.last_seen),
    }))
  }

  getDeviceChatIds(token: string): string[] {
    return this.db.all<Row>(
      "SELECT chat_id FROM device_chats WHERE device_token = ? AND chat_id != '*' ORDER BY chat_id",
      token || 'unknown',
    ).map((row) => String(row.chat_id))
  }

  getDevicesForChat(chatId: string): string[] {
    return this.db.all<Row>(
      'SELECT DISTINCT device_token FROM device_chats WHERE chat_id = ? OR chat_id = ?',
      chatId,
      '*',
    ).map((row) => String(row.device_token))
  }

  addMessage(message: IncomingMessage, deviceToken?: string): Candidate | null {
    if (this.config.chatIds.length > 0 && !this.config.chatIds.includes(message.chatId)) return null
    const tokens = deviceToken
      ? [deviceToken]
      : this.db.all<Row>(
          'SELECT DISTINCT d.token FROM devices d LEFT JOIN device_chats dc ON dc.device_token = d.token WHERE dc.chat_id = ? OR dc.chat_id = ?',
          message.chatId,
          '*',
        ).map((row) => String(row.token))

    let first: Candidate | null = null
    for (const token of tokens) {
      this.ensureDevice(token)
      const evaluation = evaluateMessage(message, this.config.meHandle)
      const draft = makeDraft(message.text)
      const variants = variantsFor(message.text)
      const count = Number(this.db.get<Row>(
        'SELECT COUNT(*) AS n FROM messages WHERE device_token = ? AND chat_id = ?',
        token,
        message.chatId,
      )?.n ?? 0)
      const scopedId = `${message.id}:${token}`
      this.db.run(
        `INSERT INTO messages
          (id, device_token, chat_id, chat_title, sender, text, ts, reply_to_sender, status, score, reasons, draft, variants, draft_source, thread_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, 'template', ?)`,
        scopedId,
        token,
        message.chatId,
        message.chatTitle,
        message.sender,
        message.text,
        message.ts,
        message.replyToSender ?? '',
        evaluation.score,
        JSON.stringify(evaluation.reasons),
        draft,
        JSON.stringify(variants),
        count + 1,
      )
      const candidate = this.getCandidate(scopedId, token)
      if (candidate && !first) first = candidate
      if (detectMarketSignal(message.text)) void this.enrichMarket(scopedId, token)
      if (this.config.openRouterKey) void this.enrichDraft(scopedId, token)
    }
    this.emit()
    return first
  }

  private rowToCandidate(row: Row): Candidate {
    const message: IncomingMessage = {
      id: String(row.id),
      chatId: String(row.chat_id),
      chatTitle: String(row.chat_title),
      sender: String(row.sender),
      text: String(row.text),
      ts: Number(row.ts),
      replyToSender: row.reply_to_sender ? String(row.reply_to_sender) : undefined,
    }
    let variants: string[] = []
    try {
      variants = JSON.parse(String(row.variants || '[]')) as string[]
    } catch {
      variants = variantsFor(message.text)
    }
    if (variants.length === 0) variants = variantsFor(message.text)
    let market: MarketQuote | undefined
    try {
      const parsed = JSON.parse(String(row.market || 'null')) as MarketQuote | null
      if (parsed && Number.isFinite(parsed.price)) market = parsed
    } catch {
      market = undefined
    }
    return {
      id: message.id,
      message,
      score: Number(row.score),
      reasons: JSON.parse(String(row.reasons || '[]')) as string[],
      draft: withMarket(String(row.draft || variants[0]), market),
      variants: variants.map((variant) => withMarket(variant, market)),
      draftSource: row.draft_source === 'ai' ? 'ai' : 'template',
      threadCount: Number(row.thread_count || 1),
      market,
    }
  }

  private candidateForDevice(id: string, token: string): Candidate | null {
    const row = this.db.get<Row>(
      "SELECT * FROM messages WHERE id = ? AND device_token = ? AND status = 'pending'",
      id,
      token,
    )
    return row ? this.rowToCandidate(row) : null
  }

  getQueue(deviceToken: string): QueueResponse {
    const token = deviceToken || 'unknown'
    const suffix = this.ensureDevice(token)
    const rows = this.db.all<Row>(
      "SELECT * FROM messages WHERE device_token = ? AND status = 'pending' ORDER BY ts DESC LIMIT 100",
      token,
    )
    const messages = rows.map((row) => this.rowToCandidate(row).message)
    const ranked = selectMessages(messages, this.config.meHandle, 5)
    const byId = new Map(rows.map((row) => [String(row.id), row]))
    const candidates = ranked
      .map((item) => this.rowToCandidate(byId.get(item.message.id) as Row))
      .sort((a, b) => b.score - a.score)

    const counts = { pending: 0, sent: 0, dismissed: 0 }
    for (const row of this.db.all<Row>('SELECT status, COUNT(*) AS n FROM messages WHERE device_token = ? GROUP BY status', token)) {
      const status = String(row.status) as keyof typeof counts
      if (status in counts) counts[status] = Number(row.n)
    }
    counts.pending = candidates.length

    const digestRows = this.db.all<Row>(
      'SELECT chat_title, COUNT(*) AS n, MAX(ts) AS latest FROM messages WHERE device_token = ? GROUP BY chat_title ORDER BY latest DESC LIMIT 3',
      token,
    )
    const digest = digestRows.slice(0, 3).map((row) => `${String(row.chat_title)}: ${Number(row.n)} new`)

    return {
      paired: this.db.get<Row>('SELECT paired FROM devices WHERE token = ?', token)?.paired === 1,
      deviceId: token,
      deviceSuffix: suffix,
      mode: this.config.mode,
      candidates,
      digest,
      stats: counts,
    }
  }

  getCandidate(id: string, deviceToken: string): Candidate | undefined {
    return this.candidateForDevice(id, deviceToken) ?? undefined
  }

  draftFor(id: string, variant: Variant, deviceToken: string): string | null {
    const candidate = this.candidateForDevice(id, deviceToken)
    if (!candidate) return null
    if (variant === 'default') return candidate.draft
    return withMarket(makeDraft(candidate.message.text, variant), candidate.market)
  }

  private async enrichMarket(id: string, token: string): Promise<void> {
    const row = this.db.get<Row>('SELECT text FROM messages WHERE id = ? AND device_token = ?', id, token)
    if (!row) return
    const signal = detectMarketSignal(String(row.text))
    if (!signal) return
    const quote = await fetchQuote(signal.symbol, this.config.binanceBaseUrl, this.config.marketTtlMs)
    if (!quote) return
    const current = this.db.get<Row>('SELECT market FROM messages WHERE id = ? AND device_token = ?', id, token)
    if (!current || current.market) return
    this.db.run(
      'UPDATE messages SET market = ? WHERE id = ? AND device_token = ?',
      JSON.stringify(quote),
      id,
      token,
    )
    this.emit()
  }

  private async enrichDraft(id: string, token: string): Promise<void> {
    const row = this.db.get<Row>('SELECT * FROM messages WHERE id = ? AND device_token = ?', id, token)
    if (!row || !this.config.openRouterKey) return
    const context = this.db.all<Row>(
      'SELECT sender, text FROM messages WHERE device_token = ? AND chat_id = ? AND id != ? ORDER BY ts DESC LIMIT 4',
      token,
      String(row.chat_id),
      id,
    ).reverse().map((item) => `${String(item.sender)}: ${String(item.text)}`)
    const reply = await llmDraft(String(row.text), this.config.openRouterKey, this.config.openRouterModel, context)
    if (!reply) return
    const current = this.db.get<Row>('SELECT draft_source FROM messages WHERE id = ? AND device_token = ?', id, token)
    if (!current || current.draft_source === 'ai') return
    let variants: string[] = []
    try {
      variants = JSON.parse(String(row.variants || '[]')) as string[]
    } catch {
      variants = variantsFor(String(row.text))
    }
    this.db.run(
      'UPDATE messages SET draft = ?, variants = ?, draft_source = ?, thread_count = ? WHERE id = ? AND device_token = ?',
      reply,
      JSON.stringify([reply, ...variants.filter((item) => item !== reply).slice(0, 4)]),
      'ai',
      context.length + 1,
      id,
      token,
    )
    this.emit()
  }

  async redraft(id: string, deviceToken: string): Promise<string | null> {
    await this.enrichDraft(id, deviceToken)
    return this.draftFor(id, 'default', deviceToken)
  }

  markSent(id: string, text: string, via: string, providerMessageId: string, deviceToken: string): OutboxEntry | null {
    const candidate = this.candidateForDevice(id, deviceToken)
    if (!candidate) return null
    const entry: OutboxEntry = {
      id: `out-${Date.now()}-${id}`,
      itemId: id,
      chatId: candidate.message.chatId,
      text,
      ts: Date.now(),
      via,
      providerMessageId,
      undone: false,
    }
    this.db.run(
      `INSERT INTO outbox (id, device_token, item_id, chat_id, text, provider_message_id, via, ts)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      entry.id,
      deviceToken,
      entry.itemId,
      entry.chatId,
      entry.text,
      entry.providerMessageId,
      entry.via,
      entry.ts,
    )
    this.db.run("UPDATE messages SET status = 'sent' WHERE id = ? AND device_token = ?", id, deviceToken)
    this.emit()
    return entry
  }

  markDismissed(id: string, deviceToken: string): boolean {
    const candidate = this.candidateForDevice(id, deviceToken)
    if (!candidate) return false
    this.db.run("UPDATE messages SET status = 'dismissed' WHERE id = ? AND device_token = ?", id, deviceToken)
    this.emit()
    return true
  }

  getOutboxEntry(entryId: string, deviceToken: string): OutboxEntry | null {
    const row = this.db.get<Row>('SELECT * FROM outbox WHERE id = ? AND device_token = ?', entryId, deviceToken)
    return row ? this.mapOutbox(row) : null
  }

  private mapOutbox(row: Row): OutboxEntry {
    return {
      id: String(row.id),
      itemId: String(row.item_id),
      chatId: String(row.chat_id),
      text: String(row.text),
      ts: Number(row.ts),
      via: String(row.via),
      providerMessageId: String(row.provider_message_id ?? ''),
      undone: row.undone === 1,
    }
  }

  confirmUndo(entryId: string, deviceToken: string): boolean {
    const entry = this.getOutboxEntry(entryId, deviceToken)
    if (!entry || entry.undone) return false
    this.db.run('UPDATE outbox SET undone = 1 WHERE id = ? AND device_token = ?', entryId, deviceToken)
    this.db.run(
      "UPDATE messages SET status = 'pending' WHERE id = ? AND device_token = ?",
      entry.itemId,
      deviceToken,
    )
    this.emit()
    return true
  }

  outbox(deviceToken?: string): OutboxEntry[] {
    const rows = deviceToken
      ? this.db.all<Row>('SELECT * FROM outbox WHERE device_token = ? ORDER BY ts DESC', deviceToken)
      : this.db.all<Row>('SELECT * FROM outbox ORDER BY ts DESC')
    return rows.map((row) => this.mapOutbox(row))
  }

  pushVoice(text: string, deviceToken: string): VoiceEntry {
    const ts = Date.now()
    this.db.run('INSERT INTO voice (device_token, text, ts) VALUES (?, ?, ?)', deviceToken, text, ts)
    const id = Number(this.db.get<Row>('SELECT last_insert_rowid() AS id')?.id ?? 0)
    return { id, text, ts }
  }

  voiceSince(sinceTs: number, deviceToken: string): VoiceEntry[] {
    return this.db.all<Row>(
      'SELECT id, text, ts FROM voice WHERE device_token = ? AND ts > ? ORDER BY ts ASC LIMIT 20',
      deviceToken,
      sinceTs,
    ).map((row) => ({ id: Number(row.id), text: String(row.text), ts: Number(row.ts) }))
  }

  ensurePaperState(token: string): void {
    const safe = token || 'unknown'
    const count = Number(this.db.get<Row>(
      'SELECT COUNT(*) AS n FROM paper_positions WHERE device_token = ?', safe,
    )?.n ?? 0)
    if (count > 0) return
    const seed: PaperPosition[] = [
      { symbol: 'BTC', qty: 0.05, avgPrice: 58000 },
      { symbol: 'ETH', qty: 1.2, avgPrice: 3000 },
      { symbol: 'SOL', qty: 4, avgPrice: 140 },
    ]
    for (const position of seed) {
      this.db.run(
        'INSERT OR IGNORE INTO paper_positions (device_token, symbol, qty, avg_price) VALUES (?, ?, ?, ?)',
        safe, position.symbol, position.qty, position.avgPrice,
      )
    }
  }

  getPositions(token: string): PaperPosition[] {
    this.ensurePaperState(token)
    return this.db.all<Row>(
      'SELECT symbol, qty, avg_price FROM paper_positions WHERE device_token = ? ORDER BY symbol',
      token || 'unknown',
    ).map((row) => ({ symbol: String(row.symbol), qty: Number(row.qty), avgPrice: Number(row.avg_price) }))
  }

  saveInterpretation(token: string, symbol: string, prompt: string, metrics: BacktestMetrics, result: Interpretation): SavedInterpretation {
    const saved: SavedInterpretation = {
      id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol,
      prompt,
      metrics,
      result,
      ts: Date.now(),
    }
    this.db.run(
      `INSERT INTO interpretations (id, device_token, symbol, prompt, metrics, result, ts)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      saved.id, token || 'unknown', symbol, prompt, JSON.stringify(metrics), JSON.stringify(result), saved.ts,
    )
    this.emit()
    return saved
  }

  getInterpretation(id: string, token: string): SavedInterpretation | null {
    const row = this.db.get<Row>(
      'SELECT * FROM interpretations WHERE id = ? AND device_token = ?', id, token || 'unknown',
    )
    if (!row) return null
    return {
      id: String(row.id),
      symbol: String(row.symbol),
      prompt: String(row.prompt),
      metrics: JSON.parse(String(row.metrics)) as BacktestMetrics,
      result: JSON.parse(String(row.result)) as Interpretation,
      chosen: row.chosen ? String(row.chosen) : undefined,
      orderId: row.order_id ? String(row.order_id) : undefined,
      ts: Number(row.ts),
    }
  }

  private mapPositionPrice(token: string, symbol: string, price: number): void {
    // Kept as a hook for future price-aware position updates.
    void token; void symbol; void price
  }

  chooseOption(id: string, token: string, option: TradeOption, price: number): { order: PaperOrder | null; text: string } | null {
    const saved = this.getInterpretation(id, token)
    if (!saved || saved.chosen) return null
    const safe = token || 'unknown'
    if (option.action === 'wait' || option.action === 'alert') {
      this.db.run('UPDATE interpretations SET chosen = ? WHERE id = ? AND device_token = ?', option.id, id, safe)
      this.emit()
      return { order: null, text: `PAPER ${option.id} selected: ${option.label}` }
    }
    const order: PaperOrder = {
      id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol: saved.symbol,
      side: option.action === 'buy' ? 'BUY' : 'SELL',
      qty: option.qty,
      price,
      ts: Date.now(),
      undone: false,
    }
    this.db.run(
      'INSERT INTO paper_orders (id, device_token, symbol, side, qty, price, ts) VALUES (?, ?, ?, ?, ?, ?, ?)',
      order.id, safe, order.symbol, order.side, order.qty, order.price, order.ts,
    )
    const position = this.db.get<Row>(
      'SELECT qty, avg_price FROM paper_positions WHERE device_token = ? AND symbol = ?', safe, order.symbol,
    )
    const oldQty = Number(position?.qty ?? 0)
    const oldAvg = Number(position?.avg_price ?? price)
    const nextQty = order.side === 'BUY' ? oldQty + order.qty : Math.max(0, oldQty - order.qty)
    const nextAvg = order.side === 'BUY' && oldQty + order.qty > 0
      ? (oldQty * oldAvg + order.qty * price) / (oldQty + order.qty)
      : oldAvg
    this.db.run(
      'UPDATE paper_positions SET qty = ?, avg_price = ? WHERE device_token = ? AND symbol = ?',
      nextQty, nextAvg, safe, order.symbol,
    )
    this.db.run(
      'UPDATE interpretations SET chosen = ?, order_id = ? WHERE id = ? AND device_token = ?',
      option.id, order.id, id, safe,
    )
    this.mapPositionPrice(safe, order.symbol, price)
    this.emit()
    return {
      order,
      text: `PAPER ORDER ${order.side} ${order.qty} ${order.symbol} @ ${order.price.toFixed(2)}`,
    }
  }

  undoPaperOrder(orderId: string, token: string): PaperOrder | null {
    const row = this.db.get<Row>(
      'SELECT * FROM paper_orders WHERE id = ? AND device_token = ? AND undone = 0', orderId, token || 'unknown',
    )
    if (!row) return null
    const order: PaperOrder = {
      id: String(row.id), symbol: String(row.symbol), side: String(row.side),
      qty: Number(row.qty), price: Number(row.price), ts: Number(row.ts), undone: false,
    }
    const position = this.db.get<Row>(
      'SELECT qty, avg_price FROM paper_positions WHERE device_token = ? AND symbol = ?', token || 'unknown', order.symbol,
    )
    const oldQty = Number(position?.qty ?? 0)
    const oldAvg = Number(position?.avg_price ?? order.price)
    const nextQty = order.side === 'BUY' ? Math.max(0, oldQty - order.qty) : oldQty + order.qty
    const nextAvg = order.side === 'BUY' && nextQty > 0
      ? Math.max(0, (oldQty * oldAvg - order.qty * order.price) / nextQty)
      : oldAvg
    this.db.run(
      'UPDATE paper_positions SET qty = ?, avg_price = ? WHERE device_token = ? AND symbol = ?',
      nextQty, nextAvg, token || 'unknown', order.symbol,
    )
    this.db.run('UPDATE paper_orders SET undone = 1 WHERE id = ? AND device_token = ?', orderId, token || 'unknown')
    this.db.run('UPDATE interpretations SET chosen = NULL, order_id = NULL WHERE order_id = ? AND device_token = ?', orderId, token || 'unknown')
    this.emit()
    return { ...order, undone: true }
  }

  setAlert(token: string, symbol: string, direction: 'above' | 'below', thresholdPct: number): PriceAlert {
    const alert: PriceAlert = {
      id: `alert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol, direction, thresholdPct, armed: true, ts: Date.now(),
    }
    this.db.run(
      'INSERT INTO alerts (id, device_token, symbol, direction, threshold_pct, armed, ts) VALUES (?, ?, ?, ?, ?, 1, ?)',
      alert.id, token || 'unknown', symbol, direction, thresholdPct, alert.ts,
    )
    this.emit()
    return alert
  }

  getAlerts(token: string): PriceAlert[] {
    return this.db.all<Row>(
      'SELECT * FROM alerts WHERE device_token = ? AND armed = 1 ORDER BY ts DESC LIMIT 5', token || 'unknown',
    ).map((row) => ({
      id: String(row.id), symbol: String(row.symbol), direction: row.direction === 'above' ? 'above' : 'below',
      thresholdPct: Number(row.threshold_pct), armed: true, ts: Number(row.ts),
    }))
  }

  evaluateAlerts(token: string, changePctBySymbol: Record<string, number>): PriceAlert[] {
    const triggered: PriceAlert[] = []
    for (const alert of this.getAlerts(token)) {
      const change = changePctBySymbol[alert.symbol]
      if (!Number.isFinite(change)) continue
      if ((alert.direction === 'below' && change <= -Math.abs(alert.thresholdPct))
        || (alert.direction === 'above' && change >= Math.abs(alert.thresholdPct))) {
        this.db.run('UPDATE alerts SET armed = 0 WHERE id = ? AND device_token = ?', alert.id, token || 'unknown')
        triggered.push(alert)
      }
    }
    if (triggered.length > 0) this.emit()
    return triggered
  }
}
