import type { VisualTheme } from '../core/types';
import type {
  BlasterAttack,
  BoneAttack,
  BoneColor,
  FriskPose,
  SansExpression,
  SoulMode,
} from '../battle/types';
import type { FriskMentalPhase } from '../ai/types';
import { assetPackRegistry } from './assetPacks';
import { getPalette } from './palette';

export type PixelSurface = OffscreenCanvas | HTMLCanvasElement;

const surfaceCache = new Map<string, PixelSurface | null>();

function createPixelSurface(width: number, height: number): PixelSurface | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const oc = new OffscreenCanvas(width, height);
      const ctx = oc.getContext('2d');
      if (ctx) {
        return oc;
      }
    } catch {
      // Fallback to HTMLCanvasElement
    }
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      return canvas;
    }
  }
  return null;
}

function getCompiledMatrix(
  cacheKey: string,
  rows: readonly string[],
  colorMap: Record<string, string>,
): PixelSurface | null {
  if (surfaceCache.has(cacheKey)) {
    return surfaceCache.get(cacheKey) ?? null;
  }

  const height = rows.length;
  let width = 0;
  for (let y = 0; y < height; y++) {
    if (rows[y].length > width) {
      width = rows[y].length;
    }
  }

  const surface = createPixelSurface(width, height);
  if (!surface) {
    surfaceCache.set(cacheKey, null);
    return null;
  }

  const sctx = surface.getContext('2d') as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!sctx) {
    surfaceCache.set(cacheKey, null);
    return null;
  }

  sctx.imageSmoothingEnabled = false;
  for (let y = 0; y < height; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') {
        continue;
      }
      const color = colorMap[ch];
      if (!color) {
        continue;
      }
      sctx.fillStyle = color;
      sctx.fillRect(x, y, 1, 1);
    }
  }

  surfaceCache.set(cacheKey, surface);
  return surface;
}

function drawMatrixFallback(
  ctx: CanvasRenderingContext2D,
  rows: readonly string[],
  colorMap: Record<string, string>,
  dx: number,
  dy: number,
  scale: number,
): void {
  const rx = Math.round(dx);
  const ry = Math.round(dy);
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') {
        continue;
      }
      const color = colorMap[ch];
      if (!color) {
        continue;
      }
      ctx.fillStyle = color;
      ctx.fillRect(rx + x * scale, ry + y * scale, scale, scale);
    }
  }
}

function blitCompiledMatrix(
  ctx: CanvasRenderingContext2D,
  cacheKey: string,
  rows: readonly string[],
  colorMap: Record<string, string>,
  dx: number,
  dy: number,
  scale: number,
): void {
  ctx.imageSmoothingEnabled = false;
  const surface = getCompiledMatrix(cacheKey, rows, colorMap);
  const rx = Math.round(dx);
  const ry = Math.round(dy);
  if (surface) {
    ctx.drawImage(
      surface,
      0,
      0,
      surface.width,
      surface.height,
      rx,
      ry,
      Math.round(surface.width * scale),
      Math.round(surface.height * scale),
    );
  } else {
    drawMatrixFallback(ctx, rows, colorMap, rx, ry, scale);
  }
}

// ============================================================================
// 1. FRISK JEFE — MATRIZ PIXEL ART DETALLADA (36x48 px, escala 3x = 108x144 px)
// ============================================================================

const FRISK_HEAD_BASE: readonly string[] = [
  '....................................',
  '............KKKKKKKKKKKK............',
  '..........KKhhhHHHHHHhhhKK..........',
  '.........KhhHHHHHHHHHHHHhhK.........',
  '........KhHHHHHHHHHHHHHHHHhK........',
  '.......KhHHHhhHHHHHHHHhhHHHhK.......',
  '......KHHHdHHHHHHHHHHHHHHdHHHK......',
  '......KHHdHHHHddHHHHddHHHHdHHK......',
  '.....KHHdHHddHddHddHddHddHHdHHK.....',
  '.....KHHdHdKKdSSdKKdSSdKKdHdHHK.....',
  '.....KHHdKffSSSSSSSSSSSSssKdHHK.....',
  '.....KHHdKfSSSSSSSSSSSSSSsKdHHK.....',
  '.....KHHdKfSSSSSSSSSSSSSSsKdHHK.....',
  '.....KHHdKSSSSSSSSSSSSSSSSKdHHK.....',
  '.....KHHdKSSSSSSSSSSSSSSSSKdHHK.....',
  '......KddKSSSSSSSSSSSSSSSSKddK......',
  '......KddKssSSSSSSSSSSSSssKddK......',
  '.......KK.KssSSSSSSSSSSssK.KK.......',
  '...........KKssssssssssKK...........',
  '.............KKKKKKKKKK.............',
];

// Overlays faciales 16x8 ubicados en (10, 10) de la cabeza
const FRISK_FACES: Record<
  FriskMentalPhase | 'hurt' | 'mercy_hesitate' | 'dead',
  readonly string[]
> = {
  calm: [
    '................',
    '................',
    '..EEEE....EEEE..',
    '..ssss....ssss..',
    '................',
    '................',
    '......EEEE......',
    '................',
  ],
  focused: [
    '................',
    '..EEE......EEE..',
    '..KEEK....KEEK..',
    '..sKKs....sKKs..',
    '................',
    '.....EEEEEE.....',
    '................',
    '................',
  ],
  frustrated: [
    '.EE..........EE.',
    '..EEE......EEE..',
    '...KEE....EEK...',
    '..sEEs....sEEs..',
    '................',
    '.....KWWWWK.....',
    '.....KKKKKK.....',
    '................',
  ],
  determined: [
    'dddddddddddddddd',
    'ddKKddddddddKKdd',
    'ddKRKddddddKRKdd',
    '..sKs......sKs..',
    '................',
    '........EEE.....',
    '.....EEE........',
    '................',
  ],
  chara: [
    '................',
    '..KKKK....KKKK..',
    '..KRrK....KRrK..',
    '..KRRK....KRRK..',
    '.PP..........PP.',
    '.PP.K......K.PP.',
    '.....KKWWKK.....',
    '......KKKK......',
  ],
  hurt: [
    '................',
    '..EE........EE..',
    '...EE......EE...',
    '..EE........EE..',
    '................',
    '.....KKKKKK.....',
    '.....KssssK.....',
    '................',
  ],
  mercy_hesitate: [
    '................',
    '................',
    '..sEEs....sEEs..',
    '..EEEE....EEEE..',
    '................',
    '.......EE.......',
    '................',
    '................',
  ],
  dead: [
    '................',
    '..KKKK....KKKK..',
    '..KWWK....KWWK..',
    '..KWWK....KWWK..',
    '................',
    '......KKKK......',
    '.....KssssK.....',
    '................',
  ],
};

// Cuerpo base (torso + brazo izquierdo + pantalón + botas), rows 0..27 -> ubicado en y=19
const FRISK_BODY_BASE: readonly string[] = [
  '...........KKbBBSSSSBBDKK...........',
  '.........KKbbBBBBBBBBBBDDK..........',
  '........KbbBBBBBBBBBBBBBDK..........',
  '.......KbbBKbBBBBBBBBBBBDK..........',
  '.......KbbBKmMMMMMMMMMMMnK..........',
  '.......KbBBKMMMMMMMMMMMnnK..........',
  '......KbbBBKbBBBBBBBBBBBDK..........',
  '......KbBBBKmMMMMMMMMMMMnK..........',
  '......KbBBDKMMMMMMMMMMMnnK..........',
  '......KBBDDKbBBBBBBBBBBBDK..........',
  '......KSSsKKBBBBBBBBBBBBDK..........',
  '......KSSsKKDDDDDDDDDDDDDK..........',
  '.......KK..KppPPPPPPPPPPK...........',
  '...........KppPPPPPPPPPPK...........',
  '...........KpPPPPKKPPPPPK...........',
  '...........KPPPPK..KPPPPK...........',
  '...........KPPPPK..KPPPPK...........',
  '...........KKSssK..KSssKK...........',
  '............KSssK..KSssK............',
  '............KSssK..KSssK............',
  '...........KKttTK..KttTKK...........',
  '...........KtTTTK..KtTTTK...........',
  '...........KTTTTK..KTTTTK...........',
  '..........KttTTTK..KTTTuuK..........',
  '..........KTTTTTK..KTTTuuK..........',
  '..........KuuuuuK..KuuuuuK..........',
  '..........KKKKKKK..KKKKKKK..........',
  '....................................',
];

