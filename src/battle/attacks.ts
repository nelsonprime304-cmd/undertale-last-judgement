import type { Direction4 } from '../core/types';
import type { EventBus } from '../core/eventBus';
import type { AttackFamily, FriskAttackTelemetry } from '../ai/types';
import {
  FRISK_MENU_BAR_RECT,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAX_KR,
  SOUL_SLAM_SPEED,
} from './constants';
import {
  circleIntersectsBeam,
  circleIntersectsRect,
  getBoxNormalizedCoords,
} from './boxPhysics';
import { applyKarmaContactDamage, tickKarmaDrain } from './karma';
import type {
  BattleState,
  BlasterAttack,
  BoneAttack,
  BoneColor,
  FloatingText,
  MenuBoneAttack,
  SlamWarning,
} from './types';

/**
 * Interfaz estructural mínima compatible con FriskBrain y mocks deterministas en tests.
 */
export interface AttackTelemetrySink {
  recordAttackTelemetry(telemetry: FriskAttackTelemetry): void;
  recordMenuSabotage?(hitFrisk: boolean): void;
}

interface StateAttackRuntime {
  hurtSfxCooldown: number;
  popupCooldown: number;
  popupAccumDamage: number;
  popupAccumKr: number;
  telemetryCooldown: number;
  reportedBoneIds: Set<number>;
  reportedBlasterIds: Set<number>;
  menuBoneHitIds: Set<number>;
}

const runtimeMap = new WeakMap<BattleState, StateAttackRuntime>();

function getRuntime(state: BattleState): StateAttackRuntime {
  let rt = runtimeMap.get(state);
  if (!rt) {
    rt = {
      hurtSfxCooldown: 0,
      popupCooldown: 0,
      popupAccumDamage: 0,
      popupAccumKr: 0,
      telemetryCooldown: 0,
      reportedBoneIds: new Set(),
      reportedBlasterIds: new Set(),
      menuBoneHitIds: new Set(),
    };
    runtimeMap.set(state, rt);
  }
  return rt;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function nextId(state: BattleState): number {
  const id = state.nextEntityId;
  state.nextEntityId += 1;
  return id;
}

export function classifyBoneFamily(color: BoneColor, edge: Direction4, normPos: number): AttackFamily {
  if (color === 'blue') return 'bone_blue';
  if (color === 'orange') return 'bone_orange';
  if (edge === 'down') return 'bone_white_low';
  if (edge === 'up') return 'bone_white_high';
  return normPos >= 0.5 ? 'bone_white_low' : 'bone_white_high';
}

export function classifyBlasterFamily(angleRad: number): AttackFamily {
  const halfPi = Math.PI * 0.5;
  const mod = ((angleRad % halfPi) + halfPi) % halfPi;
  const distToCardinal = Math.min(mod, halfPi - mod);
  return distToCardinal <= 0.22 ? 'blaster_cardinal' : 'blaster_diagonal';
}

export function spawnFloatingText(
  state: BattleState,
  text: string,
  x: number,
  y: number,
  color: string,
  scale = 1,
  maxLife = 0.85,
): FloatingText {
  const ft: FloatingText = {
    id: nextId(state),
    text,
    x,
    y,
    vy: -34,
    color,
    life: maxLife,
    maxLife,
    scale,
  };
  state.floatingTexts.push(ft);
  if (state.floatingTexts.length > 36) {
    state.floatingTexts.shift();
  }
  return ft;
}

export function spawnParticles(
  state: BattleState,
  x: number,
  y: number,
  count: number,
  color: string,
  speed = 110,
  gravity = 160,
): void {
  const clampedCount = clamp(Math.round(count), 1, 32);
  for (let i = 0; i < clampedCount; i++) {
    const angle = (Math.PI * 2 * i) / clampedCount + ((state.nextEntityId + i) % 7) * 0.13;
    const spd = speed * (0.45 + (((i * 37) % 10) / 10) * 0.75);
    const maxLife = 0.32 + (((i * 23) % 10) / 10) * 0.34;
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd - 24,
      size: 2.5 + (i % 3),
      color,
      life: maxLife,
      maxLife,
      gravity,
    });
  }
  if (state.particles.length > 180) {
    state.particles.splice(0, state.particles.length - 180);
  }
}

