// [LỚP 3C: AUDIO] - Âm thanh Procedural tổng hợp trực tiếp bằng Web Audio API (0ms, không cần file ngoài)
// + cổng ghi đè tùy chọn qua Howler.js (public/audio/*.mp3|ogg) + lưu Mute/Volume vào localStorage.
import { Howl } from 'howler'
import type { GameEngine } from '../engine/GameEngine'

export type SoundEffectName =
  | 'cannon'
  | 'rocket'
  | 'tesla'
  | 'railgun'
  | 'harpoon'
  | 'torpedo'
  | 'explosion'
  | 'splash'
  | 'coin'
  | 'build'
  | 'upgrade'
  | 'sell'
  | 'wave'
  | 'boss_alert'
  | 'win'
  | 'lose'

const AUDIO_STORAGE_KEY = 'river-siege-3d:audio'

interface StoredAudioSettings {
  muted: boolean
  volume: number
  bgmMuted?: boolean
  bgmVolume?: number
}

export class SoundManager {
  private ctx: AudioContext | null = null
  private noiseBuffer: AudioBuffer | null = null
  private muted = false
  private volume = 0.6
  private bgmMuted = false
  private bgmVolume = 0.25
  private ambientSource: AudioBufferSourceNode | null = null
  private ambientGain: GainNode | null = null
  private unlocked = false
  private readonly overrides = new Map<SoundEffectName, Howl>()
  private readonly lastPlayedAt = new Map<SoundEffectName, number>()
  private readonly listeners = new Set<() => void>()

  constructor() {
    this.loadSettings()
    this.installUnlockHandlers()
  }

  // --- Cài đặt Volume / Mute ------------------------------------------------

  isMuted(): boolean {
    return this.muted
  }

  getVolume(): number {
    return this.volume
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    this.syncAmbientGain()
    this.saveSettings()
    this.notify()
  }

  toggleMute(): void {
    this.setMuted(!this.muted)
  }

  setVolume(v: number): void {
    const clamped = Math.max(0, Math.min(1, v))
    this.volume = clamped
    if (clamped > 0 && this.muted) this.muted = false
    this.syncAmbientGain()
    this.saveSettings()
    this.notify()
  }

  isBgmMuted(): boolean {
    return this.bgmMuted
  }

  getBgmVolume(): number {
    return this.bgmVolume
  }

  toggleBgmMute(): void {
    this.bgmMuted = !this.bgmMuted
    this.syncAmbientGain()
    this.saveSettings()
    this.notify()
  }

  setBgmVolume(v: number): void {
    const clamped = Math.max(0, Math.min(1, v))
    this.bgmVolume = clamped
    if (clamped > 0 && this.bgmMuted) this.bgmMuted = false
    this.syncAmbientGain()
    this.saveSettings()
    this.notify()
  }

  /** Đăng ký nhận thông báo khi UI đổi Mute/Volume. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private notify(): void {
    for (const fn of this.listeners) fn()
  }

  /**
   * Cổng mở rộng: ghi đè bất kỳ hiệu ứng nào bằng file âm thanh thực tế (.mp3/.ogg)
   * trong `public/audio/` thông qua Howler.js.
   */
  registerOverride(name: SoundEffectName, src: string[]): void {
    const prev = this.overrides.get(name)
    prev?.unload()
    this.overrides.set(name, new Howl({ src, preload: true, volume: this.volume }))
  }

  // --- Gắn trực tiếp vào GameEngine qua Event Hooks -------------------------