// Brazo derecho + Cuchillo Real — Pose IDLE (colgado listo para cortar)
const FRISK_ARM_IDLE: readonly string[] = [
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '.........................KK.........',
  '.........................BDDK.......',
  '.........................KBDDK......',
  '.........................KmmDDK.....',
  '.........................KBBDDK.....',
  '..........................KBBDDK....',
  '..........................KmmDDK....',
  '...........................KDDK.....',
  '...........................KSSsK....',
  '..........................KGGSSK....',
  '.........................KggKGGK....',
  '..........................KK.KLLK...',
  '.............................KLlVK..',
  '..............................KLlVK.',
  '...............................KLlVK',
  '................................KLVK',
  '.................................KKK',
];

// Brazo derecho + Cuchillo Real — Pose SLASH_WINDUP (alzado en alto!)
const FRISK_ARM_WINDUP: readonly string[] = [
  '..................................K.',
  '.................................KLK',
  '................................KLlK',
  '...............................KLlVK',
  '..............................KLlVK.',
  '.............................KLlVK..',
  '............................KLlVK...',
  '...........................KGGGK....',
  '..........................KggGGK....',
  '..........................KSSsKK....',
  '..........................KSSK......',
  '..........................KBDDK.....',
  '..........................KmmDK.....',
  '.........................KBBDDK.....',
  '.........................KBBDDK.....',
  '.........................KBDDK......',
  '.........................KmmDK......',
  '.........................KBDDK......',
  '.........................KBDDK......',
  '.........................KBDDK......',
  '.........................BDDK.......',
  '.........................BDK........',
  '.........................KK.........',
  '....................................',
  '....................................',
  '....................................',
];

// Brazo derecho + Cuchillo Real — Pose SLASH_STRIKE (estocada cruzada!)
const FRISK_ARM_STRIKE: readonly string[] = [
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '.........................KK.........',
  '.........................BDDK.......',
  '.........................KBBDDK.....',
  '.........................KmmDDK.....',
  '........................KBBDDK......',
  '......................KKBBDK........',
  '....................KKSSsKK.........',
  '...................KGGSSK...........',
  '................KKKLlGKK............',
  '.............KKKLlLVK...............',
  '...........KKLlLVKK.................',
  '.........KKLVKKK....................',
  '........KKKK........................',
];

// Brazo derecho — Pose EAT_ITEM (sosteniendo trozo dorado curativo)
const FRISK_ARM_EAT: readonly string[] = [
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '.......................KKK..........',
  '......................KYYYK.........',
  '......................KyyYK.........',
  '.......................KSSK.........',
  '.......................KSSsK........',
  '........................KBBKK.......',
  '.........................KBDK.......',
  '.........................KBDDK......',
  '.........................KmmDK......',
  '.........................KDDK.......',
  '.........................KKK........',
];

// Brazo derecho — Pose MERCY_HESITATE (cuchillo bajo dudando)
const FRISK_ARM_MERCY: readonly string[] = [
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '....................................',
  '.........................KK.........',
  '.........................BDK........',
  '.........................KBDK.......',
  '.........................KmDK.......',
  '.........................KBDK.......',
  '.........................KBDK.......',
  '.........................KmDK.......',
  '.........................KDDK.......',
  '.........................KSSK.......',
  '.........................KGGK.......',
  '.........................KLLK.......',
  '.........................KLVK.......',
  '.........................KLVK.......',
  '.........................KLVK.......',
  '..........................KK........',
];

// Coordenadas deterministas de polvo sobre hombros, flequillo, suéter y botas
const FRISK_DUST_POINTS: readonly (readonly [number, number, number])[] = [
  [12, 3, 0], [15, 2, 1], [19, 3, 2], [22, 4, 0], [10, 6, 1], [24, 6, 2],
  [9, 8, 0], [14, 7, 2], [20, 8, 1], [25, 9, 0], [8, 12, 1], [26, 12, 2],
  [11, 20, 0], [13, 20, 1], [22, 20, 2], [24, 20, 0], [9, 21, 2], [10, 22, 1],
  [25, 21, 0], [26, 22, 2], [8, 23, 0], [12, 22, 1], [16, 21, 2], [20, 22, 0],
  [23, 23, 1], [27, 23, 2], [9, 24, 1], [14, 24, 0], [18, 23, 2], [21, 24, 1],
  [11, 25, 2], [15, 25, 0], [19, 25, 1], [24, 25, 2], [8, 26, 1], [13, 26, 2],
  [17, 26, 0], [22, 26, 1], [26, 26, 0], [10, 27, 2], [14, 27, 1], [20, 27, 0],
  [23, 27, 2], [12, 28, 0], [16, 28, 1], [19, 28, 2], [22, 28, 0], [13, 30, 1],
  [17, 30, 2], [21, 30, 0], [14, 32, 1], [20, 32, 2], [13, 34, 0], [21, 34, 1],
  [12, 40, 2], [14, 41, 0], [21, 40, 1], [23, 41, 2], [11, 42, 0], [13, 43, 1],
  [22, 42, 2], [24, 43, 0], [15, 42, 1], [20, 43, 2], [16, 5, 0], [18, 4, 2],
  [13, 21, 0], [21, 21, 1], [17, 24, 2], [15, 29, 0], [18, 29, 1], [11, 43, 2],
];

function getFriskPalette(theme: VisualTheme, isChara: boolean): Record<string, string> {
  if (theme === 'classic-bw') {
    return {
      K: '#000000',
      H: '#565660',
      h: '#9292a0',
      d: '#282830',
      S: isChara ? '#f2f2f5' : '#ffffff',
      s: '#bcbcc8',
      f: '#ffffff',
      E: '#000000',
      R: '#ff1a2c',
      r: '#ffb0b8',
      P: '#ff667e',
      W: '#ffffff',
      B: '#d6d6df',
      b: '#ffffff',
      D: '#848492',
      M: '#6e6e7c',
      m: '#a2a2b0',
      n: '#40404c',
      P2: '#34343e',
      p: '#5a5a68',
      T: '#484852',
      t: '#848490',
      u: '#1c1c22',
      G: '#3c3c44',
      g: '#1a1a20',
      L: '#ffffff',
      l: '#e0e0ea',
      V: '#9898a6',
      Y: '#ffe46b',
      y: '#c48f32',
    };
  }
  return {
    K: '#120a0d',
    H: '#6d3b1e',
    h: '#a46131',
    d: '#401f0f',
    S: isChara ? '#ffe8d4' : '#ffd26a',
    s: isChara ? '#dfb398' : '#d89a3e',
    f: isChara ? '#fff6ee' : '#ffea9c',
    E: '#190d0b',
    R: '#ff162b',
    r: '#ff9ea8',
    P: '#ff6e84',
    W: '#fffdf7',
    B: '#2d4ea8',
    b: '#547ce2',
    D: '#1a2e68',
    M: '#cc379e',
    m: '#f264c7',
    n: '#831d65',
    p: '#384874',
    T: '#633719',
    t: '#96592d',
    u: '#331909',
    G: '#3a2d36',
    g: '#1e161d',
    L: '#f2f8ff',
    l: '#b3cce0',
    V: '#637a90',
    Y: '#ffd866',
    y: '#c9882c',
  };
}

// Color map separado para shorts ('P') vs mejillas de Chara ('P')
function getFriskBodyPalette(theme: VisualTheme): Record<string, string> {
  const base = getFriskPalette(theme, false);
  return {
    ...base,
    P: theme === 'classic-bw' ? '#363640' : '#212b48',
  };
}

export interface FriskSpriteDrawParams {
  x: number;
  y: number;
  theme: VisualTheme;
  mentalPhase: FriskMentalPhase;
  pose: FriskPose;
  poseTimer: number;
  hurtShake: number;
  dustLevel: number;
  timeSec: number;
  scale?: number;
}

