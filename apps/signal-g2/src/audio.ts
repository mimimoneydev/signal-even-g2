import { AudioInputSource, type EvenAppBridge } from '@evenrealities/even_hub_sdk'
import type { SignalApi } from './api.js'
import type { Variant } from './types.js'

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  const step = 0x8000
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step))
  }
  return btoa(binary)
}

export class VoiceInput {
  private chunks: Uint8Array[] = []
  private active = false

  constructor(private bridge: EvenAppBridge | null, private api: SignalApi) {}

  get listening(): boolean {
    return this.active
  }

  async start(): Promise<boolean> {
    if (!this.bridge) return false
    this.chunks = []
    this.active = true
    await this.bridge.audioControl(true, AudioInputSource.Glasses)
    return true
  }

  pushPcm(pcm: Uint8Array): void {
    if (this.active) this.chunks.push(pcm.slice())
  }

  async stop(): Promise<{ text: string; variant: Variant } | null> {
    if (!this.active) return null
    this.active = false
    await this.bridge?.audioControl(false)
    if (this.chunks.length === 0) return null
    const total = this.chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0)
    const merged = new Uint8Array(total)
    let offset = 0
    for (const chunk of this.chunks) {
      merged.set(chunk, offset)
      offset += chunk.byteLength
    }
    this.chunks = []
    try {
      return await this.api.stt(toBase64(merged))
    } catch {
      return null
    }
  }
}
