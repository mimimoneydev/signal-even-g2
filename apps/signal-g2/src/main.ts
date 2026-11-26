import {
  CreateStartUpPageContainer,
  OsEventTypeList,
  TextContainerProperty,
  TextContainerUpgrade,
  waitForEvenAppBridge,
  type EvenAppBridge,
  type EvenHubEvent,
} from '@evenrealities/even_hub_sdk'
import { SignalApi } from './api.js'
import { VoiceInput } from './audio.js'
import { formatScreen, type ScreenState } from './screens.js'
import type { G2Backtest, G2Interpretation, G2Queue, G2Session } from './types.js'

const api = new SignalApi()
const micEnabled = (import.meta.env.VITE_ENABLE_MIC as string | undefined) !== 'false'

let bridge: EvenAppBridge | null = null
let voice: VoiceInput
let ready = false
let state: ScreenState = { kind: 'boot' }
let session: G2Session | null = null
let queue: G2Queue | null = null
let sessionIndex = 0
let metrics: G2Backtest | null = null
let interpretation: G2Interpretation | null = null
let optionIndex = 0
let orderId = ''
let orderText = ''
let commandPrompt = 'Interpret the backtest'
let paperGeneration = 0
let lastVoiceTs = 0

function eventTypeOf(envelope?: { eventType?: OsEventTypeList }): OsEventTypeList | null {
  if (!envelope) return null
  return envelope.eventType ?? OsEventTypeList.CLICK_EVENT
}

function set(next: ScreenState): void {
  state = next
  void render()
}

function debug(message: string): void {
  const element = document.getElementById('debug')
  if (element) element.textContent = `${message} | voice:${lastVoiceTs}`
}

async function render(): Promise<void> {
  const text = formatScreen(state)
  const element = document.getElementById('app')
  if (element) element.textContent = text
  if (bridge && ready) {
    try {
      await bridge.textContainerUpgrade(
        new TextContainerUpgrade({ containerID: 1, containerName: 'main', content: text }),
      )
    } catch {
      // The bridge can briefly drop frames while the WebView is backgrounded.
    }
  }
}

async function refresh(): Promise<void> {
  try {
    session = await api.session()
    sessionIndex = Math.min(sessionIndex, Math.max(0, session.positions.length - 1))
    set({ kind: 'session', session, index: sessionIndex })
  } catch (error) {
    set({ kind: 'error', message: error instanceof Error ? error.message : 'Backend unavailable' })
  }
}

function currentSymbol(): string {
  return session?.positions[sessionIndex]?.symbol ?? 'BTC'
}

async function runBacktest(symbol = currentSymbol()): Promise<void> {
  try {
    metrics = await api.backtest(symbol)
    set({ kind: 'backtest', metrics, symbol })
  } catch (error) {
    set({ kind: 'error', message: error instanceof Error ? error.message : 'Backtest failed' })
  }
}

async function runInterpret(prompt = commandPrompt): Promise<void> {
  try {
    if (!metrics) await runBacktest()
    if (!metrics) return
    interpretation = await api.interpret(metrics.symbol, prompt, metrics)
    optionIndex = 0
    set({ kind: 'aioptions', interpretation, index: optionIndex })
  } catch (error) {
    set({ kind: 'error', message: error instanceof Error ? error.message : 'Interpretation failed' })
  }
}

async function handleCommand(text: string): Promise<void> {
  const clean = text.trim()
  if (!clean) return
  commandPrompt = clean
  const symbol = clean.match(/\b(BTC|ETH|SOL|BNB)\b/i)?.[1]?.toUpperCase() ?? currentSymbol()
  try {
    metrics = await api.backtest(symbol)
    interpretation = await api.interpret(symbol, clean, metrics)
    optionIndex = 0
    set({ kind: 'aioptions', interpretation, index: optionIndex })
  } catch (error) {
    set({ kind: 'error', message: error instanceof Error ? error.message : 'Command failed' })
  }
}

async function sendPaperOption(): Promise<void> {
  if (!interpretation || !metrics) return
  const option = interpretation.result.options[optionIndex]
  try {
    const response = await api.choose(interpretation.id, option)
    orderId = response.order?.id ?? ''
    orderText = response.text
    const generation = ++paperGeneration
    set({ kind: 'paperorder', text: orderText, orderId, canUndo: Boolean(orderId) })
    setTimeout(() => {
      if (state.kind === 'paperorder' && generation === paperGeneration) {
        set({ ...state, canUndo: false })
      }
    }, 3000)
    setTimeout(() => {
      if (state.kind === 'paperorder' && generation === paperGeneration) void refresh()
    }, 6500)
  } catch (error) {
    set({ kind: 'error', message: error instanceof Error ? error.message : 'Paper order failed' })
  }
}

