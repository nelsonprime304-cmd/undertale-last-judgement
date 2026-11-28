import type { VisualTheme } from '../core/types';
import type { BattleState } from '../battle/types';

export interface PaletteTheme {
  id: VisualTheme;
  name: string;
  bgSkyTop: string;
  bgSkyBottom: string;
  pillarMain: string;
  pillarShade: string;
  pillarHighlight: string;
  windowGlow: string;
  floorMain: string;
  floorTileAlt: string;
  boxFill: string;
  boxBorder: string;
  textPrimary: string;
  textMuted: string;
  hpBarBg: string;
  hpBarFill: string;
  krFill: string;
  staminaFill: string;
  staminaLow: string;
  soulRed: string;
  soulBlue: string;
  boneWhite: string;
  boneBlue: string;
  boneOrange: string;
  blasterCore: string;
  blasterGlow: string;
  accentYellow: string;
  dangerRed: string;
}

export interface AssetPack {
  id: string;
  name: string;
  auId: string;
  /** Hooks opcionales para futuros spritesheets o audio externo de comunidad */
  spriteOverrides?: Record<string, HTMLImageElement | HTMLCanvasElement>;
  audioOverrides?: Record<string, string>;
}

export interface RenderOptions {
  theme: VisualTheme;
  crtEffect: boolean;
  showInstinctPanel: boolean;
  showGridGuides: boolean;
  timeSec: number;
  width: number;
  height: number;
  /** Coordenadas de la caja en espacio lógico del canvas (960x640) */
  boxScreenRect?: { x: number; y: number; w: number; h: number };
}

export interface BattleRendererAPI {
  render(ctx: CanvasRenderingContext2D, state: BattleState, opts: RenderOptions): void;
  getLogicalSize(): { width: number; height: number };
  screenToLogical(canvas: HTMLCanvasElement, clientX: number, clientY: number): { x: number; y: number };
}
