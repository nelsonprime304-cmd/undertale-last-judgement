import type { MusicMood } from './types';
import { SynthEngine, midiToFreq } from './synthEngine';

/**
 * Director musical procedural por capas basado en un secuenciador paso a paso
 * con ventana de lookahead sobre Web Audio API (Re menor, estética chiptune/rock-sinfónico).
 */

const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.14;

// Referencia de notas MIDI en Re menor (Dm / D armónico)
const _ = null;

// 'title': Cajita musical misteriosa (32 pasos = 2 compases a 84 BPM)
const TITLE_MELODY: (number | null)[] = [
  74, _, 69, _, 65, _, 67, _, 69, _, 74, _, 72, _, 70, _,
  69, _, 67, _, 65, _, 64, _, 69, _, 67, _, 65, _, 64, _,
];
const TITLE_BASS: (number | null)[] = [
  38, _, _, _, _, _, _, _, 46, _, _, _, _, _, _, _,
  43, _, _, _, _, _, _, _, 45, _, _, _, 49, _, _, _,
];

// 'judgement_calm': Pulso minimalista tenso del Corredor Dorado (32 pasos a 96 BPM)
const CALM_PULSE: (number | null)[] = [
  50, _, 57, _, 53, _, 57, _, 50, _, 58, _, 57, _, 53, _,
  48, _, 55, _, 52, _, 55, _, 45, _, 52, _, 49, _, 52, _,
];
const CALM_BELL: (number | null)[] = [
  74, _, _, _, _, _, _, _, _, _, _, _, 70, _, _, _,
  72, _, _, _, _, _, _, _, 69, _, _, _, _, _, 73, _,
];

// 'judgement_active': 128 BPM enérgico (64 pasos = 4 compases, Dm -> C -> Bb -> A7)
const ACTIVE_LEAD: (number | null)[] = [
  // Compás 1 (Dm): motivo sincopado enérgico
  74, _, 74, 77, _, 81, _, 79, 77, _, 74, _, 77, _, 76, _,
  // Compás 2 (C): respuesta brillante
  72, _, 72, 76, _, 79, _, 77, 76, _, 72, _, 74, _, 76, _,
  // Compás 3 (Bb): subida dramática
  70, _, 74, _, 77, _, 79, 77, 74, _, 77, _, 81, _, 79, _,
  // Compás 4 (A7): resolución armónica con C#
  81, _, 79, 77, 76, _, 73, _, 69, _, 73, _, 76, 79, 81, _,
];

const ACTIVE_BASS: (number | null)[] = [
  // Dm
  38, _, 50, _, 38, _, 50, 38, 41, _, 53, _, 45, _, 50, _,
  // C
  36, _, 48, _, 36, _, 48, 36, 40, _, 52, _, 43, _, 48, _,
  // Bb
  34, _, 46, _, 34, _, 46, 34, 38, _, 50, _, 41, _, 46, _,
  // A7
  33, _, 45, _, 33, _, 45, 37, 40, _, 45, _, 49, _, 45, _,
];

const ACTIVE_ARP: number[] = [
  // Dm (16 pasos)
  62, 65, 69, 74, 69, 65, 62, 65, 69, 74, 77, 74, 69, 65, 62, 69,
  // C (16 pasos)
  60, 64, 67, 72, 67, 64, 60, 64, 67, 72, 76, 72, 67, 64, 60, 67,
  // Bb (16 pasos)
  58, 62, 65, 70, 65, 62, 58, 62, 65, 70, 74, 70, 65, 62, 58, 65,
  // A7 (16 pasos)
  57, 61, 64, 69, 64, 61, 57, 61, 64, 67, 69, 73, 69, 64, 61, 57,
];

// 'judgement_intense': Contra-melodía octavada / armónica sobre ACTIVE_LEAD (64 pasos a 138 BPM)
const INTENSE_COUNTER: (number | null)[] = [
  86, _, _, 81, _, 86, _, 84, 81, _, 77, _, 81, _, 79, _,
  84, _, _, 79, _, 84, _, 81, 79, _, 76, _, 79, _, 81, _,
  82, _, 86, _, 89, _, 86, 84, 82, _, 86, _, 89, _, 88, _,
  85, _, 88, 86, 85, _, 81, _, 76, _, 81, _, 85, 88, 93, _,
];

