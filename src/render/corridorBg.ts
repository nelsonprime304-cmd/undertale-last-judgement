import type { VisualTheme } from '../core/types';
import type { BattleState } from '../battle/types';
import { FRISK_STAGE_CENTER_X, FRISK_STAGE_CENTER_Y, LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../battle/constants';
import { getExtendedColors, getPalette } from './palette';

type BgSurface = OffscreenCanvas | HTMLCanvasElement;

const BASE_W = 480;
const BASE_H = 320;
const bgCache = new Map<VisualTheme, BgSurface | null>();

function createBgSurface(w: number, h: number): BgSurface | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const oc = new OffscreenCanvas(w, h);
      if (oc.getContext('2d')) return oc;
    } catch {
      // Fallback
    }
  }
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    if (c.getContext('2d')) return c;
  }
  return null;
}

function drawCorridorLitStatic(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D): void {
  const pal = getPalette('corridor-lit');
  ctx.imageSmoothingEnabled = false;

  // 1. Fondo superior con bandas escalonadas cálidas estilo pixel-art (cielo / muro profundo)
  const wallHorizonY = 128;
  const bandColors = [
    '#1b0e06',
    '#241308',
    '#2f190a',
    '#3c200d',
    '#4b2910',
    '#5c3413',
    '#6d3f17',
  ];
  const bandH = Math.ceil(wallHorizonY / bandColors.length);
  for (let i = 0; i < bandColors.length; i++) {
    ctx.fillStyle = bandColors[i];
    ctx.fillRect(0, i * bandH, BASE_W, bandH);
    // Dithering pixelado en la transición entre bandas
    if (i > 0) {
      ctx.fillStyle = bandColors[i - 1];
      const yEdge = i * bandH;
      for (let x = (i % 2) * 2; x < BASE_W; x += 4) {
        ctx.fillRect(x, yEdge, 2, 1);
      }
    }
  }

  // Moldura superior y zócalo del muro
  ctx.fillStyle = '#331a09';
  ctx.fillRect(0, 0, BASE_W, 12);
  ctx.fillStyle = '#8d5622';
  ctx.fillRect(0, 12, BASE_W, 3);
  ctx.fillStyle = '#d49a42';
  ctx.fillRect(0, 15, BASE_W, 1);

  ctx.fillStyle = '#2d1708';
  ctx.fillRect(0, wallHorizonY - 9, BASE_W, 9);
  ctx.fillStyle = '#996027';
  ctx.fillRect(0, wallHorizonY - 10, BASE_W, 2);

  // Textura sutil de sillares de piedra en el muro trasero
  ctx.fillStyle = 'rgba(20, 9, 3, 0.22)';
  for (let row = 20; row < wallHorizonY - 12; row += 12) {
    ctx.fillRect(0, row, BASE_W, 1);
    const offset = ((row / 12) % 2) * 16;
    for (let col = offset; col < BASE_W; col += 32) {
      ctx.fillRect(col, row, 1, 12);
    }
  }

  // 2. Cuatro grandes ventanales góticos arqueados con vitral dorado
  const windowCenters = [64, 174, 306, 416];
  const winW = 54;
  const winTopY = 22;
  const winBotY = 114;

  for (const cx of windowCenters) {
    const left = cx - Math.floor(winW / 2);

    // Marco biselado de piedra oscuro
    drawGothicArchMask(ctx, cx, winTopY - 3, winW + 8, winBotY - winTopY + 5, '#2b1508');
    drawGothicArchMask(ctx, cx, winTopY - 1, winW + 4, winBotY - winTopY + 2, '#9e6329');

    // Interior luminoso dorado escalonado
    drawGothicArchMask(ctx, cx, winTopY, winW, winBotY - winTopY, '#ffcf5c');
    drawGothicArchMask(ctx, cx, winTopY + 8, winW - 4, winBotY - winTopY - 10, '#ffe484');
    drawGothicArchMask(ctx, cx, winTopY + 22, winW - 8, winBotY - winTopY - 26, '#fff3b8');

    // Parteluces y tracería geométrica del vitral
    ctx.fillStyle = '#734218';
    // Verticales
    ctx.fillRect(cx - 1, winTopY + 2, 2, winBotY - winTopY - 2);
    ctx.fillRect(left + 12, winTopY + 14, 1, winBotY - winTopY - 14);
    ctx.fillRect(left + winW - 13, winTopY + 14, 1, winBotY - winTopY - 14);
    // Horizontales
    ctx.fillRect(left + 2, winTopY + 34, winW - 4, 2);
    ctx.fillRect(left + 2, winTopY + 64, winW - 4, 2);

    // Emblema geométrico sutil estilo Delta Rune en la cúspide del arco
    ctx.fillStyle = '#c47b27';
    ctx.fillRect(cx - 4, winTopY + 14, 8, 2);
    ctx.fillRect(cx - 2, winTopY + 12, 4, 6);
    ctx.fillStyle = '#fff9d6';
    ctx.fillRect(cx - 1, winTopY + 14, 2, 2);

    // Rombos de vitral
    ctx.fillStyle = 'rgba(218, 146, 48, 0.35)';
    for (let vy = winTopY + 40; vy < winBotY - 12; vy += 14) {
      for (let vx = left + 8; vx < left + winW - 10; vx += 14) {
        ctx.fillRect(vx + 3, vy, 2, 2);
        ctx.fillRect(vx + 1, vy + 2, 6, 2);
        ctx.fillRect(vx + 3, vy + 4, 2, 2);
      }
    }

    // Repisa luminosa inferior del ventanal
    ctx.fillStyle = '#f7c966';
    ctx.fillRect(left - 4, winBotY, winW + 8, 3);
    ctx.fillStyle = '#4c280d';
    ctx.fillRect(left - 5, winBotY + 3, winW + 10, 3);
  }

  // 3. Suelo ajedrezado de mármol en perspectiva 1 punto
  const floorH = BASE_H - wallHorizonY;
  const rows = 14;
  const vanishX = BASE_W / 2;

  for (let r = 0; r < rows; r++) {
    const t0 = Math.pow(r / rows, 1.55);
    const t1 = Math.pow((r + 1) / rows, 1.55);
    const y0 = Math.floor(wallHorizonY + t0 * floorH);
    const y1 = Math.ceil(wallHorizonY + t1 * floorH);
    const rowH = Math.max(1, y1 - y0);

    // Proyección horizontal de columnas en perspectiva
    const cols = 12;
    const spread0 = 0.44 + t0 * 1.15;
    const spread1 = 0.44 + t1 * 1.15;

    for (let c = -cols; c < cols; c++) {
      const x0a = vanishX + (c / 6) * (BASE_W * 0.5) * spread0;
      const x0b = vanishX + ((c + 1) / 6) * (BASE_W * 0.5) * spread0;
      const x1a = vanishX + (c / 6) * (BASE_W * 0.5) * spread1;
      const x1b = vanishX + ((c + 1) / 6) * (BASE_W * 0.5) * spread1;

      const isLightTile = (r + c + 100) % 2 === 0;
      const depthDarken = r < 3;
      ctx.fillStyle = isLightTile
        ? depthDarken
          ? '#4e2c11'
          : pal.floorMain
        : depthDarken
          ? '#301908'
          : pal.floorTileAlt;

      ctx.beginPath();
      ctx.moveTo(x0a, y0);
      ctx.lineTo(x0b, y0);
      ctx.lineTo(x1b, y1);
      ctx.lineTo(x1a, y1);
      ctx.closePath();
      ctx.fill();
    }

    // Línea de junta sutil entre hileras
    ctx.fillStyle = 'rgba(20, 10, 4, 0.35)';
    ctx.fillRect(0, y0, BASE_W, 1);
    if (rowH > 6) {
      ctx.fillStyle = 'rgba(255, 206, 114, 0.06)';
      ctx.fillRect(0, y0 + 1, BASE_W, 1);
    }
  }

  // 4. Charcos de luz solar dorada proyectados en el suelo bajo cada ventanal
  for (const cx of windowCenters) {
    const grad = ctx.createLinearGradient(cx, wallHorizonY, cx + 26, wallHorizonY + 115);
    grad.addColorStop(0, 'rgba(255, 234, 146, 0.34)');
    grad.addColorStop(0.55, 'rgba(255, 210, 104, 0.14)');
    grad.addColorStop(1, 'rgba(255, 196, 80, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx - 24, wallHorizonY);
    ctx.lineTo(cx + 24, wallHorizonY);
    ctx.lineTo(cx + 68, wallHorizonY + 124);
    ctx.lineTo(cx - 10, wallHorizonY + 124);
    ctx.closePath();
    ctx.fill();
  }

  // 5. Pilares arquitectónicos estriados (2 traseros enmarcando a Frisk + 2 grandes en primer plano)
  const pillars: readonly { x: number; w: number; topY: number; botY: number; fg: boolean }[] = [
    { x: 112, w: 20, topY: 12, botY: 138, fg: false },
    { x: 348, w: 20, topY: 12, botY: 138, fg: false },
    { x: 0, w: 24, topY: 0, botY: 235, fg: true },
    { x: 456, w: 24, topY: 0, botY: 235, fg: true },
  ];

  for (const p of pillars) {
    // Sombra proyectada en el suelo
    ctx.fillStyle = 'rgba(20, 8, 3, 0.42)';
    ctx.beginPath();
    ctx.moveTo(p.x, p.botY);
    ctx.lineTo(p.x + p.w, p.botY);
    ctx.lineTo(p.x + p.w + 22, p.botY + 18);
    ctx.lineTo(p.x + 8, p.botY + 18);
    ctx.closePath();
    ctx.fill();

    // Cuerpo del pilar con luz lateral cálida y sombra profunda
    const h = p.botY - p.topY;
    ctx.fillStyle = pal.pillarShade;
    ctx.fillRect(p.x, p.topY, p.w, h);
    ctx.fillStyle = pal.pillarMain;
    ctx.fillRect(p.x + 2, p.topY, Math.floor(p.w * 0.68), h);

    // Estrías verticales pixel art
    ctx.fillStyle = '#532d11';
    for (let sx = p.x + 5; sx < p.x + p.w - 4; sx += 4) {
      ctx.fillRect(sx, p.topY + 10, 1, h - 22);
    }

    // Borde iluminado dorado por el ventanal
    const litEdgeX = p.x < BASE_W / 2 ? p.x + p.w - 3 : p.x + 1;
    ctx.fillStyle = pal.pillarHighlight;
    ctx.fillRect(litEdgeX, p.topY + 4, 2, h - 10);
    ctx.fillStyle = '#fff0b0';
    ctx.fillRect(litEdgeX, p.topY + 18, 1, h - 42);

    // Capitel superior y basa escalonada
    ctx.fillStyle = '#9e6228';
    ctx.fillRect(p.x - 3, p.topY, p.w + 6, 7);
    ctx.fillStyle = pal.pillarHighlight;
    ctx.fillRect(p.x - 3, p.topY + 7, p.w + 6, 2);

    ctx.fillStyle = '#47250c';
    ctx.fillRect(p.x - 3, p.botY - 8, p.w + 6, 8);
    ctx.fillStyle = '#9e6228';
    ctx.fillRect(p.x - 2, p.botY - 10, p.w + 4, 2);
  }

  // 6. Viñeta cálida sutil en bordes para contraste máximo del combate
  const vig = ctx.createRadialGradient(
    BASE_W / 2,
    BASE_H * 0.48,
    BASE_W * 0.22,
    BASE_W / 2,
    BASE_H * 0.5,
    BASE_W * 0.65,
  );
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(10, 5, 4, 0.56)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, BASE_W, BASE_H);
}

