import { timingSafeEqual } from 'node:crypto'
import type { Express, Request, Response } from 'express'
import type { AppConfig } from './types.js'
import type { Store } from './store.js'
import type { BacktestMetrics } from './backtest.js'

export interface McpDeps {
  backtest(symbol: string, interval: string, limit: number): Promise<BacktestMetrics>
  interpret(token: string, symbol: string, prompt: string, metrics: BacktestMetrics): Promise<unknown>
  quote(symbol: string): Promise<{ price: number } | null>
  notify(token: string, text: string): Promise<number>
}

interface ToolDefinition {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

const TOOLS: ToolDefinition[] = [
  {
    name: 'signal.session',
    description: 'Read the paper exchange session, positions, equity, PnL and armed alerts. Paper only.',
    inputSchema: { type: 'object', properties: { deviceId: { type: 'string' } }, additionalProperties: false },
  },
  {
    name: 'signal.backtest',
    description: 'Compute a deterministic SMA7/25 backtest from public Binance 15-minute candles.',
    inputSchema: {
      type: 'object',
      properties: {
        symbol: { type: 'string', default: 'BTC' },
        interval: { type: 'string', default: '15m' },
        limit: { type: 'number', default: 96 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'signal.interpret',
    description: 'Turn computed metrics into one short reading and three paper options A/B/C.',
    inputSchema: {
      type: 'object',
      properties: {
        deviceId: { type: 'string' },
        symbol: { type: 'string' },
        prompt: { type: 'string' },
        metrics: { type: 'object' },
      },
      required: ['metrics'],
      additionalProperties: false,
    },
  },
  {
    name: 'signal.options.choose',
    description: 'Choose option A, B or C and place a reversible paper order. No real trades.',
    inputSchema: {
      type: 'object',
      properties: {
        deviceId: { type: 'string' },
        id: { type: 'string', description: 'Interpretation id' },
        option: { type: 'string', enum: ['A', 'B', 'C'] },
      },
      required: ['id', 'option'],
      additionalProperties: false,
    },
  },
  {
    name: 'signal.paper.undo',
    description: 'Cancel a paper order and restore the previous position. No real trades.',
    inputSchema: {
      type: 'object',
      properties: { deviceId: { type: 'string' }, orderId: { type: 'string' } },
      required: ['orderId'],
      additionalProperties: false,
    },
  },
  {
    name: 'signal.alert.arm',
    description: 'Arm a paper price alert that notifies Telegram and the G2 digest.',
    inputSchema: {
      type: 'object',
      properties: {
        deviceId: { type: 'string' },
        symbol: { type: 'string' },
        direction: { type: 'string', enum: ['above', 'below'] },
        thresholdPct: { type: 'number' },
      },
      required: ['symbol', 'direction', 'thresholdPct'],
      additionalProperties: false,
    },
  },
  {
    name: 'signal.notify',
    description: 'Send a short brief or alert to the paired Telegram chat. No trades.',
    inputSchema: {
      type: 'object',
      properties: {
        deviceId: { type: 'string' },
        text: { type: 'string', maxLength: 800 },
      },
      required: ['text'],
      additionalProperties: false,
    },
  },
]

function secretMatches(given: string, expected: string): boolean {
  if (!given || !expected) return false
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

function ok(id: unknown, result: unknown) {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    result: {
      content: [{ type: 'text', text: JSON.stringify(result) }],
      structuredContent: result,
      isError: false,
    },
  }
}

function fail(id: unknown, code: number, message: string) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } }
}

export function registerMcpRoute(app: Express, config: AppConfig, store: Store, deps: McpDeps): void {
  app.get('/mcp', (_req: Request, res: Response) => {
    if (!config.paperclipSecret) {
      res.status(404).json({ error: 'MCP is not configured' })
      return
    }
    res.json({ name: 'signal-mcp', version: '1.0.0', transport: 'http-json-rpc', tools: TOOLS.map((tool) => tool.name) })
  })

  app.post('/mcp', async (req: Request, res: Response) => {
    if (!config.paperclipSecret) {
      res.status(404).json(fail(req.body?.id, -32000, 'MCP is not configured'))
      return
    }
    const supplied = String(req.header('x-paperclip-secret') ?? '')
    const bearer = String(req.header('authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (!secretMatches(supplied || bearer, config.paperclipSecret)) {
      res.status(401).json(fail(req.body?.id, -32001, 'Unauthorized'))
      return
    }

    const body = req.body as { jsonrpc?: string; id?: unknown; method?: string; params?: Record<string, unknown> }
    if (body?.jsonrpc !== '2.0' || !body.method) {
      res.status(400).json(fail(body?.id, -32600, 'Invalid JSON-RPC request'))
      return
    }

    const { id, method, params = {} } = body
    const args = (params.arguments ?? {}) as Record<string, unknown>
    const token = String(args.deviceId ?? params.deviceId ?? 'paperclip')

    try {
      if (method === 'initialize') {
        res.json(ok(id, {
          protocolVersion: '2025-06-18',
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'signal-mcp', version: '1.0.0' },
          instructions: 'Paper-only exchange tools. Never place real trades.',
        }))
        return
      }
      if (method === 'ping' || method === 'notifications/initialized') {
        res.json(ok(id, {}))
        return
      }
      if (method === 'tools/list') {
        res.json(ok(id, { tools: TOOLS }))
        return
      }
      if (method !== 'tools/call') {
        res.status(404).json(fail(id, -32601, `Unknown method: ${method}`))
        return
      }

      const name = String(params.name ?? '')
      if (name === 'signal.session') {
        const positions = store.getPositions(token)
        res.json(ok(id, {
          token,
          positions,
          alerts: store.getAlerts(token),
          equity: Math.round(positions.reduce((sum, p) => sum + p.qty * p.avgPrice, 0) * 100) / 100,
        }))
        return
      }
      if (name === 'signal.backtest') {
        const symbol = String(args.symbol ?? 'BTC').toUpperCase()
        const interval = String(args.interval ?? '15m')
        const limit = Number(args.limit ?? 96)
        res.json(ok(id, await deps.backtest(symbol, interval, limit)))
        return
      }
      if (name === 'signal.interpret') {
        const metrics = args.metrics as BacktestMetrics
        if (!metrics || !Number.isFinite(metrics.simulatedPct)) {
          res.status(400).json(fail(id, -32602, 'metrics are required'))
          return
        }
        const symbol = String(args.symbol ?? 'BTC').toUpperCase()
        const prompt = String(args.prompt ?? `Interpret ${symbol}`).slice(0, 300)
        res.json(ok(id, await deps.interpret(token, symbol, prompt, metrics)))
        return
      }
      if (name === 'signal.options.choose') {
        const interpretationId = String(args.id ?? '')
        const saved = store.getInterpretation(interpretationId, token)
        if (!saved) {
          res.status(404).json(fail(id, -32004, 'Unknown interpretation'))
          return
        }
        const optionId = String(args.option ?? 'B').toUpperCase()
        const option = saved.result.options.find((item) => item.id === optionId)
        if (!option) {
          res.status(400).json(fail(id, -32602, 'Unknown option'))
          return
        }
        const quote = await deps.quote(saved.symbol).catch(() => null)
        const price = quote?.price ?? saved.metrics.lastPrice
        const chosen = store.chooseOption(interpretationId, token, option, price)
        if (!chosen) {
          res.status(409).json(fail(id, -32009, 'Option already chosen'))
          return
        }
        await deps.notify(token, chosen.text)
        res.json(ok(id, chosen))
        return
      }
      if (name === 'signal.paper.undo') {
        const order = store.undoPaperOrder(String(args.orderId ?? ''), token)
        if (!order) {
          res.status(404).json(fail(id, -32004, 'Paper order not found or already undone'))
          return
        }
        await deps.notify(token, `PAPER CANCELLED · ${order.side} ${order.qty} ${order.symbol} · position restored`)
        res.json(ok(id, { ok: true, order }))
        return
      }
      if (name === 'signal.alert.arm') {
        const symbol = String(args.symbol ?? 'BTC').toUpperCase()
        const direction = String(args.direction ?? 'below') === 'above' ? 'above' : 'below'
        const thresholdPct = Math.abs(Number(args.thresholdPct ?? 3))
        if (!Number.isFinite(thresholdPct) || thresholdPct <= 0) {
          res.status(400).json(fail(id, -32602, 'thresholdPct is required'))
          return
        }
        const alert = store.setAlert(token, symbol, direction, thresholdPct)
        await deps.notify(token, `Signal ALERT ARMED · ${symbol} ${direction} ${thresholdPct}%`)
        res.json(ok(id, { ok: true, alert }))
        return
      }
      if (name === 'signal.notify') {
        const text = String(args.text ?? '').trim().slice(0, 800)
        if (!text) {
          res.status(400).json(fail(id, -32602, 'text is required'))
          return
        }
        const sent = await deps.notify(token, text)
        res.json(ok(id, { ok: true, sent }))
        return
      }
      res.status(404).json(fail(id, -32601, `Unknown tool: ${name}`))
    } catch (error) {
      res.status(502).json(fail(id, -32000, error instanceof Error ? error.message : 'Tool failed'))
    }
  })
}
