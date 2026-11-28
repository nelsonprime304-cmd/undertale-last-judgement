import { describe, it, expect } from 'vitest';
import { applyHealToFrisk, applyKarmaContactDamage, tickKarmaDrain } from '../src/battle/karma';
import {
  circleIntersectsBeam,
  circleIntersectsRect,
  makeCenteredBox,
  updateSoulPhysics,
} from '../src/battle/boxPhysics';
import type { FriskCombatState, SoulState } from '../src/battle/types';
import { FRISK_CANON_LV, FRISK_CANON_MAX_HP, MAX_KR, SOUL_RADIUS } from '../src/battle/constants';

function makeFrisk(hp = FRISK_CANON_MAX_HP, kr = 0): FriskCombatState {
  return {
    hp,
    maxHp: FRISK_CANON_MAX_HP,
    kr,
    krTickTimer: 0,
    lv: FRISK_CANON_LV,
    atkBonus: 0,
    dustLevel: 0,
    mentalPhase: 'calm',
    pose: 'idle',
    poseTimer: 0,
    hurtShake: 0,
    inventory: [],
    selectedMenuIndex: 0,
    menuIntent: 'FIGHT',
    menuCursorTimer: 0,
    menuCursorX: 0.125,
    lastItemUsedName: null,
  };
}

function makeSoul(mode: 'red' | 'blue' = 'red'): SoulState {
  const box = makeCenteredBox(340, 176);
  return {
    x: box.x + box.w / 2,
    y: box.y + box.h / 2,
    vx: 0,
    vy: 0,
    radius: SOUL_RADIUS,
    mode,
    gravityDir: 'down',
    grounded: false,
    jumpTimer: 0,
    isMoving: false,
    hurtFlash: 0,
    invulnFrames: 0,
  };
}

describe('KARMA (KR) mechanics', () => {
  it('applies immediate contact damage + KR capped at MAX_KR and drains down to 1 HP (never kills via passive KR)', () => {
    const frisk = makeFrisk(40, 0);
    const dmg = applyKarmaContactDamage(frisk, 10, 50, 1);
    expect(dmg.killed).toBe(false);
    expect(frisk.hp).toBe(30);
    expect(frisk.kr).toBeLessThanOrEqual(MAX_KR);
    expect(frisk.kr).toBeGreaterThan(20);

    // Passive drain over 15s finishes all KR ticks and stops at 1 HP
    for (let i = 0; i < 900; i++) {
      tickKarmaDrain(frisk, 1 / 60);
    }
    expect(frisk.hp).toBeGreaterThanOrEqual(1);
    expect(frisk.kr).toBe(0);
  });

  it('allows direct contact damage to kill Frisk at 0 HP and heal purges KR', () => {
    const frisk = makeFrisk(30, 18);
    const heal = applyHealToFrisk(frisk, 40);
    expect(heal.healed).toBe(40);
    expect(frisk.hp).toBe(70);
    expect(frisk.kr).toBeLessThan(18);

    const lethal = applyKarmaContactDamage(frisk, 90, 10, 1);
    expect(lethal.killed).toBe(true);
    expect(frisk.hp).toBe(0);
  });
});

describe('Box physics and geometry', () => {
  it('applies 4D blue gravity and keeps soul clamped inside box', () => {
    const box = makeCenteredBox(340, 176);
    const soul = makeSoul('blue');
    soul.gravityDir = 'right';
    const neutralSteer = {
      moveX: 0,
      moveY: 0,
      wantJump: false,
      stopForBlue: false,
      keepMovingForOrange: false,
      dangerLevel: 0,
    };

    for (let i = 0; i < 90; i++) {
      updateSoulPhysics(soul, box, neutralSteer, 1, 1 / 60);
    }
    expect(soul.grounded).toBe(true);
    expect(soul.x).toBeCloseTo(box.x + box.w - soul.radius, 1);
  });

  it('computes accurate rect and rotated blaster beam collisions', () => {
    expect(circleIntersectsRect(100, 100, 8, 96, 96, 20, 20)).toBe(true);
    expect(circleIntersectsRect(100, 100, 8, 150, 150, 20, 20)).toBe(false);

    // Horizontal beam from (0, 100) pointing right (+0 rad), length 300, halfWidth 16
    expect(circleIntersectsBeam(150, 110, 7, 0, 100, 0, 300, 16)).toBe(true);
    expect(circleIntersectsBeam(150, 145, 7, 0, 100, 0, 300, 16)).toBe(false);

    // Diagonal 45 deg beam from (0, 0)
    expect(circleIntersectsBeam(100, 100, 7, 0, 0, Math.PI / 4, 300, 14)).toBe(true);
    expect(circleIntersectsBeam(100, 20, 7, 0, 0, Math.PI / 4, 300, 14)).toBe(false);
  });
});