// 'last_breath': Órgano menor sombrío + melodía desesperada + campanas disonantes (64 pasos a 144 BPM)
const LAST_BREATH_ORGAN_ROOTS: (number | null)[] = [
  50, _, _, _, _, _, _, _, 50, _, _, _, 53, _, _, _,
  46, _, _, _, _, _, _, _, 46, _, _, _, 50, _, _, _,
  43, _, _, _, _, _, _, _, 46, _, _, _, 43, _, _, _,
  45, _, _, _, _, _, _, _, 49, _, _, _, 45, _, _, _,
];

const LAST_BREATH_LEAD: (number | null)[] = [
  74, 77, 81, _, 79, 77, 74, _, 73, 76, 79, _, 77, 76, 74, _,
  70, 74, 77, _, 76, 74, 70, _, 69, 70, 74, _, 77, 76, 74, _,
  67, 70, 74, _, 77, 74, 70, _, 74, 77, 82, _, 81, 79, 77, _,
  76, 73, 69, _, 73, 76, 81, _, 85, _, 81, 79, 76, 73, 74, _,
];

const LAST_BREATH_BELLS: (number | null)[] = [
  86, _, _, _, _, _, _, _, _, _, _, _, 85, _, _, _,
  82, _, _, _, _, _, _, _, _, _, _, _, 81, _, _, _,
  79, _, _, _, _, _, _, _, 80, _, _, _, _, _, _, _,
  85, _, _, _, _, _, 86, _, _, _, 85, _, _, _, 81, _,
];

// 'dunked_on': Fanfarria burlona descendente (pasos 0..15) + zumbido inquietante (pasos 16..31)
const DUNKED_LEAD: (number | null)[] = [
  69, _, 68, _, 67, _, 66, _, 65, _, _, 62, _, _, 57, _,
  _, _, 62, _, _, _, 63, _, _, _, 62, _, _, _, 57, _,
];

export class MusicDirector {
  private mood: MusicMood = 'silent';
  private intensity = 0.5;
  private timerId: ReturnType<typeof setInterval> | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;
  private glitchCounter = 0;

  constructor(private readonly synth: SynthEngine) {}

  getMood(): MusicMood {
    return this.mood;
  }