function drawCorridorClassicStatic(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D): void {
  ctx.imageSmoothingEnabled = false;
  // Negro puro icónico de Undertale
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, BASE_W, BASE_H);

  // Siluetas arquitectónicas muy tenues y sobrias (mantiene 100% feeling clásico B/N)
  const wallHorizonY = 128;
  ctx.fillStyle = '#09090d';
  ctx.fillRect(0, 0, BASE_W, wallHorizonY);

  // Contornos muy sutiles de los 4 ventanales góticos
  const windowCenters = [64, 174, 306, 416];
  for (const cx of windowCenters) {
    drawGothicArchMask(ctx, cx, 22, 52, 92, '#101016');
    drawGothicArchMask(ctx, cx, 24, 48, 88, '#060609');
    ctx.fillStyle = '#15151d';
    ctx.fillRect(cx - 1, 26, 2, 84);
    ctx.fillRect(cx - 22, 56, 44, 1);
    ctx.fillRect(cx - 22, 84, 44, 1);
  }

  // Línea sutil de horizonte y marcas de perspectiva muy tenues
  ctx.fillStyle = '#181822';
  ctx.fillRect(0, wallHorizonY, BASE_W, 1);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 1;
  for (let i = -4; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(BASE_W / 2 + i * 38, wallHorizonY);
    ctx.lineTo(BASE_W / 2 + i * 110, BASE_H);
    ctx.stroke();
  }

  // Silueta sutil de pilares laterales
  ctx.fillStyle = '#0e0e14';
  ctx.fillRect(112, 12, 20, 126);
  ctx.fillRect(348, 12, 20, 126);
  ctx.fillStyle = '#191922';
  ctx.fillRect(131, 14, 1, 122);
  ctx.fillRect(348, 14, 1, 122);
}