/**
 * Crea un hueso individual que entra desde el borde especificado de la caja.
 */
export function spawnBone(
  state: BattleState,
  color: BoneColor,
  edge: Direction4,
  normPos: number,
  lengthRatio?: number,
  speed?: number,
  sourcePatternId?: string,
): BoneAttack {
  const box = state.box;
  const clampedNorm = clamp(normPos, 0, 1);
  const defaultLen = color === 'white' ? 0.42 : 0.94;
  const ratio = clamp(lengthRatio ?? defaultLen, 0.14, 0.96);
  const spd = clamp(
    speed ?? (color === 'white' ? 210 : color === 'blue' ? 190 : 218),
    65,
    460,
  );
  const thickness = 13;

  let x = 0;
  let y = 0;
  let w = thickness;
  let h = thickness;
  let vx = 0;
  let vy = 0;
  let travelDist = box.w;

  switch (edge) {
    case 'left':
      w = thickness;
      h = Math.max(22, box.h * ratio);
      x = box.x - w - 6;
      y = box.y + clampedNorm * Math.max(0, box.h - h);
      vx = spd;
      vy = 0;
      travelDist = box.w + w + 48;
      break;
    case 'right':
      w = thickness;
      h = Math.max(22, box.h * ratio);
      x = box.x + box.w + 6;
      y = box.y + clampedNorm * Math.max(0, box.h - h);
      vx = -spd;
      vy = 0;
      travelDist = box.w + w + 48;
      break;
    case 'up':
      w = Math.max(26, box.w * ratio);
      h = thickness;
      x = box.x + clampedNorm * Math.max(0, box.w - w);
      y = box.y - h - 6;
      vx = 0;
      vy = spd;
      travelDist = box.h + h + 48;
      break;
    case 'down':
      w = Math.max(26, box.w * ratio);
      h = thickness;
      x = box.x + clampedNorm * Math.max(0, box.w - w);
      y = box.y + box.h + 6;
      vx = 0;
      vy = -spd;
      travelDist = box.h + h + 48;
      break;
  }

  const maxLife = travelDist / spd + 0.45;
  const bone: BoneAttack = {
    id: nextId(state),
    color,
    x,
    y,
    w,
    h,
    vx,
    vy,
    life: maxLife,
    maxLife,
    family: classifyBoneFamily(color, edge, clampedNorm),
    sourcePatternId,
  };

  state.bones.push(bone);
  return bone;
}

/**
 * Crea una cama/muro de huesos que emerge desde una pared de la caja (Soul Slam o bone_wall).
 */
export function spawnBoneWall(
  state: BattleState,
  color: BoneColor,
  edge: Direction4,
  lengthRatio = 0.3,
  warnTime = 0,
  holdTime = 0.45,
  sourcePatternId?: string,
): BoneAttack[] {
  const box = state.box;
  const ratio = clamp(lengthRatio, 0.16, 0.65);
  const created: BoneAttack[] = [];
  const family: AttackFamily =
    color === 'blue'
      ? 'bone_blue'
      : color === 'orange'
        ? 'bone_orange'
        : edge === 'up'
          ? 'bone_white_high'
          : 'bone_white_low';

  if (edge === 'down' || edge === 'up') {
    const spikeH = Math.max(24, Math.round(box.h * ratio));
    const boneW = 12;
    const step = 18;
    const startX = box.x + 6;
    const endX = box.x + box.w - boneW - 6;
    const y = edge === 'down' ? box.y + box.h - spikeH : box.y;

    for (let x = startX; x <= endX; x += step) {
      const bone: BoneAttack = {
        id: nextId(state),
        color,
        x,
        y,
        w: boneW,
        h: spikeH,
        vx: 0,
        vy: 0,
        life: holdTime,
        maxLife: holdTime,
        family,
        sourcePatternId,
        risingDelay: warnTime > 0 ? warnTime : undefined,
        warnTime: warnTime > 0 ? warnTime : undefined,
      };
      state.bones.push(bone);
      created.push(bone);
    }
  } else {
    const spikeW = Math.max(24, Math.round(box.w * ratio));
    const boneH = 12;
    const step = 18;
    const startY = box.y + 6;
    const endY = box.y + box.h - boneH - 6;
    const x = edge === 'left' ? box.x : box.x + box.w - spikeW;

    for (let y = startY; y <= endY; y += step) {
      const bone: BoneAttack = {
        id: nextId(state),
        color,
        x,
        y,
        w: spikeW,
        h: boneH,
        vx: 0,
        vy: 0,
        life: holdTime,
        maxLife: holdTime,
        family,
        sourcePatternId,
        risingDelay: warnTime > 0 ? warnTime : undefined,
        warnTime: warnTime > 0 ? warnTime : undefined,
      };
      state.bones.push(bone);
      created.push(bone);
    }
  }

  return created;
}

