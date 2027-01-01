import { SoundBits } from '../engine/soundEvents';

export const UiCueBits = {
  SELL: 1 << 0,
  UPGRADE: 1 << 1,
  DISCOVERY: 1 << 2,
  GATE_CLOSE: 1 << 3,
  GATE_OPEN: 1 << 4,
  HW_PLACE: 1 << 5,
  HW_REMOVE: 1 << 6,
} as const;

export const ALL_UI_CUE_BITS =
  UiCueBits.SELL |
  UiCueBits.UPGRADE |
  UiCueBits.DISCOVERY |
  UiCueBits.GATE_CLOSE |
  UiCueBits.GATE_OPEN |
  UiCueBits.HW_PLACE |
  UiCueBits.HW_REMOVE;

const ALL_PHYSICS_BITS =
  SoundBits.POWDER_FALL |
  SoundBits.POWDER_LAND_SOLID |
  SoundBits.POWDER_LAND_POWDER |
  SoundBits.POWDER_LAND_LIQUID |
  SoundBits.POWDER_SIFT_POWDER |
  SoundBits.LIQUID_FALL |
  SoundBits.LIQUID_LAND_SOLID |
  SoundBits.LIQUID_LAND_LIQUID |
  SoundBits.LIQUID_LAND_POWDER |
  SoundBits.REACT_LIQ_LIQ_GAS |
  SoundBits.REACT_GAS_GAS |
  SoundBits.REACT_TO_LIQUID |
  SoundBits.REACT_TO_POWDER |
  SoundBits.REACT_TO_SOLID |
  SoundBits.DROP_CHARGE |
  SoundBits.AURA_TRANSMUTE |
  SoundBits.RIFT_TELEPORT |
  SoundBits.PLANT_GROW;

interface BedChannel {
  bit: number;
  gain: GainNode;
  baseLevel: number;
  isFalling?: boolean;
}

