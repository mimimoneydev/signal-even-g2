import { createSignalServer } from './app.js'
import { loadConfig } from './config.js'
import { Store } from './store.js'
import { createAdapter } from './telegram.js'

const config = loadConfig()
const store = new Store(config, config.dbFile)
const adapter = createAdapter(config, store)
const { server } = createSignalServer(config, store, adapter)

server.listen(config.port, () => {
  console.log(`Signal backend listening on http://localhost:${config.port}`)
  console.log(`Telegram mode: ${config.mode} · pairing: POST /api/pair/request`)
  if (config.mode === 'mock') console.log(`Demo page: http://localhost:${config.port}/`)
})