/**
 * Crea una ola escalonada de huesos (túnel ondulante blanco, saltos bajos o barras azules/naranjas).
 */
export function spawnBoneWave(
  state: BattleState,
  color: BoneColor,
  edge: Direction4,
  count: number,
  speed: number,
  gapRatio: number,
  sourcePatternId?: string,
): BoneAttack[] {
  const box = state.box;
  const n = clamp(Math.round(count), 1, 14);
  const spd = clamp(speed, 75, 420);
  const gap = clamp(gapRatio, 0.24, 0.72);
  const spacing = color === 'white'
    ? clamp(spd * 0.26, 36, 74)
    : clamp(spd * 0.34, 56, 98);
  const created: BoneAttack[] = [];

  for (let i = 0; i < n; i++) {
    const offset = i * spacing;

    if (color === 'blue' || color === 'orange') {
      const b = spawnBone(state, color, edge, 0.5, 0.94, spd, sourcePatternId);
      offsetBoneBehindEdge(b, edge, offset);
      b.life += offset / spd;
      b.maxLife = b.life;
      created.push(b);
      continue;
    }

    // Huesos blancos: si gap >= 0.52 generamos huesos bajos saltables; si gap < 0.52, túnel par superior/inferior
    if (gap >= 0.52) {
      const lenRatio = clamp(1 - gap, 0.24, 0.44);
      const normPos = edge === 'left' || edge === 'right' ? 1.0 : (i % 2 === 0 ? 0.15 : 0.85);
      const b = spawnBone(state, 'white', edge, normPos, lenRatio, spd, sourcePatternId);
      offsetBoneBehindEdge(b, edge, offset);
      b.life += offset / spd;
      b.maxLife = b.life;
      created.push(b);
    } else {
      // Túnel estilo Undertale con apertura ondulante
      const waveCenter = 0.5 + 0.22 * Math.sin(i * 0.95);
      const firstLen = clamp(waveCenter - gap * 0.5, 0.14, 0.68);
      const secondLen = clamp(1 - (waveCenter + gap * 0.5), 0.14, 0.68);

      const bA = spawnBone(state, 'white', edge, 0, firstLen, spd, sourcePatternId);
      const bB = spawnBone(state, 'white', edge, 1, secondLen, spd, sourcePatternId);
      offsetBoneBehindEdge(bA, edge, offset);
      offsetBoneBehindEdge(bB, edge, offset);
      const extraLife = offset / spd;
      bA.life += extraLife;
      bA.maxLife = bA.life;
      bB.life += extraLife;
      bB.maxLife = bB.life;
      created.push(bA, bB);
    }
  }

  return created;
}

function offsetBoneBehindEdge(bone: BoneAttack, edge: Direction4, dist: number): void {
  switch (edge) {
    case 'left':
      bone.x -= dist;
      break;
    case 'right':
      bone.x += dist;
      break;
    case 'up':
      bone.y -= dist;
      break;
    case 'down':
      bone.y += dist;
      break;
  }
}

/**
 * Crea un Gaster Blaster en coordenadas lógicas `(x, y)` apuntando en dirección `angle` (rad).
 */
