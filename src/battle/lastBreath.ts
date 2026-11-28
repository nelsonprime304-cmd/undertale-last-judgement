import type { EventBus } from '../core/eventBus';
import { FRISK_STAGE_CENTER_X, FRISK_STAGE_CENTER_Y } from './constants';
import { spawnFloatingText, spawnParticles } from './attacks';
import type { BattleState } from './types';

const GASTER_WHISPERS = [
  'OSCURO. MÁS OSCURO. AÚN MÁS OSCURO...',
  'RECUERDA, HIJO... CAER AQUÍ NO ES UNA OPCIÓN.',
  'LA MEMBRANA DE LT-000 SE ABRE... BRECHA #01 EN CURSO.',
  'CADA SEGUNDO A 0.0001 HP DESGARRA EL CORREDOR.',
  'TERMÍNALO ANTES DE QUE LA LÍNEA COLAPSE.',
];

export interface LastBreathUpdateResult {
  cinematicFinished: boolean;
  whisperText: string | null;
}

/**
 * Determina si el golpe letal sobre Sans dispara el clímax canónico de Último Aliento.
 */
export function canTriggerLastBreath(state: BattleState): boolean {
  if (state.lastBreath.active) return false;

  if (state.sandbox.startInLastBreath) return true;

  if (state.mode !== 'judgement') return false;

  const wasDoubleSlash = (state.defense.slash?.totalSlashes ?? 1) >= 2;
  const highTensionAttempt =
    wasDoubleSlash ||
    state.roundNumber >= 2 ||
    state.turnNumber >= 3 ||
    state.temporalTension >= 25;

  return highTensionAttempt;
}

/**
 * Activa la fase cinemática de Último Aliento (`last_breath_cinematic`):
 * - Sostiene a Sans en `0.0001 HP` con cicatriz diagonal en el pecho.
 * - Restaura un último estallido de Estamina y otorga 2 turnos de Sobrecarga Final.
 */
export function activateLastBreath(state: BattleState, bus: EventBus): void {
  state.lastBreath = {
    active: true,
    phase: 1,
    crackIntensity: 0.12,
    gasterWhisperTimer: 1.0,
    hpDisplay: '0.0001',
    turnsRemaining: 2,
    breachProgress: 0.18,
  };

  state.phase = 'last_breath_cinematic';
  state.phaseTimer = 0;

  state.sans.slashScar = true;
  state.sans.expression = 'last_breath';
  state.sans.eyeFlameTimer = 999;
  state.sans.stamina = Math.max(state.sans.stamina, Math.round(state.sans.maxStamina * 0.88));
  state.sans.fatigue = Math.max(45, state.sans.fatigue - 28);
  state.sans.cooldownGlobal = 0;

  state.temporalTension = Math.min(100, Math.max(state.temporalTension + 24, 68));
  state.funAnomalyType = 'gaster_flicker';
  state.funAnomalyTimer = 2.6;

  state.shakeIntensity = Math.max(state.shakeIntensity, 14);
  state.shakeTimer = Math.max(state.shakeTimer, 0.55);
  state.flashColor = 'rgba(255, 227, 122, 0.52)';
  state.flashTimer = Math.max(state.flashTimer, 0.28);

  spawnFloatingText(
    state,
    '0.0001 HP',
    FRISK_STAGE_CENTER_X,
    FRISK_STAGE_CENTER_Y - 12,
    '#ffe37a',
    1.35,
    1.6,
  );
  spawnParticles(state, FRISK_STAGE_CENTER_X, FRISK_STAGE_CENTER_Y + 10, 22, '#ffe37a', 150, 40);

  bus.emit('lastBreathStart', { tension: state.temporalTension });
  bus.emit('sfx', { id: 'last_breath_crack', intensity: 1.2 });
  bus.emit('screenShake', { intensity: 14, duration: 0.55 });
  bus.emit('flash', { color: 'rgba(255, 227, 122, 0.52)', duration: 0.28 });
}

/**
 * Anima la fractura del Corredor, los susurros periódicos de Gaster y la progresión de Brecha #01.
 */
export function updateLastBreath(
  state: BattleState,
  dt: number,
  bus: EventBus,
): LastBreathUpdateResult {
  if (!state.lastBreath.active || dt <= 0) {
    return { cinematicFinished: false, whisperText: null };
  }

  const lb = state.lastBreath;

  if (lb.phase === 1) {
    lb.crackIntensity = Math.min(1, lb.crackIntensity + dt * 0.44);
    lb.breachProgress = Math.min(0.55, lb.breachProgress + dt * 0.16);
    lb.gasterWhisperTimer -= dt;

    let whisperText: string | null = null;
    if (lb.gasterWhisperTimer <= 0) {
      lb.gasterWhisperTimer = 4.5;
      whisperText = GASTER_WHISPERS[0];
      bus.emit('voice', { voice: 'gaster' });
      bus.emit('dialogue', {
        speaker: 'gaster',
        text: whisperText,
        glitch: true,
      });
    }

    if (state.phaseTimer >= 3.2 && lb.crackIntensity >= 0.95) {
      lb.phase = 2;
      lb.crackIntensity = 1;
      lb.gasterWhisperTimer = 3.8;
      return { cinematicFinished: true, whisperText };
    }

    return { cinematicFinished: false, whisperText };
  }

  // Fase 2: Sobrecarga Final en batalla activa
  lb.crackIntensity = 0.86 + 0.14 * Math.abs(Math.sin(state.phaseTimer * 3.5));
  lb.breachProgress = Math.min(0.95, lb.breachProgress + dt * 0.032);
  lb.gasterWhisperTimer -= dt;

  if (lb.gasterWhisperTimer <= 0) {
    lb.gasterWhisperTimer = 4.6;
    const idx = (state.turnNumber + state.roundNumber + Math.floor(state.phaseTimer)) % GASTER_WHISPERS.length;
    const whisperText = GASTER_WHISPERS[idx];
    state.funAnomalyType = 'gaster_flicker';
    state.funAnomalyTimer = 0.65;
    bus.emit('voice', { voice: 'gaster' });
    return { cinematicFinished: false, whisperText };
  }

  return { cinematicFinished: false, whisperText: null };
}