/**
 * Procedural Web Audio sound engine for `dust`.
 * - Zero external audio assets (pure Web Audio synthesis)
 * - Every physics & reaction sound is a frequency-separated continuous bed normalized
 *   by 1/sqrt(N) so Phase 4 factories stay cohesive, warm, and uncluttered
 * - Subtle UI feedback cues (sell, discovery, upgrade, gate toggle, hardware place/remove)
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bedBus: GainNode | null = null;
  private accentBus: GainNode | null = null;
  private powderFallFilter: BiquadFilterNode | null = null;
  private beds: BedChannel[] = [];

  private enabled = true;
  private volume = 0.7;
  private initialized = false;
  private hidden = false;
  private debugMask = 0;
  private mutedBits = 0;
  private mutedUiBits = 0;

  private lastSellTime = -999;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.applyMasterGain();
    if (!enabled) {
      this.silencePhysics();
    }
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.7));
    this.applyMasterGain();
  }

  /** Must be called from a user gesture (pointerdown / keydown) to unlock Web Audio */
  unlock(): void {
    if (!this.enabled || this.hidden) return;
    if (!this.ensureContext()) return;
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  setPageHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (!this.ctx) return;
    if (hidden) {
      this.silencePhysics();
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (this.enabled && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  /** Smoothly fades all continuous physics beds to silence (e.g., on Pause or world switch) */
  silencePhysics(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < this.beds.length; i++) {
      this.beds[i].gain.gain.setTargetAtTime(0, now, 0.045);
    }
  }

  /**
   * Feeds the accumulated `SoundBits` mask from recent simulation ticks.
   * Quantity-independent: each active bit drives at most one gentle bed or gated accent.
   */
  updatePhysics(mask: number): void {
    if (this.debugMask !== 0) return;
    this.applyPhysicsMask(mask);
  }

  /**
   * Isolates a specific `SoundBits` mask for the Sound Debug Panel so held buttons
   * audition cleanly even while a simulation is running or paused.
   */
  setDebugMask(mask: number): void {
    this.debugMask = mask;
    if (mask !== 0) {
      this.unlock();
      this.applyPhysicsMask(mask);
    } else {
      this.applyPhysicsMask(0);
    }
  }

  setMutedBits(mask: number): void {
    this.mutedBits = mask;
    if (this.debugMask === 0) {
      this.applyPhysicsMask(0);
    }
  }

  getMutedBits(): number {
    return this.mutedBits;
  }

  /** Clears individual mutes only when every physics & UI sound is muted; preserves partial mutes. */
  unmuteAllIfAllMuted(): void {
    const allPhysMuted = (this.mutedBits & ALL_PHYSICS_BITS) === ALL_PHYSICS_BITS;
    const allUiMuted = (this.mutedUiBits & ALL_UI_CUE_BITS) === ALL_UI_CUE_BITS;
    if (allPhysMuted && allUiMuted) {
      this.mutedBits = 0;
      this.mutedUiBits = 0;
    }
  }

  private applyPhysicsMask(mask: number): void {
    if (!this.enabled || this.hidden || !this.ctx || this.ctx.state !== 'running') {
      return;
    }

    const effectiveMask = mask & ~this.mutedBits;
    const now = this.ctx.currentTime;
    const dropCharged = (effectiveMask & SoundBits.DROP_CHARGE) !== 0;
    const hasImpactOrReact =
      (effectiveMask &
        ~(
          SoundBits.POWDER_FALL |
          SoundBits.DROP_CHARGE |
          SoundBits.LIQUID_FALL |
          SoundBits.RIFT_TELEPORT
        )) !==
      0;

    // Effective bed mask: DROP_CHARGE intensifies POWDER_FALL instead of playing a separate chime
    const effectiveBedMask = dropCharged ? effectiveMask | SoundBits.POWDER_FALL : effectiveMask;

    let activeBeds = 0;
    for (let i = 0; i < this.beds.length; i++) {
      if ((effectiveBedMask & this.beds[i].bit) !== 0) {
        activeBeds++;
      }
    }

    // Automatic RMS factory normalization: 1 / sqrt(N) prevents late-game noise buildup
    const busScale = activeBeds > 1 ? 1 / Math.sqrt(activeBeds) : 1;
    if (this.bedBus) {
      this.bedBus.gain.setTargetAtTime(busScale, now, 0.08);
    }

    for (let i = 0; i < this.beds.length; i++) {
      const bed = this.beds[i];
      const isActive = (effectiveBedMask & bed.bit) !== 0;
      const duck = bed.isFalling && hasImpactOrReact ? 0.48 : 1;
      const chargeBoost = bed.bit === SoundBits.POWDER_FALL && dropCharged ? 1.85 : 1;
      const target = isActive ? bed.baseLevel * duck * chargeBoost : 0;
      const tau = isActive ? 0.05 : 0.14;
      bed.gain.gain.setTargetAtTime(target, now, tau);
    }

    if (this.powderFallFilter) {
      this.powderFallFilter.frequency.setTargetAtTime(
        dropCharged ? 5800 : 4400,
        now,
        0.06
      );
    }
  }

  setMutedUiBits(mask: number): void {
    this.mutedUiBits = mask;
  }

  getMutedUiBits(): number {
    return this.mutedUiBits;
  }

  // --- Subtle UI & Milestone Feedback Cues ---

  playSell(): void {
    if (this.mutedUiBits & UiCueBits.SELL) return;
    const ctx = this.readyForUi();
    if (!ctx || !this.accentBus) return;
    const now = ctx.currentTime;
    // Cooldown-gated and ultra-soft so spamming Sell never competes with gameplay physics sounds
    if (now - this.lastSellTime < 0.15) return;
    this.lastSellTime = now;
    const jitter = 0.97 + Math.random() * 0.06;
    this.playChirp(ctx, now, 390 * jitter, 465 * jitter, 0.042, 0.022, 'sine');
  }

  playDiscovery(): void {
    if (this.mutedUiBits & UiCueBits.DISCOVERY) return;
    const ctx = this.readyForUi();
    if (!ctx || !this.accentBus) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, 523.25, 0.05, 0.16, 'triangle');
    this.playTone(ctx, now + 0.07, 659.25, 0.055, 0.2, 'sine');
    this.playTone(ctx, now + 0.14, 1046.5, 0.06, 0.32, 'sine');
  }

  playUpgrade(): void {
    if (this.mutedUiBits & UiCueBits.UPGRADE) return;
    const ctx = this.readyForUi();
    if (!ctx || !this.accentBus) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, 587.33, 0.055, 0.13, 'sine');
    this.playTone(ctx, now + 0.065, 880.0, 0.065, 0.22, 'triangle');
  }

  playGateToggle(closed: boolean): void {
    if (this.mutedUiBits & (closed ? UiCueBits.GATE_CLOSE : UiCueBits.GATE_OPEN)) return;
    const ctx = this.readyForUi();
    if (!ctx || !this.accentBus) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    const startHz = closed ? 340 : 390;
    const endHz = closed ? 210 : 540;
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(endHz, now + 0.055);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.07, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    osc.connect(g);
    g.connect(this.accentBus);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playHardwarePlace(): void {
    if (this.mutedUiBits & UiCueBits.HW_PLACE) return;
    const ctx = this.readyForUi();
    if (!ctx || !this.accentBus) return;
    const now = ctx.currentTime;
    this.playChirp(ctx, now, 420, 580, 0.05, 0.055, 'sine');
  }

  playHardwareRemove(): void {
    if (this.mutedUiBits & UiCueBits.HW_REMOVE) return;
    const ctx = this.readyForUi();
    if (!ctx || !this.accentBus) return;
    const now = ctx.currentTime;
    this.playChirp(ctx, now, 420, 290, 0.05, 0.055, 'sine');
  }

  // --- Internal Web Audio Graph Setup ---

  private readyForUi(): AudioContext | null {
    if (!this.enabled || this.hidden) return null;
    if (!this.ensureContext() || !this.ctx) return null;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private ensureContext(): boolean {
    if (this.initialized && this.ctx) return true;
    if (typeof window === 'undefined') return false;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.enabled ? this.volume : 0;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.008;
      compressor.release.value = 0.14;

      const warmthLp = ctx.createBiquadFilter();
      warmthLp.type = 'lowpass';
      warmthLp.frequency.value = 7200;
      warmthLp.Q.value = 0.6;

      const bedBus = ctx.createGain();
      bedBus.gain.value = 1;

      const accentBus = ctx.createGain();
      accentBus.gain.value = 1;

      bedBus.connect(warmthLp);
      warmthLp.connect(compressor);
      accentBus.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.masterGain = masterGain;
      this.bedBus = bedBus;
      this.accentBus = accentBus;

      const pinkBuf = this.createPinkNoiseBuffer(ctx, 3.0);
      const granularBuf = this.createGranularNoiseBuffer(ctx, 3.0);
      const bubbleBuf = this.createFluidNoiseBuffer(ctx, 3.0);
      const crackleBuf = this.createCrackleBedBuffer(ctx, 3.0);

      // Powder beds (high-mid crisp band)
      this.powderFallFilter = this.addNoiseBed(
        ctx,
        pinkBuf,
        SoundBits.POWDER_FALL,
        'bandpass',
        4400,
        2.2,
        0.042,
        true
      );
      this.addNoiseBed(ctx, granularBuf, SoundBits.POWDER_LAND_SOLID, 'bandpass', 3400, 2.8, 0.095);
      this.addNoiseBed(ctx, granularBuf, SoundBits.POWDER_LAND_POWDER, 'bandpass', 1750, 2.0, 0.085);
      this.addNoiseBed(ctx, bubbleBuf, SoundBits.POWDER_LAND_LIQUID, 'bandpass', 1150, 2.6, 0.036);
      this.addNoiseBed(ctx, granularBuf, SoundBits.POWDER_SIFT_POWDER, 'bandpass', 2450, 3.4, 0.065);

      // Liquid beds (subtle warm low-mid band)
      this.addNoiseBed(ctx, bubbleBuf, SoundBits.LIQUID_FALL, 'bandpass', 700, 2.4, 0.03, true);
      this.addNoiseBed(ctx, bubbleBuf, SoundBits.LIQUID_LAND_SOLID, 'bandpass', 960, 2.5, 0.045);
      this.addNoiseBed(ctx, bubbleBuf, SoundBits.LIQUID_LAND_LIQUID, 'bandpass', 520, 3.0, 0.042);
      this.addNoiseBed(ctx, pinkBuf, SoundBits.LIQUID_LAND_POWDER, 'lowpass', 440, 1.2, 0.038);

      // Phase-change beds (airy gas, subtle simmer, mineral settle, ice crackle)
      this.addNoiseBed(ctx, pinkBuf, SoundBits.REACT_LIQ_LIQ_GAS, 'bandpass', 3200, 1.8, 0.075);
      this.addNoiseBed(ctx, pinkBuf, SoundBits.REACT_GAS_GAS, 'bandpass', 2650, 3.2, 0.07);
      this.addNoiseBed(ctx, bubbleBuf, SoundBits.REACT_TO_LIQUID, 'bandpass', 620, 3.2, 0.034);
      this.addNoiseBed(ctx, granularBuf, SoundBits.REACT_TO_POWDER, 'bandpass', 1450, 2.2, 0.075);
      this.addNoiseBed(ctx, crackleBuf, SoundBits.REACT_TO_SOLID, 'bandpass', 4200, 2.8, 0.052);

      // World 2 & 3 special beds (aura crinkle, distant-wind rift, leafy plant growth)
      this.addNoiseBed(ctx, crackleBuf, SoundBits.AURA_TRANSMUTE, 'bandpass', 2850, 2.0, 0.038);
      this.addRiftWindBed(ctx, pinkBuf);
      this.addNoiseBed(ctx, pinkBuf, SoundBits.PLANT_GROW, 'bandpass', 2100, 3.0, 0.036);

      this.initialized = true;
      return true;
    } catch {
      return false;
    }
  }

  private applyMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.enabled ? this.volume : 0;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
  }

  private addNoiseBed(
    ctx: AudioContext,
    buffer: AudioBuffer,
    bit: number,
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    baseLevel: number,
    isFalling = false
  ): BiquadFilterNode | null {
    if (!this.bedBus) return null;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.bedBus);
    src.start(0, Math.random() * 2.5);

    this.beds.push({ bit, gain, baseLevel, isFalling });
    return filter;
  }

  private addRiftWindBed(ctx: AudioContext, buffer: AudioBuffer): void {
    if (!this.bedBus) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 360;
    filter.Q.value = 0.85;

    // Slow breathy sweep so the rift reads as distant wind instead of a static machine hum
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.18;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 120;
    lfo.connect(lfoDepth);
    lfoDepth.connect(filter.frequency);

    const gain = ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.bedBus);

    src.start(0, Math.random() * 2.5);
    lfo.start();
    this.beds.push({
      bit: SoundBits.RIFT_TELEPORT,
      gain,
      baseLevel: 0.026,
    });
  }

  private createPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    this.crossfadeLoopEdges(data);
    return buf;
  }

  private createGranularNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let prev = 0;
    for (let i = 0; i < length; i++) {
      // Sparse soft micro-impulses emulate tactile sand grains rather than flat static
      const grain = Math.random() < 0.045 ? (Math.random() * 2 - 1) * 0.95 : 0;
      prev = prev * 0.45 + grain * 0.55;
      data[i] = prev;
    }
    this.crossfadeLoopEdges(data);
    return buf;
  }

  private createFluidNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / ctx.sampleRate;
      // Gentle multi-sine modulation creates organic lapping/trickling motion
      const mod =
        0.65 + 0.22 * Math.sin(t * Math.PI * 2 * 3.0) + 0.13 * Math.sin(t * Math.PI * 2 * 7.0);
      const white = Math.random() * 2 - 1;
      lp = lp * 0.82 + white * 0.18;
      data[i] = lp * mod * 1.4;
    }
    this.crossfadeLoopEdges(data);
    return buf;
  }

  private createCrackleBedBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Sparse sharp micro-snaps emulate continuous ice-crackle / dry foil crinkle texture
    let i = 0;
    while (i < length) {
      if (Math.random() < 0.0022) {
        const snapLen = Math.floor(ctx.sampleRate * (0.004 + Math.random() * 0.014));
        const amp = 0.55 + Math.random() * 0.45;
        for (let k = 0; k < snapLen && i + k < length; k++) {
          const env = Math.exp(-k / (ctx.sampleRate * 0.0035));
          data[i + k] += (Math.random() * 2 - 1) * env * amp;
        }
        i += Math.floor(snapLen * 0.6);
      } else {
        i++;
      }
    }
    this.crossfadeLoopEdges(data);
    return buf;
  }

  private crossfadeLoopEdges(data: Float32Array): void {
    const fade = Math.min(2048, Math.floor(data.length / 8));
    for (let i = 0; i < fade; i++) {
      const w = i / fade;
      data[i] = data[i] * w + data[data.length - fade + i] * (1 - w);
    }
  }

  // --- UI Tone Helpers ---

  private playTone(
    ctx: AudioContext,
    startTime: number,
    freq: number,
    peakGain: number,
    duration: number,
    type: OscillatorType
  ): void {
    if (!this.accentBus) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(peakGain, startTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(g);
    g.connect(this.accentBus);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private playChirp(
    ctx: AudioContext,
    startTime: number,
    startFreq: number,
    endFreq: number,
    duration: number,
    peakGain: number,
    type: OscillatorType
  ): void {
    if (!this.accentBus) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + duration);
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(peakGain, startTime + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(g);
    g.connect(this.accentBus);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }
}

export const soundEngine = new SoundEngine();
