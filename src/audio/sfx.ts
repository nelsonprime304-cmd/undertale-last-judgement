import type { AudioController, MusicMood, SfxId, VoiceId } from './types';
import { SynthEngine, midiToFreq } from './synthEngine';
import { MusicDirector } from './musicDirector';
import { VoiceSynth } from './voiceSynth';

/**
 * Gestor integral de audio de UNDERTALE: LAST JUDGEMENT.
 * Compone SynthEngine, MusicDirector y VoiceSynth e implementa los 21 SFX procedurales.
 * Seguro en entornos sin Web Audio (Node / headless).
 */
export class GameAudioManager implements AudioController {
  readonly synth: SynthEngine;
  readonly music: MusicDirector;
  readonly voices: VoiceSynth;

  constructor() {
    this.synth = new SynthEngine();
    this.music = new MusicDirector(this.synth);
    this.voices = new VoiceSynth(this.synth);
  }

  unlock(): void {
    const ok = this.synth.unlock();
    if (ok) {
      this.music.onAudioUnlocked();
    }
  }

  setVolumes(master: number, music: number, sfx: number): void {
    this.synth.setVolumes(master, music, sfx);
  }

  getVolumes(): { master: number; music: number; sfx: number } {
    return this.synth.getVolumes();
  }

  setMuted(muted: boolean): void {
    this.synth.setMuted(muted);
  }

  isMuted(): boolean {
    return this.synth.isMuted();
  }

  setMusicMood(mood: MusicMood, intensity = 0.5): void {
    this.music.setMood(mood, intensity);
  }

  getMusicMood(): MusicMood {
    return this.music.getMood();
  }

  playVoice(voice: VoiceId): void {
    if (!this.synth.context) return;
    this.voices.playVoice(voice);
  }

  stopAll(): void {
    this.music.stop();
    this.synth.stopAllNodes();
  }