function drawGothicArchMask(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  cx: number,
  topY: number,
  w: number,
  h: number,
  color: string,
): void {
  const half = Math.floor(w / 2);
  const archH = Math.floor(w * 0.45);
  ctx.fillStyle = color;

  // Parte rectangular inferior
  ctx.fillRect(cx - half, topY + archH, w, Math.max(1, h - archH));

  // Arco apuntado gótico en pasos enteros de píxel
  for (let row = 0; row < archH; row++) {
    const t = row / archH;
    const span = Math.max(2, Math.round(half * Math.pow(t, 0.58)));
    ctx.fillRect(cx - span, topY + row, span * 2, 1);
  }
}

function getStaticCorridorSurface(theme: VisualTheme): BgSurface | null {
  if (bgCache.has(theme)) {
    return bgCache.get(theme) ?? null;
  }
  const surface = createBgSurface(BASE_W, BASE_H);
  if (!surface) {
    bgCache.set(theme, null);
    return null;
  }
  const sctx = surface.getContext('2d') as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!sctx) {
    bgCache.set(theme, null);
    return null;
  }

  if (theme === 'classic-bw') {
    drawCorridorClassicStatic(sctx);
  } else {
    drawCorridorLitStatic(sctx);
  }

  bgCache.set(theme, surface);
  return surface;
}

