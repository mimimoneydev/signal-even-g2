// Backend-only end-to-end smoke test. No simulator or G2 hardware required.
// Run: SIGNAL_BACKEND=http://127.0.0.1:8787 node scripts/smoke.mjs
const base = (process.env.SIGNAL_BACKEND ?? 'http://127.0.0.1:8787').replace(/\/$/, '')
const device = process.env.SIGNAL_DEVICE ?? 'smoke-device'
const failures = []

async function call(path, body = {}, method = 'POST') {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`${path} -> ${response.status}: ${text}`)
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

const health = await call('/health', {}, 'GET')
if (!health.ok) throw new Error('health check failed')

if (process.env.PAPERCLIP_SECRET) {
  const mcp = await fetch(`${base}/mcp`, { headers: { 'x-paperclip-secret': process.env.PAPERCLIP_SECRET } })
  if (!mcp.ok) failures.push(`MCP endpoint returned ${mcp.status}`)
}
if (health.mode !== 'mock') console.log(`note: mode=${health.mode}; demo endpoints may be disabled`)

await call('/api/demo/reset')
const session0 = await call(`/api/session?deviceId=${encodeURIComponent(device)}`, {}, 'GET')
if (!session0.positions?.length) failures.push('paper session is empty')

const pairing = await call('/api/pair/request', { deviceId: device, chatId: 'smoke-chat' })
if (!pairing.code) failures.push('pair request returned no code')
await call('/api/pair/claim', { code: pairing.code, deviceToken: device })

const metrics = await call('/api/backtest', { deviceId: device, symbol: 'BTC', interval: '15m', limit: 96 })
if (!Number.isFinite(metrics.simulatedPct)) failures.push('backtest metrics missing')

const interpretation = await call('/api/interpret', {
  deviceId: device,
  symbol: 'BTC',
  prompt: 'smoke test',
  metrics,
})
if (!interpretation.id || !interpretation.result?.options?.length) failures.push('interpretation missing')

const chosen = await call(`/api/options/${interpretation.id}/choose`, { deviceId: device, option: 'A' })
if (!chosen.order?.id) failures.push('paper order was not created')

const undone = await call('/api/paper/undo', { deviceId: device, orderId: chosen.order?.id })
if (!undone.ok) failures.push('paper undo failed')

await call('/api/alerts', { deviceId: device, symbol: 'SOL', direction: 'below', thresholdPct: 3 })
const telegram = await call(`/api/demo/telegram?deviceId=${encodeURIComponent(device)}`, {}, 'GET')
const texts = (telegram.sent ?? []).map((item) => String(item.text)).join('\n')
for (const needle of ['Signal AI', 'PAPER ORDER', 'PAPER CANCELLED', 'Signal ALERT ARMED']) {
  if (!texts.includes(needle)) failures.push(`Telegram outbox missing: ${needle}`)
}

const stt = await fetch(`${base}/api/stt`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: '{}',
})
if (![400, 501, 502].includes(stt.status)) failures.push(`unexpected /api/stt status ${stt.status}`)

console.log(`health: ${JSON.stringify(health)}`)
console.log(`positions: ${session0.positions?.length ?? 0} · backtest: ${metrics.simulatedPct}% · telegram messages: ${telegram.sent?.length ?? 0}`)
if (failures.length) {
  console.error(`FAILED: ${failures.join('; ')}`)
  process.exitCode = 1
} else {
  console.log('PASS: session -> pair -> backtest -> interpret -> paper order -> undo -> alert -> telegram')
}