  attach(engine: GameEngine): () => void {
    const offHooks = engine.registerHooks({
      onTurretFire: (turret) => {
        if (turret.defId === 'rocket_turret') this.play('rocket')
        else if (turret.defId === 'tesla_tower') this.play('tesla')
        else if (turret.defId === 'railgun') this.play('railgun')
        else this.play('cannon')
      },
      onShipDestroyed: (_ship, rewardGold) => {
        this.play('explosion')
        this.play('splash')
        if (rewardGold > 0) this.play('coin')
      },
      onTrapTriggered: (trap) => {
        if (trap.defId === 'naval_mine') {
          this.play('explosion')
          this.play('splash')
        } else if (trap.defId === 'harpoon_station') {
          this.play('harpoon')
        } else if (trap.defId === 'torpedo_launcher') {
          this.play('torpedo')
        } else {
          this.play('splash')
        }
      },
      onTurretChanged: (action) => {
        if (action === 'upgrade') this.play('upgrade')
        else if (action === 'sell') this.play('sell')
        else this.play('build')
      },
      onWaveStart: () => {
        this.play('wave')
      },
      onGameOver: (result) => {
        this.play(result === 'win' ? 'win' : 'lose')
      },
    })

    const offFireShip = engine.events.on('FIRE_SHIP_EXPLODED', () => {
      this.play('explosion')
      this.play('splash')
    })

    const offArtillery = engine.events.on('ARTILLERY_IMPACT', () => {
      this.play('explosion')
    })

    const offBoss = engine.events.on('BOSS_SPAWNED', () => {
      this.play('boss_alert')
    })

    return () => {
      offHooks()
      offFireShip()
      offArtillery()
      offBoss()
    }
  }

  // --- Phát hiệu ứng --------------------------------------------------------

  play(name: SoundEffectName): void {
    if (this.muted || this.volume <= 0.001) return

    // Giới hạn tần suất tránh vỡ tiếng khi nhiều ụ súng khai hỏa cùng 1 frame
    const nowMs = performance.now()
    const minGap = name === 'cannon' || name === 'tesla' || name === 'coin' ? 55 : 40
    const prev = this.lastPlayedAt.get(name) ?? 0
    if (nowMs - prev < minGap) return
    this.lastPlayedAt.set(name, nowMs)

    // Ưu tiên file .mp3/.ogg đã đăng ký qua Howler.js nếu có
    const custom = this.overrides.get(name)
    if (custom && custom.state() === 'loaded') {
      custom.volume(this.volume)
      custom.play()
      return
    }

    const ctx = this.ensureContext()
    if (!ctx || ctx.state !== 'running') return

    switch (name) {
      case 'cannon':
        this.synthCannon(ctx)
        break
      case 'rocket':
        this.synthRocket(ctx)
        break
      case 'tesla':
        this.synthTesla(ctx)
        break
      case 'railgun':
        this.synthRailgun(ctx)
        break
      case 'harpoon':
        this.synthHarpoon(ctx)
        break
      case 'torpedo':
        this.synthTorpedo(ctx)
        break
      case 'explosion':
        this.synthExplosion(ctx)
        break
      case 'splash':
        this.synthSplash(ctx)
        break
      case 'coin':
        this.synthCoin(ctx)
        break
      case 'build':
        this.synthBuild(ctx, false)
        break
      case 'upgrade':
        this.synthBuild(ctx, true)
        break
      case 'sell':
        this.synthCoin(ctx)
        break
      case 'wave':
        this.synthWaveHorn(ctx)
        break
      case 'boss_alert':
        this.synthBossAlert(ctx)
        break
      case 'win':
        this.synthFanfare(ctx, true)
        break
      case 'lose':
        this.synthFanfare(ctx, false)
        break
    }
  }

  // --- Bộ tổng hợp Web Audio API (Procedural Synth) -------------------------

