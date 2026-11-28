import type { Direction4, Rect } from '../core/types';
import type { FriskSteeringOutput } from '../ai/types';
import {
  DEFAULT_BOX_CENTER_X,
  DEFAULT_BOX_CENTER_Y,
  SOUL_BASE_SPEED,
  SOUL_GRAVITY,
  SOUL_JUMP_SPEED,
  SOUL_SLAM_SPEED,
} from './constants';
import type { BattleState, SoulState } from './types';

/**
 * Construye una caja centrada alrededor del ancla canónica del Corredor.
 */
export function makeCenteredBox(width: number, height: number): Rect {
  const clampedW = Math.max(150, Math.min(540, width));
  const clampedH = Math.max(110, Math.min(260, height));
  return {
    x: Math.round(DEFAULT_BOX_CENTER_X - clampedW * 0.5),
    y: Math.round(DEFAULT_BOX_CENTER_Y - clampedH * 0.5),
    w: Math.round(clampedW),
    h: Math.round(clampedH),
  };
}

/**
 * Interpola suavemente un rectángulo de caja hacia su objetivo (independiente del framerate).
 */
export function updateBattleBox(box: Rect, targetBox: Rect, dt: number, lerpSpeed = 9.0): void {
  if (dt <= 0) return;
  const factor = 1 - Math.exp(-lerpSpeed * dt);

  const step = (current: number, target: number): number => {
    const diff = target - current;
    if (Math.abs(diff) <= 0.25) return target;
    return current + diff * factor;
  };

  box.x = step(box.x, targetBox.x);
  box.y = step(box.y, targetBox.y);
  box.w = step(box.w, targetBox.w);
  box.h = step(box.h, targetBox.h);
}

/**
 * Interpola `state.box` hacia `state.targetBox` y mantiene el Alma contenida dentro.
 */
export function interpolateBattleBox(state: BattleState, dt: number, lerpSpeed = 9.0): void {
  updateBattleBox(state.box, state.targetBox, dt, lerpSpeed);
  clampSoulToBox(state.soul, state.box);
}

/**
 * Devuelve coordenadas normalizadas (0..1) de un punto respecto a la caja de batalla.
 */
export function getBoxNormalizedCoords(x: number, y: number, box: Rect): { normX: number; normY: number } {
  const safeW = Math.max(1, box.w);
  const safeH = Math.max(1, box.h);
  return {
    normX: Math.max(0, Math.min(1, (x - box.x) / safeW)),
    normY: Math.max(0, Math.min(1, (y - box.y) / safeH)),
  };
}

/**
 * Mantiene el Alma dentro de los límites interiores de la caja respetando su radio.
 */
export function clampSoulToBox(soul: SoulState, box: Rect): void {
  const minX = box.x + soul.radius;
  const maxX = box.x + box.w - soul.radius;
  const minY = box.y + soul.radius;
  const maxY = box.y + box.h - soul.radius;

  if (minX > maxX) {
    soul.x = box.x + box.w * 0.5;
    soul.vx = 0;
  } else if (soul.x < minX) {
    soul.x = minX;
    if (soul.vx < 0) soul.vx = 0;
  } else if (soul.x > maxX) {
    soul.x = maxX;
    if (soul.vx > 0) soul.vx = 0;
  }

  if (minY > maxY) {
    soul.y = box.y + box.h * 0.5;
    soul.vy = 0;
  } else if (soul.y < minY) {
    soul.y = minY;
    if (soul.vy < 0) soul.vy = 0;
  } else if (soul.y > maxY) {
    soul.y = maxY;
    if (soul.vy > 0) soul.vy = 0;
  }
}

function getGravityVector(dir: Direction4): { gx: number; gy: number } {
  switch (dir) {
    case 'down':
      return { gx: 0, gy: 1 };
    case 'up':
      return { gx: 0, gy: -1 };
    case 'left':
      return { gx: -1, gy: 0 };
    case 'right':
      return { gx: 1, gy: 0 };
  }
}

/**
 * Actualiza la física completa del Alma:
 * - Modo 'red': movimiento libre 8-direcciones nítido (sin inercia resbaladiza).
 * - Modo 'blue': gravedad 4D completa en cualquiera de las 4 paredes, salto variable y
 *   detección exacta de contacto con suelo (`grounded`).
 * - Calcula `soul.isMoving` a partir del desplazamiento real para huesos azules y naranjas.
 */