async function undoPaper(): Promise<void> {
  if (!orderId) {
    await refresh()
    return
  }
  paperGeneration += 1
  try {
    await api.undoPaper(orderId)
    set({ kind: 'paperundone', text: orderText })
    setTimeout(() => {
      if (state.kind === 'paperundone') void refresh()
    }, 2200)
  } catch (error) {
    set({ kind: 'error', message: error instanceof Error ? error.message : 'Undo failed' })
  }
}

async function showDigest(): Promise<void> {
  const lines = session?.alerts.map((alert) => `${alert.symbol} ${alert.direction} ${alert.thresholdPct}%`)
    ?? queue?.digest
    ?? ['No alerts armed']
  set({ kind: 'digest', lines: lines.length > 0 ? lines : ['No alerts armed'] })
}

async function activate(): Promise<void> {
  switch (state.kind) {
    case 'session':
      await runBacktest()
      break
    case 'backtest':
      await runInterpret()
      break
    case 'aioptions':
    case 'confirm':
      await sendPaperOption()
      break
    case 'paperorder':
      await undoPaper()
      break
    case 'paperundone':
    case 'digest':
    case 'error':
      await refresh()
      break
    default:
      await refresh()
  }
}

async function next(): Promise<void> {
  if (state.kind === 'session' && session && session.positions.length > 1) {
    sessionIndex = (sessionIndex + 1) % session.positions.length
    set({ kind: 'session', session, index: sessionIndex })
    return
  }
  if (state.kind === 'aioptions' && interpretation) {
    optionIndex = (optionIndex + 1) % interpretation.result.options.length
    set({ kind: 'aioptions', interpretation, index: optionIndex })
  }
}

async function skip(): Promise<void> {
  if (state.kind === 'aioptions' || state.kind === 'confirm' || state.kind === 'backtest') {
    await refresh()
  }
}

async function onLongPress(): Promise<void> {
  if (micEnabled) {
    const started = await voice.start()
    if (started) {
      set({ kind: 'listening' })
      return
    }
  }
  await showDigest()
}

async function onLongPressRelease(): Promise<void> {
  if (!voice.listening) return
  const result = await voice.stop()
  if (result) await handleCommand(result.text)
  else await showDigest()
}

function handleEvent(event: EvenHubEvent): void {
  const sys = event.sysEvent
  const text = event.textEvent
  const sysType = eventTypeOf(sys)
  const textType = eventTypeOf(text)

  if (event.audioEvent?.audioPcm) voice.pushPcm(event.audioEvent.audioPcm)

  if (sysType === OsEventTypeList.DOUBLE_CLICK_EVENT || textType === OsEventTypeList.DOUBLE_CLICK_EVENT) {
    void bridge?.shutDownPageContainer(1)
    return
  }
  if (sysType === OsEventTypeList.LONG_PRESS_EVENT) {
    void onLongPress()
    return
  }
  if (sysType === OsEventTypeList.LONG_PRESS_RELEASE_EVENT) {
    void onLongPressRelease()
    return
  }
  if (sysType === OsEventTypeList.SCROLL_BOTTOM_EVENT || textType === OsEventTypeList.SCROLL_BOTTOM_EVENT) {
    void next()
    return
  }
  if (sysType === OsEventTypeList.SCROLL_TOP_EVENT || textType === OsEventTypeList.SCROLL_TOP_EVENT) {
    void skip()
    return
  }
  if (sysType === OsEventTypeList.CLICK_EVENT || textType === OsEventTypeList.CLICK_EVENT) {
    void activate()
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ])
}

async function boot(): Promise<void> {
  bridge = await withTimeout(waitForEvenAppBridge(), 4000)
  voice = new VoiceInput(bridge, api)
  if (bridge) {
    await bridge.createStartUpPageContainer(
      new CreateStartUpPageContainer({
        containerTotalNum: 1,
        textObject: [
          new TextContainerProperty({
            xPosition: 0,
            yPosition: 0,
            width: 576,
            height: 288,
            borderWidth: 0,
            paddingLength: 6,
            containerID: 1,
            containerName: 'main',
            content: 'SIGNAL\nStarting session...',
            isEventCapture: 1,
          }),
        ],
      }),
    )
    bridge.onEvenHubEvent(handleEvent)
    ready = true
  } else {
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') void activate()
      if (event.key === 'ArrowDown') void next()
      if (event.key === 'ArrowUp') void skip()
      if (event.key === 'd') void showDigest()
    })
  }

  api.onQueue(
    (nextQueue) => {
      queue = nextQueue
    },
    (entries) => {
      for (const entry of entries) {
        if (entry.ts <= lastVoiceTs) continue
        lastVoiceTs = entry.ts
        void handleCommand(entry.text)
      }
    },
    debug,
    () => {
      sessionIndex = 0
      metrics = null
      interpretation = null
      optionIndex = 0
      paperGeneration += 1
      lastVoiceTs = 0
      set({ kind: 'boot' })
      void refresh()
    },
  )

  await refresh()
  await render()
}

void boot()
