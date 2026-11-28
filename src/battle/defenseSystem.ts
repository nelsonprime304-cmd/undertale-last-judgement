import type { EventBus } from '../core/eventBus';
import { FRISK_STAGE_CENTER_X, FRISK_STAGE_CENTER_Y } from './constants';
import { spawnFloatingText, spawnParticles } from './attacks';
import type { BattleState, DefenseSlash } from './types';

export interface DodgeInputResult {
  handled: boolean;
  outcome: DefenseSlash['outcome'] | 'early_stumble' | null;
  sansHit: boolean;
  lethal: boolean;
  perfect: boolean;
}

export interface DefenseUpdateResult {
  finished: boolean;
  sansHit: boolean;
  lethal: boolean;
}

function createSlash(
  state: BattleState,
  index: number,
  totalSlashes: number,
  isFeint: boolean,
): DefenseSlash {
  const aiTier = state.adaptationReport.aiTier;
  let duration = Math.max(0.62, 0.86 - aiTier * 0.024);
  if (state.lastBreath.active) {
    duration = Math.max(0.58, duration - 0.04);
  }
  if (index >= 1) {
    // El segundo corte del Doble Tajo llega más rápido y exige reflejos reales
    duration = Math.max(0.52, duration * 0.82);
  }

  const direction: 'left' | 'right' =
    (state.turnNumber + index) % 2 === 0 ? 'left' : 'right';

  return {
    index,
    totalSlashes,
    isFeint: index === 0 ? isFeint : false,
    progress: 0,
    duration,
    sweetSpotStart: 0.55,
    sweetSpotEnd: 0.85,
    perfectStart: 0.65,
    perfectEnd: 0.77,
    direction,
    resolved: false,
  };
}

function spendSansStamina(state: BattleState, amount: number): void {
  if (state.sandbox.infiniteStamina) return;
  state.sans.stamina = Math.max(0, state.sans.stamina - amount);
}

function applySansHit(state: BattleState, slash: DefenseSlash, bus: EventBus): void {
  slash.resolved = true;
  slash.outcome = 'miss';
  state.defense.active = false;
  state.defense.pendingSecondSlash = false;
  state.defense.feintPaused = false;
  state.defense.dodgeFeedback = '¡IMPACTO DIRECTO!';
  state.defense.dodgeFeedbackTimer = 1.5;

  state.sans.expression = 'hit';
  state.sans.slashScar = true;
  state.frisk.pose = 'slash_strike';
  state.frisk.poseTimer = 0.6;

  state.shakeIntensity = Math.max(state.shakeIntensity, 14);
  state.shakeTimer = Math.max(state.shakeTimer, 0.45);
  state.flashColor = 'rgba(255, 36, 36, 0.55)';
  state.flashTimer = Math.max(state.flashTimer, 0.24);

  spawnFloatingText(
    state,
    '9999999',
    FRISK_STAGE_CENTER_X,
    FRISK_STAGE_CENTER_Y + 26,
    '#ff2c2c',
    1.55,
    1.4,
  );
  spawnParticles(state, FRISK_STAGE_CENTER_X, FRISK_STAGE_CENTER_Y + 40, 18, '#ff3333', 165, 190);

  bus.emit('sfx', { id: 'sans_hit', intensity: 1.2 });
  bus.emit('screenShake', { intensity: 14, duration: 0.45 });
  bus.emit('flash', { color: 'rgba(255, 36, 36, 0.55)', duration: 0.24 });
}

/**
 * Inicia el ataque de tajo de Frisk durante `frisk_attack`, soportando finta y Doble Tajo.
 */
export function startFriskSlash(
  state: BattleState,
  isFeint: boolean,
  isDoubleSlash: boolean,
  bus: EventBus,
): DefenseSlash {
  const slash = createSlash(state, 0, isDoubleSlash ? 2 : 1, isFeint);

  state.defense.active = true;
  state.defense.slash = slash;
  state.defense.pendingSecondSlash = isDoubleSlash;
  state.defense.feintPaused = false;
  state.defense.feintPauseTimer = 0;
  state.defense.lastDodgeDir = 0;
  state.defense.dodgeFeedback = isDoubleSlash
    ? '¡DOBLE TAJO! PREPÁRATE'
    : isFeint
      ? '¡CUIDADO CON EL AMAGUE!'
      : '¡ESQUIVA A TIEMPO!';
  state.defense.dodgeFeedbackTimer = 0.9;

  state.frisk.pose = 'slash_windup';
  state.frisk.poseTimer = slash.duration;

  bus.emit('sfx', {
    id: isFeint ? 'slash_feint' : 'slash_swing',
    intensity: isDoubleSlash ? 1.1 : 0.9,
  });

  return slash;
}