export function updateSoulPhysics(
  soul: SoulState,
  box: Rect,
  steering: FriskSteeringOutput,
  speedMultiplier: number,
  dt: number,
): void {
  if (dt <= 0) return;

  soul.hurtFlash = Math.max(0, soul.hurtFlash - dt);
  soul.invulnFrames = Math.max(0, soul.invulnFrames - dt);

  const prevX = soul.x;
  const prevY = soul.y;
  const moveSpeed = SOUL_BASE_SPEED * Math.max(0.25, speedMultiplier);

  if (soul.mode === 'red') {
    let mx = steering.stopForBlue ? 0 : steering.moveX;
    let my = steering.stopForBlue ? 0 : steering.moveY;

    const mag = Math.hypot(mx, my);
    if (mag > 1) {
      mx /= mag;
      my /= mag;
    }

    soul.vx = mx * moveSpeed;
    soul.vy = my * moveSpeed;
    soul.x += soul.vx * dt;
    soul.y += soul.vy * dt;
    soul.grounded = false;
    soul.jumpTimer = 0;

    clampSoulToBox(soul, box);
  } else {
    // Modo 'blue' con gravedad 4D
    const { gx, gy } = getGravityVector(soul.gravityDir);
    const isVerticalGravity = soul.gravityDir === 'down' || soul.gravityDir === 'up';

    let lateralInput = isVerticalGravity ? steering.moveX : steering.moveY;
    if (steering.stopForBlue) {
      lateralInput = 0;
    }
    lateralInput = Math.max(-1, Math.min(1, lateralInput));

    // Velocidad proyectada sobre el eje de gravedad (positivo = cayendo hacia la pared)
    let vGrav = soul.vx * gx + soul.vy * gy;

    // Salto desde el suelo en dirección opuesta a la gravedad
    if (soul.grounded && steering.wantJump && !steering.stopForBlue) {
      vGrav = -SOUL_JUMP_SPEED;
      soul.grounded = false;
      soul.jumpTimer = 0.24;
    }

    // Control de altura de salto estilo Undertale (soltar salto frena el impulso ascendente)
    if (!soul.grounded && vGrav < -48 && !steering.wantJump && soul.jumpTimer > 0) {
      vGrav = Math.max(vGrav * Math.pow(0.18, dt * 12), -48);
    }
    soul.jumpTimer = Math.max(0, soul.jumpTimer - dt);

    // Aceleración gravitatoria
    vGrav += SOUL_GRAVITY * dt;
    vGrav = Math.min(vGrav, SOUL_SLAM_SPEED + 60);

    if (isVerticalGravity) {
      soul.vx = lateralInput * moveSpeed;
      soul.vy = vGrav * gy;
    } else {
      soul.vx = vGrav * gx;
      soul.vy = lateralInput * moveSpeed;
    }

    soul.x += soul.vx * dt;
    soul.y += soul.vy * dt;

    clampSoulToBox(soul, box);

    // Detección exacta de suelo en cualquiera de las 4 paredes
    const minX = box.x + soul.radius;
    const maxX = box.x + box.w - soul.radius;
    const minY = box.y + soul.radius;
    const maxY = box.y + box.h - soul.radius;
    const eps = 0.75;

    switch (soul.gravityDir) {
      case 'down':
        soul.grounded = soul.y >= maxY - eps && soul.vy >= -1;
        if (soul.grounded) soul.vy = 0;
        break;
      case 'up':
        soul.grounded = soul.y <= minY + eps && soul.vy <= 1;
        if (soul.grounded) soul.vy = 0;
        break;
      case 'left':
        soul.grounded = soul.x <= minX + eps && soul.vx <= 1;
        if (soul.grounded) soul.vx = 0;
        break;
      case 'right':
        soul.grounded = soul.x >= maxX - eps && soul.vx >= -1;
        if (soul.grounded) soul.vx = 0;
        break;
    }
  }

  // Detección precisa de movimiento real para mecánicas de huesos Azules y Naranjas
  const movedDist = Math.hypot(soul.x - prevX, soul.y - prevY);
  const actualSpeed = movedDist / dt;
  soul.isMoving = actualSpeed > 12;
}

/**
 * Intersección exacta círculo vs rectángulo axis-aligned (AABB).
 */
export function circleIntersectsRect(
  cx: number,
  cy: number,
  r: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): boolean {
  if (rw <= 0 || rh <= 0 || r < 0) return false;
  const closestX = Math.max(rx, Math.min(cx, rx + rw));
  const closestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy <= r * r;
}

/**
 * Intersección exacta círculo vs rayo orientado (Gaster Blaster beam).
 * El rayo nace en `(bx, by)` en dirección `angle` (radianes), con longitud `length`
 * y semiancho `halfWidth`.
 */
export function circleIntersectsBeam(
  cx: number,
  cy: number,
  r: number,
  bx: number,
  by: number,
  angle: number,
  length: number,
  halfWidth: number,
): boolean {
  if (length <= 0 || halfWidth <= 0 || r < 0) return false;

  const relX = cx - bx;
  const relY = cy - by;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);

  // Proyección al espacio local del rayo: eje longitudinal [0, length] y transversal [-halfWidth, +halfWidth]
  const along = relX * cosA + relY * sinA;
  const across = -relX * sinA + relY * cosA;

  const clampedAlong = Math.max(0, Math.min(along, length));
  const clampedAcross = Math.max(-halfWidth, Math.min(across, halfWidth));

  const dAlong = along - clampedAlong;
  const dAcross = across - clampedAcross;
  return dAlong * dAlong + dAcross * dAcross <= r * r;
}