/**
 * Renderiza el Último Corredor completo (960x640):
 * arquitectura cacheada + haces de luz + motas doradas + anomalías FUN + fractura de Último Aliento.
 */
export function renderCorridorBackground(
  ctx: CanvasRenderingContext2D,
  state: BattleState,
  theme: VisualTheme,
  timeSec: number,
): void {
  const ext = getExtendedColors(theme);
  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // 1. Capa arquitectónica base escalada exactamente 2x (480x320 -> 960x640)
  const surface = getStaticCorridorSurface(theme);
  if (surface) {
    ctx.drawImage(surface, 0, 0, BASE_W, BASE_H, 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  } else {
    ctx.fillStyle = theme === 'classic-bw' ? '#000000' : '#261409';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }

  // 2. Haces diagonales de luz dorada y motas de polvo flotantes
  if (theme === 'corridor-lit') {
    const windowXs = [128, 348, 612, 832];
    const pulse = 0.88 + 0.12 * Math.sin(timeSec * 0.9);
    for (let i = 0; i < windowXs.length; i++) {
      const wx = windowXs[i];
      const sway = Math.sin(timeSec * 0.55 + i * 1.4) * 8;
      const grad = ctx.createLinearGradient(wx, 44, wx + 130, 520);
      grad.addColorStop(0, `rgba(255, 232, 150, ${(0.18 * pulse).toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(255, 206, 102, ${(0.08 * pulse).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255, 190, 72, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(wx - 44, 52);
      ctx.lineTo(wx + 44, 52);
      ctx.lineTo(wx + 195 + sway, 535);
      ctx.lineTo(wx + 35 + sway, 535);
      ctx.closePath();
      ctx.fill();
    }

    // Motas doradas flotando lentamente
    for (let i = 0; i < 34; i++) {
      const seed = i * 137.5;
      const mx = ((seed * 3.1 + timeSec * (7 + (i % 5) * 2.5)) % (LOGICAL_WIDTH + 40)) - 20;
      const my =
        LOGICAL_HEIGHT -
        ((seed * 2.3 + timeSec * (9 + (i % 4) * 3.2)) % (LOGICAL_HEIGHT - 80)) -
        40;
      const sparkle = 0.3 + 0.55 * (0.5 + 0.5 * Math.sin(timeSec * 2.4 + i * 1.9));
      const sz = i % 5 === 0 ? 4 : 2;
      ctx.globalAlpha = sparkle;
      ctx.fillStyle = ext.dustMoteColor;
      ctx.fillRect(Math.round(mx), Math.round(my), sz, sz);
    }
    ctx.globalAlpha = 1;
  }

  // 3. Anomalías FUN / Multiverso (ecos sutiles de otros AUs)
  if (state.funAnomalyTimer > 0 && state.funAnomalyType !== 'none') {
    renderFunAnomaly(ctx, state.funAnomalyType, state.funAnomalyTimer, timeSec);
  }

  // 4. Pulso sutil de Tensión Temporal alta (cuando se acumulan muchos Resets)
  if (state.temporalTension >= 45) {
    const intensity = Math.min(1, (state.temporalTension - 45) / 55);
    const wave = 0.5 + 0.5 * Math.sin(timeSec * 3.4);
    ctx.fillStyle = `rgba(180, 60, 255, ${(0.03 + intensity * 0.05 * wave).toFixed(3)})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }

  // 5. Fractura de Último Aliento (grietas cristalinas + pulso de vacío detrás de Frisk)
  if (state.lastBreath.crackIntensity > 0.01) {
    renderLastBreathFracture(
      ctx,
      state.lastBreath.crackIntensity,
      theme,
      timeSec,
    );
  }

  ctx.restore();
}

function renderFunAnomaly(
  ctx: CanvasRenderingContext2D,
  anomaly: BattleState['funAnomalyType'],
  timer: number,
  timeSec: number,
): void {
  const fade = Math.min(1, timer * 0.8);

  if (anomaly === 'underfell_pillar') {
    // Interferencia carmesí en pilares y bordes (eco de Underfell)
    const flicker = 0.65 + 0.35 * Math.sin(timeSec * 28);
    ctx.save();
    ctx.fillStyle = `rgba(195, 18, 32, ${(0.22 * fade * flicker).toFixed(3)})`;
    ctx.fillRect(0, 0, 268, 480);
    ctx.fillRect(692, 0, 268, 480);

    // Rayas de luz roja oblicuas en los pilares
    ctx.fillStyle = `rgba(255, 48, 60, ${(0.35 * fade * flicker).toFixed(3)})`;
    ctx.fillRect(224, 24, 4, 250);
    ctx.fillRect(696, 24, 4, 250);
    ctx.restore();
  } else if (anomaly === 'dust_snow') {
    // Nieve cenicienta flotando por el corredor (eco de Dusttale)
    ctx.save();
    ctx.fillStyle = `rgba(175, 188, 210, ${(0.07 * fade).toFixed(3)})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    for (let i = 0; i < 42; i++) {
      const x = ((i * 71 + timeSec * (36 + (i % 5) * 9)) % (LOGICAL_WIDTH + 20)) - 10;
      const y = ((i * 53 + timeSec * (54 + (i % 4) * 14)) % LOGICAL_HEIGHT);
      const sz = i % 3 === 0 ? 4 : 2;
      ctx.fillStyle = `rgba(226, 232, 244, ${(0.58 * fade).toFixed(3)})`;
      ctx.fillRect(Math.round(x), Math.round(y), sz, sz);
    }
    ctx.restore();
  } else if (anomaly === 'gaster_flicker') {
    // Estática monocroma, silueta fantasma y símbolos crípticos fugaces
    ctx.save();
    const strobe = Math.sin(timeSec * 42) > -0.25 ? 1 : 0.3;
    ctx.fillStyle = `rgba(255, 255, 255, ${(0.06 * fade * strobe).toFixed(3)})`;
    for (let i = 0; i < 8; i++) {
      const sy = Math.floor(((timeSec * 180 + i * 79) % LOGICAL_HEIGHT));
      ctx.fillRect(0, sy, LOGICAL_WIDTH, 2);
    }

    // Silueta espectral tras el ventanal izquierdo interior
    const gx = 348;
    const gy = 148;
    ctx.globalAlpha = 0.24 * fade * strobe;
    ctx.fillStyle = '#050508';
    ctx.fillRect(gx - 14, gy - 44, 28, 72);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(gx - 9, gy - 34, 18, 20);
    ctx.fillStyle = '#050508';
    ctx.fillRect(gx - 6, gy - 28, 4, 5);
    ctx.fillRect(gx + 2, gy - 28, 4, 5);
    ctx.fillRect(gx - 5, gy - 20, 10, 2);

    // Glifos geométricos flotantes estilo Entrada 17
    ctx.fillStyle = `rgba(210, 245, 255, ${(0.35 * fade * strobe).toFixed(3)})`;
    const glyphCoords = [
      [295, 76],
      [640, 82],
      [460, 44],
    ];
    for (const [rx, ry] of glyphCoords) {
      ctx.fillRect(rx, ry, 8, 2);
      ctx.fillRect(rx + 2, ry + 4, 4, 6);
      ctx.fillRect(rx - 2, ry + 6, 12, 2);
    }
    ctx.restore();
  }
}

interface CrackBranch {
  readonly points: readonly (readonly [number, number])[];
  readonly threshold: number;
  readonly width: number;
}

const CRACK_BRANCHES: readonly CrackBranch[] = [
  // Rama principal izquierda superior
  {
    threshold: 0.05,
    width: 4,
    points: [
      [480, 168],
      [430, 140],
      [382, 152],
      [320, 110],
      [252, 122],
      [180, 74],
      [96, 86],
      [18, 42],
    ],
  },
  // Rama principal derecha superior
  {
    threshold: 0.05,
    width: 4,
    points: [
      [480, 168],
      [538, 134],
      [592, 146],
      [656, 98],
      [730, 112],
      [818, 66],
      [942, 34],
    ],
  },
  // Rama vertical ascendente al techo
  {
    threshold: 0.18,
    width: 3,
    points: [
      [480, 168],
      [468, 118],
      [492, 74],
      [476, 30],
      [490, 0],
    ],
  },
  // Sub-rama inferior izquierda hacia la caja
  {
    threshold: 0.3,
    width: 3,
    points: [
      [430, 140],
      [392, 204],
      [328, 232],
      [266, 286],
      [212, 314],
    ],
  },
  // Sub-rama inferior derecha
  {
    threshold: 0.3,
    width: 3,
    points: [
      [538, 134],
      [584, 198],
      [648, 228],
      [712, 276],
      [764, 302],
    ],
  },
  // Ramificación secundaria izquierda alta
  {
    threshold: 0.5,
    width: 2,
    points: [
      [320, 110],
      [294, 52],
      [244, 18],
    ],
  },
  // Ramificación secundaria derecha alta
  {
    threshold: 0.5,
    width: 2,
    points: [
      [656, 98],
      [690, 44],
      [742, 12],
    ],
  },
  // Quiebre diagonal bajo los pies de Frisk
  {
    threshold: 0.65,
    width: 2.5,
    points: [
      [480, 168],
      [452, 224],
      [496, 272],
      [468, 326],
    ],
  },
];

function renderLastBreathFracture(
  ctx: CanvasRenderingContext2D,
  intensity: number,
  theme: VisualTheme,
  timeSec: number,
): void {
  const ext = getExtendedColors(theme);
  const clamped = Math.min(1, Math.max(0, intensity));
  const pulse = 0.78 + 0.22 * Math.sin(timeSec * 6.5);

  ctx.save();

  // Pulso de vacío detrás de Frisk (foco de la brecha multiversal)
  const voidR = 62 + clamped * 68 + Math.sin(timeSec * 4.2) * 6;
  const voidGrad = ctx.createRadialGradient(
    FRISK_STAGE_CENTER_X,
    FRISK_STAGE_CENTER_Y - 8,
    8,
    FRISK_STAGE_CENTER_X,
    FRISK_STAGE_CENTER_Y - 8,
    voidR,
  );
  voidGrad.addColorStop(0, `rgba(6, 2, 12, ${(0.82 * clamped).toFixed(3)})`);
  voidGrad.addColorStop(0.58, `rgba(24, 12, 34, ${(0.45 * clamped).toFixed(3)})`);
  voidGrad.addColorStop(0.84, `rgba(255, 214, 96, ${(0.22 * clamped * pulse).toFixed(3)})`);
  voidGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = voidGrad;
  ctx.beginPath();
  ctx.arc(FRISK_STAGE_CENTER_X, FRISK_STAGE_CENTER_Y - 8, voidR, 0, Math.PI * 2);
  ctx.fill();

  // Grietas cristalinas ramificadas en 3 pasadas (resplandor + núcleo oscuro + filo brillante)
  for (const branch of CRACK_BRANCHES) {
    if (clamped < branch.threshold) continue;
    const branchAlpha = Math.min(1, (clamped - branch.threshold) / 0.25);
    const maxSegs = Math.max(
      1,
      Math.ceil((branch.points.length - 1) * Math.min(1, clamped * 1.18)),
    );

    const tracePath = (jitterAmp: number) => {
      ctx.beginPath();
      for (let i = 0; i <= maxSegs && i < branch.points.length; i++) {
        const [px, py] = branch.points[i];
        const jx =
          i === 0 ? 0 : Math.sin(timeSec * 18 + i * 3.1) * jitterAmp;
        const jy =
          i === 0 ? 0 : Math.cos(timeSec * 15 + i * 2.7) * jitterAmp;
        if (i === 0) ctx.moveTo(px + jx, py + jy);
        else ctx.lineTo(px + jx, py + jy);
      }
    };

    // Pasada 1: Resplandor dorado / cian exterior
    ctx.globalAlpha = branchAlpha * 0.42 * pulse;
    ctx.strokeStyle = ext.crackGlow;
    ctx.lineWidth = branch.width * 3.2;
    ctx.lineCap = 'square';
    ctx.lineJoin = 'miter';
    tracePath(0.6);
    ctx.stroke();

    // Pasada 2: Fisura oscura de vacío
    ctx.globalAlpha = branchAlpha * 0.92;
    ctx.strokeStyle = ext.crackVoid;
    ctx.lineWidth = branch.width * 1.5;
    tracePath(0.2);
    ctx.stroke();

    // Pasada 3: Filo blanco cristalino eléctrico
    ctx.globalAlpha = branchAlpha * 0.95;
    ctx.strokeStyle = ext.crackCore;
    ctx.lineWidth = Math.max(1, branch.width * 0.55);
    tracePath(0.4);
    ctx.stroke();
  }

  // Esquirlas y estática flotando cerca de la fractura
  const shardCount = Math.floor(clamped * 18);
  for (let i = 0; i < shardCount; i++) {
    const angle = i * 1.618 * Math.PI + timeSec * 0.45;
    const dist = 48 + ((i * 29) % 130) + Math.sin(timeSec * 3 + i) * 6;
    const sx = Math.round(FRISK_STAGE_CENTER_X + Math.cos(angle) * dist);
    const sy = Math.round(FRISK_STAGE_CENTER_Y - 12 + Math.sin(angle) * dist * 0.62);
    ctx.globalAlpha = (0.45 + 0.5 * Math.sin(timeSec * 9 + i)) * clamped;
    ctx.fillStyle = i % 3 === 0 ? ext.crackCore : ext.crackGlow;
    ctx.fillRect(sx, sy, i % 2 === 0 ? 4 : 6, 2);
  }

  ctx.restore();
}