export function spawnBlaster(
  state: BattleState,
  x: number,
  y: number,
  angle: number,
  scale = 1,
  sourcePatternId?: string,
): BlasterAttack {
  const clampedScale = clamp(scale, 0.65, 1.55);
  const clampedX = clamp(x, 28, LOGICAL_WIDTH - 28);
  const clampedY = clamp(y, 28, LOGICAL_HEIGHT - 28);
  const chargeTime = state.lastBreath.active ? 0.48 : 0.56;

  const blaster: BlasterAttack = {
    id: nextId(state),
    x: clampedX,
    y: clampedY,
    angle,
    scale: clampedScale,
    chargeTime,
    fireDuration: 0.4,
    fadeDuration: 0.28,
    elapsed: 0,
    state: 'charging',
    beamWidth: Math.round(34 * clampedScale),
    beamLength: 980,
    recoilOffset: 0,
    family: classifyBlasterFamily(angle),
    sourcePatternId,
  };

  state.blasters.push(blaster);
  return blaster;
}

/**
 * Coloca un Gaster Blaster justo fuera del perímetro de la caja apuntando a través de `(normX, normY)`
 * con inclinación `angleDeg`. Ideal para el Editor de Patrones y presets canónicos.
 */
export function spawnBlasterTargetingBox(
  state: BattleState,
  normX: number,
  normY: number,
  angleDeg: number,
  scale = 1,
  sourcePatternId?: string,
): BlasterAttack {
  const box = state.box;
  const angleRad = (angleDeg * Math.PI) / 180;
  const tx = box.x + clamp(normX, -0.25, 1.25) * box.w;
  const ty = box.y + clamp(normY, -0.25, 1.25) * box.h;

  const dx = Math.cos(angleRad);
  const dy = Math.sin(angleRad);
  const pad = 54;

  // Retrocedemos desde el punto objetivo hasta el borde exterior ampliado de la caja
  let tBack = 140;
  const rdx = -dx;
  const rdy = -dy;
  const left = box.x - pad;
  const right = box.x + box.w + pad;
  const top = box.y - pad;
  const bottom = box.y + box.h + pad;

  if (Math.abs(rdx) > 1e-4) {
    const t = rdx > 0 ? (right - tx) / rdx : (left - tx) / rdx;
    if (t > 12) tBack = Math.min(tBack, t);
  }
  if (Math.abs(rdy) > 1e-4) {
    const t = rdy > 0 ? (bottom - ty) / rdy : (top - ty) / rdy;
    if (t > 12) tBack = Math.min(tBack, t);
  }

  const bx = tx + rdx * tBack;
  const by = ty + rdy * tBack;
  return spawnBlaster(state, bx, by, angleRad, scale, sourcePatternId);
}

/**
 * Ejecuta un Soul Slam telequinético 4D:
 * - Pone el alma en modo 'blue' y asigna `gravityDir`.
 * - Impulsa el alma contra la pared elegida a `SOUL_SLAM_SPEED`.
 * - Genera un `SlamWarning` que levantará una cama de huesos tras ~0.34s.
 */
export function triggerSoulSlam(state: BattleState, direction: Direction4, bus: EventBus): SlamWarning {
  const soul = state.soul;
  soul.mode = 'blue';
  soul.gravityDir = direction;
  soul.grounded = false;
  soul.jumpTimer = 0;

  switch (direction) {
    case 'down':
      soul.vx = 0;
      soul.vy = SOUL_SLAM_SPEED;
      break;
    case 'up':
      soul.vx = 0;
      soul.vy = -SOUL_SLAM_SPEED;
      break;
    case 'left':
      soul.vx = -SOUL_SLAM_SPEED;
      soul.vy = 0;
      break;
    case 'right':
      soul.vx = SOUL_SLAM_SPEED;
      soul.vy = 0;
      break;
  }

  state.sans.eyeFlameTimer = Math.max(state.sans.eyeFlameTimer, 0.78);
  if (!state.lastBreath.active) {
    state.sans.expression = 'blue_eye';
  }

  const isVertical = direction === 'down' || direction === 'up';
  const spikeHeight = isVertical
    ? Math.round(state.box.h * 0.28)
    : Math.round(state.box.w * 0.2);

  const warning: SlamWarning = {
    id: nextId(state),
    direction,
    elapsed: 0,
    warnDuration: 0.34,
    spikeHeight,
    triggered: false,
  };
  state.slamWarnings.push(warning);

  state.shakeIntensity = Math.max(state.shakeIntensity, 7.5);
  state.shakeTimer = Math.max(state.shakeTimer, 0.22);

  bus.emit('soulSlam', { direction });
  bus.emit('sfx', { id: 'soul_slam', intensity: 1.0 });
  bus.emit('screenShake', { intensity: 7.5, duration: 0.22 });

  return warning;
}

