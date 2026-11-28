import type { Direction4 } from '../core/types';
import type { EventBus } from '../core/eventBus';
import { CANON_PRESET_PATTERNS } from '../data/presetPatterns';
import { DEFAULT_BOX_HEIGHT, DEFAULT_BOX_WIDTH } from './constants';
import { makeCenteredBox } from './boxPhysics';
import {
  spawnBlasterTargetingBox,
  spawnBone,
  spawnBoneWall,
  spawnBoneWave,
  triggerSoulSlam,
} from './attacks';
import type {
  AttackPattern,
  BattleState,
  BoneColor,
  PatternEvent,
  PatternEventKind,
} from './types';

const VALID_KINDS = new Set<PatternEventKind>([
  'bone_wave',
  'bone_wall',
  'blaster',
  'soul_slam',
  'box_resize',
]);

const VALID_EDGES = new Set<Direction4>(['up', 'down', 'left', 'right']);
const VALID_COLORS = new Set<BoneColor>(['white', 'blue', 'orange']);

export interface PatternValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  estimatedStaminaCost: number;
}

export interface PatternImportResult {
  ok: boolean;
  pattern?: AttackPattern;
  error?: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function deepClonePattern(p: AttackPattern): AttackPattern {
  return {
    ...p,
    events: p.events.map((ev) => ({ ...ev })),
  };
}

/**
 * Calcula un coste de Estamina equilibrado a partir de los eventos del patrón.
 * Recompensa la variedad rítmica y penaliza el exceso de Blasters/Slams encadenados.
 */
export function computePatternStaminaCost(pattern: Pick<AttackPattern, 'events' | 'durationSec'>): number {
  let raw = 6;
  for (const ev of pattern.events) {
    switch (ev.kind) {
      case 'bone_wave':
        raw += 2.5 + clamp(ev.count ?? 3, 1, 14) * 0.45;
        break;
      case 'bone_wall':
        raw += 3.5;
        break;
      case 'blaster':
        raw += 4.0;
        break;
      case 'soul_slam':
        raw += 4.5;
        break;
      case 'box_resize':
        raw += 1.0;
        break;
    }
  }
  const discounted = Math.round(raw * 0.72);
  return clamp(discounted, 10, 48);
}

/**
 * Valida estructural y numéricamente un patrón personalizado o importado desde JSON.
 */
export function validatePattern(input: unknown): PatternValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!input || typeof input !== 'object') {
    return {
      valid: false,
      errors: ['El patrón debe ser un objeto JSON válido.'],
      warnings,
      estimatedStaminaCost: 10,
    };
  }

  const p = input as Partial<AttackPattern>;

  if (typeof p.name !== 'string' || p.name.trim().length === 0) {
    errors.push('El patrón necesita un nombre.');
  } else if (p.name.trim().length > 48) {
    warnings.push('El nombre supera 48 caracteres y será recortado.');
  }

  if (typeof p.durationSec !== 'number' || !Number.isFinite(p.durationSec)) {
    errors.push('durationSec debe ser un número válido.');
  } else if (p.durationSec < 1.0 || p.durationSec > 6.0) {
    errors.push('durationSec debe estar entre 1.0 y 6.0 segundos.');
  }

  if (!Array.isArray(p.events)) {
    errors.push('events debe ser una lista de eventos.');
  } else {
    if (p.events.length === 0) {
      errors.push('El patrón debe contener al menos 1 evento.');
    } else if (p.events.length > 28) {
      errors.push('Máximo 28 eventos por patrón para mantener fluidez de 60fps.');
    }

    p.events.forEach((ev, idx) => {
      if (!ev || typeof ev !== 'object') {
        errors.push(`Evento #${idx + 1} inválido.`);
        return;
      }
      if (!VALID_KINDS.has(ev.kind)) {
        errors.push(`Evento #${idx + 1}: tipo '${String(ev.kind)}' no soportado.`);
      }
      if (typeof ev.timeSec !== 'number' || !Number.isFinite(ev.timeSec) || ev.timeSec < 0 || ev.timeSec > 6.0) {
        errors.push(`Evento #${idx + 1}: timeSec debe estar entre 0 y 6.0.`);
      }
      if (ev.edge !== undefined && !VALID_EDGES.has(ev.edge)) {
        errors.push(`Evento #${idx + 1}: edge '${String(ev.edge)}' inválido.`);
      }
      if (ev.boneColor !== undefined && !VALID_COLORS.has(ev.boneColor)) {
        errors.push(`Evento #${idx + 1}: boneColor '${String(ev.boneColor)}' inválido.`);
      }
    });
  }

  const safeEvents = Array.isArray(p.events) ? p.events.filter((e): e is PatternEvent => !!e && typeof e === 'object') : [];
  const estimatedStaminaCost = computePatternStaminaCost({
    events: safeEvents,
    durationSec: typeof p.durationSec === 'number' ? p.durationSec : 4,
  });

  if (estimatedStaminaCost >= 42) {
    warnings.push('Este patrón consume mucha Estamina; úsalo con cuidado en turnos avanzados.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    estimatedStaminaCost,
  };
}

