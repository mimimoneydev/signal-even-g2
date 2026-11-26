import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite'

const require = createRequire(import.meta.url)
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: typeof DatabaseSyncType }

export class SignalDb {
  private db: DatabaseSyncType

  constructor(file = ':memory:') {
    if (file !== ':memory:') mkdirSync(path.dirname(path.resolve(file)), { recursive: true })
    this.db = new DatabaseSync(file)
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS devices (
        token TEXT PRIMARY KEY,
        suffix TEXT NOT NULL,
        paired INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        last_seen INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pairings (
        code TEXT PRIMARY KEY,
        chat_id TEXT NOT NULL DEFAULT '*',
        expires_at INTEGER NOT NULL,
        claimed INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS device_chats (
        device_token TEXT NOT NULL,
        chat_id TEXT NOT NULL,
        PRIMARY KEY (device_token, chat_id)
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        device_token TEXT NOT NULL,
        chat_id TEXT NOT NULL,
        chat_title TEXT NOT NULL,
        sender TEXT NOT NULL,
        text TEXT NOT NULL,
        ts INTEGER NOT NULL,
        reply_to_sender TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        score INTEGER NOT NULL DEFAULT 0,
        reasons TEXT NOT NULL DEFAULT '[]',
        draft TEXT NOT NULL DEFAULT '',
        variants TEXT NOT NULL DEFAULT '[]',
        draft_source TEXT NOT NULL DEFAULT 'template',
        thread_count INTEGER NOT NULL DEFAULT 1
      );
      CREATE INDEX IF NOT EXISTS messages_device_status ON messages(device_token, status);

      CREATE TABLE IF NOT EXISTS outbox (
        id TEXT PRIMARY KEY,
        device_token TEXT NOT NULL,
        item_id TEXT NOT NULL,
        chat_id TEXT NOT NULL,
        text TEXT NOT NULL,
        provider_message_id TEXT NOT NULL DEFAULT '',
        via TEXT NOT NULL,
        ts INTEGER NOT NULL,
        undone INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS outbox_device ON outbox(device_token, ts);

      CREATE TABLE IF NOT EXISTS voice (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_token TEXT NOT NULL,
        text TEXT NOT NULL,
        ts INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS voice_device_ts ON voice(device_token, ts);

      CREATE TABLE IF NOT EXISTS paper_positions (
        device_token TEXT NOT NULL,
        symbol TEXT NOT NULL,
        qty REAL NOT NULL,
        avg_price REAL NOT NULL,
        PRIMARY KEY (device_token, symbol)
      );

      CREATE TABLE IF NOT EXISTS paper_orders (
        id TEXT PRIMARY KEY,
        device_token TEXT NOT NULL,
        symbol TEXT NOT NULL,
        side TEXT NOT NULL,
        qty REAL NOT NULL,
        price REAL NOT NULL,
        ts INTEGER NOT NULL,
        undone INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS paper_orders_device ON paper_orders(device_token, ts);

      CREATE TABLE IF NOT EXISTS alerts (
        id TEXT PRIMARY KEY,
        device_token TEXT NOT NULL,
        symbol TEXT NOT NULL,
        direction TEXT NOT NULL,
        threshold_pct REAL NOT NULL,
        armed INTEGER NOT NULL DEFAULT 1,
        ts INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS alerts_device ON alerts(device_token, armed);

      CREATE TABLE IF NOT EXISTS interpretations (
        id TEXT PRIMARY KEY,
        device_token TEXT NOT NULL,
        symbol TEXT NOT NULL,
        prompt TEXT NOT NULL,
        metrics TEXT NOT NULL,
        result TEXT NOT NULL,
        chosen TEXT,
        order_id TEXT,
        ts INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS interpretations_device ON interpretations(device_token, ts);
    `)
    const columns = this.all<{ name: string }>('PRAGMA table_info(messages)')
    if (!columns.some((column) => column.name === 'market')) {
      this.db.exec("ALTER TABLE messages ADD COLUMN market TEXT NOT NULL DEFAULT ''")
    }
  }

  all<T = Record<string, unknown>>(sql: string, ...params: (string | number)[]): T[] {
    return this.db.prepare(sql).all(...params) as T[]
  }

  get<T = Record<string, unknown>>(sql: string, ...params: (string | number)[]): T | undefined {
    return this.db.prepare(sql).get(...params) as T | undefined
  }

  run(sql: string, ...params: (string | number)[]): void {
    this.db.prepare(sql).run(...params)
  }

  reset(): void {
    for (const table of ['interpretations', 'alerts', 'paper_orders', 'paper_positions', 'voice', 'outbox', 'messages', 'device_chats', 'pairings', 'devices']) {
      this.run(`DELETE FROM ${table}`)
    }
  }

  close(): void {
    this.db.close()
  }
}