  private gainNode(ctx: AudioContext, level: number): GainNode {
    const g = ctx.createGain()
    g.gain.setValueAtTime(level * this.volume, ctx.currentTime)
    g.connect(ctx.destination)
    return g
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer
    }
    const len = Math.floor(ctx.sampleRate * 1.2)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    this.noiseBuffer = buf
    return buf
  }

  private synthCannon(ctx: AudioContext): void {
    const t = ctx.currentTime
    // Cú đấm trầm đại bác
    const osc = ctx.createOscillator()
    const g = this.gainNode(ctx, 0.36)
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(165, t)
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.18)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2)
    osc.connect(g)
    osc.start(t)
    osc.stop(t + 0.21)

    // Tiếng thuốc súng nổ gọn
    const src = ctx.createBufferSource()
    src.buffer = this.getNoiseBuffer(ctx)
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(950, t)
    filter.frequency.exponentialRampToValueAtTime(180, t + 0.16)
    const ng = this.gainNode(ctx, 0.22)
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.17)
    src.connect(filter)
    filter.connect(ng)
    src.start(t)
    src.stop(t + 0.18)
  }

  private synthRocket(ctx: AudioContext): void {
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.getNoiseBuffer(ctx)
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 2.2
    filter.frequency.setValueAtTime(420, t)
    filter.frequency.exponentialRampToValueAtTime(1900, t + 0.22)
    const g = this.gainNode(ctx, 0.24)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26)
    src.connect(filter)
    filter.connect(g)
    src.start(t)
    src.stop(t + 0.27)
  }

  private synthTesla(ctx: AudioContext): void {
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = this.gainNode(ctx, 0.16)
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(920, t)
    osc.frequency.setValueAtTime(580, t + 0.03)
    osc.frequency.setValueAtTime(1240, t + 0.06)
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.14)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15)
    osc.connect(g)
    osc.start(t)
    osc.stop(t + 0.16)
  }

  private synthRailgun(ctx: AudioContext): void {
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = this.gainNode(ctx, 0.34)
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(520, t)
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.28)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3)
    osc.connect(g)
    osc.start(t)
    osc.stop(t + 0.31)
  }

  private synthHarpoon(ctx: AudioContext): void {
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = this.gainNode(ctx, 0.22)
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(640, t)
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.14)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16)
    osc.connect(g)
    osc.start(t)
    osc.stop(t + 0.17)
  }

  private synthTorpedo(ctx: AudioContext): void {
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.getNoiseBuffer(ctx)
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 3.0
    filter.frequency.setValueAtTime(280, t)
    filter.frequency.exponentialRampToValueAtTime(860, t + 0.28)
    const g = this.gainNode(ctx, 0.26)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.32)
    src.connect(filter)
    filter.connect(g)
    src.start(t)
    src.stop(t + 0.34)
  }

  private synthBossAlert(ctx: AudioContext): void {
    const t = ctx.currentTime
    const freqs = [98.0, 146.83] // Còi báo động Boss trầm vang G2 + D3
    for (const freq of freqs) {
      const osc = ctx.createOscillator()
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 480
      const g = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(freq, t)
      osc.frequency.linearRampToValueAtTime(freq * 0.92, t + 1.15)
      g.gain.setValueAtTime(0.001, t)
      g.gain.linearRampToValueAtTime(0.22 * this.volume, t + 0.18)
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.2)
      osc.connect(filter)
      filter.connect(g)
      g.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 1.24)
    }
  }

  private synthExplosion(ctx: AudioContext): void {
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = this.gainNode(ctx, 0.42)
    osc.type = 'sine'
    osc.frequency.setValueAtTime(110, t)
    osc.frequency.exponentialRampToValueAtTime(24, t + 0.42)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.45)
    osc.connect(g)
    osc.start(t)
    osc.stop(t + 0.46)

    const src = ctx.createBufferSource()
    src.buffer = this.getNoiseBuffer(ctx)
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(750, t)
    filter.frequency.exponentialRampToValueAtTime(90, t + 0.48)
    const ng = this.gainNode(ctx, 0.32)
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.5)
    src.connect(filter)
    filter.connect(ng)
    src.start(t)
    src.stop(t + 0.52)
  }

  private synthSplash(ctx: AudioContext): void {
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.getNoiseBuffer(ctx)
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 1.4
    filter.frequency.setValueAtTime(1100, t)
    filter.frequency.exponentialRampToValueAtTime(360, t + 0.28)
    const g = this.gainNode(ctx, 0.18)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3)
    src.connect(filter)
    filter.connect(g)
    src.start(t)
    src.stop(t + 0.32)
  }

  private synthCoin(ctx: AudioContext): void {
    const t = ctx.currentTime
    const notes = [987.77, 1318.51] // B5 -> E6 leng keng
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, t + i * 0.065)
      g.gain.setValueAtTime(0.16 * this.volume, t + i * 0.065)
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.065 + 0.22)
      osc.connect(g)
      g.connect(ctx.destination)
      osc.start(t + i * 0.065)
      osc.stop(t + i * 0.065 + 0.24)
    })
  }

  private synthBuild(ctx: AudioContext, isUpgrade: boolean): void {
    const t = ctx.currentTime
    const freqs = isUpgrade ? [440, 554.37, 659.25] : [260, 390]
    freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq, t + i * 0.06)
      g.gain.setValueAtTime(0.2 * this.volume, t + i * 0.06)
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.16)
      osc.connect(g)
      g.connect(ctx.destination)
      osc.start(t + i * 0.06)
      osc.stop(t + i * 0.06 + 0.18)
    })
  }

  private synthWaveHorn(ctx: AudioContext): void {
    const t = ctx.currentTime
    const freqs = [146.83, 220.0] // Còi hơi nước trầm ấm D3 + A3
    for (const freq of freqs) {
      const osc = ctx.createOscillator()
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 650
      const g = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(freq * 0.96, t)
      osc.frequency.linearRampToValueAtTime(freq, t + 0.14)
      g.gain.setValueAtTime(0.001, t)
      g.gain.linearRampToValueAtTime(0.15 * this.volume, t + 0.12)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.85)
      osc.connect(filter)
      filter.connect(g)
      g.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.88)
    }
  }

  private synthFanfare(ctx: AudioContext, won: boolean): void {
    const t = ctx.currentTime
    const notes = won ? [392.0, 523.25, 659.25, 783.99] : [293.66, 261.63, 233.08, 196.0]
    notes.forEach((freq, i) => {
      const start = t + i * (won ? 0.12 : 0.18)
      const dur = i === notes.length - 1 ? 0.65 : 0.24
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = won ? 'triangle' : 'sawtooth'
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = won ? 2200 : 700
      osc.frequency.setValueAtTime(freq, start)
      g.gain.setValueAtTime(0.18 * this.volume, start)
      g.gain.exponentialRampToValueAtTime(0.001, start + dur)
      osc.connect(filter)
      filter.connect(g)
      g.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + dur + 0.02)
    })
  }

  // --- Mở khóa AudioContext (tương thích iOS/Safari) & lưu localStorage -----

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AudioCtx) return null
      this.ctx = new AudioCtx()
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume()
    }
    return this.ctx
  }

  private ensureAmbientRiver(ctx: AudioContext): void {
    if (this.ambientSource) return
    const src = ctx.createBufferSource()
    src.buffer = this.getNoiseBuffer(ctx)
    src.loop = true

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 340

    const gain = ctx.createGain()
    gain.gain.value = this.effectiveBgmLevel()
    src.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    src.start()

    this.ambientSource = src
    this.ambientGain = gain
  }

  private effectiveBgmLevel(): number {
    if (this.muted || this.bgmMuted || this.bgmVolume <= 0.001) return 0
    return this.bgmVolume * 0.08
  }

  private syncAmbientGain(): void {
    if (!this.ambientGain || !this.ctx) return
    this.ambientGain.gain.setTargetAtTime(this.effectiveBgmLevel(), this.ctx.currentTime, 0.08)
  }

  private installUnlockHandlers(): void {
    if (typeof window === 'undefined') return
    const unlock = () => {
      if (this.unlocked) return
      const ctx = this.ensureContext()
      if (ctx) {
        this.unlocked = true
        this.ensureAmbientRiver(ctx)
        window.removeEventListener('pointerdown', unlock)
        window.removeEventListener('keydown', unlock)
        window.removeEventListener('touchstart', unlock)
      }
    }
    window.addEventListener('pointerdown', unlock, { passive: true })
    window.addEventListener('keydown', unlock, { passive: true })
    window.addEventListener('touchstart', unlock, { passive: true })
  }

  private loadSettings(): void {
    try {
      const raw = window.localStorage.getItem(AUDIO_STORAGE_KEY)
      if (!raw) return
      const parsed = JSON.parse(raw) as Partial<StoredAudioSettings>
      if (typeof parsed.muted === 'boolean') this.muted = parsed.muted
      if (typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)) {
        this.volume = Math.max(0, Math.min(1, parsed.volume))
      }
      if (typeof parsed.bgmMuted === 'boolean') this.bgmMuted = parsed.bgmMuted
      if (typeof parsed.bgmVolume === 'number' && Number.isFinite(parsed.bgmVolume)) {
        this.bgmVolume = Math.max(0, Math.min(1, parsed.bgmVolume))
      }
    } catch {
      // Bỏ qua nếu trình duyệt chặn localStorage
    }
  }

  private saveSettings(): void {
    try {
      const payload: StoredAudioSettings = {
        muted: this.muted,
        volume: this.volume,
        bgmMuted: this.bgmMuted,
        bgmVolume: this.bgmVolume,
      }
      window.localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(payload))
    } catch {
      // Bỏ qua
    }
  }
}

export const soundManager = new SoundManager()
