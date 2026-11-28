/**
 * Motor de síntesis procedural Web Audio API (100% libre de archivos externos).
 * Seguro en entornos sin navegador (Node / Vitest headless): degrada a no-op limpio.
 */

export type AudioBus = 'music' | 'sfx';

export interface ToneOptions {
  type: OscillatorType;
  freq: number;
  endFreq?: number;
  detune?: number;
  startTime?: number;
  duration: number;
  gain?: number;
  attack?: number;
  decay?: number;
  sustain?: number;
  release?: number;
  bus?: AudioBus;
  filterType?: BiquadFilterType;
  filterFreq?: number;
  filterEndFreq?: number;
  filterQ?: number;
}

export interface NoiseOptions {
  startTime?: number;
  duration: number;
  gain?: number;
  attack?: number;
  release?: number;
  bus?: AudioBus;
  filterType?: BiquadFilterType;
  filterFreq?: number;
  filterEndFreq?: number;
  filterQ?: number;
  playbackRate?: number;
}

export interface FmToneOptions {
  carrierType?: OscillatorType;
  modType?: OscillatorType;
  carrierFreq: number;
  carrierEndFreq?: number;
  modFreq: number;
  modDepth: number;
  detune?: number;
  startTime?: number;
  duration: number;
  gain?: number;
  attack?: number;
  release?: number;
  bus?: AudioBus;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function safePositive(v: number, fallback = 0.0001): number {
  if (!Number.isFinite(v) || v <= 0.0001) return fallback;
  return v;
}

interface WebkitAudioWindow {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
}

export class SynthEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private activeSources = new Set<AudioScheduledSourceNode>();

  private masterVol = 0.72;
  private musicVol = 0.62;
  private sfxVol = 0.85;
  private muted = false;

  readonly isSupported: boolean;

  constructor() {
    this.isSupported = this.resolveAudioContextCtor() !== null;
  }

  private resolveAudioContextCtor(): (typeof AudioContext) | null {
    if (typeof window === 'undefined') return null;
    const win = window as unknown as WebkitAudioWindow;
    return win.AudioContext ?? win.webkitAudioContext ?? null;
  }

  get context(): AudioContext | null {
    return this.ctx;
  }

  get now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  get isReady(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /**
   * Inicializa y desbloquea el AudioContext de forma perezosa ante el primer gesto del usuario.
   */
  unlock(): boolean {
    if (!this.isSupported) return false;

    if (!this.ctx) {
      const Ctor = this.resolveAudioContextCtor();
      if (!Ctor) return false;
      try {
        const ctx = new Ctor();
        const masterGain = ctx.createGain();
        const musicGain = ctx.createGain();
        const sfxGain = ctx.createGain();
        const compressor = ctx.createDynamicsCompressor();

        // Compresor suave anti-clipping para picos de Gaster Blaster y música intensa
        compressor.threshold.setValueAtTime(-10, ctx.currentTime);
        compressor.knee.setValueAtTime(18, ctx.currentTime);
        compressor.ratio.setValueAtTime(6, ctx.currentTime);
        compressor.attack.setValueAtTime(0.004, ctx.currentTime);
        compressor.release.setValueAtTime(0.16, ctx.currentTime);

        musicGain.connect(masterGain);
        sfxGain.connect(masterGain);
        masterGain.connect(compressor);
        compressor.connect(ctx.destination);

        this.ctx = ctx;
        this.masterGain = masterGain;
        this.musicGain = musicGain;
        this.sfxGain = sfxGain;
        this.compressor = compressor;
        this.noiseBuffer = this.createWhiteNoiseBuffer(ctx, 2.0);
        this.applyVolumesImmediate();
      } catch {
        return false;
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        // Algunos navegadores bloquean resume fuera de gestos interactivos
      });
    }

    return true;
  }