/**
 * Crea un hueso deslizante sobre los 4 botones del menú de Frisk durante `frisk_menu`.
 */
export function spawnMenuBone(state: BattleState, fromRight = true): MenuBoneAttack {
  const mb: MenuBoneAttack = {
    id: nextId(state),
    x: fromRight ? 1.05 : -0.05,
    vx: fromRight ? -0.6 : 0.6,
    width: 0.088,
    life: 2.2,
    hitCooldown: 0,
  };
  state.menuBones.push(mb);
  return mb;
}

/**
 * Crea la jaula letal de huesos de "te la creíste, niño" (`dunked_on`).
 */
export function spawnDunkedOnCage(state: BattleState): void {
  const box = state.box;
  const cx = state.soul.x;
  const cy = state.soul.y;
  const radius = 58;
  const speed = 96;

  // 4 muros cerrándose desde las 4 direcciones directo sobre el alma
  const sides: Array<{ x: number; y: number; w: number; h: number; vx: number; vy: number; dir: Direction4 }> = [
    { x: cx - radius, y: box.y, w: 14, h: box.h, vx: speed, vy: 0, dir: 'left' },
    { x: cx + radius - 14, y: box.y, w: 14, h: box.h, vx: -speed, vy: 0, dir: 'right' },
    { x: box.x, y: cy - radius, w: box.w, h: 14, vx: 0, vy: speed, dir: 'up' },
    { x: box.x, y: cy + radius - 14, w: box.w, h: 14, vx: 0, vy: -speed, dir: 'down' },
  ];

  for (const s of sides) {
    state.bones.push({
      id: nextId(state),
      color: 'white',
      x: s.x,
      y: s.y,
      w: s.w,
      h: s.h,
      vx: s.vx,
      vy: s.vy,
      life: 1.4,
      maxLife: 1.4,
      family: 'mercy_trap',
    });
  }
}

function boneHurtsSoul(color: BoneColor, soulIsMoving: boolean): boolean {
  if (color === 'white') return true;
  if (color === 'blue') return soulIsMoving;
  // orange
  return !soulIsMoving;
}

export interface AttackUpdateResult {
  friskKilled: boolean;
  damageDealt: number;
}

/**
 * Actualiza todos los proyectiles, avisos de Soul Slam, huesos del menú, veneno KARMA,
 * partículas y textos flotantes; resuelve colisiones respetando colores Blanco/Azul/Naranja
 * y reporta telemetría real al cerebro adaptativo de Frisk.
 */