/**
 * Procesa el input táctico de esquiva del jugador durante `frisk_attack`.
 * - Ventana `perfect`: coste `-3` Estamina, texto "FALLÓ (PERFECTO)", evento `sans_dodge_perfect`.
 * - Ventana `good`: coste `-7` Estamina, texto "FALLÓ".
 * - Fuera de ventana: penaliza energía (o falla fatalmente si Sans está agotado / demasiado tarde).
 */
export function handleDodgeInput(
  state: BattleState,
  dir: 'left' | 'right' | undefined,
  bus: EventBus,
): DodgeInputResult {
  const defense = state.defense;
  const slash = defense.slash;

  if (!defense.active || !slash || slash.resolved) {
    return { handled: false, outcome: null, sansHit: false, lethal: false, perfect: false };
  }

  const dodgeSign: -1 | 1 =
    dir === 'left' ? -1 : dir === 'right' ? 1 : slash.direction === 'left' ? 1 : -1;

  // Si cae en la pausa de la finta, tropieza gastando Estamina y aún debe esquivar el golpe real
  if (defense.feintPaused) {
    spendSansStamina(state, 10);
    state.sans.fatigue = Math.min(100, state.sans.fatigue + 5);
    state.sans.dodgeOffsetX = dodgeSign * 22;
    defense.dodgeFeedback = '¡CAÍSTE EN LA FINTA! (-10 EST)';
    defense.dodgeFeedbackTimer = 0.7;
    bus.emit('sfx', { id: 'slash_feint', intensity: 1.0 });
    return { handled: true, outcome: 'early_stumble', sansHit: false, lethal: false, perfect: false };
  }

  const p = slash.progress;

  // Ventana PERFECT
  if (p >= slash.perfectStart && p <= slash.perfectEnd) {
    slash.resolved = true;
    slash.outcome = 'perfect';
    spendSansStamina(state, 3);
    state.sans.fatigue = Math.min(100, state.sans.fatigue + 1.5);
    state.sans.dodgesUsed += 1;
    state.sans.dodgeOffsetX = dodgeSign * 58;
    state.sans.expression = state.lastBreath.active ? 'last_breath' : 'wink';
    defense.lastDodgeDir = dodgeSign;
    defense.dodgeFeedback = 'FALLÓ (PERFECTO)';
    defense.dodgeFeedbackTimer = 1.0;

    spawnFloatingText(
      state,
      'FALLÓ (PERFECTO)',
      FRISK_STAGE_CENTER_X + dodgeSign * 44,
      FRISK_STAGE_CENTER_Y - 26,
      '#4be8ff',
      1.12,
      0.95,
    );
    spawnParticles(state, FRISK_STAGE_CENTER_X + dodgeSign * 44, FRISK_STAGE_CENTER_Y, 10, '#4be8ff', 110, 60);

    bus.emit('sfx', { id: 'sans_dodge_perfect', intensity: 1.0 });
    bus.emit('sansDodge', { perfect: true, staminaLeft: state.sans.stamina });

    return { handled: true, outcome: 'perfect', sansHit: false, lethal: false, perfect: true };
  }

  // Ventana GOOD
  if (p >= slash.sweetSpotStart && p <= slash.sweetSpotEnd) {
    slash.resolved = true;
    slash.outcome = 'good';
    spendSansStamina(state, 7);
    state.sans.fatigue = Math.min(100, state.sans.fatigue + 3.5);
    state.sans.dodgesUsed += 1;
    state.sans.dodgeOffsetX = dodgeSign * 46;
    state.sans.expression = state.lastBreath.active
      ? 'last_breath'
      : state.sans.stamina < 32
        ? 'sweat'
        : 'calm';
    defense.lastDodgeDir = dodgeSign;
    defense.dodgeFeedback = 'FALLÓ';
    defense.dodgeFeedbackTimer = 0.85;

    spawnFloatingText(
      state,
      'FALLÓ',
      FRISK_STAGE_CENTER_X + dodgeSign * 38,
      FRISK_STAGE_CENTER_Y - 22,
      '#ffffff',
      1.0,
      0.85,
    );

    bus.emit('sfx', { id: 'sans_dodge', intensity: 0.9 });
    bus.emit('sansDodge', { perfect: false, staminaLeft: state.sans.stamina });

    return { handled: true, outcome: 'good', sansHit: false, lethal: false, perfect: false };
  }

  // Demasiado pronto (antes de sweetSpotStart)
  if (p < slash.sweetSpotStart) {
    if (!state.sandbox.infiniteStamina && state.sans.stamina < 12) {
      applySansHit(state, slash, bus);
      return { handled: true, outcome: 'miss', sansHit: true, lethal: true, perfect: false };
    }
    spendSansStamina(state, 10);
    state.sans.fatigue = Math.min(100, state.sans.fatigue + 6);
    state.sans.dodgeOffsetX = dodgeSign * 20;
    defense.dodgeFeedback = '¡MUY PRONTO! (-10 EST)';
    defense.dodgeFeedbackTimer = 0.65;
    bus.emit('sfx', { id: 'slash_feint', intensity: 0.8 });
    return { handled: true, outcome: 'early_stumble', sansHit: false, lethal: false, perfect: false };
  }

  // Demasiado tarde (después de sweetSpotEnd)
  const isSecondOfDoubleSlash = slash.totalSlashes >= 2 && slash.index >= 1;
  if (!isSecondOfDoubleSlash && (state.sandbox.infiniteStamina || state.sans.stamina >= 18)) {
    slash.resolved = true;
    slash.outcome = 'auto_dodge';
    spendSansStamina(state, 16);
    state.sans.fatigue = Math.min(100, state.sans.fatigue + 9);
    state.sans.dodgesUsed += 1;
    state.sans.dodgeOffsetX = dodgeSign * 38;
    defense.lastDodgeDir = dodgeSign;
    defense.dodgeFeedback = 'ESQUIVE FORZADO (-16 EST)';
    defense.dodgeFeedbackTimer = 0.85;
    spawnFloatingText(state, 'FALLÓ', FRISK_STAGE_CENTER_X + dodgeSign * 30, FRISK_STAGE_CENTER_Y - 18, '#cccccc', 0.95, 0.8);
    bus.emit('sfx', { id: 'sans_dodge', intensity: 0.75 });
    bus.emit('sansDodge', { perfect: false, staminaLeft: state.sans.stamina });
    return { handled: true, outcome: 'auto_dodge', sansHit: false, lethal: false, perfect: false };
  }

  applySansHit(state, slash, bus);
  return { handled: true, outcome: 'miss', sansHit: true, lethal: true, perfect: false };
}