  private createWhiteNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    // PRNG determinista ligero para textura consistente de ruido blanco
    let seed = 0x51a7c3d1;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      channel[i] = (seed / 0xffffffff) * 2 - 1;
    }
    return buffer;
  }

  private applyVolumesImmediate(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const effMaster = this.muted ? 0 : this.masterVol;
    this.masterGain.gain.setValueAtTime(effMaster, t);
    this.musicGain.gain.setValueAtTime(this.musicVol, t);
    this.sfxGain.gain.setValueAtTime(this.sfxVol, t);
  }

  setVolumes(master: number, music: number, sfx: number): void {
    this.masterVol = clamp01(master);
    this.musicVol = clamp01(music);
    this.sfxVol = clamp01(sfx);
    this.smoothUpdateGains();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.smoothUpdateGains();
  }

  isMuted(): boolean {
    return this.muted;
  }

  getVolumes(): { master: number; music: number; sfx: number } {
    return {
      master: this.masterVol,
      music: this.musicVol,
      sfx: this.sfxVol,
    };
  }

  private smoothUpdateGains(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const effMaster = this.muted ? 0 : this.masterVol;
    this.masterGain.gain.setTargetAtTime(effMaster, t, 0.015);
    this.musicGain.gain.setTargetAtTime(this.musicVol, t, 0.015);
    this.sfxGain.gain.setTargetAtTime(this.sfxVol, t, 0.015);
  }

  getBusGain(bus: AudioBus): GainNode | null {
    return bus === 'music' ? this.musicGain : this.sfxGain;
  }

  getNoiseBuffer(): AudioBuffer | null {
    return this.noiseBuffer;
  }

  private trackSource(source: AudioScheduledSourceNode): void {
    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
    };
  }

  /**
   * Sintetiza un tono con envolvente ADSR, barrido opcional de frecuencia y filtro opcional.
   */
  playTone(opts: ToneOptions): void {
    if (!this.ctx) return;
    const bus = this.getBusGain(opts.bus ?? 'sfx');
    if (!bus) return;

    const now = this.ctx.currentTime;
    const start = Math.max(now, opts.startTime ?? now);
    const dur = Math.max(0.01, opts.duration);
    const peak = Math.max(0.0005, opts.gain ?? 0.2);

    const attack = Math.max(0.002, Math.min(dur * 0.6, opts.attack ?? 0.006));
    const decay = Math.max(0.004, Math.min(dur * 0.6, opts.decay ?? 0.04));
    const sustainRatio = clamp01(opts.sustain ?? 0.55);
    const sustainLevel = Math.max(0.0002, peak * sustainRatio);
    const release = Math.max(0.008, opts.release ?? 0.045);

    const osc = this.ctx.createOscillator();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(safePositive(opts.freq, 110), start);
    if (opts.detune !== undefined) {
      osc.detune.setValueAtTime(opts.detune, start);
    }
    if (opts.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        safePositive(opts.endFreq, 40),
        start + dur,
      );
    }

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peak, start + attack);

    const decayEnd = Math.min(start + dur, start + attack + decay);
    env.gain.exponentialRampToValueAtTime(sustainLevel, decayEnd);

    const releaseStart = Math.max(decayEnd, start + dur);
    env.gain.setValueAtTime(sustainLevel, releaseStart);
    env.gain.exponentialRampToValueAtTime(0.0001, releaseStart + release);

    let lastNode: AudioNode = osc;
    if (opts.filterType && opts.filterFreq) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = opts.filterType;
      filter.frequency.setValueAtTime(safePositive(opts.filterFreq, 800), start);
      filter.Q.setValueAtTime(opts.filterQ ?? 1.0, start);
      if (opts.filterEndFreq !== undefined) {
        filter.frequency.exponentialRampToValueAtTime(
          safePositive(opts.filterEndFreq, 200),
          releaseStart + release,
        );
      }
      lastNode.connect(filter);
      lastNode = filter;
    }

    lastNode.connect(env);
    env.connect(bus);

    this.trackSource(osc);
    osc.start(start);
    osc.stop(releaseStart + release + 0.02);
  }

  /**
   * Reproduce un pulso o barrido de ruido blanco reutilizando el buffer precalculado.
   */
  playNoise(opts: NoiseOptions): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const bus = this.getBusGain(opts.bus ?? 'sfx');
    if (!bus) return;

    const now = this.ctx.currentTime;
    const start = Math.max(now, opts.startTime ?? now);
    const dur = Math.max(0.008, opts.duration);
    const peak = Math.max(0.0005, opts.gain ?? 0.2);
    const attack = Math.max(0.002, Math.min(dur * 0.5, opts.attack ?? 0.004));
    const release = Math.max(0.008, opts.release ?? dur * 0.7);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    if (opts.playbackRate !== undefined && opts.playbackRate > 0.05) {
      src.playbackRate.setValueAtTime(opts.playbackRate, start);
    }

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peak, start + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(dur, attack + release));

    let lastNode: AudioNode = src;
    if (opts.filterType && opts.filterFreq) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = opts.filterType;
      filter.frequency.setValueAtTime(safePositive(opts.filterFreq, 1200), start);
      filter.Q.setValueAtTime(opts.filterQ ?? 1.0, start);
      if (opts.filterEndFreq !== undefined) {
        filter.frequency.exponentialRampToValueAtTime(
          safePositive(opts.filterEndFreq, 200),
          start + dur,
        );
      }
      lastNode.connect(filter);
      lastNode = filter;
    }

    lastNode.connect(env);
    env.connect(bus);

    const stopAt = start + Math.max(dur, attack + release) + 0.02;
    this.trackSource(src);
    // Offset pseudoaleatorio en el buffer para evitar patrones repetitivos
    const offset = (start * 3.713) % Math.max(0.1, this.noiseBuffer.duration - 0.1);
    src.start(start, offset);
    src.stop(stopAt);
  }

  /**
   * Síntesis FM de 2 operadores ideal para campanas espectrales, Gaster y resonancias.
   */
  playFM(opts: FmToneOptions): void {
    if (!this.ctx) return;
    const bus = this.getBusGain(opts.bus ?? 'sfx');
    if (!bus) return;

    const now = this.ctx.currentTime;
    const start = Math.max(now, opts.startTime ?? now);
    const dur = Math.max(0.015, opts.duration);
    const peak = Math.max(0.0005, opts.gain ?? 0.16);
    const attack = Math.max(0.002, Math.min(dur * 0.4, opts.attack ?? 0.008));
    const release = Math.max(0.01, opts.release ?? dur * 0.65);

    const carrier = this.ctx.createOscillator();
    carrier.type = opts.carrierType ?? 'sine';
    carrier.frequency.setValueAtTime(safePositive(opts.carrierFreq, 220), start);
    if (opts.detune !== undefined) {
      carrier.detune.setValueAtTime(opts.detune, start);
    }
    if (opts.carrierEndFreq !== undefined) {
      carrier.frequency.exponentialRampToValueAtTime(
        safePositive(opts.carrierEndFreq, 80),
        start + dur,
      );
    }

    const mod = this.ctx.createOscillator();
    mod.type = opts.modType ?? 'sine';
    mod.frequency.setValueAtTime(safePositive(opts.modFreq, 110), start);

    const modGain = this.ctx.createGain();
    modGain.gain.setValueAtTime(opts.modDepth, start);
    modGain.gain.exponentialRampToValueAtTime(Math.max(1, opts.modDepth * 0.2), start + dur);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peak, start + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(dur, attack + release));

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);
    env.connect(bus);

    const stopAt = start + Math.max(dur, attack + release) + 0.025;
    this.trackSource(carrier);
    this.trackSource(mod);
    carrier.start(start);
    mod.start(start);
    carrier.stop(stopAt);
    mod.stop(stopAt);
  }

  /**
   * Detiene todos los osciladores y buffers activos inmediatamente.
   */
  stopAllNodes(): void {
    const now = this.now;
    for (const src of this.activeSources) {
      try {
        src.stop(now);
      } catch {
        // Ignorar si ya había finalizado
      }
    }
    this.activeSources.clear();
  }
}
