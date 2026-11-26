import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const BACKEND = process.env.SIGNAL_BACKEND ?? 'http://localhost:8787'
const SIMULATOR = process.env.SIGNAL_SIMULATOR ?? 'http://127.0.0.1:9898'
const FRAMES = path.resolve('docs/futures-frames')
const CHAT = 'demo-chat'

const startedAt = Date.now()
const elapsed = (): string => `${((Date.now() - startedAt) / 1000).toFixed(1)}s`

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function post(url: string, body: unknown = {}): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

async function backend(pathname: string, body: unknown = {}, method = 'POST'): Promise<any> {
  const response = method === 'GET'
    ? await fetch(`${BACKEND}${pathname}`)
    : await post(`${BACKEND}${pathname}`, body)
  if (!response.ok) throw new Error(`${pathname} failed: ${response.status}`)
  return response.json()
}

async function input(action: string): Promise<void> {
  const response = await post(`${SIMULATOR}/api/input`, { action })
  if (!response.ok) throw new Error(`simulator input ${action} failed: ${response.status}`)
  await wait(900)
}

async function capture(name: string, holdMs: number, label: string): Promise<void> {
  const response = await fetch(`${SIMULATOR}/api/screenshot/glasses`)
  if (!response.ok) throw new Error(`screenshot failed: ${response.status}`)
  await writeFile(path.join(FRAMES, name), Buffer.from(await response.arrayBuffer()))
  console.log(`[${elapsed()}] ${label} -> ${name}`)
  await wait(holdMs)
}

async function main(): Promise<void> {
  await mkdir(FRAMES, { recursive: true })

  const health = await (await fetch(`${BACKEND}/health`)).json()
  const ping = await (await fetch(`${SIMULATOR}/api/ping`)).text()
  if (!health.ok || ping !== 'pong') throw new Error('Start the backend and simulator first')
  if (health.mode !== 'mock') throw new Error('This demo requires TELEGRAM_MODE=mock')

  await backend('/api/demo/reset')
  await wait(1200)
  const devices = await backend('/api/demo/devices', {}, 'GET')
  const device = String(devices.devices[0]?.token ?? 'g2-demo')
  await backend(`/api/session?deviceId=${encodeURIComponent(device)}`, {}, 'GET')

  const pairing = await backend('/api/pair/request', { deviceId: device, chatId: CHAT })
  await backend('/api/pair/claim', { code: pairing.code, deviceToken: device })
  await wait(2200)
  await capture('00-session.png', 8000, 'paper session with live Binance prices')

  await input('click')
  await capture('01-backtest.png', 10000, 'deterministic SMA backtest')

  await input('click')
  await capture('02-ai-options.png', 13000, 'AI reading and three selectable options')

  await input('click')
  await capture('03-paper-order.png', 4000, 'paper order sent to Telegram')

  await input('click')
  await capture('04-paper-undone.png', 8000, 'paper order cancelled and position restored')

  await backend('/api/alerts', {
    deviceId: device,
    symbol: 'SOL',
    direction: 'below',
    thresholdPct: 3,
  })
  await input('long_press')
  await input('long_press_release')
  await capture('05-alert-digest.png', 10000, 'armed alert in the digest')

  await backend('/api/demo/say', {
    deviceId: device,
    text: 'backtest ETH and give me options',
  })
  await wait(1800)
  await capture('06-voice-command.png', 16000, 'spoken command becomes fresh ETH options')

  const telegram = await backend(`/api/demo/telegram?deviceId=${encodeURIComponent(device)}`, {}, 'GET')
  const texts = (telegram.sent ?? []).map((item: any) => String(item.text)).join('\n')
  const session = await backend(`/api/session?deviceId=${encodeURIComponent(device)}`, {}, 'GET')
  const failures: string[] = []
  if (!texts.includes('Signal AI · BTC')) failures.push('options were not sent to Telegram')
  if (!texts.includes('PAPER ORDER')) failures.push('paper order was not sent to Telegram')
  if (!texts.includes('PAPER CANCELLED')) failures.push('cancellation was not sent to Telegram')
  if (!texts.includes('Signal ALERT ARMED')) failures.push('alert was not sent to Telegram')
  if (!session.positions?.length) failures.push('paper session is empty')

  console.log(`[${elapsed()}] Frames written to ${FRAMES}`)
  console.log(`[${elapsed()}] Telegram messages: ${telegram.sent?.length ?? 0}`)
  console.log(`[${elapsed()}] Paper positions: ${session.positions?.length ?? 0}`)
  if (failures.length > 0) {
    console.error(`FAILED: ${failures.join('; ')}`)
    process.exitCode = 1
  } else {
    console.log('PASS: session -> backtest -> options -> paper order -> undo -> alert -> voice')
  }
}

void main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