/**
 * Ejecuta un evento individual de un `AttackPattern` dentro del `BattleState` vivo.
 */
export function executePatternEvent(
  state: BattleState,
  event: PatternEvent,
  patternId: string,
  bus: EventBus,
): void {
  switch (event.kind) {
    case 'bone_wave': {
      const color: BoneColor = event.boneColor ?? 'white';
      const edge: Direction4 = event.edge ?? 'right';
      const count = clamp(event.count ?? 4, 1, 14);
      const speed = clamp(event.speed ?? 215, 75, 420);
      const hasCustomAnchor =
        event.gapRatio === undefined &&
        (event.normX !== undefined || event.normY !== undefined || event.lengthRatio !== undefined);

      if (hasCustomAnchor) {
        const box = state.box;
        const lenRatio = clamp(event.lengthRatio ?? 0.45, 0.14, 0.94);
        const spacing = clamp(speed * 0.18, 26, 56);
        let normPos = 0.5;
        if (edge === 'left' || edge === 'right') {
          const boneH = Math.max(22, box.h * lenRatio);
          const anchorY = clamp(event.normY ?? 0.75, 0, 1);
          const top = clamp(anchorY * box.h - boneH * 0.5, 0, Math.max(0, box.h - boneH));
          normPos = box.h > boneH ? top / (box.h - boneH) : 0.5;
        } else {
          const boneW = Math.max(26, box.w * lenRatio);
          const anchorX = clamp(event.normX ?? 0.5, 0, 1);
          const left = clamp(anchorX * box.w - boneW * 0.5, 0, Math.max(0, box.w - boneW));
          normPos = box.w > boneW ? left / (box.w - boneW) : 0.5;
        }
        for (let i = 0; i < count; i++) {
          const b = spawnBone(state, color, edge, normPos, lenRatio, speed, patternId);
          const step = i * spacing;
          if (edge === 'left') b.x -= step;
          else if (edge === 'right') b.x += step;
          else if (edge === 'up') b.y -= step;
          else b.y += step;
          b.life += step / speed;
          b.maxLife = b.life;
        }
      } else {
        const gapRatio = clamp(event.gapRatio ?? 0.44, 0.16, 0.72);
        spawnBoneWave(state, color, edge, count, speed, gapRatio, patternId);
      }
      bus.emit('sfx', { id: 'bone_throw', intensity: 0.9 });
      break;
    }

    case 'bone_wall': {
      const color: BoneColor = event.boneColor ?? 'white';
      const edge: Direction4 = event.edge ?? 'down';
      const lenRatio = clamp(event.lengthRatio ?? 0.36, 0.16, 0.85);
      if (event.gapRatio !== undefined && event.speed && event.speed > 0) {
        // Muro móvil con hueco posicionable (coincide 1:1 con la vista previa del Editor)
        const spd = clamp(event.speed, 90, 420);
        const gap = clamp(event.gapRatio, 0.16, 0.72);
        const isHoriz = edge === 'left' || edge === 'right';
        const gapCenter = clamp(isHoriz ? (event.normY ?? 0.5) : (event.normX ?? 0.5), 0.16, 0.84);
        const firstLen = Math.max(0, gapCenter - gap * 0.5);
        const secondLen = Math.max(0, 1 - (gapCenter + gap * 0.5));
        if (firstLen > 0.06) {
          const bTop = spawnBone(state, color, edge, 0, clamp(firstLen, 0.14, 0.88), spd, patternId);
          if (isHoriz) {
            bTop.h = Math.max(12, state.box.h * firstLen);
            bTop.y = state.box.y;
          } else {
            bTop.w = Math.max(12, state.box.w * firstLen);
            bTop.x = state.box.x;
          }
        }
        if (secondLen > 0.06) {
          const bBot = spawnBone(state, color, edge, 1, clamp(secondLen, 0.14, 0.88), spd, patternId);
          if (isHoriz) {
            bBot.h = Math.max(12, state.box.h * secondLen);
            bBot.y = state.box.y + state.box.h - bBot.h;
          } else {
            bBot.w = Math.max(12, state.box.w * secondLen);
            bBot.x = state.box.x + state.box.w - bBot.w;
          }
        }
      } else if (event.speed && event.speed > 0) {
        // Muro móvil compacto que barre la caja (presets canónicos)
        const spd = clamp(event.speed, 90, 420);
        const normPos =
          edge === 'left' || edge === 'right'
            ? (event.normY ?? 1.0)
            : (event.normX ?? 0.5);
        for (let i = 0; i < 3; i++) {
          const b = spawnBone(state, color, edge, normPos, lenRatio, spd, patternId);
          const step = i * 24;
          if (edge === 'left') b.x -= step;
          else if (edge === 'right') b.x += step;
          else if (edge === 'up') b.y -= step;
          else b.y += step;
          b.life += step / spd;
          b.maxLife = b.life;
        }
      } else {
        // Cama de huesos emergente con breve aviso
        spawnBoneWall(state, color, edge, lenRatio, 0.28, 0.52, patternId);
      }
      bus.emit('sfx', { id: 'bone_wall', intensity: 0.95 });
      break;
    }

    case 'blaster': {
      const normX = event.normX ?? 0.5;
      const normY = event.normY ?? 0.5;
      const angleDeg = event.angleDeg ?? 0;
      const scale = clamp(event.lengthRatio ? 0.75 + event.lengthRatio * 0.65 : 1.0, 0.7, 1.45);
      spawnBlasterTargetingBox(state, normX, normY, angleDeg, scale, patternId);
      bus.emit('sfx', { id: 'blaster_charge', intensity: 0.95 });
      break;
    }

    case 'soul_slam': {
      triggerSoulSlam(state, event.edge ?? 'down', bus);
      break;
    }

    case 'box_resize': {
      const w = clamp(event.boxWidth ?? DEFAULT_BOX_WIDTH, 160, 520);
      const h = clamp(event.boxHeight ?? DEFAULT_BOX_HEIGHT, 120, 250);
      state.targetBox = makeCenteredBox(w, h);
      break;
    }
  }
}

