import { MAX_KR } from './constants';
import type { FriskCombatState } from './types';

export interface KarmaDamageResult {
  hpLost: number;
  krAdded: number;
  killed: boolean;
}

export interface KarmaTickResult {
  drained: number;
  ticked: boolean;
}

export interface HealResult {
  healed: number;
  krCleared: number;
}

/**
 * Devuelve el intervalo en segundos entre cada tick de drenaje de 1 HP por KARMA.
 * Fiel a Undertale: cuanto mayor es el KR acumulado, mucho más rápido drena la vida.
 */
export function getKarmaTickInterval(kr: number): number {
  if (kr >= 35) return 0.085; // ~11.8 HP/s
  if (kr >= 25) return 0.14; // ~7.1 HP/s
  if (kr >= 15) return 0.24; // ~4.2 HP/s
  if (kr >= 6) return 0.42; // ~2.4 HP/s
  return 0.75; // ~1.3 HP/s
}

/**
 * Velocidad instantánea aproximada de drenaje (HP/s) según el nivel actual de KR.
 */
export function getKarmaDrainRate(kr: number): number {
  if (kr <= 0) return 0;
  return 1 / getKarmaTickInterval(kr);
}

/**
 * Aplica daño de contacto de Sans (0 invulnerability frames):
 * - Reduce HP inmediatamente según `baseDamage * dt`.
 * - Si HP llega a <= 0, el daño de contacto SÍ mata al humano.
 * - Si sigue vivo, acumula veneno KR según `krGain * dt`, limitado por `MAX_KR`
 *   y por la vida drenable restante (`hp - 1`) para mantener la barra KR coherente.
 */
export function applyKarmaContactDamage(
  frisk: FriskCombatState,
  baseDamage: number,
  krGain: number,
  dt = 1,
): KarmaDamageResult {
  if (frisk.hp <= 0 || dt <= 0) {
    return { hpLost: 0, krAdded: 0, killed: frisk.hp <= 0 };
  }

  const rawDamage = Math.max(0, baseDamage * dt);
  const rawKr = Math.max(0, krGain * dt);

  const prevHp = frisk.hp;
  frisk.hp = Math.max(0, frisk.hp - rawDamage);
  const hpLost = prevHp - frisk.hp;

  if (frisk.hp <= 0) {
    frisk.hp = 0;
    frisk.kr = 0;
    frisk.krTickTimer = 0;
    return { hpLost, krAdded: 0, killed: true };
  }

  const maxAllowedKr = Math.min(MAX_KR, Math.max(0, frisk.hp - 1));
  const prevKr = frisk.kr;
  frisk.kr = Math.min(maxAllowedKr, Math.max(0, frisk.kr + rawKr));
  const krAdded = Math.max(0, frisk.kr - prevKr);

  return { hpLost, krAdded, killed: false };
}

/**
 * Drena gradualmente el HP de Frisk según el KARMA acumulado.
 * Regla sagrada de Undertale: el veneno pasivo de KR NUNCA mata ni baja el HP de 1.
 */
export function tickKarmaDrain(frisk: FriskCombatState, dt: number): KarmaTickResult {
  if (dt <= 0 || frisk.kr <= 0 || frisk.hp <= 0) {
    if (frisk.kr <= 0) frisk.krTickTimer = 0;
    return { drained: 0, ticked: false };
  }

  frisk.krTickTimer += dt;
  let totalDrained = 0;
  let ticked = false;

  // Bucle seguro incluso ante deltas grandes en tests deterministas
  let guard = 0;
  while (frisk.kr > 0 && guard < 128) {
    guard++;
    const interval = getKarmaTickInterval(frisk.kr);
    if (frisk.krTickTimer < interval) break;

    frisk.krTickTimer -= interval;
    ticked = true;

    const krStep = Math.min(1, frisk.kr);
    frisk.kr = Math.max(0, frisk.kr - krStep);

    if (frisk.hp > 1) {
      const drainAmount = Math.min(krStep, frisk.hp - 1);
      frisk.hp = Math.max(1, frisk.hp - drainAmount);
      totalDrained += drainAmount;
    }
  }

  if (frisk.kr <= 0.0001) {
    frisk.kr = 0;
    frisk.krTickTimer = 0;
  }

  return { drained: totalDrained, ticked };
}

/**
 * Cura a Frisk con un ítem y purga una parte proporcional del veneno KARMA acumulado.
 */
export function applyHealToFrisk(frisk: FriskCombatState, amount: number): HealResult {
  if (amount <= 0 || frisk.hp <= 0) {
    return { healed: 0, krCleared: 0 };
  }

  const prevHp = frisk.hp;
  frisk.hp = Math.min(frisk.maxHp, frisk.hp + amount);
  const healed = frisk.hp - prevHp;

  const prevKr = frisk.kr;
  if (frisk.hp >= frisk.maxHp) {
    frisk.kr = 0;
  } else {
    const cleanse = Math.ceil(Math.max(amount * 0.45, healed * 0.5));
    frisk.kr = Math.max(0, frisk.kr - cleanse);
    frisk.kr = Math.min(frisk.kr, Math.max(0, frisk.hp - 1));
  }

  if (frisk.kr <= 0) {
    frisk.kr = 0;
    frisk.krTickTimer = 0;
  }

  return {
    healed,
    krCleared: Math.max(0, prevKr - frisk.kr),
  };
}