/**
 * Actualiza el progreso del tajo activo, gestiona la pausa de finta, el auto-esquive canónico
 * y la cadena del Doble Tajo.
 */
export function updateDefense(state: BattleState, bus: EventBus, dt: number): DefenseUpdateResult {
  if (dt <= 0) return { finished: false, sansHit: false, lethal: false };

  // Retorno suave del sprite de Sans a su posición central
  state.sans.dodgeOffsetX *= Math.exp(-8.5 * dt);
  if (Math.abs(state.sans.dodgeOffsetX) < 0.3) state.sans.dodgeOffsetX = 0;

  state.defense.dodgeFeedbackTimer = Math.max(0, state.defense.dodgeFeedbackTimer - dt);

  const defense = state.defense;
  const slash = defense.slash;
  if (!defense.active || !slash) {
    return { finished: true, sansHit: false, lethal: false };
  }

  // Post-resolución: breve respiro legible antes de encadenar el segundo corte o cerrar la fase
  if (slash.resolved) {
    slash.progress += dt / 0.5;
    if (slash.progress >= 1.45) {
      if (defense.pendingSecondSlash) {
        defense.pendingSecondSlash = false;
        const second = createSlash(state, 1, 2, false);
        defense.slash = second;
        defense.feintPaused = false;
        defense.feintPauseTimer = 0;
        defense.dodgeFeedback = '¡SEGUNDO CORTE! ¡ESQUIVA YA!';
        defense.dodgeFeedbackTimer = 0.85;
        state.frisk.pose = 'slash_windup';
        state.frisk.poseTimer = second.duration;
        bus.emit('sfx', { id: 'slash_swing', intensity: 1.25 });
        bus.emit('screenShake', { intensity: 4, duration: 0.14 });
        return { finished: false, sansHit: false, lethal: false };
      }

      defense.active = false;
      defense.slash = null;
      return { finished: true, sansHit: false, lethal: false };
    }
    return { finished: false, sansHit: false, lethal: false };
  }

  // Gestión de finta: congela el tajo un instante antes de la ventana de impacto
  if (slash.isFeint && !defense.feintPaused && defense.feintPauseTimer === 0 && slash.progress >= 0.44) {
    defense.feintPaused = true;
    defense.feintPauseTimer = 0.28;
    defense.dodgeFeedback = '¡AMAGUE... ESPERA!';
    defense.dodgeFeedbackTimer = 0.35;
    bus.emit('sfx', { id: 'slash_feint', intensity: 1.0 });
    return { finished: false, sansHit: false, lethal: false };
  }

  if (defense.feintPaused) {
    defense.feintPauseTimer -= dt;
    if (defense.feintPauseTimer <= 0) {
      defense.feintPaused = false;
      defense.feintPauseTimer = -1; // Marca para no volver a pausar este mismo corte
      slash.progress = Math.max(slash.progress, 0.5);
      defense.dodgeFeedback = '¡AHORA!';
      defense.dodgeFeedbackTimer = 0.45;
      bus.emit('sfx', { id: 'slash_swing', intensity: 1.1 });
    }
    return { finished: false, sansHit: false, lethal: false };
  }

  // Avance normal del corte
  slash.progress += dt / Math.max(0.25, slash.duration);

  if (slash.progress >= slash.sweetSpotStart) {
    state.frisk.pose = 'slash_strike';
  }

  // Si superó la ventana sin input del jugador: auto-esquive canónico o impacto fatal
  if (slash.progress >= slash.sweetSpotEnd) {
    const isSecondOfDoubleSlash = slash.totalSlashes >= 2 && slash.index >= 1;
    const canAutoDodge =
      !isSecondOfDoubleSlash && (state.sandbox.infiniteStamina || state.sans.stamina > 24);

    if (canAutoDodge) {
      slash.resolved = true;
      slash.outcome = 'auto_dodge';
      slash.progress = 1.0;
      spendSansStamina(state, 15);
      state.sans.fatigue = Math.min(100, state.sans.fatigue + 9);
      state.sans.dodgesUsed += 1;

      const dodgeSign: -1 | 1 = slash.direction === 'left' ? 1 : -1;
      state.sans.dodgeOffsetX = dodgeSign * 42;
      state.sans.expression = state.lastBreath.active
        ? 'last_breath'
        : state.sans.stamina < 30
          ? 'sweat'
          : 'serious';
      defense.lastDodgeDir = dodgeSign;
      defense.dodgeFeedback = 'AUTO-ESQUIVE (-15 EST)';
      defense.dodgeFeedbackTimer = 0.85;

      spawnFloatingText(
        state,
        'FALLÓ',
        FRISK_STAGE_CENTER_X + dodgeSign * 36,
        FRISK_STAGE_CENTER_Y - 20,
        '#e6e6e6',
        0.95,
        0.8,
      );

      bus.emit('sfx', { id: 'sans_dodge', intensity: 0.78 });
      bus.emit('sansDodge', { perfect: false, staminaLeft: state.sans.stamina });
      return { finished: false, sansHit: false, lethal: false };
    }

    // Sin Estamina suficiente o fallo en el segundo corte letal del Doble Tajo -> IMPACTO
    applySansHit(state, slash, bus);
    return { finished: true, sansHit: true, lethal: true };
  }

  return { finished: false, sansHit: false, lethal: false };
}