export function updateAttacksAndCollisions(
  state: BattleState,
  brain: AttackTelemetrySink | null,
  bus: EventBus,
  dt: number,
): AttackUpdateResult {
  if (dt <= 0) return { friskKilled: false, damageDealt: 0 };

  const rt = getRuntime(state);
  rt.hurtSfxCooldown = Math.max(0, rt.hurtSfxCooldown - dt);
  rt.popupCooldown = Math.max(0, rt.popupCooldown - dt);
  rt.telemetryCooldown = Math.max(0, rt.telemetryCooldown - dt);

  const soul = state.soul;
  const box = state.box;
  const hitboxR = Math.max(2, soul.radius - 1.0);
  const canTakeCombatDamage =
    (state.phase === 'sans_turn' || state.phase === 'dunked_on') &&
    state.frisk.hp > 0 &&
    soul.invulnFrames <= 0;

  let totalDamageDealt = 0;

  // 1. Actualizar SlamWarnings -> levantan camas de huesos tras warnDuration
  for (let i = state.slamWarnings.length - 1; i >= 0; i--) {
    const w = state.slamWarnings[i];
    w.elapsed += dt;
    if (!w.triggered && w.elapsed >= w.warnDuration) {
      w.triggered = true;
      const ratio =
        w.direction === 'down' || w.direction === 'up'
          ? clamp(w.spikeHeight / Math.max(1, box.h), 0.18, 0.45)
          : clamp(w.spikeHeight / Math.max(1, box.w), 0.16, 0.35);
      spawnBoneWall(state, 'white', w.direction, ratio, 0, 0.44);
      state.shakeIntensity = Math.max(state.shakeIntensity, 5.5);
      state.shakeTimer = Math.max(state.shakeTimer, 0.16);
      bus.emit('sfx', { id: 'bone_wall', intensity: 0.95 });
      bus.emit('screenShake', { intensity: 5.5, duration: 0.16 });
    }
    if (w.elapsed >= w.warnDuration + 0.48) {
      state.slamWarnings.splice(i, 1);
    }
  }

  // 2. Actualizar huesos y detectar colisión
  let hitBone: BoneAttack | null = null;

  for (let i = state.bones.length - 1; i >= 0; i--) {
    const bone = state.bones[i];
    bone.damagedThisTick = false;

    if (bone.risingDelay !== undefined && bone.risingDelay > 0) {
      bone.risingDelay = Math.max(0, bone.risingDelay - dt);
      continue;
    }

    bone.x += bone.vx * dt;
    bone.y += bone.vy * dt;
    bone.life -= dt;

    if (canTakeCombatDamage && !hitBone) {
      if (circleIntersectsRect(soul.x, soul.y, hitboxR, bone.x, bone.y, bone.w, bone.h)) {
        if (boneHurtsSoul(bone.color, soul.isMoving)) {
          hitBone = bone;
          bone.damagedThisTick = true;
        }
      }
    }

    if (bone.life <= 0) {
      // Reportar exposición si el hueso nunca golpeó (para aprendizaje incluso al esquivar)
      if (brain && !rt.reportedBoneIds.has(bone.id) && (bone.vx !== 0 || bone.vy !== 0)) {
        const cx = bone.x + bone.w * 0.5;
        const cy = bone.y + bone.h * 0.5;
        const { normX, normY } = getBoxNormalizedCoords(cx, cy, box);
        brain.recordAttackTelemetry({
          family: bone.family,
          patternId: bone.sourcePatternId,
          boxNormX: normX,
          boxNormY: normY,
          dealtDamage: false,
        });
        rt.reportedBoneIds.add(bone.id);
      }
      rt.reportedBoneIds.delete(bone.id);
      state.bones.splice(i, 1);
    }
  }

  // 3. Actualizar Gaster Blasters y colisión de rayos
  let hitBlaster: BlasterAttack | null = null;

  for (let i = state.blasters.length - 1; i >= 0; i--) {
    const b = state.blasters[i];
    b.elapsed += dt;

    if (b.state === 'charging' && b.elapsed >= b.chargeTime) {
      b.state = 'firing';
      state.shakeIntensity = Math.max(state.shakeIntensity, 7.5 * b.scale);
      state.shakeTimer = Math.max(state.shakeTimer, 0.22);
      state.flashColor = 'rgba(255, 255, 255, 0.22)';
      state.flashTimer = Math.max(state.flashTimer, 0.08);
      bus.emit('sfx', { id: 'blaster_fire', intensity: clamp(b.scale, 0.7, 1.3) });
      bus.emit('screenShake', { intensity: 7.5 * b.scale, duration: 0.22 });
      bus.emit('flash', { color: 'rgba(255, 255, 255, 0.22)', duration: 0.08 });
    }

    if (b.state === 'firing') {
      b.recoilOffset = Math.min(18 * b.scale, b.recoilOffset + dt * 115);

      if (canTakeCombatDamage && !hitBlaster) {
        const originX = b.x - Math.cos(b.angle) * b.recoilOffset;
        const originY = b.y - Math.sin(b.angle) * b.recoilOffset;
        const halfW = b.beamWidth * 0.44;
        if (circleIntersectsBeam(soul.x, soul.y, hitboxR, originX, originY, b.angle, b.beamLength, halfW)) {
          hitBlaster = b;
        }
      }

      if (b.elapsed >= b.chargeTime + b.fireDuration) {
        b.state = 'fading';
      }
    } else if (b.state === 'fading') {
      b.recoilOffset = Math.max(0, b.recoilOffset - dt * 28);
    }

    if (b.elapsed >= b.chargeTime + b.fireDuration + b.fadeDuration) {
      if (brain && !rt.reportedBlasterIds.has(b.id)) {
        // Proyección aproximada del centro del rayo en la caja
        const { normX, normY } = getBoxNormalizedCoords(
          box.x + box.w * 0.5,
          box.y + box.h * 0.5,
          box,
        );
        brain.recordAttackTelemetry({
          family: b.family,
          patternId: b.sourcePatternId,
          boxNormX: normX,
          boxNormY: normY,
          dealtDamage: false,
        });
        rt.reportedBlasterIds.add(b.id);
      }
      rt.reportedBlasterIds.delete(b.id);
      state.blasters.splice(i, 1);
    }
  }

  // 4. Aplicar daño de contacto combinado (sin apilar múltiples huesos solapados el mismo tick)
  if (canTakeCombatDamage && (hitBone || hitBlaster)) {
    let baseDps = 0;
    let krDps = 0;

    if (state.phase === 'dunked_on') {
      baseDps = 190;
      krDps = 40;
    } else {
      if (hitBone) {
        baseDps += 26;
        krDps += 24;
      }
      if (hitBlaster) {
        baseDps += 46;
        krDps += 34;
      }
      // En Último Aliento los ataques de Sans queman un poco más fuerte
      if (state.lastBreath.active) {
        baseDps *= 1.18;
        krDps *= 1.15;
      }
    }

    const res = applyKarmaContactDamage(state.frisk, baseDps, krDps, dt);
    totalDamageDealt += res.hpLost;
    state.totalDamageDealtThisTurn += res.hpLost;

    soul.hurtFlash = 0.14;
    state.frisk.hurtShake = 0.18;
    state.frisk.pose = 'hurt';
    state.frisk.poseTimer = 0.24;

    if (res.hpLost > 0) {
      rt.popupAccumDamage += res.hpLost;
      rt.popupAccumKr += res.krAdded;

      bus.emit('friskDamaged', {
        amount: res.hpLost,
        krAdded: res.krAdded,
        x: soul.x,
        y: soul.y,
      });

      if (rt.hurtSfxCooldown <= 0) {
        rt.hurtSfxCooldown = 0.095;
        bus.emit('sfx', { id: 'soul_hurt', intensity: hitBlaster ? 1.1 : 0.85 });
        spawnParticles(state, soul.x, soul.y, hitBlaster ? 6 : 3, '#c84bff', 95, 110);
      }

      if (rt.popupCooldown <= 0 || res.killed) {
        const dmgInt = Math.max(1, Math.round(rt.popupAccumDamage));
        const label = rt.popupAccumKr >= 1 ? `-${dmgInt} KR` : `-${dmgInt}`;
        spawnFloatingText(state, label, soul.x, soul.y - 16, '#d95eff', res.killed ? 1.25 : 0.92, 0.72);
        rt.popupAccumDamage = 0;
        rt.popupAccumKr = 0;
        rt.popupCooldown = 0.24;
      }
    }

    // Reportar telemetría real de impacto al cerebro adaptativo
    if (brain) {
      const primaryFamily: AttackFamily = hitBlaster ? hitBlaster.family : hitBone!.family;
      const primaryPatternId = hitBlaster ? hitBlaster.sourcePatternId : hitBone!.sourcePatternId;
      const entityId = hitBlaster ? hitBlaster.id : hitBone!.id;
      const alreadyReported = hitBlaster
        ? rt.reportedBlasterIds.has(entityId)
        : rt.reportedBoneIds.has(entityId);

      if (res.killed || !alreadyReported || rt.telemetryCooldown <= 0) {
        const { normX, normY } = getBoxNormalizedCoords(soul.x, soul.y, box);
        brain.recordAttackTelemetry({
          family: primaryFamily,
          patternId: primaryPatternId,
          boxNormX: normX,
          boxNormY: normY,
          dealtDamage: true,
          causedDeath: res.killed,
        });
        if (hitBlaster) rt.reportedBlasterIds.add(entityId);
        else rt.reportedBoneIds.add(entityId);
        rt.telemetryCooldown = 0.26;
      }
    }

    if (res.killed) {
      return { friskKilled: true, damageDealt: totalDamageDealt };
    }
  }

  // 5. Actualizar huesos de sabotaje sobre los botones del menú (`frisk_menu`)
  for (let i = state.menuBones.length - 1; i >= 0; i--) {
    const mb = state.menuBones[i];
    mb.x += mb.vx * dt;
    mb.life -= dt;
    mb.hitCooldown = Math.max(0, mb.hitCooldown - dt);

    if (state.phase === 'frisk_menu' && mb.hitCooldown <= 0) {
      const dist = Math.abs(mb.x - state.frisk.menuCursorX);
      if (dist <= mb.width * 0.55 + 0.036) {
        mb.hitCooldown = 0.36;
        rt.menuBoneHitIds.add(mb.id);

        if (state.frisk.hp > 1) {
          const safeDmg = Math.min(state.frisk.hp - 1, 4);
          const menuRes = applyKarmaContactDamage(state.frisk, safeDmg, 5, 1);
          totalDamageDealt += menuRes.hpLost;
          state.frisk.hurtShake = 0.16;
          state.frisk.pose = 'hurt';
          state.frisk.poseTimer = 0.22;

          const fx = FRISK_MENU_BAR_RECT.x + state.frisk.menuCursorX * FRISK_MENU_BAR_RECT.w;
          const fy = FRISK_MENU_BAR_RECT.y + 8;
          spawnFloatingText(state, `-${Math.max(1, Math.round(menuRes.hpLost))} KR`, fx, fy - 12, '#ff6bff', 0.95, 0.78);
          spawnParticles(state, fx, fy, 6, '#ff6bff', 85, 120);
          bus.emit('sfx', { id: 'soul_hurt', intensity: 0.9 });
          bus.emit('friskDamaged', { amount: menuRes.hpLost, krAdded: menuRes.krAdded, x: fx, y: fy });
          bus.emit('screenShake', { intensity: 3.5, duration: 0.1 });
        }

        brain?.recordMenuSabotage?.(true);
      }
    }

    if (mb.life <= 0 || mb.x < -0.22 || mb.x > 1.22) {
      if (!rt.menuBoneHitIds.has(mb.id)) {
        brain?.recordMenuSabotage?.(false);
      }
      rt.menuBoneHitIds.delete(mb.id);
      state.menuBones.splice(i, 1);
    }
  }

  // 6. Drenaje pasivo de KARMA (nunca baja de 1 HP)
  if (
    state.phase === 'sans_turn' ||
    state.phase === 'frisk_menu' ||
    state.phase === 'frisk_item' ||
    state.phase === 'mercy_offer'
  ) {
    const krTick = tickKarmaDrain(state.frisk, dt);
    if (krTick.ticked && krTick.drained > 0) {
      bus.emit('sfx', { id: 'kr_tick', intensity: clamp(state.frisk.kr / MAX_KR, 0.2, 1) });
    }
  }

  // 7. Actualizar partículas y textos flotantes
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
    }
  }

  for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
    const ft = state.floatingTexts[i];
    ft.y += ft.vy * dt;
    ft.life -= dt;
    if (ft.life <= 0) {
      state.floatingTexts.splice(i, 1);
    }
  }

  return { friskKilled: false, damageDealt: totalDamageDealt };
}