/**
 * Biblioteca de patrones canónicos + personalizados del Editor Visual.
 * Pura en memoria y serializable a JSON para persistencia limpia.
 */
export class PatternLibrary {
  private canonMap = new Map<string, AttackPattern>();
  private customMap = new Map<string, AttackPattern>();
  private customSeq = 1;

  constructor(customPatternsJson?: string | null) {
    for (const preset of CANON_PRESET_PATTERNS) {
      this.canonMap.set(preset.id, deepClonePattern(preset));
    }
    if (customPatternsJson) {
      this.loadCustomJson(customPatternsJson);
    }
  }

  private generateCustomId(): string {
    let candidate = `custom-pattern-${this.customSeq++}`;
    while (this.customMap.has(candidate) || this.canonMap.has(candidate)) {
      candidate = `custom-pattern-${this.customSeq++}`;
    }
    return candidate;
  }

  private sanitizePattern(pattern: AttackPattern, forceNewId = false): AttackPattern {
    const id =
      forceNewId || !pattern.id || this.canonMap.has(pattern.id)
        ? this.generateCustomId()
        : pattern.id.trim();

    const durationSec = clamp(
      Number.isFinite(pattern.durationSec) ? pattern.durationSec : 4.0,
      1.0,
      6.0,
    );

    const events: PatternEvent[] = pattern.events
      .filter((ev) => ev && VALID_KINDS.has(ev.kind))
      .slice(0, 28)
      .map((ev, idx) => ({
        ...ev,
        id: ev.id && ev.id.trim().length > 0 ? ev.id : `ev-${idx + 1}`,
        timeSec: Number(clamp(ev.timeSec, 0, durationSec).toFixed(2)),
        edge: ev.edge && VALID_EDGES.has(ev.edge) ? ev.edge : undefined,
        boneColor: ev.boneColor && VALID_COLORS.has(ev.boneColor) ? ev.boneColor : undefined,
        normX: ev.normX !== undefined ? clamp(ev.normX, 0, 1) : undefined,
        normY: ev.normY !== undefined ? clamp(ev.normY, 0, 1) : undefined,
        lengthRatio: ev.lengthRatio !== undefined ? clamp(ev.lengthRatio, 0.15, 0.85) : undefined,
        speed: ev.speed !== undefined ? clamp(ev.speed, 75, 420) : undefined,
        count: ev.count !== undefined ? Math.round(clamp(ev.count, 1, 14)) : undefined,
        gapRatio: ev.gapRatio !== undefined ? clamp(ev.gapRatio, 0.16, 0.72) : undefined,
        boxWidth: ev.boxWidth !== undefined ? Math.round(clamp(ev.boxWidth, 160, 520)) : undefined,
        boxHeight: ev.boxHeight !== undefined ? Math.round(clamp(ev.boxHeight, 120, 250)) : undefined,
      }))
      .sort((a, b) => a.timeSec - b.timeSec);

    const sanitized: AttackPattern = {
      id,
      name: (pattern.name || 'Patrón sin nombre').trim().slice(0, 48),
      description: (pattern.description || 'Patrón personalizado del Editor.').trim().slice(0, 180),
      author: 'player',
      durationSec: Number(durationSec.toFixed(2)),
      staminaCost: 10,
      events,
    };
    sanitized.staminaCost = computePatternStaminaCost(sanitized);
    return sanitized;
  }

