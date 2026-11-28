import type { VoiceId } from './types';
import { SynthEngine } from './synthEngine';

/**
 * Sintetizador de voces procedural estilo RPG clásico para diálogos letra a letra.
 * Cada personaje posee timbre, registro y cadencia propia.
 */

const SANS_PITCH_CYCLE = [118, 127, 134, 122, 138, 115, 129, 124] as const;
const GASTER_CHORDS: readonly (readonly [number, number, number])[] = [
  [196, 277, 523],
  [164, 246, 466],
  [220, 311, 587],
  [185, 293, 493],
  [146, 233, 415],
];

export class VoiceSynth {
  private step = 0;
  private lastPlayedAt = 0;

  constructor(private readonly synth: SynthEngine) {}

  playVoice(voice: VoiceId): void {
    if (!this.synth.context) return;

    const now = this.synth.now;
    // Evita solapamientos abrasivos si el texto avanza muy rápido
    if (now - this.lastPlayedAt < 0.026) return;
    this.lastPlayedAt = now;
    this.step = (this.step + 1) % 64;

    switch (voice) {
      case 'sans':
        this.playSans(now);
        break;
      case 'frisk':
        this.playFrisk(now);
        break;
      case 'chara':
        this.playChara(now);
        break;
      case 'gaster':
        this.playGaster(now);
        break;
      case 'narrator':
      default:
        this.playNarrator(now);
        break;
    }
  }

  /**
   * Sans: blip grave cálido (115–138 Hz) con suave caída perezosa y armónico redondo.
   */
  private playSans(t: number): void {
    const base = SANS_PITCH_CYCLE[this.step % SANS_PITCH_CYCLE.length];
    // Cuerpo grave redondo
    this.synth.playTone({
      type: 'triangle',
      freq: base,
      endFreq: base * 0.92,
      startTime: t,
      duration: 0.056,
      gain: 0.24,
      attack: 0.004,
      decay: 0.024,
      sustain: 0.45,
      release: 0.022,
      filterType: 'lowpass',
      filterFreq: 640,
      bus: 'sfx',
    });
    // Ligero carácter nasal/chiptune muy suave encima
    this.synth.playTone({
      type: 'square',
      freq: base * 2,
      endFreq: base * 1.88,
      startTime: t,
      duration: 0.038,
      gain: 0.055,
      attack: 0.004,
      decay: 0.02,
      sustain: 0.25,
      release: 0.015,
      filterType: 'lowpass',
      filterFreq: 780,
      bus: 'sfx',
    });
  }

  /**
   * Frisk: tick neutro, discreto y limpio.
   */
  private playFrisk(t: number): void {
    const freq = 460 + (this.step % 3) * 22;
    this.synth.playTone({
      type: 'triangle',
      freq,
      endFreq: freq * 0.96,
      startTime: t,
      duration: 0.026,
      gain: 0.11,
      attack: 0.002,
      decay: 0.012,
      sustain: 0.2,
      release: 0.012,
      bus: 'sfx',
    });
  }

  /**
   * Chara: sawtooth grave distorsionado con doble oscilador desafinado y grano oscuro.
   */
  private playChara(t: number): void {
    const base = 74 + (this.step % 4) * 4;
    this.synth.playTone({
      type: 'sawtooth',
      freq: base,
      endFreq: base * 0.85,
      startTime: t,
      duration: 0.072,
      gain: 0.18,
      attack: 0.003,
      decay: 0.03,
      sustain: 0.55,
      release: 0.028,
      filterType: 'bandpass',
      filterFreq: 420,
      filterEndFreq: 210,
      filterQ: 2.8,
      bus: 'sfx',
    });
    this.synth.playTone({
      type: 'sawtooth',
      freq: base * 1.03,
      detune: -22,
      startTime: t,
      duration: 0.068,
      gain: 0.12,
      attack: 0.004,
      decay: 0.025,
      sustain: 0.4,
      release: 0.025,
      filterType: 'lowpass',
      filterFreq: 680,
      bus: 'sfx',
    });
    this.synth.playNoise({
      startTime: t,
      duration: 0.032,
      gain: 0.05,
      filterType: 'bandpass',
      filterFreq: 950,
      filterQ: 2.2,
      bus: 'sfx',
    });
  }

  /**
   * Gaster: acorde FM/sine espectral quebrado e inestable que resuena en el vacío.
   */
  private playGaster(t: number): void {
    const triad = GASTER_CHORDS[this.step % GASTER_CHORDS.length];
    const detuneBias = ((this.step % 5) - 2) * 18;

    this.synth.playFM({
      carrierType: 'sine',
      modType: 'triangle',
      carrierFreq: triad[0],
      carrierEndFreq: triad[0] * 1.06,
      modFreq: triad[1] * 0.73,
      modDepth: 145,
      detune: detuneBias,
      startTime: t,
      duration: 0.085,
      gain: 0.12,
      attack: 0.003,
      release: 0.055,
      bus: 'sfx',
    });

    this.synth.playTone({
      type: 'sine',
      freq: triad[2],
      endFreq: triad[2] * 0.91,
      detune: -detuneBias * 1.3,
      startTime: t + 0.014,
      duration: 0.065,
      gain: 0.085,
      attack: 0.004,
      decay: 0.025,
      sustain: 0.25,
      release: 0.04,
      bus: 'sfx',
    });
  }

  /**
   * Narrador: blip clásico de RPG retro, nítido y legible.
   */
  private playNarrator(t: number): void {
    const freq = 345 + (this.step % 2) * 16;
    this.synth.playTone({
      type: 'square',
      freq,
      startTime: t,
      duration: 0.03,
      gain: 0.11,
      attack: 0.002,
      decay: 0.014,
      sustain: 0.35,
      release: 0.014,
      filterType: 'lowpass',
      filterFreq: 1750,
      bus: 'sfx',
    });
  }
}

export function playVoiceBlip(synth: SynthEngine, voice: VoiceId): void {
  const helper = new VoiceSynth(synth);
  helper.playVoice(voice);
}
