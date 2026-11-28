import type { Direction4, Rect } from '../core/types';
import type {
  AdaptationEntry,
  AttackFamily,
  FriskAdaptationReport,
  FriskAttackTelemetry,
  FriskBrainSnapshot,
  FriskInventoryItem,
  FriskItemId,
  FriskMenuAction,
  FriskSteeringOutput,
} from './types';
import type { BattleState, BlasterAttack, BoneAttack, SoulState } from '../battle/types';
import { SOUL_BASE_SPEED, SOUL_GRAVITY, SOUL_JUMP_SPEED } from '../battle/constants';
import { SpatialMemory } from './spatialMemory';
import { InventoryPlanner } from './inventoryPlanner';
import { MentalModel } from './mentalModel';

interface FamilyScore {
  level: number; // 0..100
  exposures: number;
  hitsTaken: number;
}

const ALL_ATTACK_FAMILIES: readonly AttackFamily[] = [
  'bone_white_low',
  'bone_white_high',
  'bone_blue',
  'bone_orange',
  'blaster_cardinal',
  'blaster_diagonal',
  'soul_slam',
  'menu_sabotage',
  'mercy_trap',
  'custom_pattern',
];

const ATTACK_FAMILY_LABELS: Record<AttackFamily, string> = {
  bone_white_low: 'Huesos Bajos',
  bone_white_high: 'Huesos Altos',
  bone_blue: 'Huesos Azules',
  bone_orange: 'Huesos Naranjas',
  blaster_cardinal: 'Blasters Cardinales',
  blaster_diagonal: 'Blasters Diagonales',
  soul_slam: 'Soul Slam (Gravedad)',
  menu_sabotage: 'Sabotaje de Menú',
  mercy_trap: 'Trampa de Piedad',
  custom_pattern: 'Patrones Personalizados',
};