export function drawFriskBossSprite(
  ctx: CanvasRenderingContext2D,
  params: FriskSpriteDrawParams,
): void {
  const {
    x,
    y,
    theme,
    mentalPhase,
    pose,
    poseTimer,
    hurtShake,
    dustLevel,
    timeSec,
    scale = 3,
  } = params;

  const spriteW = 36 * scale;
  const spriteH = 48 * scale;

  // Hook de AssetPack override para futuros AUs
  const override = assetPackRegistry.resolveSprite(`frisk_${mentalPhase}_${pose}`) ??
    assetPackRegistry.resolveSprite('frisk_boss');
  if (override) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      override,
      Math.round(x - spriteW / 2),
      Math.round(y - spriteH / 2),
      spriteW,
      spriteH,
    );
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Animación orgánica: respiración en dos tiempos, esquive lateral, sacudida de impacto
  const breathSpeed = mentalPhase === 'chara' || mentalPhase === 'determined' ? 3.8 : 2.5;
  const torsoBob = Math.round(Math.sin(timeSec * breathSpeed) * 0.65) * scale;
  const headBob = Math.round(Math.sin(timeSec * breathSpeed - 0.55) * 0.9) * scale;

  let offsetX = 0;
  let offsetY = 0;
  if (pose === 'dodge') {
    offsetX = Math.round(Math.sin(poseTimer * 18) * 16);
    offsetY = -3;
  } else if (pose === 'slash_windup') {
    offsetX = -6;
    offsetY = -2;
  } else if (pose === 'slash_strike') {
    offsetX = 10;
    offsetY = 3;
  }

  if (hurtShake > 0) {
    offsetX += Math.round(Math.sin(timeSec * 72) * Math.min(10, hurtShake * 18));
  }

  const baseX = Math.round(x - spriteW / 2 + offsetX);
  const baseY = Math.round(y - spriteH / 2 + offsetY);

  // Aura sutil de fase mental Chara / Determinación detrás de Frisk
  if (mentalPhase === 'chara' || mentalPhase === 'determined') {
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 5.2);
    const auraColor =
      mentalPhase === 'chara'
        ? `rgba(255, 28, 48, ${0.14 + pulse * 0.14})`
        : `rgba(255, 198, 64, ${0.09 + pulse * 0.08})`;
    ctx.fillStyle = auraColor;
    ctx.beginPath();
    ctx.ellipse(
      Math.round(x + offsetX),
      Math.round(y + offsetY + 6),
      56 + pulse * 6,
      70 + pulse * 5,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Aura verde de curación al comer ítem
  if (pose === 'eat_item') {
    const healPulse = 0.5 + 0.5 * Math.sin(timeSec * 11);
    ctx.fillStyle = `rgba(68, 255, 130, ${0.16 + healPulse * 0.14})`;
    ctx.beginPath();
    ctx.ellipse(
      Math.round(x + offsetX),
      Math.round(y + offsetY + 4),
      54,
      68,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Disolución en polvo pixelado al morir Frisk
  if (pose === 'dead') {
    const dissolve = Math.min(1, Math.max(0, poseTimer / 1.55));
    drawFriskDissolve(ctx, baseX, baseY, scale, theme, mentalPhase, dissolve, timeSec);
    ctx.restore();
    return;
  }

  const isChara = mentalPhase === 'chara';
  const headPalette = getFriskPalette(theme, isChara);
  const bodyPalette = getFriskBodyPalette(theme);

  // 1. Torso, suéter con franjas, piernas y botas
  blitCompiledMatrix(
    ctx,
    `frisk_body_${theme}`,
    FRISK_BODY_BASE,
    bodyPalette,
    baseX,
    baseY + 19 * scale + torsoBob,
    scale,
  );

  // 2. Cabeza + cabello castaño con flequillo
  blitCompiledMatrix(
    ctx,
    `frisk_head_${theme}_${isChara ? 'chara' : 'std'}`,
    FRISK_HEAD_BASE,
    headPalette,
    baseX,
    baseY + headBob,
    scale,
  );

  // 3. Rostro expresivo según mentalPhase o pose
  let faceKey: FriskMentalPhase | 'hurt' | 'mercy_hesitate' | 'dead' = mentalPhase;
  if (hurtShake > 0.12 || pose === 'hurt') {
    faceKey = 'hurt';
  } else if (pose === 'mercy_hesitate') {
    faceKey = 'mercy_hesitate';
  }
  blitCompiledMatrix(
    ctx,
    `frisk_face_${theme}_${faceKey}`,
    FRISK_FACES[faceKey],
    headPalette,
    baseX + 10 * scale,
    baseY + 10 * scale + headBob,
    scale,
  );

  // Brillo rojo extra en los ojos de Chara
  if (isChara && faceKey === 'chara') {
    const eyeGlow = 0.45 + 0.55 * Math.sin(timeSec * 8);
    ctx.fillStyle = `rgba(255, 25, 50, ${0.35 * eyeGlow})`;
    ctx.fillRect(baseX + 12 * scale - 2, baseY + 12 * scale + headBob - 2, 2 * scale + 4, 2 * scale + 4);
    ctx.fillRect(baseX + 20 * scale - 2, baseY + 12 * scale + headBob - 2, 2 * scale + 4, 2 * scale + 4);
  }

  // 4. Brazo derecho + Cuchillo Real según pose
  let armMatrix = FRISK_ARM_IDLE;
  let armId = 'idle';
  let armOffsetY = torsoBob;
  if (pose === 'slash_windup') {
    armMatrix = FRISK_ARM_WINDUP;
    armId = 'windup';
    armOffsetY = headBob;
  } else if (pose === 'slash_strike') {
    armMatrix = FRISK_ARM_STRIKE;
    armId = 'strike';
  } else if (pose === 'eat_item') {
    armMatrix = FRISK_ARM_EAT;
    armId = 'eat';
  } else if (pose === 'mercy_hesitate') {
    armMatrix = FRISK_ARM_MERCY;
    armId = 'mercy';
  }

  blitCompiledMatrix(
    ctx,
    `frisk_arm_${theme}_${armId}`,
    armMatrix,
    bodyPalette,
    baseX,
    baseY + armOffsetY,
    scale,
  );

  // Brillo metálico animado recorriendo la hoja del Cuchillo Real
  if (armId === 'idle' || armId === 'windup') {
    const glintPhase = (timeSec * 2.2) % 2.4;
    if (glintPhase < 0.85) {
      const step = Math.floor((glintPhase / 0.85) * 4);
      const gx = armId === 'idle' ? 30 + step : 33 - step;
      const gy = armId === 'idle' ? 31 + step : 2 + step;
      ctx.fillStyle = mentalPhase === 'chara' ? '#ff9ea8' : '#ffffff';
      ctx.fillRect(baseX + gx * scale, baseY + gy * scale + armOffsetY, scale, scale);
      if (step === 2) {
        ctx.fillRect(baseX + (gx - 1) * scale, baseY + gy * scale + armOffsetY, scale, scale);
        ctx.fillRect(baseX + (gx + 1) * scale, baseY + gy * scale + armOffsetY, scale, scale);
        ctx.fillRect(baseX + gx * scale, baseY + (gy - 1) * scale + armOffsetY, scale, scale);
        ctx.fillRect(baseX + gx * scale, baseY + (gy + 1) * scale + armOffsetY, scale, scale);
      }
    }
  }

  // 5. Capa de polvo gris procedimental sobre hombros, cabello, suéter y botas
  if (dustLevel > 0.02) {
    const dustCount = Math.min(
      FRISK_DUST_POINTS.length,
      Math.floor(dustLevel * FRISK_DUST_POINTS.length),
    );
    const dustShades =
      theme === 'classic-bw'
        ? ['#e6e6ee', '#b2b2be', '#7c7c88']
        : ['#e8ebf0', '#c0c6d0', '#969da8'];
    for (let i = 0; i < dustCount; i++) {
      const [px, py, shadeIdx] = FRISK_DUST_POINTS[i];
      const bob = py < 19 ? headBob : torsoBob;
      ctx.fillStyle = dustShades[shadeIdx];
      ctx.fillRect(baseX + px * scale, baseY + py * scale + bob, scale, scale);
    }
  }

  // 6. Sparkles verdes al comer ítem
  if (pose === 'eat_item') {
    for (let i = 0; i < 8; i++) {
      const a = timeSec * 4.5 + i * 0.85;
      const sx = Math.round(x + Math.cos(a * 1.3 + i) * (28 + (i % 3) * 10));
      const sy = Math.round(y + 24 - ((timeSec * 48 + i * 19) % 88));
      ctx.fillStyle = i % 2 === 0 ? '#5cff8d' : '#d6ffe2';
      ctx.fillRect(sx, sy, 4, 4);
      ctx.fillRect(sx - 2, sy + 1, 8, 2);
      ctx.fillRect(sx + 1, sy - 2, 2, 8);
    }
  }

  // 7. Flash blanco/rojo sutil al recibir daño
  if (hurtShake > 0.16 && Math.floor(timeSec * 30) % 2 === 0) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(baseX, baseY, spriteW, spriteH);
  }

  ctx.restore();
}

function drawFriskDissolve(
  ctx: CanvasRenderingContext2D,
  baseX: number,
  baseY: number,
  scale: number,
  theme: VisualTheme,
  mentalPhase: FriskMentalPhase,
  dissolve: number,
  timeSec: number,
): void {
  const headPalette = getFriskPalette(theme, mentalPhase === 'chara');
  const bodyPalette = getFriskBodyPalette(theme);
  const cutoffRow = Math.floor(46 * (1 - dissolve));

  // Dibujar filas restantes convirtiéndose en polvo pixelado ascendente
  for (let row = 0; row < 46; row++) {
    const srcRow =
      row < 20 ? FRISK_HEAD_BASE[row] : FRISK_BODY_BASE[row - 19] ?? '';
    const pal = row < 20 ? headPalette : bodyPalette;
    if (!srcRow) continue;

    if (row > cutoffRow) {
      // Polvo desprendido flotando hacia arriba
      const rowProgress = Math.min(1, (row - cutoffRow) / 14);
      if (rowProgress >= 1) continue;
      for (let col = 0; col < srcRow.length; col += 2) {
        const ch = srcRow[col];
        if (ch === '.' || ch === ' ') continue;
        const hash = ((row * 37 + col * 17) % 19) - 9;
        const driftX = hash * rowProgress * 3.4 + Math.sin(timeSec * 7 + row) * 2;
        const driftY = -rowProgress * 34 - Math.abs(hash) * rowProgress;
        ctx.fillStyle = `rgba(215, 220, 230, ${(1 - rowProgress) * 0.85})`;
        ctx.fillRect(
          Math.round(baseX + col * scale + driftX),
          Math.round(baseY + row * scale + driftY),
          scale,
          scale,
        );
      }
      continue;
    }

    const jitter = row > cutoffRow - 4 ? Math.round(Math.sin(timeSec * 40 + row) * 2) : 0;
    for (let col = 0; col < srcRow.length; col++) {
      const ch = srcRow[col];
      if (ch === '.' || ch === ' ') continue;
      const color = row > cutoffRow - 3 ? '#cfd4dc' : pal[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(baseX + col * scale + jitter, baseY + row * scale, scale, scale);
    }
  }
}

// ============================================================================
// 2. RETRATO ANIMADO DE SANS (36x34 px, dibujado a escala 4x = 144x136 px)
// ============================================================================

const SANS_PORTRAIT_BASE: readonly string[] = [
  '....................................',
  '...........KKKKKKKKKKKKKK...........',
  '.........KKWWWWWWWWWWWWWWKK.........',
  '.......KKWWWWWWWWWWWWWWWWWWKK.......',
  '......KWWWWWWWWWWWWWWWWWWWWWWK......',
  '.....KWWWWWWWWWWWWWWWWWWWWWWWWK.....',
  '....KWWWWWWWWWWWWWWWWWWWWWWWWWWK....',
  '....KWWWWWWWWWWWWWWWWWWWWWWWWWWK....',
  '...KWWWWWWWWWWWWWWWWWWWWWWWWWWWWK...',
  '...KWWWWWWWWWWWWWWWWWWWWWWWWWWWWK...',
  '...KWWWWWWWWWWWWWWWWWWWWWWWWWWWWK...',
  '...KWWWWWWWWWWWWWWWWWWWWWWWWWWWWK...',
  '...KWWWWWWWWWWWWWWWWWWWWWWWWWWWWK...',
  '...KWWWWWWWWWWWWWWWWWWWWWWWWWWWWK...',
  '...KGGWWWWWWWWWWKKKKWWWWWWWWWWGGK...',
  '....KGWWWWWWWWWKKKKKKWWWWWWWWWGK....',
  '....KGGWWWWWWWWWWKKWWWWWWWWWWGGK....',
  '.....KGGWWWWWWWWWWWWWWWWWWWWGGK.....',
  '......KGGWKKKKKKKKKKKKKKKKWGGK......',
  '.......KGGKWWKWWKWWKWWKWWKGGK.......',
  '........KGGKWKWWKWWKWWKWKGGK........',
  '.........KKgGKKKKKKKKKKGgKK.........',
  '.......KKKKggggGGGGGGggggKKKK.......',
  '.....KKFFFKKKggggggggggKKKFFFKK.....',
  '....KFFFFFFFKKKKKKKKKKKKFFFFFFFK....',
  '...KFFffFFFFFFFKKWWKKFFFFFFFffFFK...',
  '..KJJFFffFFFFKJJWWWWJJKFFFFffFFJJK..',
  '..KjjJJFffFFKJJJWWWWJJJKFFffFJJjjK..',
  '.KjjJJJJKKKKJJJJWWWWJJJJKKKKJJJJjjK.',
  '.KJJJJJJJKKJJJJJWWWWJJJJJKKJJJJJJJK.',
  '.KJJJJJJJKKJJJJJWWWWJJJJJKKJJJJJJJK.',
  '.KddJJJJJKKddJJJWWWWJJJddKKJJJJJddK.',
  '.KddJJJJJKKddJJJWWWWJJJddKKJJJJJddK.',
  '....................................',
];

// Overlays de ojos/expresión para Sans (22x11, ubicados en x=7, y=7 de la matriz base)
const SANS_EYES_OVERLAY: Record<SansExpression, readonly string[]> = {
  calm: [
    '......................',
    '......................',
    '...KKKK........KKKK...',
    '..KKKKKK......KKKKKK..',
    '..KKWWKK......KKWWKK..',
    '..KKWWKK......KKWWKK..',
    '..KKKKKK......KKKKKK..',
    '...KKKK........KKKK...',
    '......................',
    '......................',
    '......................',
  ],
  wink: [
    '......................',
    '......................',
    '...KKKK...............',
    '..KKKKKK......KKKKKK..',
    '..KKWWKK.....KKWWWWKK.',
    '..KKWWKK.....KWWWWWWK.',
    '..KKKKKK..............',
    '...KKKK...............',
    '......................',
    '......................',
    '......................',
  ],
  serious: [
    '......................',
    '..GGGGGG......GGGGGG..',
    '..KKKKKK......KKKKKK..',
    '..KKKKKK......KKKKKK..',
    '..KKKKKK......KKKKKK..',
    '..KKKKKK......KKKKKK..',
    '...KKKK........KKKK...',
    '......................',
    '......................',
    '......................',
    '......................',
  ],
  blue_eye: [
    '......................',
    '..GGGGGG......GGGGGG..',
    '..KKKKKK......KKKKKK..',
    '..KKKKKK.....KKCCCCKK.',
    '..KKKKKK.....KCWWWWCK.',
    '..KKKKKK.....KKCCCCKK.',
    '...KKKK.......KKKKKK..',
    '......................',
    '......................',
    '......................',
    '......................',
  ],
  sweat: [
    '......................',
    '...GGGG........GGGG...',
    '...KKKK........KKKK...',
    '..KKKKKK......KKKKKK..',
    '..KKKWWK......KKKWWK..',
    '..KKKWWK......KKKWWK..',
    '..KKKKKK......KKKKKK..',
    '...KKKK........KKKK...',
    '......................',
    '......................',
    '......................',
  ],
  exhausted: [
    '......................',
    '......................',
    '..GGGGGG......GGGGGG..',
    '..GGGGGG......GGGGGG..',
    '..KKKKKK......KKKKKK..',
    '..KKWWKK......KKWWKK..',
    '..KKKKKK......KKKKKK..',
    '...GGGG........GGGG...',
    '......................',
    '......................',
    '......................',
  ],
  dunked: [
    '......................',
    '......................',
    '..GGGGGG......KKKKKK..',
    '..KKKKKK.....KKCCCCKK.',
    '..KKKKKK.....KCCWWCCK.',
    '...KKKK......KKCCCCKK.',
    '..............KKKKKK..',
    '......................',
    '......................',
    '......................',
    '......................',
  ],
  last_breath: [
    '....K.................',
    '....KKG.......GGGGGG..',
    '..KKKKKK......KKKKKK..',
    '..KKKKKK.....KKCCCCKK.',
    '..KKKggK.....KCWWWWCK.',
    '..KKKKKK.....KKCCCCKK.',
    '...KKKK.......KKKKKK..',
    '....K.................',
    '......................',
    '......................',
    '......................',
  ],
  hit: [
    '......................',
    '...KKKK........KKKK...',
    '..KKKKKK......KKKKKK..',
    '..KKKKKK......KKKKKK..',
    '..KKKWKK......KKWKKK..',
    '..KKKKKK......KKKKKK..',
    '..KKKKKK......KKKKKK..',
    '...KKKK........KKKK...',
    '......................',
    '......................',
    '......................',
  ],
};

function getSansPalette(
  theme: VisualTheme,
  eyeColor: string,
): Record<string, string> {
  if (theme === 'classic-bw') {
    return {
      K: '#000000',
      W: '#ffffff',
      G: '#c8c8d4',
      g: '#767684',
      F: '#f2f2f8',
      f: '#a8a8b6',
      J: '#dcdce6',
      j: '#ffffff',
      d: '#666674',
      C: eyeColor,
    };
  }
  return {
    K: '#0b0a10',
    W: '#ffffff',
    G: '#cfd8eb',
    g: '#8b99b5',
    F: '#eef4ff',
    f: '#bfd0e8',
    J: '#2970d6',
    j: '#549dff',
    d: '#153f85',
    C: eyeColor,
  };
}

export interface SansPortraitDrawParams {
  x: number;
  y: number;
  theme: VisualTheme;
  expression: SansExpression;
  sweatLevel: number;
  slashScar: boolean;
  eyeFlameTimer: number;
  timeSec: number;
  scale?: number;
}

export function drawSansPortraitSprite(
  ctx: CanvasRenderingContext2D,
  params: SansPortraitDrawParams,
): void {
  const {
    x,
    y,
    theme,
    expression,
    sweatLevel,
    slashScar,
    eyeFlameTimer,
    timeSec,
    scale = 4,
  } = params;

  const spriteW = 36 * scale;
  const spriteH = 34 * scale;

  const override =
    assetPackRegistry.resolveSprite(`sans_portrait_${expression}`) ??
    assetPackRegistry.resolveSprite('sans_portrait');
  if (override) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      override,
      Math.round(x - spriteW / 2),
      Math.round(y - spriteH / 2),
      spriteW,
      spriteH,
    );
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Ritmo respiratorio de Sans (más rápido cuando exhausto o en Último Aliento)
  const breathRate =
    expression === 'exhausted' || expression === 'last_breath' ? 5.2 : 2.6;
  const breathY = Math.round(Math.sin(timeSec * breathRate) * 0.75) * scale;
  let jitterX = 0;
  let jitterY = 0;
  if (expression === 'hit') {
    jitterX = Math.round(Math.sin(timeSec * 85) * 4);
    jitterY = Math.round(Math.cos(timeSec * 70) * 2);
  } else if (expression === 'dunked') {
    jitterY = Math.round(Math.sin(timeSec * 8) * 2);
  }

  const baseX = Math.round(x - spriteW / 2 + jitterX);
  const baseY = Math.round(y - spriteH / 2 + breathY + jitterY);

  // Alternancia cian / amarillo del ojo mágico de Sans
  const altFlash = Math.floor(timeSec * 14) % 2 === 0;
  const eyeColor =
    expression === 'last_breath'
      ? altFlash
        ? '#ffffff'
        : '#28d8ff'
      : expression === 'blue_eye' || eyeFlameTimer > 0
        ? altFlash
          ? '#28d8ff'
          : '#ffdf35'
        : '#28d8ff';

  const eyeCacheTag =
    eyeColor === '#ffdf35' ? 'y' : eyeColor === '#ffffff' ? 'w' : 'c';
  const pal = getSansPalette(theme, eyeColor);

  // 1. Base de cráneo + capucha con pelaje + chaqueta azul
  blitCompiledMatrix(
    ctx,
    `sans_base_${theme}`,
    SANS_PORTRAIT_BASE,
    pal,
    baseX,
    baseY,
    scale,
  );

  // 2. Expresión facial (cuencas, pupilas, párpados, guiño, ojo llameante)
  blitCompiledMatrix(
    ctx,
    `sans_eyes_${theme}_${expression}_${eyeCacheTag}`,
    SANS_EYES_OVERLAY[expression],
    pal,
    baseX + 7 * scale,
    baseY + 7 * scale,
    scale,
  );

  // 3. Grieta en la frente + corte sangrante diagonal (slashScar / last_breath)
  if (slashScar || expression === 'last_breath') {
    // Grieta craneal desde la frente hacia la cuenca izquierda
    ctx.fillStyle = '#09070d';
    const crackPixels: readonly (readonly [number, number])[] = [
      [13, 3], [12, 4], [12, 5], [11, 6], [11, 7], [10, 8], [11, 9],
      [12, 6], [13, 7],
    ];
    for (const [cx, cy] of crackPixels) {
      ctx.fillRect(baseX + cx * scale, baseY + cy * scale, scale, scale);
    }

    // Corte diagonal rojo carmesí/ketchup cruzando la chaqueta y camiseta
    for (let i = 0; i < 12; i++) {
      const sx = 12 + i;
      const sy = 24 + Math.floor(i * 0.72);
      ctx.fillStyle = i % 3 === 0 ? '#ff4a5a' : '#d61426';
      ctx.fillRect(baseX + sx * scale, baseY + sy * scale, scale, scale);
      ctx.fillStyle = '#7a0a16';
      ctx.fillRect(baseX + sx * scale, baseY + (sy + 1) * scale, scale, scale);
    }

    // Goteo animado lento desde la cicatriz
    const dripOffset = Math.floor((timeSec * 4) % 5);
    ctx.fillStyle = '#e81c2c';
    ctx.fillRect(baseX + 18 * scale, baseY + (29 + dripOffset * 0.6) * scale, scale, scale);
  }

  // 4. Estela de llamas animadas del ojo izquierdo mágico (blue_eye / last_breath / dunked)
  if (
    expression === 'blue_eye' ||
    expression === 'last_breath' ||
    (eyeFlameTimer > 0 && expression !== 'hit')
  ) {
    const eyeCx = baseX + 23 * scale;
    const eyeCy = baseY + 11 * scale;

    // Resplandor radial suave detrás de la llama pixelada
    const glowR = 5.5 * scale;
    const grad = ctx.createRadialGradient(eyeCx, eyeCy, 2, eyeCx, eyeCy, glowR);
    grad.addColorStop(0, altFlash ? 'rgba(40, 216, 255, 0.72)' : 'rgba(255, 223, 53, 0.65)');
    grad.addColorStop(1, 'rgba(40, 216, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(eyeCx - glowR, eyeCy - glowR, glowR * 2, glowR * 2);

    // Píxeles de llama danzando hacia arriba y la derecha
    for (let i = 0; i < 7; i++) {
      const phase = (timeSec * 6.5 + i * 0.42) % 1;
      const fx = Math.round(eyeCx + phase * 6 * scale + Math.sin(timeSec * 12 + i * 2) * scale);
      const fy = Math.round(eyeCy - phase * 5.5 * scale);
      const sz = Math.max(2, Math.round((1 - phase * 0.65) * scale));
      ctx.fillStyle =
        i % 2 === 0
          ? altFlash
            ? '#28d8ff'
            : '#ffdf35'
          : '#ffffff';
      ctx.fillRect(fx, fy, sz, sz);
    }
  }

  // 5. Gotas de sudor animadas cayendo (sweat / exhausted / sweatLevel > 0)
  const drops =
    expression === 'sweat' || expression === 'exhausted'
      ? Math.max(2, sweatLevel)
      : sweatLevel;
  if (drops > 0) {
    const dropSpecs: readonly (readonly [number, number, number])[] = [
      [8, 6, 0.0],
      [27, 7, 0.45],
      [29, 10, 0.75],
    ];
    for (let i = 0; i < Math.min(3, drops); i++) {
      const [dx, dy, phaseOff] = dropSpecs[i];
      const slide = ((timeSec * 1.4 + phaseOff) % 1) * 3.5;
      const px = baseX + dx * scale;
      const py = Math.round(baseY + (dy + slide) * scale);
      ctx.fillStyle = theme === 'classic-bw' ? '#ffffff' : '#6ee8ff';
      ctx.fillRect(px, py, scale, scale * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px, py, Math.max(1, scale / 2), Math.max(1, scale / 2));
    }
  }

  // 6. Vapor de respiración cuando Sans está exhausto
  if (expression === 'exhausted') {
    const puff = (timeSec * 0.9) % 1;
    if (puff < 0.75) {
      const t = puff / 0.75;
      const alpha = (1 - t) * 0.55;
      ctx.fillStyle = `rgba(220, 238, 255, ${alpha.toFixed(3)})`;
      const px = Math.round(baseX + (21 + t * 8) * scale);
      const py = Math.round(baseY + (20 - t * 3) * scale);
      ctx.fillRect(px, py, scale * 2, scale);
      ctx.fillRect(px + scale, py - scale, scale * 2, scale);
    }
  }

  // 7. Flash de golpe diagonal al ser golpeado
  if (expression === 'hit') {
    ctx.strokeStyle = '#ff2838';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(baseX + 8 * scale, baseY + 6 * scale);
    ctx.lineTo(baseX + 28 * scale, baseY + 30 * scale);
    ctx.stroke();
  }

  // 8. Glitch sutil horizontal en fase Último Aliento
  if (expression === 'last_breath' && Math.sin(timeSec * 23) > 0.78) {
    const sliceY = baseY + Math.floor(((timeSec * 41) % 26)) * scale;
    ctx.fillStyle = 'rgba(40, 216, 255, 0.25)';
    ctx.fillRect(baseX - 4, sliceY, spriteW + 8, scale);
    ctx.fillStyle = 'rgba(255, 42, 68, 0.22)';
    ctx.fillRect(baseX + 4, sliceY + scale, spriteW, scale);
  }

  ctx.restore();
}

// ============================================================================
// 3. GASTER BLASTER ARTICULADO (Cráneo Superior 32x24 + Mandíbula 22x12)
// ============================================================================

const BLASTER_UPPER_SKULL: readonly string[] = [
  '...KK......................KK...',
  '..KWWK....................KWWK..',
  '..KWWWK..................KWWWK..',
  '.KWWGWWK....KKKKKKKK....KWWGWWK.',
  '.KWWGGWWKKKKWWWWWWWWKKKKWWGGWWK.',
  '..KWWGGWWWWWWWWWWWWWWWWWWGGWWK..',
  '..KWWWGGWWWWWWWWWWWWWWWWGGWWWK..',
  '...KWWWWWWWWWWWWWWWWWWWWWWWWK...',
  '...KWWWWWGGGGWWWWWWGGGGWWWWWK...',
  '..KWWWWWWKKKKWWWWWWKKKKWWWWWWK..',
  '..KWWWWWKKCCKKWWWWKKCCKKWWWWWK..',
  '.KWWWWWWKCCCCKWWWWKCCCCKWWWWWWK.',
  '.KWWWWWWKKCCKKWWWWKKCCKKWWWWWWK.',
  '.KWWGGWWWKKKKWWWWWWKKKKWWWGGWWK.',
  '..KWWGGWWWKKWWWWWWWWKKWWWGGWWK..',
  '..KWWWGGWWKWWWWWWWWWWKWWGGWWWK..',
  '...KWWWWWWKWWKKWWKKWWKWWWWWWK...',
  '...KWWWWWWWWKKKKKKKKWWWWWWWWK...',
  '....KWWWWWWWKKWWWWKKWWWWWWWK....',
  '....KWWKWWWWWWWWWWWWWWWWKWWK....',
  '.....KK.KWWKWWKWWKWWKWWK.KK.....',
  '........KWWKWWKWWKWWKWWK........',
  '.........KK.KK.KK.KK.KK.........',
  '................................',
];

const BLASTER_LOWER_JAW: readonly string[] = [
  '.....KK..........KK.....',
  '....KGGK........KGGK....',
  '...KGGGGK......KGGGGK...',
  '...KGGWGGKKKKKKGGWGGK...',
  '...KGGWWGGWWWWGGWWGGK...',
  '....KGGWWWWWWWWWWGGK....',
  '....KGGWKWWKWWKWWGGK....',
  '.....KGGWWWWWWWWGGK.....',
  '......KKGGGGGGGGKK......',
  '........KKKKKKKK........',
];

function getBlasterPalette(
  theme: VisualTheme,
  eyeGlowColor: string,
): Record<string, string> {
  return {
    K: theme === 'classic-bw' ? '#000000' : '#0c0b12',
    W: '#ffffff',
    G: theme === 'classic-bw' ? '#c2c2cc' : '#cbd4e6',
    C: eyeGlowColor,
  };
}

/**
 * Dibuja solo el rayo láser multicapa de un Gaster Blaster (para capas limpias bajo los cráneos).
 */
export function drawGasterBlasterBeam(
  ctx: CanvasRenderingContext2D,
  blaster: BlasterAttack,
  theme: VisualTheme,
  timeSec: number,
  isLastBreath = false,
): void {
  if (blaster.state !== 'firing' && blaster.state !== 'fading') {
    return;
  }

  const palette = getPalette(theme);
  let widthFactor = 1;
  let alpha = 1;

  if (blaster.state === 'firing') {
    const fireElapsed = Math.max(0, blaster.elapsed - blaster.chargeTime);
    const snapIn = Math.min(1, fireElapsed / 0.06);
    const pulse = 0.92 + 0.14 * Math.sin(timeSec * 52 + blaster.id);
    widthFactor = snapIn * pulse;
  } else {
    const fadeElapsed = Math.max(
      0,
      blaster.elapsed - blaster.chargeTime - blaster.fireDuration,
    );
    const t = Math.min(1, fadeElapsed / Math.max(0.05, blaster.fadeDuration));
    widthFactor = Math.max(0, 1 - t);
    alpha = Math.max(0, 1 - t * 0.95);
  }

  const effectiveWidth = blaster.beamWidth * widthFactor;
  if (effectiveWidth <= 1 || alpha <= 0.02) {
    return;
  }

  ctx.save();
  ctx.translate(blaster.x, blaster.y);
  ctx.rotate(blaster.angle - Math.PI / 2);
  ctx.translate(0, -blaster.recoilOffset);

  const startY = 14 * blaster.scale;
  const len = blaster.beamLength;
  const auraColor = isLastBreath ? '#ffcf48' : palette.blasterGlow;

  // Capa 1: Aura luminosa externa pulsante
  ctx.globalAlpha = alpha * 0.36;
  ctx.fillStyle = auraColor;
  const outerW = effectiveWidth * 1.48;
  ctx.fillRect(-outerW / 2, startY, outerW, len);

  // Capa 2: Envoltura energética con bordes temblorosos estilo pixel-ray
  ctx.globalAlpha = alpha * 0.85;
  ctx.fillStyle = auraColor;
  const segStep = 28;
  for (let sy = startY; sy < startY + len; sy += segStep) {
    const jitter = Math.sin(timeSec * 64 + sy * 0.12 + blaster.id) * 3.5;
    const segW = effectiveWidth * 1.08 + jitter;
    ctx.fillRect(-segW / 2, sy, segW, Math.min(segStep + 1, startY + len - sy));
  }

  // Capa 3: Núcleo blanco cegador pulsante
  ctx.globalAlpha = alpha;
  ctx.fillStyle = palette.blasterCore;
  const coreW = effectiveWidth * 0.7;
  ctx.fillRect(-coreW / 2, startY, coreW, len);

  // Boca de fuego (muzzle blast)
  ctx.beginPath();
  ctx.ellipse(0, startY + 6, effectiveWidth * 0.85, effectiveWidth * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Dibuja el cráneo articulado del Gaster Blaster (mandíbula móvil + energía oral + cráneo superior).
 */
export function drawGasterBlasterHead(
  ctx: CanvasRenderingContext2D,
  blaster: BlasterAttack,
  theme: VisualTheme,
  timeSec: number,
  isLastBreath = false,
): void {
  const palette = getPalette(theme);
  const pixelScale = Math.max(1.5, 2.15 * blaster.scale);

  let chargeRatio = 0;
  let jawOpen = 0;
  let alpha = 1;

  if (blaster.state === 'charging') {
    chargeRatio = Math.min(1, blaster.elapsed / Math.max(0.05, blaster.chargeTime));
    jawOpen = Math.pow(chargeRatio, 2.2) * 0.65;
    alpha = Math.min(1, 0.76 + (blaster.elapsed / 0.12) * 0.24);
  } else if (blaster.state === 'firing') {
    chargeRatio = 1;
    jawOpen = 1 + 0.08 * Math.sin(timeSec * 45);
  } else {
    const fadeElapsed = Math.max(
      0,
      blaster.elapsed - blaster.chargeTime - blaster.fireDuration,
    );
    const t = Math.min(1, fadeElapsed / Math.max(0.05, blaster.fadeDuration));
    chargeRatio = Math.max(0, 1 - t);
    jawOpen = Math.max(0, (1 - t) * 0.8);
    alpha = Math.max(0, 1 - t * 0.9);
  }

  if (alpha <= 0.02) {
    return;
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = false;
  ctx.translate(blaster.x, blaster.y);
  ctx.rotate(blaster.angle - Math.PI / 2);
  ctx.translate(0, -blaster.recoilOffset);

  const glowColor = isLastBreath
    ? Math.floor(timeSec * 16) % 2 === 0
      ? '#ffdf4d'
      : '#28d8ff'
    : palette.blasterGlow;

  // 1. Mandíbula articulada inferior (se desplaza hacia abajo al abrirse!)
  const jawW = 24 * pixelScale;
  const jawY = (4 + jawOpen * 9) * pixelScale;
  const palTag = chargeRatio > 0.4 ? (isLastBreath ? 'lb' : 'on') : 'off';
  const eyeColor =
    chargeRatio > 0.35
      ? blaster.state === 'firing'
        ? '#ffffff'
        : glowColor
      : '#09090f';
  const pal = getBlasterPalette(theme, eyeColor);

  blitCompiledMatrix(
    ctx,
    `blaster_jaw_${theme}`,
    BLASTER_LOWER_JAW,
    pal,
    -jawW / 2,
    jawY,
    pixelScale,
  );

  // 2. Brillo energético interno en la boca durante carga / disparo
  if (chargeRatio > 0.15) {
    const orbR = (3 + chargeRatio * 9) * blaster.scale;
    const mouthY = (11 + jawOpen * 4) * pixelScale;
    const grad = ctx.createRadialGradient(0, mouthY, 1, 0, mouthY, orbR * 2.2);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.45, glowColor);
    grad.addColorStop(1, 'rgba(40, 216, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, mouthY, orbR * 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Rayos de carga convergiendo hacia las fauces antes de disparar
    if (blaster.state === 'charging') {
      ctx.strokeStyle = glowColor;
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + timeSec * 5;
        const dist = (1 - chargeRatio) * 30 * blaster.scale + 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * dist, mouthY + Math.sin(a) * dist);
        ctx.lineTo(Math.cos(a) * (dist * 0.45), mouthY + Math.sin(a) * (dist * 0.45));
        ctx.stroke();
      }
    }
  }

  // 3. Cráneo superior con cuernos, cuencas y colmillos
  const skullW = 32 * pixelScale;
  const skullH = 24 * pixelScale;
  blitCompiledMatrix(
    ctx,
    `blaster_skull_${theme}_${palTag}_${blaster.state === 'firing' ? 'f' : 'c'}`,
    BLASTER_UPPER_SKULL,
    pal,
    -skullW / 2,
    -skullH * 0.56,
    pixelScale,
  );

  ctx.restore();
}

// ============================================================================
// 4. HUESOS PIXEL ART CON DOBLE NUDILLO AUTÉNTICO (VERTICAL / HORIZONTAL)
// ============================================================================

function getBoneShades(
  color: BoneColor,
  theme: VisualTheme,
): { main: string; hi: string; shade: string; outline: string } {
  const palette = getPalette(theme);
  if (color === 'blue') {
    return {
      main: palette.boneBlue,
      hi: '#b8f6ff',
      shade: '#0d7ba8',
      outline: '#041d2b',
    };
  }
  if (color === 'orange') {
    return {
      main: palette.boneOrange,
      hi: '#ffdc96',
      shade: '#b84b06',
      outline: '#2b0f03',
    };
  }
  return {
    main: palette.boneWhite,
    hi: '#ffffff',
    shade: theme === 'classic-bw' ? '#c8c8d2' : '#d2d8e6',
    outline: '#08080e',
  };
}

/**
 * Dibuja un hueso pixel art con doble nudillo en ambos extremos y sombreado sutil.
 */
export function drawPixelBone(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: BoneColor,
  theme: VisualTheme,
  alpha = 1,
): void {
  const rx = Math.round(x);
  const ry = Math.round(y);
  const rw = Math.max(4, Math.round(w));
  const rh = Math.max(4, Math.round(h));
  const shades = getBoneShades(color, theme);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = false;

  const isVertical = rh >= rw;

  if (isVertical) {
    const shaftW = Math.max(4, Math.round(rw * 0.62));
    const shaftX = rx + Math.floor((rw - shaftW) / 2);
    const knobH = Math.min(8, Math.max(4, Math.round(rw * 0.48)));
    const knobW = Math.max(shaftW + 4, rw);
    const knobX = rx + Math.floor((rw - knobW) / 2);
    const halfKnob = Math.max(3, Math.floor(knobW / 2) - 1);

    // Contorno sutil
    ctx.fillStyle = shades.outline;
    ctx.fillRect(shaftX - 1, ry + 1, shaftW + 2, rh - 2);

    // Tallo central
    ctx.fillStyle = shades.main;
    ctx.fillRect(shaftX, ry + knobH - 1, shaftW, Math.max(2, rh - knobH * 2 + 2));

    // Sombreado lateral del tallo
    if (shaftW >= 5) {
      ctx.fillStyle = shades.hi;
      ctx.fillRect(shaftX, ry + knobH, 1, Math.max(1, rh - knobH * 2));
      ctx.fillStyle = shades.shade;
      ctx.fillRect(shaftX + shaftW - 2, ry + knobH, 2, Math.max(1, rh - knobH * 2));
    }

    // Doble nudillo superior e inferior (dos lóbulos con muesca central)
    const drawEndKnobs = (topY: number, isTop: boolean) => {
      // Base de contorno oscuro
      ctx.fillStyle = shades.outline;
      ctx.fillRect(knobX - 1, topY, knobW + 2, knobH);

      // Lóbulo izquierdo y lóbulo derecho
      ctx.fillStyle = shades.main;
      ctx.fillRect(knobX, topY + 1, halfKnob, knobH - 2);
      ctx.fillRect(knobX + knobW - halfKnob, topY + 1, halfKnob, knobH - 2);
      // Puente interior del nudillo
      ctx.fillRect(
        knobX + 1,
        isTop ? topY + 2 : topY + 1,
        knobW - 2,
        Math.max(2, knobH - 3),
      );
      // Destello superior / sombra inferior
      ctx.fillStyle = shades.hi;
      ctx.fillRect(knobX + 1, topY + 1, Math.max(2, halfKnob - 2), 1);
      ctx.fillRect(knobX + knobW - halfKnob + 1, topY + 1, Math.max(2, halfKnob - 2), 1);
      ctx.fillStyle = shades.shade;
      ctx.fillRect(knobX + 1, topY + knobH - 2, knobW - 2, 1);
    };

    drawEndKnobs(ry, true);
    drawEndKnobs(ry + rh - knobH, false);
  } else {
    // Hueso horizontal
    const shaftH = Math.max(4, Math.round(rh * 0.62));
    const shaftY = ry + Math.floor((rh - shaftH) / 2);
    const knobW = Math.min(8, Math.max(4, Math.round(rh * 0.48)));
    const knobH = Math.max(shaftH + 4, rh);
    const knobY = ry + Math.floor((rh - knobH) / 2);
    const halfKnob = Math.max(3, Math.floor(knobH / 2) - 1);

    ctx.fillStyle = shades.outline;
    ctx.fillRect(rx + 1, shaftY - 1, rw - 2, shaftH + 2);

    ctx.fillStyle = shades.main;
    ctx.fillRect(rx + knobW - 1, shaftY, Math.max(2, rw - knobW * 2 + 2), shaftH);

    if (shaftH >= 5) {
      ctx.fillStyle = shades.hi;
      ctx.fillRect(rx + knobW, shaftY, Math.max(1, rw - knobW * 2), 1);
      ctx.fillStyle = shades.shade;
      ctx.fillRect(rx + knobW, shaftY + shaftH - 2, Math.max(1, rw - knobW * 2), 2);
    }

    const drawSideKnobs = (leftX: number, isLeft: boolean) => {
      ctx.fillStyle = shades.outline;
      ctx.fillRect(leftX, knobY - 1, knobW, knobH + 2);

      ctx.fillStyle = shades.main;
      ctx.fillRect(leftX + 1, knobY, knobW - 2, halfKnob);
      ctx.fillRect(leftX + 1, knobY + knobH - halfKnob, knobW - 2, halfKnob);
      ctx.fillRect(
        isLeft ? leftX + 2 : leftX + 1,
        knobY + 1,
        Math.max(2, knobW - 3),
        knobH - 2,
      );
      ctx.fillStyle = shades.hi;
      ctx.fillRect(leftX + 1, knobY + 1, 1, Math.max(2, halfKnob - 2));
      ctx.fillStyle = shades.shade;
      ctx.fillRect(leftX + knobW - 2, knobY + 1, 1, knobH - 2);
    };

    drawSideKnobs(rx, true);
    drawSideKnobs(rx + rw - knobW, false);
  }

  ctx.restore();
}

export function drawBoneAttackSprite(
  ctx: CanvasRenderingContext2D,
  bone: BoneAttack,
  theme: VisualTheme,
  timeSec: number,
): void {
  // Si el hueso aún está en aviso (risingDelay > 0), dibujar telégrafo parpadeante
  if (bone.risingDelay && bone.risingDelay > 0) {
    const blink = Math.floor(timeSec * 16) % 2 === 0;
    const shades = getBoneShades(bone.color, theme);
    ctx.save();
    ctx.strokeStyle = blink ? shades.main : '#ff3040';
    ctx.fillStyle = blink ? 'rgba(255, 48, 64, 0.16)' : 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.fillRect(bone.x, bone.y, bone.w, bone.h);
    ctx.strokeRect(bone.x + 1, bone.y + 1, Math.max(2, bone.w - 2), Math.max(2, bone.h - 2));
    ctx.restore();
    return;
  }

  drawPixelBone(ctx, bone.x, bone.y, bone.w, bone.h, bone.color, theme, 1);
}

// ============================================================================
// 5. ALMA (HEART 16x16 PIXEL ART) + CORAZÓN PARTIDO (20x16)
// ============================================================================

const SOUL_HEART_16: readonly string[] = [
  '................',
  '..KKKK....KKKK..',
  '.KMMMMK..KMMMMK.',
  'KMHHMMMK.KMMMMMK',
  'KMHMMMMKKMMMMMMK',
  'KMMMMMMMMMMMMMMK',
  'KMMMMMMMMMMMMMMK',
  'KMMMMMMMMMMMMSSK',
  '.KMMMMMMMMMMSSK.',
  '..KMMMMMMMMSSK..',
  '...KMMMMMMSSK...',
  '....KMMMMSSK....',
  '.....KMMSSK.....',
  '......KSSK......',
  '.......KK.......',
  '................',
];

const SOUL_BROKEN_20: readonly string[] = [
  '....................',
  '..KKKK........KKKK..',
  '.KMMMMK......KMMMMK.',
  'KMHHMMMK....KMMMMMMK',
  'KMHMMMMK.....KMMMMMK',
  'KMMMMMMK....KMMMMMMK',
  'KMMMMMK......KMMMMMK',
  'KMMMMMMK....KMMMMSSK',
  '.KMMMMK......KMMSSK.',
  '..KMMMMK....KMMSSK..',
  '...KMMK......KSSK...',
  '....KMMK....KSSK....',
  '.....KK......KK.....',
  '......K......K......',
  '....................',
  '....................',
];

export function drawSoulHeartSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  mode: SoulMode,
  theme: VisualTheme,
  options?: {
    scale?: number;
    hurtFlash?: number;
    broken?: boolean;
    splitOffset?: number;
    timeSec?: number;
  },
): void {
  const palette = getPalette(theme);
  const scale = options?.scale ?? 1.25;
  const hurt = (options?.hurtFlash ?? 0) > 0 && Math.floor((options?.timeSec ?? 0) * 32) % 2 === 0;
  const isBlue = mode === 'blue';

  const colorMap: Record<string, string> = hurt
    ? {
        K: '#ffffff',
        M: '#ffffff',
        H: '#ffffff',
        S: '#ffd2d2',
      }
    : isBlue
      ? {
          K: '#040c24',
          M: palette.soulBlue,
          H: '#80bfff',
          S: '#0c2c8c',
        }
      : {
          K: '#240206',
          M: palette.soulRed,
          H: '#ff9696',
          S: '#9c0814',
        };

  const tag = `${theme}_${mode}_${hurt ? 'h' : 'n'}`;

  if (options?.broken) {
    const split = Math.round(options.splitOffset ?? 2);
    const w = 20 * scale;
    const h = 16 * scale;
    blitCompiledMatrix(
      ctx,
      `soul_broken_${tag}`,
      SOUL_BROKEN_20,
      colorMap,
      x - w / 2,
      y - h / 2 + split * 0.25,
      scale,
    );
    return;
  }

  const w = 16 * scale;
  const h = 16 * scale;
  blitCompiledMatrix(
    ctx,
    `soul_heart_${tag}`,
    SOUL_HEART_16,
    colorMap,
    x - w / 2,
    y - h / 2,
    scale,
  );
}

// ============================================================================
// 6. ICONOS PIXEL ART DE LOS 4 BOTONES DE FRISK (LUCHAR, ACTUAR, OBJETO, PIEDAD)
// ============================================================================

export type FriskMenuIconId = 'fight' | 'act' | 'item' | 'mercy';

const MENU_ICONS: Record<FriskMenuIconId, readonly string[]> = {
  // Espada / Cuchillo diagonal pixel art (16x14)
  fight: [
    '...........XXXXX',
    '..........XXXXXX',
    '.........XXXXX..',
    '........XXXXX...',
    '.......XXXXX....',
    '......XXXXX.....',
    '..XX.XXXXX......',
    '...XXXXXX.......',
    '....XXXX........',
    '...XXXXXX.......',
    '..XXX..XXX......',
    '.XXX............',
    'XXX.............',
    'XX..............',
  ],
  // Ondas sonoras / eco clásico de ACT (16x14)
  act: [
    '....XX....XX....',
    '..XX........XX..',
    '.XX..XX..XX..XX.',
    'XX..XX....XX..XX',
    'XX.XX..XX..XX.XX',
    'XX.XX.XXXX.XX.XX',
    'XX.XX.XXXX.XX.XX',
    'XX.XX..XX..XX.XX',
    'XX..XX....XX..XX',
    '.XX..XX..XX..XX.',
    '..XX........XX..',
    '....XX....XX....',
    '................',
    '................',
  ],
  // Bolsa / Mochila clásica de OBJETO (16x14)
  item: [
    '.....XXXXXX.....',
    '....XX....XX....',
    '....XX....XX....',
    '..XXXXXXXXXXXX..',
    '.XXXXXXXXXXXXXX.',
    '.XX..XXXXXX..XX.',
    '.XXXXXXXXXXXXXX.',
    '.XXXXXXXXXXXXXX.',
    '.XXXX..XX..XXXX.',
    '.XXXX..XX..XXXX.',
    '.XXXXXXXXXXXXXX.',
    '.XXXXXXXXXXXXXX.',
    '..XXXXXXXXXXXX..',
    '................',
  ],
  // Cruz / Estrella icónica de PIEDAD (16x14)
  mercy: [
    '..XX........XX..',
    '.XXXX......XXXX.',
    '.XXXXX....XXXXX.',
    '..XXXXX..XXXXX..',
    '...XXXXXXXXXX...',
    '....XXXXXXXX....',
    '.....XXXXXX.....',
    '....XXXXXXXX....',
    '...XXXXXXXXXX...',
    '..XXXXX..XXXXX..',
    '.XXXXX....XXXXX.',
    '.XXXX......XXXX.',
    '..XX........XX..',
    '................',
  ],
};

export function drawMenuButtonIcon(
  ctx: CanvasRenderingContext2D,
  icon: FriskMenuIconId,
  x: number,
  y: number,
  color: string,
  scale = 1.5,
): void {
  blitCompiledMatrix(
    ctx,
    `menu_icon_${icon}_${color}`,
    MENU_ICONS[icon],
    { X: color },
    x,
    y,
    scale,
  );
}