  listAll(): AttackPattern[] {
    return [
      ...Array.from(this.canonMap.values()).map(deepClonePattern),
      ...Array.from(this.customMap.values()).map(deepClonePattern),
    ];
  }

  listCustom(): AttackPattern[] {
    return Array.from(this.customMap.values()).map(deepClonePattern);
  }

  getById(id: string): AttackPattern | undefined {
    const found = this.canonMap.get(id) ?? this.customMap.get(id);
    return found ? deepClonePattern(found) : undefined;
  }

  saveCustom(pattern: AttackPattern): AttackPattern {
    const forceNewId = this.canonMap.has(pattern.id);
    const saved = this.sanitizePattern(pattern, forceNewId);
    this.customMap.set(saved.id, deepClonePattern(saved));
    return deepClonePattern(saved);
  }

  deleteCustom(id: string): boolean {
    if (this.canonMap.has(id)) return false;
    return this.customMap.delete(id);
  }

  duplicate(id: string): AttackPattern | null {
    const orig = this.getById(id);
    if (!orig) return null;
    const copy: AttackPattern = {
      ...deepClonePattern(orig),
      id: this.generateCustomId(),
      name: `${orig.name} (Copia)`.slice(0, 48),
      author: 'player',
    };
    return this.saveCustom(copy);
  }

  createBlank(name = 'Nuevo Combo'): AttackPattern {
    const pattern: AttackPattern = {
      id: this.generateCustomId(),
      name: name.trim().slice(0, 48) || 'Nuevo Combo',
      description: 'Secuencia creada en el Editor de Patrones.',
      author: 'player',
      durationSec: 4.0,
      staminaCost: 10,
      events: [],
    };
    return pattern;
  }

  validatePattern(pattern: unknown): PatternValidationResult {
    return validatePattern(pattern);
  }

  exportJson(id: string): string | null {
    const pattern = this.getById(id);
    if (!pattern) return null;
    return JSON.stringify(pattern, null, 2);
  }

  importJson(raw: string): PatternImportResult {
    try {
      const parsed: unknown = JSON.parse(raw);
      const validation = validatePattern(parsed);
      if (!validation.valid) {
        return {
          ok: false,
          error: validation.errors.join(' '),
        };
      }
      const saved = this.saveCustom(parsed as AttackPattern);
      return { ok: true, pattern: saved };
    } catch {
      return { ok: false, error: 'El texto pegado no es un JSON válido.' };
    }
  }

  serializeCustomJson(): string {
    return JSON.stringify(Array.from(this.customMap.values()));
  }

  loadCustomJson(raw: string | null): void {
    this.customMap.clear();
    if (!raw) return;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      for (const item of parsed) {
        const res = validatePattern(item);
        if (res.valid) {
          const sanitized = this.sanitizePattern(item as AttackPattern, false);
          this.customMap.set(sanitized.id, sanitized);
        }
      }
    } catch {
      // Ignorar JSON corrupto manteniendo los presets canónicos intactos
    }
  }
}