  setMood(mood: MusicMood, intensity = 0.5): void {
    const clampedIntensity = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 0.5));
    const moodChanged = this.mood !== mood;
    this.mood = mood;
    this.intensity = clampedIntensity;

    if (mood === 'silent') {
      this.stopTimerOnly();
      return;
    }

    if (moodChanged) {
      this.stepIndex = 0;
      if (this.synth.context) {
        this.nextStepTime = this.synth.now + 0.04;
      }
    }

    this.ensureRunning();
  }

  /**
   * Llamar tras desbloquear AudioContext para arrancar la pista pendiente si existía.
   */
  onAudioUnlocked(): void {
    if (this.mood !== 'silent') {
      this.ensureRunning();
    }
  }

  stop(): void {
    this.mood = 'silent';
    this.stopTimerOnly();
  }

  dispose(): void {
    this.stop();
  }

  private stopTimerOnly(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private ensureRunning(): void {
    if (typeof window === 'undefined' || !this.synth.context) return;
    if (this.timerId !== null) return;

    this.nextStepTime = this.synth.now + 0.04;
    this.timerId = setInterval(() => this.schedulerTick(), LOOKAHEAD_MS);
  }

  private getBpmForMood(mood: MusicMood): number {
    switch (mood) {
      case 'title':
        return 84;
      case 'judgement_calm':
        return 96;
      case 'judgement_active':
        return 128;
      case 'judgement_intense':
        return 138;
      case 'last_breath':
        return 144;
      case 'dunked_on':
        return 116;
      case 'silent':
      default:
        return 120;
    }
  }

  private schedulerTick(): void {
    if (this.mood === 'silent' || !this.synth.context) return;
    // Si el navegador aún mantiene el AudioContext suspendido, re-sincronizar reloj
    if (this.synth.context.state !== 'running') {
      this.nextStepTime = this.synth.now + 0.05;
      return;
    }

    const now = this.synth.now;
    // Evitar acumulación si la pestaña estuvo en segundo plano
    if (this.nextStepTime < now - 0.25) {
      this.nextStepTime = now + 0.03;
    }

    const bpm = this.getBpmForMood(this.mood);
    const stepDuration = 60 / bpm / 4; // semicorchea (16th note)

    while (this.nextStepTime < now + SCHEDULE_AHEAD_SEC) {
      this.scheduleStep(this.mood, this.stepIndex, this.nextStepTime, stepDuration);
      this.nextStepTime += stepDuration;
      this.stepIndex = (this.stepIndex + 1) % 64;
    }
  }

  private scheduleStep(mood: MusicMood, step: number, time: number, stepDur: number): void {
    switch (mood) {
      case 'title':
        this.scheduleTitle(step % 32, time, stepDur);
        break;
      case 'judgement_calm':
        this.scheduleJudgementCalm(step % 32, time, stepDur);
        break;
      case 'judgement_active':
        this.scheduleJudgementActive(step % 64, time, stepDur, false);
        break;
      case 'judgement_intense':
        this.scheduleJudgementActive(step % 64, time, stepDur, true);
        break;
      case 'last_breath':
        this.scheduleLastBreath(step % 64, time, stepDur);
        break;
      case 'dunked_on':
        this.scheduleDunkedOn(step % 32, time, stepDur);
        break;
      case 'silent':
        break;
    }
  }

  private scheduleTitle(step: number, time: number, stepDur: number): void {
    const mel = TITLE_MELODY[step];
    if (mel !== null) {
      const f = midiToFreq(mel);
      // Cajita musical cristalina (fundamental + armónico suave)
      this.synth.playTone({
        type: 'sine',
        freq: f,
        startTime: time,
        duration: stepDur * 1.4,
        gain: 0.13,
        attack: 0.005,
        decay: 0.14,
        sustain: 0.22,
        release: 0.26,
        bus: 'music',
      });
      this.synth.playTone({
        type: 'triangle',
        freq: f * 2,
        startTime: time,
        duration: stepDur * 0.6,
        gain: 0.035,
        attack: 0.003,
        decay: 0.06,
        sustain: 0.1,
        release: 0.12,
        bus: 'music',
      });
    }

    const bass = TITLE_BASS[step];
    if (bass !== null) {
      const bf = midiToFreq(bass);
      // Pad grave cálido
      this.synth.playTone({
        type: 'triangle',
        freq: bf,
        startTime: time,
        duration: stepDur * 7.4,
        gain: 0.12,
        attack: 0.18,
        decay: 0.2,
        sustain: 0.65,
        release: 0.4,
        filterType: 'lowpass',
        filterFreq: 420,
        bus: 'music',
      });
      this.synth.playTone({
        type: 'sine',
        freq: bf * 1.5,
        startTime: time,
        duration: stepDur * 6.8,
        gain: 0.04,
        attack: 0.24,
        decay: 0.2,
        sustain: 0.5,
        release: 0.35,
        bus: 'music',
      });
    }
  }

  private scheduleJudgementCalm(step: number, time: number, stepDur: number): void {
    const pulse = CALM_PULSE[step];
    if (pulse !== null) {
      this.synth.playTone({
        type: 'triangle',
        freq: midiToFreq(pulse),
        startTime: time,
        duration: stepDur * 0.85,
        gain: 0.095,
        attack: 0.006,
        decay: 0.07,
        sustain: 0.25,
        release: 0.09,
        filterType: 'lowpass',
        filterFreq: 900,
        bus: 'music',
      });
    }

    // Latido grave en el pasillo dorado cada medio compás
    if (step % 8 === 0) {
      this.synth.playTone({
        type: 'sine',
        freq: midiToFreq(38),
        endFreq: midiToFreq(36),
        startTime: time,
        duration: stepDur * 2.4,
        gain: 0.14,
        attack: 0.015,
        decay: 0.18,
        sustain: 0.3,
        release: 0.2,
        bus: 'music',
      });
    }

    // Tic sutil de reloj del juicio
    if (step % 4 === 2) {
      this.synth.playNoise({
        startTime: time,
        duration: 0.02,
        gain: 0.028,
        filterType: 'highpass',
        filterFreq: 4200,
        bus: 'music',
      });
    }

    const bell = CALM_BELL[step];
    if (bell !== null) {
      this.synth.playTone({
        type: 'sine',
        freq: midiToFreq(bell),
        startTime: time,
        duration: stepDur * 2.5,
        gain: 0.07,
        attack: 0.01,
        decay: 0.2,
        sustain: 0.2,
        release: 0.35,
        bus: 'music',
      });
    }
  }

  private scheduleJudgementActive(
    step: number,
    time: number,
    stepDur: number,
    intense: boolean,
  ): void {
    const boost = intense ? 0.15 + this.intensity * 0.15 : this.intensity * 0.1;

    // 1. Riff principal sincopado (square con carácter chiptune)
    const lead = ACTIVE_LEAD[step];
    if (lead !== null) {
      this.synth.playTone({
        type: 'square',
        freq: midiToFreq(lead),
        startTime: time,
        duration: stepDur * 1.15,
        gain: 0.115 + boost * 0.03,
        attack: 0.004,
        decay: 0.04,
        sustain: 0.55,
        release: 0.05,
        filterType: 'lowpass',
        filterFreq: intense ? 3400 : 2600,
        bus: 'music',
      });
    }

    // 2. Contra-melodía octavada exclusiva de 'judgement_intense'
    if (intense) {
      const counter = INTENSE_COUNTER[step];
      if (counter !== null) {
        this.synth.playTone({
          type: 'sawtooth',
          freq: midiToFreq(counter),
          detune: 5,
          startTime: time,
          duration: stepDur * 0.95,
          gain: 0.065 + this.intensity * 0.03,
          attack: 0.005,
          decay: 0.04,
          sustain: 0.45,
          release: 0.06,
          filterType: 'lowpass',
          filterFreq: 3800,
          bus: 'music',
        });
      }
    }

    // 3. Bajo conducido (triangle sólido + capa sawtooth filtrada)
    const bass = ACTIVE_BASS[step];
    if (bass !== null) {
      const bf = midiToFreq(bass);
      this.synth.playTone({
        type: 'triangle',
        freq: bf,
        startTime: time,
        duration: stepDur * 1.35,
        gain: intense ? 0.2 : 0.175,
        attack: 0.004,
        decay: 0.05,
        sustain: 0.65,
        release: 0.05,
        bus: 'music',
      });
      this.synth.playTone({
        type: 'sawtooth',
        freq: bf,
        startTime: time,
        duration: stepDur * 1.1,
        gain: intense ? 0.085 : 0.055,
        attack: 0.005,
        decay: 0.04,
        sustain: 0.45,
        release: 0.04,
        filterType: 'lowpass',
        filterFreq: intense ? 1100 : 750,
        bus: 'music',
      });
    } else if (intense && step % 2 === 1) {
      // Empuje extra de semicorchea en modo intenso
      const prevBass = ACTIVE_BASS[step - 1];
      if (prevBass !== null) {
        this.synth.playTone({
          type: 'sawtooth',
          freq: midiToFreq(prevBass),
          startTime: time,
          duration: stepDur * 0.7,
          gain: 0.055,
          attack: 0.004,
          decay: 0.03,
          sustain: 0.35,
          release: 0.03,
          filterType: 'lowpass',
          filterFreq: 720,
          bus: 'music',
        });
      }
    }

    // 4. Arpegio chiptune continuo
    const arp = ACTIVE_ARP[step];
    this.synth.playTone({
      type: 'triangle',
      freq: midiToFreq(arp),
      startTime: time,
      duration: stepDur * 0.75,
      gain: intense ? 0.055 : 0.045,
      attack: 0.003,
      decay: 0.03,
      sustain: 0.3,
      release: 0.03,
      bus: 'music',
    });

    // 5. Batería sintetizada (kick + snare + hihat)
    const barStep = step % 16;
    const isKick =
      barStep === 0 ||
      barStep === 6 ||
      barStep === 10 ||
      (intense && (barStep === 3 || barStep === 14));
    if (isKick) {
      this.scheduleKick(time, intense ? 0.28 : 0.23);
    }

    const isSnare =
      barStep === 4 ||
      barStep === 12 ||
      (step >= 60 && barStep % 2 === 0); // redoble al final del compás 4
    if (isSnare) {
      this.scheduleSnare(time, intense ? 0.16 : 0.13);
    }

    // Hi-hat en corcheas (y semicorcheas en modo intenso)
    if (barStep % 2 === 0 || intense) {
      const accent = barStep % 4 === 2;
      this.scheduleHiHat(time, accent ? 0.065 : 0.035, accent ? 0.055 : 0.025);
    }

    // Crash suave en el inicio de la frase de 4 compases
    if (intense && step === 0) {
      this.synth.playNoise({
        startTime: time,
        duration: 0.28,
        gain: 0.09,
        filterType: 'highpass',
        filterFreq: 3800,
        bus: 'music',
      });
    }
  }

  private scheduleLastBreath(step: number, time: number, stepDur: number): void {
    // 1. Órgano menor sombrío (acorde de quinta/octava con sawtooth+square filtrados)
    const organRoot = LAST_BREATH_ORGAN_ROOTS[step];
    if (organRoot !== null) {
      const rootF = midiToFreq(organRoot);
      const thirdMidi = organRoot === 49 ? organRoot + 3 : organRoot + 3; // menor / disminuido
      const fifthMidi = organRoot === 49 ? organRoot + 6 : organRoot + 7;
      const chordFreqs = [rootF, midiToFreq(thirdMidi), midiToFreq(fifthMidi)];
      for (let i = 0; i < chordFreqs.length; i++) {
        this.synth.playTone({
          type: i === 0 ? 'sawtooth' : 'square',
          freq: chordFreqs[i],
          detune: i === 1 ? -6 : i === 2 ? 6 : 0,
          startTime: time,
          duration: stepDur * 5.8,
          gain: i === 0 ? 0.095 : 0.052,
          attack: 0.025,
          decay: 0.1,
          sustain: 0.72,
          release: 0.18,
          filterType: 'lowpass',
          filterFreq: 1350,
          bus: 'music',
        });
      }
      // Sub-pedal grave
      this.synth.playTone({
        type: 'triangle',
        freq: rootF * 0.5,
        startTime: time,
        duration: stepDur * 6.0,
        gain: 0.17,
        attack: 0.015,
        decay: 0.1,
        sustain: 0.75,
        release: 0.16,
        bus: 'music',
      });
    }

    // 2. Melodía dramática en Re menor armónico
    const lead = LAST_BREATH_LEAD[step];
    if (lead !== null) {
      this.synth.playTone({
        type: 'sawtooth',
        freq: midiToFreq(lead),
        startTime: time,
        duration: stepDur * 1.15,
        gain: 0.11,
        attack: 0.005,
        decay: 0.04,
        sustain: 0.6,
        release: 0.06,
        filterType: 'lowpass',
        filterFreq: 3100,
        bus: 'music',
      });
    }

    // 3. Campanas disonantes con ligero desafinado glitch
    const bell = LAST_BREATH_BELLS[step];
    if (bell !== null) {
      this.glitchCounter = (this.glitchCounter + 1) % 7;
      const glitchDetune = (this.glitchCounter % 2 === 0 ? 1 : -1) * (14 + this.glitchCounter * 4);
      const bf = midiToFreq(bell);
      this.synth.playFM({
        carrierType: 'sine',
        modType: 'triangle',
        carrierFreq: bf,
        modFreq: bf * 2.41, // relación inarmónica metálica de campana
        modDepth: 190,
        detune: glitchDetune,
        startTime: time,
        duration: stepDur * 3.8,
        gain: 0.085,
        attack: 0.004,
        release: 0.35,
        bus: 'music',
      });
    }

    // 4. Doble golpe rítmico imparable (galope de doble bombo + caja cortante)
    const barStep = step % 16;
    if (barStep === 0 || barStep === 2 || barStep === 8 || barStep === 10 || barStep === 14) {
      this.scheduleKick(time, 0.28);
    }
    if (barStep === 4 || barStep === 12 || (step >= 56 && barStep % 2 === 1)) {
      this.scheduleSnare(time, 0.17);
    }
    if (barStep % 2 === 0) {
      this.scheduleHiHat(time, 0.045, 0.03);
    }
  }

  private scheduleDunkedOn(step: number, time: number, stepDur: number): void {
    // Fanfarria burlona descendente con glissandos cómicos en pasos 0..15
    const note = DUNKED_LEAD[step];
    if (note !== null) {
      const f = midiToFreq(note);
      const isMocking = step < 16;
      this.synth.playTone({
        type: 'square',
        freq: f,
        endFreq: isMocking ? f * 0.94 : f * 0.99,
        startTime: time,
        duration: stepDur * (step === 11 || step === 14 ? 2.4 : 1.3),
        gain: isMocking ? 0.13 : 0.075,
        attack: 0.006,
        decay: 0.05,
        sustain: 0.6,
        release: 0.08,
        filterType: 'lowpass',
        filterFreq: isMocking ? 1900 : 1050,
        bus: 'music',
      });
    }

    // Zumbido inquietante disonante (segunda menor D2 + Eb2) en la segunda mitad y base
    if (step === 0 || step === 16) {
      this.synth.playTone({
        type: 'sawtooth',
        freq: midiToFreq(38),
        startTime: time,
        duration: stepDur * 15.5,
        gain: step === 16 ? 0.11 : 0.06,
        attack: 0.12,
        decay: 0.2,
        sustain: 0.75,
        release: 0.3,
        filterType: 'lowpass',
        filterFreq: 360,
        bus: 'music',
      });
      if (step === 16) {
        this.synth.playTone({
          type: 'sawtooth',
          freq: midiToFreq(39), // Eb2 disonante
          detune: -11,
          startTime: time,
          duration: stepDur * 15.0,
          gain: 0.07,
          attack: 0.2,
          decay: 0.2,
          sustain: 0.65,
          release: 0.3,
          filterType: 'lowpass',
          filterFreq: 420,
          bus: 'music',
        });
      }
    }

    if (step === 0 || step === 8) {
      this.scheduleKick(time, 0.18);
    }
    if (step === 4 || step === 12) {
      this.scheduleSnare(time, 0.11);
    }
  }

  private scheduleKick(time: number, gain: number): void {
    this.synth.playTone({
      type: 'sine',
      freq: 138,
      endFreq: 40,
      startTime: time,
      duration: 0.11,
      gain,
      attack: 0.003,
      decay: 0.06,
      sustain: 0.15,
      release: 0.05,
      bus: 'music',
    });
  }

  private scheduleSnare(time: number, gain: number): void {
    // Cuerpo de caja
    this.synth.playTone({
      type: 'triangle',
      freq: 195,
      endFreq: 105,
      startTime: time,
      duration: 0.075,
      gain: gain * 0.75,
      attack: 0.002,
      decay: 0.04,
      sustain: 0.1,
      release: 0.035,
      bus: 'music',
    });
    // Ruido filtrado de bordonera
    this.synth.playNoise({
      startTime: time,
      duration: 0.11,
      gain,
      attack: 0.002,
      release: 0.09,
      filterType: 'bandpass',
      filterFreq: 1900,
      filterQ: 0.85,
      bus: 'music',
    });
  }

  private scheduleHiHat(time: number, gain: number, duration: number): void {
    this.synth.playNoise({
      startTime: time,
      duration,
      gain,
      attack: 0.002,
      release: duration,
      filterType: 'highpass',
      filterFreq: 6800,
      bus: 'music',
    });
  }
}