  playSfx(id: SfxId, intensity = 1): void {
    if (!this.synth.context) return;
    const t = this.synth.now;
    const scale = Math.max(0.25, Math.min(1.5, Number.isFinite(intensity) ? intensity : 1));

    switch (id) {
      case 'bone_throw': {
        this.synth.playTone({
          type: 'triangle',
          freq: 560,
          endFreq: 210,
          startTime: t,
          duration: 0.068,
          gain: 0.18 * scale,
          attack: 0.003,
          decay: 0.03,
          sustain: 0.25,
          release: 0.025,
          bus: 'sfx',
        });
        this.synth.playNoise({
          startTime: t,
          duration: 0.045,
          gain: 0.08 * scale,
          filterType: 'highpass',
          filterFreq: 2400,
          bus: 'sfx',
        });
        break;
      }

      case 'bone_wall': {
        this.synth.playTone({
          type: 'sawtooth',
          freq: 190,
          endFreq: 86,
          startTime: t,
          duration: 0.13,
          gain: 0.21 * scale,
          attack: 0.004,
          decay: 0.06,
          sustain: 0.35,
          release: 0.06,
          filterType: 'lowpass',
          filterFreq: 1100,
          bus: 'sfx',
        });
        this.synth.playTone({
          type: 'square',
          freq: 310,
          endFreq: 140,
          startTime: t + 0.015,
          duration: 0.095,
          gain: 0.13 * scale,
          attack: 0.003,
          decay: 0.04,
          sustain: 0.2,
          release: 0.04,
          filterType: 'lowpass',
          filterFreq: 1400,
          bus: 'sfx',
        });
        this.synth.playNoise({
          startTime: t,
          duration: 0.12,
          gain: 0.12 * scale,
          filterType: 'bandpass',
          filterFreq: 720,
          filterQ: 1.1,
          bus: 'sfx',
        });
        break;
      }

      case 'blaster_charge': {
        // Barrido ascendente característico de carga del Gaster Blaster
        this.synth.playTone({
          type: 'sawtooth',
          freq: 145,
          endFreq: 960,
          startTime: t,
          duration: 0.42,
          gain: 0.16 * scale,
          attack: 0.02,
          decay: 0.12,
          sustain: 0.7,
          release: 0.06,
          filterType: 'bandpass',
          filterFreq: 420,
          filterEndFreq: 2600,
          filterQ: 2.2,
          bus: 'sfx',
        });
        this.synth.playTone({
          type: 'square',
          freq: 290,
          endFreq: 1420,
          startTime: t + 0.04,
          duration: 0.38,
          gain: 0.09 * scale,
          attack: 0.03,
          decay: 0.1,
          sustain: 0.6,
          release: 0.05,
          filterType: 'lowpass',
          filterFreq: 2200,
          bus: 'sfx',
        });
        this.synth.playFM({
          carrierType: 'sine',
          modType: 'triangle',
          carrierFreq: 220,
          carrierEndFreq: 1180,
          modFreq: 44,
          modDepth: 75,
          startTime: t,
          duration: 0.4,
          gain: 0.1 * scale,
          attack: 0.03,
          release: 0.05,
          bus: 'sfx',
        });
        break;
      }

      case 'blaster_fire': {
        // Cañón de energía masivo: impacto subgrave + rugido sawtooth + barrido de ruido filtrado
        this.synth.playTone({
          type: 'sine',
          freq: 155,
          endFreq: 34,
          startTime: t,
          duration: 0.46,
          gain: 0.34 * scale,
          attack: 0.004,
          decay: 0.15,
          sustain: 0.45,
          release: 0.16,
          bus: 'sfx',
        });
        this.synth.playTone({
          type: 'sawtooth',
          freq: 118,
          endFreq: 48,
          detune: -9,
          startTime: t,
          duration: 0.44,
          gain: 0.22 * scale,
          attack: 0.005,
          decay: 0.12,
          sustain: 0.55,
          release: 0.14,
          filterType: 'lowpass',
          filterFreq: 2200,
          filterEndFreq: 340,
          filterQ: 1.8,
          bus: 'sfx',
        });
        this.synth.playNoise({
          startTime: t,
          duration: 0.48,
          gain: 0.28 * scale,
          attack: 0.005,
          release: 0.24,
          filterType: 'bandpass',
          filterFreq: 2400,
          filterEndFreq: 360,
          filterQ: 0.9,
          bus: 'sfx',
        });
        break;
      }

      case 'soul_slam': {
        // Telequinesis + golpe subgrave contra la pared de la caja
        this.synth.playTone({
          type: 'triangle',
          freq: 460,
          endFreq: 110,
          startTime: t,
          duration: 0.055,
          gain: 0.16 * scale,
          attack: 0.002,
          decay: 0.025,
          sustain: 0.2,
          release: 0.02,
          bus: 'sfx',
        });
        this.synth.playTone({
          type: 'sine',
          freq: 122,
          endFreq: 30,
          startTime: t + 0.035,
          duration: 0.24,
          gain: 0.36 * scale,
          attack: 0.003,
          decay: 0.08,
          sustain: 0.35,
          release: 0.14,
          bus: 'sfx',
        });
        this.synth.playNoise({
          startTime: t + 0.035,
          duration: 0.16,
          gain: 0.22 * scale,
          attack: 0.002,
          release: 0.12,
          filterType: 'lowpass',
          filterFreq: 950,
          filterEndFreq: 160,
          bus: 'sfx',
        });
        break;
      }

      case 'soul_blue': {
        // Cambio de gravedad a Alma Azul: acorde cristalino ascendente
        const notes = [440, 659.25, 880];
        notes.forEach((f, idx) => {
          this.synth.playTone({
            type: idx === 2 ? 'sine' : 'triangle',
            freq: f,
            startTime: t + idx * 0.028,
            duration: 0.095,
            gain: 0.14 * scale,
            attack: 0.004,
            decay: 0.04,
            sustain: 0.3,
            release: 0.05,
            bus: 'sfx',
          });
        });
        break;
      }

      case 'soul_hurt': {
        this.synth.playTone({
          type: 'square',
          freq: 270,
          endFreq: 96,
          startTime: t,
          duration: 0.088,
          gain: 0.2 * scale,
          attack: 0.002,
          decay: 0.035,
          sustain: 0.35,
          release: 0.03,
          filterType: 'lowpass',
          filterFreq: 1600,
          bus: 'sfx',
        });
        this.synth.playNoise({
          startTime: t,
          duration: 0.07,
          gain: 0.12 * scale,
          filterType: 'bandpass',
          filterFreq: 1100,
          bus: 'sfx',
        });
        break;
      }

      case 'kr_tick': {
        // Pulso breve de veneno KARMA (sutil para no fatigar el oído)
        this.synth.playTone({
          type: 'square',
          freq: 185,
          endFreq: 132,
          startTime: t,
          duration: 0.028,
          gain: 0.09 * scale,
          attack: 0.002,
          decay: 0.014,
          sustain: 0.2,
          release: 0.012,
          filterType: 'lowpass',
          filterFreq: 950,
          bus: 'sfx',
        });
        break;
      }

      case 'slash_swing': {
        // Corte veloz de cuchillo
        this.synth.playNoise({
          startTime: t,
          duration: 0.16,
          gain: 0.24 * scale,
          attack: 0.005,
          release: 0.12,
          filterType: 'bandpass',
          filterFreq: 3600,
          filterEndFreq: 680,
          filterQ: 1.6,
          bus: 'sfx',
        });
        this.synth.playTone({
          type: 'sawtooth',
          freq: 980,
          endFreq: 210,
          startTime: t,
          duration: 0.13,
          gain: 0.13 * scale,
          attack: 0.003,
          decay: 0.05,
          sustain: 0.25,
          release: 0.05,
          filterType: 'highpass',
          filterFreq: 520,
          bus: 'sfx',
        });
        break;
      }

      case 'slash_feint': {
        // Destello engañoso de amague: chispazo metálico agudo + corte apagado
        this.synth.playTone({
          type: 'sine',
          freq: 1320,
          endFreq: 1880,
          startTime: t,
          duration: 0.075,
          gain: 0.16 * scale,
          attack: 0.002,
          decay: 0.03,
          sustain: 0.3,
          release: 0.04,
          bus: 'sfx',
        });
        this.synth.playTone({
          type: 'triangle',
          freq: 660,
          endFreq: 420,
          startTime: t + 0.02,
          duration: 0.07,
          gain: 0.09 * scale,
          attack: 0.002,
          decay: 0.03,
          sustain: 0.2,
          release: 0.03,
          bus: 'sfx',
        });
        break;
      }

      case 'sans_dodge': {
        this.synth.playNoise({
          startTime: t,
          duration: 0.11,
          gain: 0.14 * scale,
          attack: 0.006,
          release: 0.08,
          filterType: 'highpass',
          filterFreq: 1100,
          filterEndFreq: 2800,
          bus: 'sfx',
        });
        this.synth.playTone({
          type: 'triangle',
          freq: 310,
          endFreq: 560,
          startTime: t,
          duration: 0.095,
          gain: 0.13 * scale,
          attack: 0.004,
          decay: 0.04,
          sustain: 0.25,
          release: 0.04,
          bus: 'sfx',
        });
        break;
      }

      case 'sans_dodge_perfect': {
        // Esquiva perfecta con destello armónico cian
        this.synth.playNoise({
          startTime: t,
          duration: 0.11,
          gain: 0.15 * scale,
          filterType: 'highpass',
          filterFreq: 1500,
          filterEndFreq: 3400,
          bus: 'sfx',
        });
        [587.33, 880, 1174.66].forEach((freq, idx) => {
          this.synth.playTone({
            type: 'triangle',
            freq,
            startTime: t + idx * 0.025,
            duration: 0.15,
            gain: 0.15 * scale,
            attack: 0.004,
            decay: 0.05,
            sustain: 0.35,
            release: 0.09,
            bus: 'sfx',
          });
        });
        break;
      }

      case 'sans_hit': {
        // Impacto crítico dramático sobre Sans
        this.synth.playTone({
          type: 'sine',
          freq: 130,
          endFreq: 26,
          startTime: t,
          duration: 0.38,
          gain: 0.38 * scale,
          attack: 0.002,
          decay: 0.14,
          sustain: 0.3,
          release: 0.2,
          bus: 'sfx',
        });
        this.synth.playTone({
          type: 'sawtooth',
          freq: 420,
          endFreq: 68,
          startTime: t,
          duration: 0.32,
          gain: 0.24 * scale,
          attack: 0.002,
          decay: 0.1,
          sustain: 0.4,
          release: 0.16,
          filterType: 'bandpass',
          filterFreq: 1400,
          filterEndFreq: 240,
          bus: 'sfx',
        });
        this.synth.playNoise({
          startTime: t,
          duration: 0.34,
          gain: 0.28 * scale,
          attack: 0.002,
          release: 0.24,
          filterType: 'lowpass',
          filterFreq: 3200,
          filterEndFreq: 300,
          bus: 'sfx',
        });
        break;
      }

      case 'frisk_heal': {
        const arp = [72, 76, 79, 84]; // C5, E5, G5, C6
        arp.forEach((midi, idx) => {
          this.synth.playTone({
            type: 'triangle',
            freq: midiToFreq(midi),
            startTime: t + idx * 0.055,
            duration: 0.15,
            gain: 0.15 * scale,
            attack: 0.006,
            decay: 0.05,
            sustain: 0.4,
            release: 0.08,
            bus: 'sfx',
          });
        });
        break;
      }

      case 'menu_move': {
        this.synth.playTone({
          type: 'square',
          freq: 440,
          startTime: t,
          duration: 0.025,
          gain: 0.11 * scale,
          attack: 0.002,
          decay: 0.01,
          sustain: 0.35,
          release: 0.012,
          filterType: 'lowpass',
          filterFreq: 2200,
          bus: 'sfx',
        });
        break;
      }

      case 'menu_select': {
        this.synth.playTone({
          type: 'square',
          freq: 587.33,
          startTime: t,
          duration: 0.04,
          gain: 0.13 * scale,
          attack: 0.002,
          decay: 0.018,
          sustain: 0.4,
          release: 0.018,
          filterType: 'lowpass',
          filterFreq: 2400,
          bus: 'sfx',
        });
        this.synth.playTone({
          type: 'square',
          freq: 880,
          startTime: t + 0.042,
          duration: 0.065,
          gain: 0.14 * scale,
          attack: 0.002,
          decay: 0.025,
          sustain: 0.35,
          release: 0.03,
          filterType: 'lowpass',
          filterFreq: 2600,
          bus: 'sfx',
        });
        break;
      }

      case 'mercy_trap': {
        // Destello inocente seguido de emboscada disonante de huesos
        this.synth.playTone({
          type: 'sine',
          freq: 587.33,
          startTime: t,
          duration: 0.09,
          gain: 0.14 * scale,
          attack: 0.004,
          decay: 0.03,
          sustain: 0.3,
          release: 0.03,
          bus: 'sfx',
        });
        this.synth.playTone({
          type: 'sawtooth',
          freq: 155.56,
          endFreq: 98,
          startTime: t + 0.08,
          duration: 0.32,
          gain: 0.22 * scale,
          attack: 0.004,
          decay: 0.1,
          sustain: 0.5,
          release: 0.12,
          filterType: 'lowpass',
          filterFreq: 1400,
          bus: 'sfx',
        });
        this.synth.playTone({
          type: 'sawtooth',
          freq: 110,
          detune: -18,
          startTime: t + 0.08,
          duration: 0.34,
          gain: 0.2 * scale,
          attack: 0.004,
          decay: 0.1,
          sustain: 0.5,
          release: 0.12,
          filterType: 'lowpass',
          filterFreq: 900,
          bus: 'sfx',
        });
        this.synth.playNoise({
          startTime: t + 0.08,
          duration: 0.18,
          gain: 0.2 * scale,
          filterType: 'bandpass',
          filterFreq: 1200,
          bus: 'sfx',
        });
        break;
      }

      case 'frisk_die': {
        // Grieta del alma + estallido en fragmentos
        this.synth.playNoise({
          startTime: t,
          duration: 0.075,
          gain: 0.22 * scale,
          filterType: 'highpass',
          filterFreq: 1800,
          bus: 'sfx',
        });
        this.synth.playTone({
          type: 'square',
          freq: 360,
          endFreq: 120,
          startTime: t,
          duration: 0.11,
          gain: 0.18 * scale,
          attack: 0.002,
          decay: 0.05,
          sustain: 0.2,
          release: 0.05,
          bus: 'sfx',
        });
        // Estallido retardado (fragmentos cayendo)
        const shards = [784, 622, 523, 415, 293];
        shards.forEach((f, idx) => {
          this.synth.playTone({
            type: 'triangle',
            freq: f,
            endFreq: f * 0.65,
            startTime: t + 0.18 + idx * 0.042,
            duration: 0.14,
            gain: 0.14 * scale,
            attack: 0.003,
            decay: 0.05,
            sustain: 0.25,
            release: 0.08,
            bus: 'sfx',
          });
        });
        this.synth.playTone({
          type: 'sine',
          freq: 98,
          endFreq: 32,
          startTime: t + 0.18,
          duration: 0.34,
          gain: 0.24 * scale,
          attack: 0.005,
          decay: 0.12,
          sustain: 0.3,
          release: 0.18,
          bus: 'sfx',
        });
        break;
      }

      case 'reset_glitch': {
        // Rebovinado de línea temporal / glitch VHS
        const steps = [680, 290, 940, 180, 1220, 440];
        steps.forEach((f, idx) => {
          this.synth.playTone({
            type: idx % 2 === 0 ? 'sawtooth' : 'square',
            freq: f,
            endFreq: f * (idx % 2 === 0 ? 1.35 : 0.6),
            startTime: t + idx * 0.055,
            duration: 0.055,
            gain: 0.14 * scale,
            attack: 0.002,
            decay: 0.02,
            sustain: 0.4,
            release: 0.02,
            filterType: 'bandpass',
            filterFreq: 1600,
            bus: 'sfx',
          });
        });
        this.synth.playFM({
          carrierFreq: 180,
          carrierEndFreq: 860,
          modFreq: 67,
          modDepth: 280,
          startTime: t + 0.06,
          duration: 0.42,
          gain: 0.13 * scale,
          attack: 0.01,
          release: 0.16,
          bus: 'sfx',
        });
        this.synth.playNoise({
          startTime: t,
          duration: 0.45,
          gain: 0.15 * scale,
          filterType: 'bandpass',
          filterFreq: 800,
          filterEndFreq: 4200,
          filterQ: 2.0,
          playbackRate: 0.65,
          bus: 'sfx',
        });
        break;
      }

      case 'last_breath_crack': {
        // Fractura dramática de Último Aliento + eco espectral de Gaster
        this.synth.playNoise({
          startTime: t,
          duration: 0.11,
          gain: 0.28 * scale,
          filterType: 'bandpass',
          filterFreq: 2600,
          filterEndFreq: 600,
          filterQ: 1.4,
          bus: 'sfx',
        });
        this.synth.playTone({
          type: 'sine',
          freq: 105,
          endFreq: 24,
          startTime: t + 0.02,
          duration: 0.62,
          gain: 0.36 * scale,
          attack: 0.004,
          decay: 0.2,
          sustain: 0.4,
          release: 0.28,
          bus: 'sfx',
        });
        this.synth.playFM({
          carrierType: 'sine',
          modType: 'triangle',
          carrierFreq: 233,
          carrierEndFreq: 185,
          modFreq: 311,
          modDepth: 220,
          detune: -16,
          startTime: t + 0.08,
          duration: 0.58,
          gain: 0.15 * scale,
          attack: 0.015,
          release: 0.35,
          bus: 'sfx',
        });
        break;
      }

      case 'breach_open': {
        // Apertura de brecha multiversal: resonancia del vacío + halo armónico ascendente
        this.synth.playTone({
          type: 'sine',
          freq: 55,
          endFreq: 82.4,
          startTime: t,
          duration: 0.78,
          gain: 0.26 * scale,
          attack: 0.08,
          decay: 0.2,
          sustain: 0.55,
          release: 0.34,
          bus: 'sfx',
        });
        this.synth.playFM({
          carrierType: 'sine',
          modType: 'sine',
          carrierFreq: 293.66,
          carrierEndFreq: 587.33,
          modFreq: 440,
          modDepth: 165,
          startTime: t + 0.04,
          duration: 0.72,
          gain: 0.16 * scale,
          attack: 0.05,
          release: 0.36,
          bus: 'sfx',
        });
        this.synth.playNoise({
          startTime: t,
          duration: 0.65,
          gain: 0.13 * scale,
          attack: 0.09,
          release: 0.36,
          filterType: 'bandpass',
          filterFreq: 450,
          filterEndFreq: 3200,
          filterQ: 2.5,
          bus: 'sfx',
        });
        break;
      }

      default: {
        const _exhaustive: never = id;
        void _exhaustive;
      }
    }
  }
}
