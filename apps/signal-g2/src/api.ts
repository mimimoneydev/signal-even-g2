import type {
  G2Backtest,
  G2Interpretation,
  G2Option,
  G2Queue,
  G2Session,
  Variant,
} from './types.js'

const BASE = (import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:8787'

function deviceId(): string {
  try {
    const existing = localStorage.getItem('signal-device-id')
    if (existing) return existing
    const created = `g2-${Math.random().toString(36).slice(2, 10)}`
    localStorage.setItem('signal-device-id', created)
    return created
  } catch {
    return 'g2-demo'
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const body = (await response.json()) as { error?: string }
      if (body.error) message = body.error
    } catch {
      // keep the generic message
    }
    throw new Error(message)
  }
  return (await response.json()) as T
}

function post<T>(path: string, body: unknown = {}): Promise<T> {
  return request<T>(path, { method: 'POST', body: JSON.stringify(body) })
}

export interface DraftResponse {
  text: string
  variants: string[]
  draftSource: 'ai' | 'template'
  threadCount: number
}

export class SignalApi {
  readonly id = deviceId()
  readonly base = BASE

  private withDevice(extra: Record<string, unknown> = {}): Record<string, unknown> {
    return { deviceId: this.id, ...extra }
  }

  queue(): Promise<G2Queue> {
    return request<G2Queue>(`/api/queue?deviceId=${encodeURIComponent(this.id)}`)
  }

  session(): Promise<G2Session> {
    return request<G2Session>(`/api/session?deviceId=${encodeURIComponent(this.id)}`)
  }

  backtest(symbol: string): Promise<G2Backtest> {
    return post('/api/backtest', this.withDevice({ symbol, interval: '15m', limit: 96 }))
  }

  interpret(symbol: string, prompt: string, metrics: G2Backtest): Promise<G2Interpretation> {
    return post('/api/interpret', this.withDevice({ symbol, prompt, metrics }))
  }

  choose(interpretationId: string, option: G2Option): Promise<{ ok: boolean; order?: { id: string }; text: string }> {
    return post(`/api/options/${encodeURIComponent(interpretationId)}/choose`, this.withDevice({ option: option.id }))
  }

  undoPaper(orderId: string): Promise<{ ok: boolean }> {
    return post('/api/paper/undo', this.withDevice({ orderId }))
  }

  alert(symbol: string, direction: 'above' | 'below', thresholdPct: number): Promise<{ ok: boolean }> {
    return post('/api/alerts', this.withDevice({ symbol, direction, thresholdPct }))
  }

  draft(id: string, variant: Variant): Promise<DraftResponse> {
    return post(`/api/items/${encodeURIComponent(id)}/draft`, this.withDevice({ variant }))
  }

  redraft(id: string): Promise<{ text: string; draftSource: 'ai' | 'template' }> {
    return post(`/api/items/${encodeURIComponent(id)}/redraft`, this.withDevice())
  }

  send(id: string, text: string, via: 'tap' | 'ring' | 'voice'): Promise<{
    ok: boolean
    entry: { id: string; undone: boolean }
  }> {
    return post(`/api/items/${encodeURIComponent(id)}/send`, this.withDevice({ text, via }))
  }

  undo(entryId: string): Promise<{ ok: boolean }> {
    return post('/api/undo', this.withDevice({ entryId }))
  }

  dismiss(id: string): Promise<{ ok: boolean }> {
    return post(`/api/items/${encodeURIComponent(id)}/dismiss`, this.withDevice())
  }

  say(text: string): Promise<{ variant: Variant; entry: { id: number } }> {
    return post('/api/demo/say', this.withDevice({ text }))
  }

  voiceSince(sinceTs: number): Promise<{ entries: { id: number; text: string; ts: number }[] }> {
    return request(`/api/demo/voice?since=${sinceTs}&deviceId=${encodeURIComponent(this.id)}`)
  }

  stt(pcmBase64: string): Promise<{ text: string; variant: Variant }> {
    return post('/api/stt', this.withDevice({ pcm: pcmBase64 }))
  }

  requestPair(chatId = '*'): Promise<{ code: string; expiresAt: number }> {
    return post('/api/pair/request', this.withDevice({ chatId }))
  }

  currentPair(): Promise<{ code: string | null; paired: boolean; deviceSuffix: string | null }> {
    return request(`/api/pair/current?deviceId=${encodeURIComponent(this.id)}`)
  }

  demoPair(): Promise<{ paired: boolean; deviceId: string; deviceSuffix: string }> {
    return post('/api/demo/pair', this.withDevice())
  }

  onQueue(
    callback: (queue: G2Queue) => void,
    onVoice?: (entries: { id: number; text: string; ts: number }[]) => void,
    onDebug?: (message: string) => void,
    onReset?: () => void,
  ): () => void {
    let socket: WebSocket | null = null
    let retry: ReturnType<typeof setTimeout> | undefined
    let stopped = false

    const connect = () => {
      if (stopped) return
      try {
        const url = BASE.replace(/^http/, 'ws')
        socket = new WebSocket(`${url}/ws?deviceId=${encodeURIComponent(this.id)}`)
        socket.onopen = () => onDebug?.('ws open')
        socket.onerror = () => onDebug?.('ws error')
        socket.onmessage = (event) => {
          try {
            const payload = JSON.parse(String(event.data)) as {
              type?: string
              data?: G2Queue
              entries?: { id: number; text: string; ts: number }[]
            }
            if (payload.type === 'queue' && payload.data) callback(payload.data)
            if (payload.type === 'voice' && payload.entries) onVoice?.(payload.entries)
            if (payload.type === 'reset-view') onReset?.()
          } catch {
            // ignore malformed frames
          }
        }
        socket.onclose = () => {
          if (!stopped) retry = setTimeout(connect, 2000)
        }
      } catch {
        retry = setTimeout(connect, 2000)
      }
    }

    connect()
    const poll = setInterval(() => {
      void this.queue().then(callback).catch(() => undefined)
    }, 2500)

    return () => {
      stopped = true
      clearInterval(poll)
      if (retry) clearTimeout(retry)
      socket?.close()
    }
  }
}