const MAX_RECENT_FAMILIES = 10;
const MAX_RECENT_PATTERNS = 8;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function sanitizeFinite(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function createEmptyFamilyScores(): Record<AttackFamily, FamilyScore> {
  return {
    bone_white_low: { level: 0, exposures: 0, hitsTaken: 0 },
    bone_white_high: { level: 0, exposures: 0, hitsTaken: 0 },
    bone_blue: { level: 0, exposures: 0, hitsTaken: 0 },
    bone_orange: { level: 0, exposures: 0, hitsTaken: 0 },
    blaster_cardinal: { level: 0, exposures: 0, hitsTaken: 0 },
    blaster_diagonal: { level: 0, exposures: 0, hitsTaken: 0 },
    soul_slam: { level: 0, exposures: 0, hitsTaken: 0 },
    menu_sabotage: { level: 0, exposures: 0, hitsTaken: 0 },
    mercy_trap: { level: 0, exposures: 0, hitsTaken: 0 },
    custom_pattern: { level: 0, exposures: 0, hitsTaken: 0 },
  };
}

function getGravityBasis(dir: Direction4): { gx: number; gy: number; tx: number; ty: number } {
  switch (dir) {
    case 'down':
      return { gx: 0, gy: 1, tx: 1, ty: 0 };
    case 'up':
      return { gx: 0, gy: -1, tx: 1, ty: 0 };
    case 'left':
      return { gx: -1, gy: 0, tx: 0, ty: 1 };
    case 'right':
      return { gx: 1, gy: 0, tx: 0, ty: 1 };
  }
}

/**
 * Distancia firmada desde un punto (px, py) al rectángulo (rx, ry, rw, rh).
 * Negativa o cero significa que el punto está dentro del rectángulo.
 */
function pointToRectDistance(
  px: number,
  py: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): number {
  const nearestX = clamp(px, rx, rx + rw);
  const nearestY = clamp(py, ry, ry + rh);
  const dx = px - nearestX;
  const dy = py - nearestY;
  if (dx === 0 && dy === 0) {
    const insideX = Math.min(px - rx, rx + rw - px);
    const insideY = Math.min(py - ry, ry + rh - py);
    return -Math.min(insideX, insideY);
  }
  return Math.hypot(dx, dy);
}

/**
 * Posición proyectada de un hueso en el instante futuro `t` (segundos desde ahora).
 */
function projectBoneRect(bone: BoneAttack, t: number): { x: number; y: number; active: boolean; delayLeft: number } {
  const delay = bone.risingDelay && bone.risingDelay > 0 ? bone.risingDelay : 0;
  if (delay > 0 && t < delay) {
    return { x: bone.x, y: bone.y, active: false, delayLeft: delay - t };
  }
  const moveTime = Math.max(0, t - delay);
  return {
    x: bone.x + bone.vx * moveTime,
    y: bone.y + bone.vy * moveTime,
    active: true,
    delayLeft: 0,
  };
}

/**
 * Proyección de un punto sobre el rayo de un Gaster Blaster.
 */
function projectPointOnBlaster(
  px: number,
  py: number,
  blaster: BlasterAttack
): { along: number; signedPerp: number; absPerp: number } {
  const cosA = Math.cos(blaster.angle);
  const sinA = Math.sin(blaster.angle);
  const relX = px - blaster.x;
  const relY = py - blaster.y;
  const along = relX * cosA + relY * sinA;
  const signedPerp = -relX * sinA + relY * cosA;
  return { along, signedPerp, absPerp: Math.abs(signedPerp) };
}

/**
 * Distancia desde un punto a la pared de impacto de un Soul Slam.
 */
function distanceToSlamWall(px: number, py: number, box: Rect, dir: Direction4): number {
  switch (dir) {
    case 'down':
      return box.y + box.h - py;
    case 'up':
      return py - box.y;
    case 'left':
      return px - box.x;
    case 'right':
      return box.x + box.w - px;
  }
}

/**
 * Cerebro táctico adaptativo de Frisk.
 * Aprende patrones del jugador, recuerda muertes entre resets, aplica reglas de color
 * (Hueso Azul / Naranja), esquiva Gaster Blasters perpendicularmente y responde a Soul Slam.
 */
export class FriskBrain {
  private baseAiLevel: number;
  private totalTurnsObserved = 0;
  private spatial: SpatialMemory;
  private inventory: InventoryPlanner;
  private mental: MentalModel;
  private familyScores: Record<AttackFamily, FamilyScore>;
  private customPatternMemory: Record<string, number>;

  // Estado dinámico del intento actual (no serializado)
  private recentFamilies: AttackFamily[] = [];
  private recentPatternIds: string[] = [];
  private prevMoveX = 0;
  private prevMoveY = 0;
  private wobbleClock = 0;
  private noveltyTimer = 0;
  private decisionTimer = 0;
  private cachedMoveX = 0;
  private cachedMoveY = 0;
  private cachedWantJump = false;
  private cachedStopForBlue = false;
  private cachedKeepMovingForOrange = false;
  private blueMistakeByBoneId = new Map<number, boolean>();
  private orangeMistakeByBoneId = new Map<number, boolean>();

  constructor(initialAiLevel = 0, snapshotJson: string | null = null) {
    this.baseAiLevel = clamp(initialAiLevel, 0, 10);
    this.spatial = new SpatialMemory();
    this.inventory = new InventoryPlanner();
    this.mental = new MentalModel();
    this.familyScores = createEmptyFamilyScores();
    this.customPatternMemory = {};

    if (snapshotJson) {
      this.deserialize(snapshotJson);
    }
  }

  public resetForNewAttempt(keepMemory = true, roundNumber?: number): void {
    this.inventory.reset(roundNumber);
    this.recentFamilies = [];
    this.recentPatternIds = [];
    this.prevMoveX = 0;
    this.prevMoveY = 0;
    this.wobbleClock = 0;
    this.noveltyTimer = 0;
    this.decisionTimer = 0;
    this.cachedMoveX = 0;
    this.cachedMoveY = 0;
    this.cachedWantJump = false;
    this.cachedStopForBlue = false;
    this.cachedKeepMovingForOrange = false;
    this.blueMistakeByBoneId.clear();
    this.orangeMistakeByBoneId.clear();

    if (!keepMemory) {
      this.spatial.reset();
      this.mental.reset();
      this.familyScores = createEmptyFamilyScores();
      this.customPatternMemory = {};
      this.totalTurnsObserved = 0;
    }
  }

  public setBaseAiLevel(level: number): void {
    this.baseAiLevel = clamp(level, 0, 10);
  }

  public getInventory(): FriskInventoryItem[] {
    return this.inventory.getItems();
  }

  public consumeItem(itemId: FriskItemId): FriskInventoryItem | null {
    return this.inventory.consume(itemId);
  }

  private getFamilySpamScore(family: AttackFamily): number {
    if (this.recentFamilies.length === 0) return 0;

    const windowSize = Math.min(6, this.recentFamilies.length);
    let sameInWindow = 0;
    for (let i = this.recentFamilies.length - windowSize; i < this.recentFamilies.length; i += 1) {
      if (this.recentFamilies[i] === family) {
        sameInWindow += 1;
      }
    }

    let streak = 0;
    for (let i = this.recentFamilies.length - 1; i >= 0; i -= 1) {
      if (this.recentFamilies[i] === family) {
        streak += 1;
      } else {
        break;
      }
    }

    const windowRatio = Math.min(1, sameInWindow / 4);
    const streakRatio = Math.min(1, streak / 3);
    return clamp01(windowRatio * 0.6 + streakRatio * 0.4);
  }

  private computeAiTier(): number {
    const levels = ALL_ATTACK_FAMILIES.filter((f) => f !== 'mercy_trap')
      .map((f) => this.familyScores[f].level)
      .sort((a, b) => b - a);
    const topAvg = (levels[0] + levels[1] + levels[2]) / 3;

    const memoryTier =
      this.mental.resetsRemembered * 1.45 +
      Math.min(2.2, this.totalTurnsObserved * 0.14) +
      topAvg * 0.036;

    const combined = Math.max(this.baseAiLevel, memoryTier + this.baseAiLevel * 0.45);
    return Number(clamp(combined, 0, 10).toFixed(2));
  }

  private computeActiveThreatSkill(state: BattleState, aiTier: number): {
    skillNorm: number;
    maxSpam: number;
    blueAdapt: number;
    orangeAdapt: number;
  } {
    let maxAdapt = 0;
    let maxSpam = 0;
    let sumAdapt = 0;
    let count = 0;

    const inspectFamily = (family: AttackFamily, patternId?: string): void => {
      let adapt = this.familyScores[family].level;
      if (patternId && this.customPatternMemory[patternId] !== undefined) {
        adapt = Math.max(adapt, this.customPatternMemory[patternId]);
      }
      const spam = this.getFamilySpamScore(family);
      if (adapt > maxAdapt) maxAdapt = adapt;
      if (spam > maxSpam) maxSpam = spam;
      sumAdapt += adapt;
      count += 1;
    };

    for (const bone of state.bones) {
      inspectFamily(bone.family, bone.sourcePatternId);
    }
    for (const blaster of state.blasters) {
      inspectFamily(blaster.family, blaster.sourcePatternId);
    }
    if (state.slamWarnings.length > 0 || state.soul.mode === 'blue') {
      inspectFamily('soul_slam');
    }

    const avgAdapt = count > 0 ? sumAdapt / count : 0;
    const effectiveAdapt = maxAdapt * 0.65 + avgAdapt * 0.35;
    const tierNorm = aiTier / 10;
    const adaptNorm = clamp01(effectiveAdapt / 100);
    const spamBoost = maxSpam * 0.22;
    const skillNorm = clamp01(tierNorm * 0.62 + adaptNorm * 0.38 + spamBoost);

    return {
      skillNorm,
      maxSpam,
      blueAdapt: this.familyScores.bone_blue.level,
      orangeAdapt: this.familyScores.bone_orange.level,
    };
  }

  private deterministicUnitHash(seed: number): number {
    const mixed = Math.imul((seed ^ 0x9e3779b9) + this.totalTurnsObserved * 31 + this.mental.resetsRemembered * 17, 2654435761) >>> 0;
    return mixed / 4294967296;
  }

  private shouldMakeBlueBoneMistake(boneId: number, aiTier: number, blueAdapt: number): boolean {
    if (aiTier >= 2.0 || blueAdapt >= 25) {
      return false;
    }
    const existing = this.blueMistakeByBoneId.get(boneId);
    if (existing !== undefined) {
      return existing;
    }
    const tierFactor = clamp01((2.0 - aiTier) / 2.0);
    const adaptFactor = clamp01((25 - blueAdapt) / 25);
    const mistakeChance = tierFactor * adaptFactor * 0.36;
    const willMistake = this.deterministicUnitHash(boneId * 13 + 5) < mistakeChance;
    this.blueMistakeByBoneId.set(boneId, willMistake);
    return willMistake;
  }

  private shouldMakeOrangeBoneMistake(boneId: number, aiTier: number, orangeAdapt: number): boolean {
    if (aiTier >= 2.0 || orangeAdapt >= 25) {
      return false;
    }
    const existing = this.orangeMistakeByBoneId.get(boneId);
    if (existing !== undefined) {
      return existing;
    }
    const tierFactor = clamp01((2.0 - aiTier) / 2.0);
    const adaptFactor = clamp01((25 - orangeAdapt) / 25);
    const mistakeChance = tierFactor * adaptFactor * 0.36;
    const willMistake = this.deterministicUnitHash(boneId * 29 + 11) < mistakeChance;
    this.orangeMistakeByBoneId.set(boneId, willMistake);
    return willMistake;
  }

  private evaluateHazardAtPoint(
    px: number,
    py: number,
    t: number,
    isMoving: boolean,
    actualSpeed: number,
    state: BattleState,
    skillNorm: number,
    blueAdapt: number,
    lookaheadSec: number
  ): number {
    const { soul, box, bones, blasters, slamWarnings } = state;
    const r = soul.radius;
    let hazard = 0;

    // 1. Huesos (blancos, azules y naranjas)
    const whiteMargin = 10 + skillNorm * 22;
    const timeWeight = 1 / (1 + t * 2.6);

    for (const bone of bones) {
      if (bone.life <= 0) continue;
      const proj = projectBoneRect(bone, t);

      // Si el hueso aún está en fase de aviso (risingDelay), lo evitamos anticipadamente
      if (!proj.active) {
        if (proj.delayLeft <= lookaheadSec + 0.16 && bone.color !== 'orange') {
          const warnDist = pointToRectDistance(px, py, bone.x, bone.y, bone.w, bone.h) - r;
          if (warnDist < 12) {
            const urgency = clamp01(1 - proj.delayLeft / Math.max(0.15, lookaheadSec + 0.16));
            hazard += (220 + 520 * urgency) * (0.45 + 0.55 * skillNorm);
          }
        }
        continue;
      }

      const dist = pointToRectDistance(px, py, proj.x, proj.y, bone.w, bone.h) - r;

      if (bone.color === 'white') {
        if (dist <= 0) {
          hazard += (1450 + Math.min(260, -dist * 24)) * timeWeight;
        } else if (dist < whiteMargin) {
          const ratio = 1 - dist / whiteMargin;
          hazard += 155 * ratio * ratio * timeWeight;
        }
      } else if (bone.color === 'blue') {
        if (isMoving) {
          const blueAwareness = 0.55 + 0.45 * clamp01(blueAdapt / 100);
          if (dist <= 1.5) {
            hazard += 1250 * blueAwareness * timeWeight;
          } else if (dist < 14) {
            const ratio = 1 - dist / 14;
            hazard += 130 * ratio * ratio * blueAwareness * timeWeight;
          }
        }
      } else if (bone.color === 'orange') {
        if (!isMoving || actualSpeed < 34) {
          if (dist <= 3) {
            hazard += 1320 * timeWeight;
          } else if (dist < 16) {
            const ratio = 1 - dist / 16;
            hazard += 140 * ratio * ratio * timeWeight;
          }
        }
      }
    }

    // 2. Gaster Blasters: ventana de anticipación reducida en rondas iniciales, crece con la adaptación
    const blasterAwarenessWindow = 0.08 + skillNorm * 0.42;
    for (const blaster of blasters) {
      const { along, absPerp } = projectPointOnBlaster(px, py, blaster);
      if (along < -22 || along > blaster.beamLength + 24) {
        continue;
      }

      const halfWidth = blaster.beamWidth * 0.5 + r + 5;

      if (blaster.state === 'firing') {
        if (absPerp < halfWidth) {
          // Gradiente fuerte hacia afuera del haz en dirección perpendicular
          const depth = halfWidth - absPerp;
          hazard += (2250 + depth * 52) * timeWeight;
        } else if (absPerp < halfWidth + 24) {
          const ratio = 1 - (absPerp - halfWidth) / 24;
          hazard += 180 * ratio * ratio * timeWeight;
        }
      } else if (blaster.state === 'charging') {
        const timeToFire = Math.max(0, blaster.chargeTime - blaster.elapsed);
        if (timeToFire <= blasterAwarenessWindow + t) {
          const urgency = clamp01(
            1 - Math.max(0, timeToFire - t) / Math.max(0.1, blasterAwarenessWindow)
          );
          const safeHalf = halfWidth + 7;
          if (absPerp < safeHalf) {
            const depthRatio = (safeHalf - absPerp) / Math.max(10, safeHalf);
            hazard += (520 + 1250 * urgency) * (1 + depthRatio * 0.85) * timeWeight;
          } else if (absPerp < safeHalf + 20) {
            const ratio = 1 - (absPerp - safeHalf) / 20;
            hazard += (70 + 130 * urgency) * ratio * ratio * timeWeight;
          }
        }
      } else if (blaster.state === 'fading') {
        const fadeStart = blaster.chargeTime + blaster.fireDuration;
        const fadeElapsed = blaster.elapsed - fadeStart;
        if (fadeElapsed < 0.05 && absPerp < halfWidth) {
          hazard += 65 * timeWeight;
        }
      }
    }

    // 3. Avisos de Soul Slam: evitar quedarse pegado a la pared donde saldrán los pinchos
    for (const warn of slamWarnings) {
      const wallDist = distanceToSlamWall(px, py, box, warn.direction);
      const dangerDepth = warn.spikeHeight + r + 10;
      const timeLeft = Math.max(0, warn.warnDuration - warn.elapsed);
      const urgency = warn.triggered
        ? 1
        : clamp01(1 - timeLeft / Math.max(0.15, warn.warnDuration));
      if (wallDist < dangerDepth) {
        const ratio = 1 - wallDist / Math.max(1, dangerDepth);
        hazard += (320 + 780 * urgency) * (0.45 + 0.55 * ratio) * timeWeight;
      }
    }

    // 4. Memoria espacial histórica (desempate suave para evitar zonas mortales conocidas)
    const normX = box.w > 0 ? (px - box.x) / box.w : 0.5;
    const normY = box.h > 0 ? (py - box.y) / box.h : 0.5;
    const spatialBias = this.spatial.getDangerBias(normX, normY);
    hazard += spatialBias * (18 + skillNorm * 28);

    // 5. Penalización suave a las esquinas para no quedar acorralado
    const edgeMarginX = Math.min(26, box.w * 0.14);
    const edgeMarginY = Math.min(22, box.h * 0.16);
    const leftDist = px - (box.x + r);
    const rightDist = box.x + box.w - r - px;
    const topDist = py - (box.y + r);
    const bottomDist = box.y + box.h - r - py;

    if (leftDist < edgeMarginX) hazard += (1 - Math.max(0, leftDist) / edgeMarginX) * 14;
    if (rightDist < edgeMarginX) hazard += (1 - Math.max(0, rightDist) / edgeMarginX) * 14;
    if (topDist < edgeMarginY) hazard += (1 - Math.max(0, topDist) / edgeMarginY) * 10;
    if (bottomDist < edgeMarginY) hazard += (1 - Math.max(0, bottomDist) / edgeMarginY) * 10;

    return hazard;
  }

  /**
   * Detecta si un hueso azul u naranja interactúa directamente con el alma ahora o en breve.
   */
  private detectColorBoneConstraints(
    state: BattleState,
    lookaheadSec: number,
    aiTier: number,
    blueAdapt: number,
    orangeAdapt: number
  ): {
    wantsStopForBlue: boolean;
    mustMoveForOrange: boolean;
  } {
    const { soul, bones } = state;
    const r = soul.radius;
    const blueWindow = Math.min(0.18, lookaheadSec * 0.62);
    const orangeWindow = Math.min(0.24, lookaheadSec * 0.78);

    let blueThreat = false;
    let orangeThreat = false;

    for (const bone of bones) {
      if (bone.life <= 0) continue;
      if (bone.color === 'white') continue;

      if (bone.color === 'blue') {
        const samples = [0, blueWindow * 0.5, blueWindow];
        let touches = false;
        for (const t of samples) {
          const proj = projectBoneRect(bone, t);
          if (!proj.active) continue;
          const dist = pointToRectDistance(soul.x, soul.y, proj.x, proj.y, bone.w, bone.h) - r;
          if (dist <= 5) {
            touches = true;
            break;
          }
        }
        if (touches && !this.shouldMakeBlueBoneMistake(bone.id, aiTier, blueAdapt)) {
          blueThreat = true;
        }
      } else if (bone.color === 'orange') {
        const samples = [0, orangeWindow * 0.5, orangeWindow];
        let touches = false;
        for (const t of samples) {
          const proj = projectBoneRect(bone, t);
          if (!proj.active) continue;
          const dist = pointToRectDistance(soul.x, soul.y, proj.x, proj.y, bone.w, bone.h) - r;
          if (dist <= 7) {
            touches = true;
            break;
          }
        }
        if (touches && !this.shouldMakeOrangeBoneMistake(bone.id, aiTier, orangeAdapt)) {
          orangeThreat = true;
        }
      }
    }

    return {
      wantsStopForBlue: blueThreat && !orangeThreat,
      mustMoveForOrange: orangeThreat,
    };
  }

  /**
   * Comprueba si permanecer inmóvil en la posición actual recibiría impacto letal
   * por un hueso blanco o un Gaster Blaster disparando.
   */
  private isStationaryLethalNow(state: BattleState): boolean {
    const { soul, bones, blasters } = state;
    const r = soul.radius;

    for (const bone of bones) {
      if (bone.life <= 0 || bone.color !== 'white') continue;
      for (const t of [0, 0.05]) {
        const proj = projectBoneRect(bone, t);
        if (!proj.active) continue;
        if (pointToRectDistance(soul.x, soul.y, proj.x, proj.y, bone.w, bone.h) - r <= 2) {
          return true;
        }
      }
    }

    for (const blaster of blasters) {
      const imminentFire =
        blaster.state === 'firing' ||
        (blaster.state === 'charging' && blaster.chargeTime - blaster.elapsed <= 0.08);
      if (!imminentFire) continue;
      const { along, absPerp } = projectPointOnBlaster(soul.x, soul.y, blaster);
      if (along >= -16 && along <= blaster.beamLength + 16 && absPerp < blaster.beamWidth * 0.5 + r + 3) {
        return true;
      }
    }

    return false;
  }

  private computeRedModeSteering(
    state: BattleState,
    lookaheadSec: number,
    soulSpeed: number,
    skillNorm: number,
    aiTier: number,
    blueAdapt: number,
    blasterAdapt: number,
    noiseLevel: number,
    mustMoveForOrange: boolean
  ): { moveX: number; moveY: number; bestScore: number } {
    const { soul, box, blasters } = state;
    const r = soul.radius;
    const minX = box.x + r + 2;
    const maxX = box.x + box.w - r - 2;
    const minY = box.y + r + 2;
    const maxY = box.y + box.h - r - 2;

    const candidates: Array<{ dx: number; dy: number }> = [{ dx: 0, dy: 0 }];

    // En IA temprana Frisk evalúa menos ángulos (8 vs 16+8), dejando aberturas humanas reales
    const dirCount = skillNorm < 0.25 ? 8 : 16;
    for (let i = 0; i < dirCount; i += 1) {
      const angle = (i * Math.PI * 2) / dirCount;
      candidates.push({ dx: Math.cos(angle), dy: Math.sin(angle) });
    }

    if (skillNorm >= 0.25) {
      // 8 direcciones a velocidad media para micro-ajustes entre huecos estrechos
      for (let i = 0; i < 8; i += 1) {
        const angle = (i * Math.PI * 2) / 8;
        candidates.push({ dx: Math.cos(angle) * 0.55, dy: Math.sin(angle) * 0.55 });
      }
    }

    // Vectores estrictamente perpendiculares a Blasters solo cuando Frisk ya ha aprendido a leerlos
    if (aiTier >= 2.5 || blasterAdapt >= 35) {
      for (const blaster of blasters) {
        if (blaster.state === 'fading') continue;
        const px = -Math.sin(blaster.angle);
        const py = Math.cos(blaster.angle);
        candidates.push({ dx: px, dy: py });
        candidates.push({ dx: -px, dy: -py });
      }
    }

    const tSamples = [
      Math.min(0.06, lookaheadSec * 0.25),
      lookaheadSec * 0.55,
      lookaheadSec,
    ];

    let bestMoveX = 0;
    let bestMoveY = 0;
    let bestScore = Number.POSITIVE_INFINITY;

    const centerX = box.x + box.w * 0.5;
    const centerY = box.y + box.h * 0.5;

    for (let idx = 0; idx < candidates.length; idx += 1) {
      const cand = candidates[idx];
      const mag = Math.hypot(cand.dx, cand.dy);
      let score = 0;
      let minActualSpeed = Number.POSITIVE_INFINITY;

      for (const t of tSamples) {
        const px = clamp(soul.x + cand.dx * soulSpeed * t, minX, maxX);
        const py = clamp(soul.y + cand.dy * soulSpeed * t, minY, maxY);
        const actualSpeed = Math.hypot(px - soul.x, py - soul.y) / Math.max(t, 0.001);
        if (actualSpeed < minActualSpeed) minActualSpeed = actualSpeed;
        const isMoving = actualSpeed > 24;

        score += this.evaluateHazardAtPoint(
          px,
          py,
          t,
          isMoving,
          actualSpeed,
          state,
          skillNorm,
          blueAdapt,
          lookaheadSec
        );
      }

      // Si un hueso naranja cruza el alma, prohibir quedarse quieto o estancarse contra una pared
      if (mustMoveForOrange) {
        if (mag < 0.45 || minActualSpeed < soulSpeed * 0.42) {
          score += 1800;
        }
      } else {
        // Suave inercia y preferencia por quietud si no hay peligro real
        const diffPrev = Math.hypot(cand.dx - this.prevMoveX, cand.dy - this.prevMoveY);
        score += diffPrev * 11;
        if (mag < 0.05) {
          score -= 10;
        }
      }

      // Tendencia suave hacia el centro si todo está despejado
      const endX = clamp(soul.x + cand.dx * soulSpeed * lookaheadSec, minX, maxX);
      const endY = clamp(soul.y + cand.dy * soulSpeed * lookaheadSec, minY, maxY);
      const distCenter =
        Math.hypot((endX - centerX) / Math.max(1, box.w), (endY - centerY) / Math.max(1, box.h));
      score += distCenter * 16;

      // Ruido humano suave y continuo (se reduce casi a 0 al adaptarse o ante spam)
      if (noiseLevel > 0.02 && !mustMoveForOrange) {
        const wave = Math.sin(this.wobbleClock * 2.7 + idx * 1.17);
        score += wave * noiseLevel * 48;
      }

      if (score < bestScore) {
        bestScore = score;
        bestMoveX = cand.dx;
        bestMoveY = cand.dy;
      }
    }

    // Salvaguarda para Hueso Naranja: garantizar movimiento deliberado no nulo
    if (mustMoveForOrange && Math.hypot(bestMoveX, bestMoveY) < 0.5) {
      const toCenterX = centerX - soul.x;
      const toCenterY = centerY - soul.y;
      const len = Math.hypot(toCenterX, toCenterY);
      if (len > 1) {
        bestMoveX = toCenterX / len;
        bestMoveY = toCenterY / len;
      } else {
        bestMoveX = 1;
        bestMoveY = 0;
      }
    }

    return { moveX: bestMoveX, moveY: bestMoveY, bestScore };
  }

  private computeBlueModeSteering(
    state: BattleState,
    lookaheadSec: number,
    soulSpeed: number,
    skillNorm: number,
    blueAdapt: number,
    noiseLevel: number,
    mustMoveForOrange: boolean
  ): { moveX: number; moveY: number; wantJump: boolean; bestScore: number } {
    const { soul, box, slamWarnings } = state;
    const r = soul.radius;
    const minX = box.x + r + 2;
    const maxX = box.x + box.w - r - 2;
    const minY = box.y + r + 2;
    const maxY = box.y + box.h - r - 2;

    const basis = getGravityBasis(soul.gravityDir);
    const velAlongG = soul.vx * basis.gx + soul.vy * basis.gy;

    // Detectar si un SlamWarning exige saltar de inmediato al impactar contra la pared de apoyo
    let urgentSlamJump = false;
    for (const warn of slamWarnings) {
      if (warn.direction !== soul.gravityDir) continue;
      const timeLeft = Math.max(0, warn.warnDuration - warn.elapsed);
      const reactionWindow = 0.14 + skillNorm * 0.16;
      if (warn.triggered || timeLeft <= reactionWindow) {
        urgentSlamJump = true;
        break;
      }
    }

    const lateralCandidates = [-1, -0.55, 0, 0.55, 1];
    const jumpCandidates = [false, true];
    const tSamples = [0.06, 0.15, Math.max(0.24, lookaheadSec * 0.72), Math.max(0.32, lookaheadSec)];

    let bestLateral = 0;
    let bestJump = false;
    let bestScore = Number.POSITIVE_INFINITY;

    const prevLateral = this.prevMoveX * basis.tx + this.prevMoveY * basis.ty;
    const centerX = box.x + box.w * 0.5;
    const centerY = box.y + box.h * 0.5;

    for (let li = 0; li < lateralCandidates.length; li += 1) {
      const lateral = lateralCandidates[li];

      for (const wantJump of jumpCandidates) {
        let initialVelG = velAlongG;
        if (wantJump) {
          if (soul.grounded) {
            initialVelG = -SOUL_JUMP_SPEED;
          }
        } else if (!soul.grounded && initialVelG < 0) {
          // Simulación de salto corto al soltar el botón de salto
          initialVelG *= 0.45;
        }

        let score = 0;
        let minActualSpeed = Number.POSITIVE_INFINITY;

        for (const t of tSamples) {
          const dispLat = lateral * soulSpeed * t;
          const dispG =
            soul.grounded && !wantJump
              ? 0
              : initialVelG * t + 0.5 * SOUL_GRAVITY * t * t;

          const px = clamp(soul.x + basis.tx * dispLat + basis.gx * dispG, minX, maxX);
          const py = clamp(soul.y + basis.ty * dispLat + basis.gy * dispG, minY, maxY);
          const actualSpeed = Math.hypot(px - soul.x, py - soul.y) / Math.max(t, 0.001);
          if (actualSpeed < minActualSpeed) minActualSpeed = actualSpeed;

          const isMoving = actualSpeed > 24 || (!soul.grounded) || wantJump;

          score += this.evaluateHazardAtPoint(
            px,
            py,
            t,
            isMoving,
            actualSpeed,
            state,
            skillNorm,
            blueAdapt,
            lookaheadSec
          );
        }

        if (mustMoveForOrange) {
          if (Math.abs(lateral) < 0.45 && !wantJump) {
            score += 1700;
          } else if (minActualSpeed < soulSpeed * 0.4 && !wantJump) {
            score += 1300;
          }
        }

        // Prioridad fuerte para saltar al impacto de un Soul Slam con aviso activo
        if (urgentSlamJump && soul.grounded) {
          if (wantJump) {
            score -= 420;
          } else {
            score += 520;
          }
        } else if (wantJump && soul.grounded) {
          // Pequeño coste al salto para evitar saltitos innecesarios cuando el suelo es seguro
          score += 24;
        }

        // Continuidad lateral y leve centración
        score += Math.abs(lateral - prevLateral) * 12;
        const endX = clamp(soul.x + basis.tx * lateral * soulSpeed * lookaheadSec, minX, maxX);
        const endY = clamp(soul.y + basis.ty * lateral * soulSpeed * lookaheadSec, minY, maxY);
        const latCenterOffset =
          Math.abs((endX - centerX) * basis.tx + (endY - centerY) * basis.ty) /
          Math.max(1, box.w * Math.abs(basis.tx) + box.h * Math.abs(basis.ty));
        score += latCenterOffset * 14;

        if (noiseLevel > 0.02 && !urgentSlamJump && !mustMoveForOrange) {
          score += Math.sin(this.wobbleClock * 2.4 + li * 1.3 + (wantJump ? 0.9 : 0)) * noiseLevel * 38;
        }

        if (score < bestScore) {
          bestScore = score;
          bestLateral = lateral;
          bestJump = wantJump;
        }
      }
    }

    if (mustMoveForOrange && Math.abs(bestLateral) < 0.45 && !bestJump) {
      const toCenterLat = (centerX - soul.x) * basis.tx + (centerY - soul.y) * basis.ty;
      bestLateral = toCenterLat >= 0 ? 1 : -1;
    }

    return {
      moveX: basis.tx * bestLateral,
      moveY: basis.ty * bestLateral,
      wantJump: bestJump,
      bestScore,
    };
  }

  public computeSteering(state: BattleState, dt: number): FriskSteeringOutput {
    const safeDt = clamp(dt, 0.001, 0.1);
    this.wobbleClock += safeDt;
    if (this.noveltyTimer > 0) {
      this.noveltyTimer = Math.max(0, this.noveltyTimer - safeDt);
    }

    const aiTier = this.computeAiTier();
    const { skillNorm, maxSpam, blueAdapt, orangeAdapt } = this.computeActiveThreatSkill(state, aiTier);

    // Anticipación temporal: 0.10s en ronda 1 hasta 0.48s en rondas altas / alta adaptación
    const lookaheadSec = 0.1 + skillNorm * 0.38;

    // Ruido humano que desaparece al adaptarse o cuando el jugador spamea la misma familia
    const noiseLevel = Math.max(0.01, (1 - skillNorm) * 0.42 * (1 - maxSpam * 0.88));

    const speedMult =
      state.sandbox && Number.isFinite(state.sandbox.friskSpeedMultiplier) && state.sandbox.friskSpeedMultiplier > 0
        ? state.sandbox.friskSpeedMultiplier
        : 1;
    // Escala de velocidad humana: 0.76× en IA 0 hasta 1.04× en IA máxima
    const aiSpeedScale = clamp(0.76 + skillNorm * 0.28, 0.76, 1.04);
    const soulSpeed = SOUL_BASE_SPEED * speedMult * aiSpeedScale;

    // Medir peligro inmediato en la posición actual para telemetría / pose
    const currentHazard = this.evaluateHazardAtPoint(
      state.soul.x,
      state.soul.y,
      0.04,
      state.soul.isMoving,
      Math.hypot(state.soul.vx, state.soul.vy),
      state,
      skillNorm,
      blueAdapt,
      lookaheadSec
    );
    const dangerLevel = clamp01(1 - Math.exp(-Math.max(0, currentHazard - 18) / 420));

    // Cadencia de reacción humana: ~0.145s en IA 0 hasta 0.016s (frame a frame) en IA máxima
    const decisionInterval = clamp(0.145 - skillNorm * 0.129, 0.016, 0.145);
    this.decisionTimer -= safeDt;
    if (this.decisionTimer > 0) {
      return {
        moveX: this.cachedMoveX,
        moveY: this.cachedMoveY,
        wantJump: this.cachedWantJump,
        stopForBlue: this.cachedStopForBlue,
        keepMovingForOrange: this.cachedKeepMovingForOrange,
        dangerLevel,
      };
    }
    this.decisionTimer = decisionInterval;

    // Reglas de color: Hueso Azul y Hueso Naranja
    const { wantsStopForBlue, mustMoveForOrange } = this.detectColorBoneConstraints(
      state,
      lookaheadSec,
      aiTier,
      blueAdapt,
      orangeAdapt
    );

    if (wantsStopForBlue && !this.isStationaryLethalNow(state)) {
      this.prevMoveX = 0;
      this.prevMoveY = 0;
      this.cachedMoveX = 0;
      this.cachedMoveY = 0;
      this.cachedWantJump = false;
      this.cachedStopForBlue = true;
      this.cachedKeepMovingForOrange = false;
      return {
        moveX: 0,
        moveY: 0,
        wantJump: false,
        stopForBlue: true,
        keepMovingForOrange: false,
        dangerLevel,
      };
    }

    let rawMoveX = 0;
    let rawMoveY = 0;
    let wantJump = false;
    const blasterAdapt = Math.max(
      this.familyScores.blaster_cardinal.level,
      this.familyScores.blaster_diagonal.level
    );

    if (state.soul.mode === 'blue') {
      const blueRes = this.computeBlueModeSteering(
        state,
        lookaheadSec,
        soulSpeed,
        skillNorm,
        blueAdapt,
        noiseLevel,
        mustMoveForOrange
      );
      rawMoveX = blueRes.moveX;
      rawMoveY = blueRes.moveY;
      wantJump = blueRes.wantJump;
    } else {
      const redRes = this.computeRedModeSteering(
        state,
        lookaheadSec,
        soulSpeed,
        skillNorm,
        aiTier,
        blueAdapt,
        blasterAdapt,
        noiseLevel,
        mustMoveForOrange
      );
      rawMoveX = redRes.moveX;
      rawMoveY = redRes.moveY;
      wantJump = false;
    }

    // Ligero retardo humano realista cuando el jugador cambia a una familia novedosa
    let moveX = rawMoveX;
    let moveY = rawMoveY;
    if (this.noveltyTimer > 0 && !mustMoveForOrange && dangerLevel < 0.72) {
      const blend = clamp01(0.45 + skillNorm * 0.35);
      moveX = this.prevMoveX + (rawMoveX - this.prevMoveX) * blend;
      moveY = this.prevMoveY + (rawMoveY - this.prevMoveY) * blend;
    } else if (dangerLevel < 0.4 && !mustMoveForOrange) {
      // Suavizado ligero en momentos tranquilos para movimiento natural
      const smooth = clamp01(safeDt * 18);
      moveX = this.prevMoveX + (rawMoveX - this.prevMoveX) * smooth;
      moveY = this.prevMoveY + (rawMoveY - this.prevMoveY) * smooth;
    }

    // Normalizar si la magnitud excede 1 y aplicar escala de velocidad por nivel de IA
    const mag = Math.hypot(moveX, moveY);
    if (mag > 1) {
      moveX /= mag;
      moveY /= mag;
    }

    const speedOutScale = Math.min(1, aiSpeedScale);
    moveX = clamp(moveX * speedOutScale, -1, 1);
    moveY = clamp(moveY * speedOutScale, -1, 1);

    this.prevMoveX = moveX;
    this.prevMoveY = moveY;
    this.cachedMoveX = moveX;
    this.cachedMoveY = moveY;
    this.cachedWantJump = wantJump;
    this.cachedStopForBlue = false;
    this.cachedKeepMovingForOrange = mustMoveForOrange;

    return {
      moveX,
      moveY,
      wantJump,
      stopForBlue: false,
      keepMovingForOrange: mustMoveForOrange,
      dangerLevel,
    };
  }

  public chooseMenuAction(state: BattleState, mercyOffered: boolean): FriskMenuAction {
    const aiTier = this.computeAiTier();
    const friskHpRatio = state.frisk.hp / Math.max(1, state.frisk.maxHp);
    const assessment = this.mental.evaluate({
      roundNumber: state.roundNumber,
      turnNumber: state.turnNumber,
      sansFatigue: state.sans.fatigue,
      friskHpRatio,
      aiTier,
      lastBreathActive: state.lastBreath.active,
    });

    // 1. Trampa de Piedad (PERDONAR): solo cae si aún confía y no ha alcanzado fase CHARA
    const mercyTrapAllowed = state.mode === 'judgement' || state.sandbox.allowMercyTrap;
    if (mercyOffered && mercyTrapAllowed && this.mental.trustsMercy && assessment.phase !== 'chara') {
      return {
        intent: 'MERCY',
        acceptsMercyTrap: true,
        isFeint: false,
        isDoubleSlash: false,
      };
    }

    // 2. Planificación estratégica de curación (ITEM)
    const itemsAllowed = state.mode === 'judgement' || state.sandbox.allowItems;
    if (itemsAllowed) {
      const bestItem = this.inventory.chooseBestHealItem(
        state.frisk.hp,
        state.frisk.maxHp,
        state.frisk.kr,
        aiTier,
        state.turnNumber
      );
      if (bestItem) {
        return {
          intent: 'ITEM',
          itemId: bestItem.id,
          acceptsMercyTrap: false,
          isFeint: false,
          isDoubleSlash: false,
        };
      }
    }

    // 3. Ataque (FIGHT) con cálculo de finta y Doble Tajo
    const allowFeint =
      assessment.feintProbability > 0 &&
      !(state.roundNumber === 1 && state.turnNumber <= 1 && aiTier < 2);
    const isFeint = allowFeint && Math.random() < assessment.feintProbability;
    const isDoubleSlash = state.lastBreath.active || assessment.doubleSlashReady;

    return {
      intent: 'FIGHT',
      acceptsMercyTrap: false,
      isFeint,
      isDoubleSlash,
    };
  }

  public recordAttackTelemetry(telemetry: FriskAttackTelemetry): void {
    this.spatial.record(
      telemetry.boxNormX,
      telemetry.boxNormY,
      telemetry.dealtDamage,
      Boolean(telemetry.causedDeath)
    );

    const family = telemetry.family;
    const score = this.familyScores[family];

    // Evaluar repetición antes de insertar el evento actual
    let streakBefore = 0;
    for (let i = this.recentFamilies.length - 1; i >= 0; i -= 1) {
      if (this.recentFamilies[i] === family) {
        streakBefore += 1;
      } else {
        break;
      }
    }

    const windowSlice = this.recentFamilies.slice(-5);
    let sameInWindow = 0;
    for (const prev of windowSlice) {
      if (prev === family) sameInWindow += 1;
    }

    this.recentFamilies.push(family);
    if (this.recentFamilies.length > MAX_RECENT_FAMILIES) {
      this.recentFamilies.shift();
    }

    let patternSpamBoost = 0;
    if (telemetry.patternId) {
      const pid = telemetry.patternId;
      const repeatedPattern = this.recentPatternIds.includes(pid);
      this.recentPatternIds.push(pid);
      if (this.recentPatternIds.length > MAX_RECENT_PATTERNS) {
        this.recentPatternIds.shift();
      }
      const prevMem = this.customPatternMemory[pid] ?? 0;
      const patternDelta = repeatedPattern ? 16 : 9;
      this.customPatternMemory[pid] = clamp(prevMem + patternDelta + (telemetry.dealtDamage ? 5 : 0), 0, 100);
      if (repeatedPattern) {
        patternSpamBoost = 10;
      }
    }

    // Anti-Spam: repetir la misma familia dispara la adaptación (+8 a +16)
    let spamBoost = 0;
    if (streakBefore >= 1) {
      spamBoost = Math.min(16, 8 + (streakBefore - 1) * 4);
    } else if (sameInWindow >= 2) {
      spamBoost = 8;
    }

    const totalSpamBoost = Math.max(spamBoost, patternSpamBoost);
    const baseDelta =
      2.4 +
      (telemetry.dealtDamage ? 4.6 : 0) +
      (telemetry.causedDeath ? 7.5 : 0) +
      totalSpamBoost;

    const learningRate = 1 + this.baseAiLevel * 0.04;
    score.exposures += 1;
    if (telemetry.dealtDamage) {
      score.hitsTaken += 1;
    }
    score.level = Number(clamp(score.level + baseDelta * learningRate, 0, 100).toFixed(2));

    // Si el jugador varía de ataque, Frisk sufre un ligero retardo humano realista
    if (streakBefore === 0 && sameInWindow === 0 && patternSpamBoost === 0) {
      const aiTier = this.computeAiTier();
      const delay = Math.max(0.02, 0.11 - aiTier * 0.009);
      this.noveltyTimer = Math.max(this.noveltyTimer, delay);
    }
  }

  public recordMenuSabotage(hit: boolean): void {
    this.mental.recordMenuSabotage(hit);
    const entry = this.familyScores.menu_sabotage;
    entry.exposures += 1;
    if (hit) {
      entry.hitsTaken += 1;
    }
    entry.level = Number(clamp(entry.level + (hit ? 15 : 7), 0, 100).toFixed(2));
  }

  public recordMercyTrapResult(dunkedOn: boolean): void {
    this.mental.recordMercyTrapResult(dunkedOn);
    const entry = this.familyScores.mercy_trap;
    entry.exposures += 1;
    if (dunkedOn) {
      entry.hitsTaken += 1;
      entry.level = 100;
    } else {
      entry.level = Number(clamp(entry.level + 28, 0, 100).toFixed(2));
    }
  }

  public onTurnEnd(state: BattleState): void {
    this.totalTurnsObserved += 1;

    // Evaluar diversidad vs repetición de ataques durante el turno que acaba de concluir
    const history = state.castHistoryThisTurn;
    if (history.length >= 3) {
      const counts = new Map<AttackFamily, number>();
      for (const fam of history) {
        counts.set(fam, (counts.get(fam) ?? 0) + 1);
      }

      for (const [fam, count] of counts.entries()) {
        if (count >= 3) {
          const entry = this.familyScores[fam];
          entry.level = Number(clamp(entry.level + Math.min(12, 4 + count * 2), 0, 100).toFixed(2));
        }
      }
    }

    // Limpiar caché de errores en huesos azules/naranjas de turnos pasados
    if (this.blueMistakeByBoneId.size > 64) {
      this.blueMistakeByBoneId.clear();
    }
    if (this.orangeMistakeByBoneId.size > 64) {
      this.orangeMistakeByBoneId.clear();
    }
  }

  public onFriskDeath(state: BattleState, dunkedOn: boolean): void {
    this.mental.recordReset();

    const box = state.box;
    const soul: SoulState = state.soul;
    const normX = box.w > 0 ? clamp01((soul.x - box.x) / box.w) : 0.5;
    const normY = box.h > 0 ? clamp01((soul.y - box.y) / box.h) : 0.5;
    this.spatial.recordDeath(normX, normY);

    if (dunkedOn) {
      this.recordMercyTrapResult(true);
    }

    // Al recargar su archivo SAVE, Frisk consolida lo que acaba de matarlo
    const seenThisTurn = new Set<AttackFamily>(state.castHistoryThisTurn);
    for (const fam of seenThisTurn) {
      const entry = this.familyScores[fam];
      entry.level = Number(clamp(entry.level + 6.5, 0, 100).toFixed(2));
    }
  }

  public getAdaptationReport(state?: Partial<BattleState>): FriskAdaptationReport {
    const aiTier = this.computeAiTier();
    const roundNumber = state?.roundNumber ?? Math.max(1, this.mental.resetsRemembered + 1);
    const turnNumber = state?.turnNumber ?? this.totalTurnsObserved;
    const sansFatigue = state?.sans?.fatigue ?? 0;
    const friskHp = state?.frisk?.hp ?? 92;
    const friskMaxHp = state?.frisk?.maxHp ?? 92;
    const friskHpRatio = friskHp / Math.max(1, friskMaxHp);
    const lastBreathActive = Boolean(state?.lastBreath?.active);

    const assessment = this.mental.evaluate({
      roundNumber,
      turnNumber,
      sansFatigue,
      friskHpRatio,
      aiTier,
      lastBreathActive,
    });

    const entries: AdaptationEntry[] = ALL_ATTACK_FAMILIES.map((family) => {
      const score = this.familyScores[family];
      return {
        family,
        label: ATTACK_FAMILY_LABELS[family],
        level: Math.round(score.level),
        exposures: score.exposures,
        hitsTaken: score.hitsTaken,
        recentSpamScore: Number(this.getFamilySpamScore(family).toFixed(2)),
      };
    });

    const topAdaptations = entries
      .filter((entry) => entry.level > 0 || entry.exposures > 0)
      .sort((a, b) => {
        if (b.level !== a.level) return b.level - a.level;
        return b.exposures - a.exposures;
      })
      .slice(0, 4);

    const hottestZoneLabel = this.spatial.getHottestZoneLabel();
    const tacticalHint = this.mental.buildTacticalHint({
      topAdaptations,
      hottestZoneLabel,
      assessment,
      lastBreathActive,
    });

    return {
      aiTier,
      mentalPhase: assessment.phase,
      mentalLabel: assessment.label,
      resetsRemembered: this.mental.resetsRemembered,
      trustsMercy: assessment.trustsMercy,
      expectsMenuAttack: assessment.expectsMenuAttack,
      feintProbability: assessment.feintProbability,
      doubleSlashReady: assessment.doubleSlashReady,
      topAdaptations,
      hottestZoneLabel,
      tacticalHint,
      itemsRemaining: this.inventory.getTotalRemaining(),
    };
  }

  public serialize(): string {
    const clonedScores = createEmptyFamilyScores();
    for (const family of ALL_ATTACK_FAMILIES) {
      const src = this.familyScores[family];
      clonedScores[family] = {
        level: Number(clamp(src.level, 0, 100).toFixed(2)),
        exposures: Math.max(0, Math.floor(src.exposures)),
        hitsTaken: Math.max(0, Math.floor(src.hitsTaken)),
      };
    }

    const snapshot: FriskBrainSnapshot = {
      resetsRemembered: Math.max(0, Math.floor(this.mental.resetsRemembered)),
      totalTurnsObserved: Math.max(0, Math.floor(this.totalTurnsObserved)),
      trustsMercy: this.mental.trustsMercy,
      menuAttacksObserved: Math.max(0, Math.floor(this.mental.menuAttacksObserved)),
      spatial: this.spatial.toSnapshot(),
      familyScores: clonedScores,
      customPatternMemory: { ...this.customPatternMemory },
    };

    return JSON.stringify(snapshot);
  }

  public deserialize(json: string): boolean {
    if (typeof json !== 'string' || json.trim().length === 0) {
      return false;
    }

    try {
      const parsed: unknown = JSON.parse(json);
      if (typeof parsed !== 'object' || parsed === null) {
        return false;
      }

      const raw = parsed as Partial<FriskBrainSnapshot>;
      if (
        typeof raw.resetsRemembered !== 'number' &&
        typeof raw.totalTurnsObserved !== 'number' &&
        typeof raw.familyScores !== 'object'
      ) {
        return false;
      }

      const nextScores = createEmptyFamilyScores();
      if (raw.familyScores && typeof raw.familyScores === 'object') {
        for (const family of ALL_ATTACK_FAMILIES) {
          const entry = raw.familyScores[family];
          if (entry && typeof entry === 'object') {
            nextScores[family] = {
              level: clamp(sanitizeFinite(entry.level, 0), 0, 100),
              exposures: Math.max(0, Math.floor(sanitizeFinite(entry.exposures, 0))),
              hitsTaken: Math.max(0, Math.floor(sanitizeFinite(entry.hitsTaken, 0))),
            };
          }
        }
      }

      const nextPatterns: Record<string, number> = {};
      if (raw.customPatternMemory && typeof raw.customPatternMemory === 'object') {
        for (const [key, val] of Object.entries(raw.customPatternMemory)) {
          if (typeof val === 'number' && Number.isFinite(val)) {
            nextPatterns[key] = clamp(val, 0, 100);
          }
        }
      }

      this.mental.resetsRemembered = Math.max(0, Math.floor(sanitizeFinite(raw.resetsRemembered, 0)));
      this.totalTurnsObserved = Math.max(0, Math.floor(sanitizeFinite(raw.totalTurnsObserved, 0)));
      this.mental.trustsMercy = typeof raw.trustsMercy === 'boolean' ? raw.trustsMercy : true;
      this.mental.menuAttacksObserved = Math.max(
        0,
        Math.floor(sanitizeFinite(raw.menuAttacksObserved, 0))
      );
      this.familyScores = nextScores;
      this.customPatternMemory = nextPatterns;

      if (raw.spatial && typeof raw.spatial === 'object') {
        this.spatial.fromSnapshot(raw.spatial);
      } else {
        this.spatial.reset();
      }

      return true;
    } catch {
      return false;
    }
  }
}
