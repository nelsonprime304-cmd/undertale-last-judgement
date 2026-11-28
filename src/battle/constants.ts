import type { CastTool } from './types';

export const LOGICAL_WIDTH = 960;
export const LOGICAL_HEIGHT = 640;

export const DEFAULT_BOX_CENTER_X = 480;
export const DEFAULT_BOX_CENTER_Y = 426;
export const DEFAULT_BOX_WIDTH = 340;
export const DEFAULT_BOX_HEIGHT = 176;

export const FRISK_STAGE_CENTER_X = 480;
export const FRISK_STAGE_CENTER_Y = 176;

export const SANS_PORTRAIT_RECT = { x: 24, y: 112, w: 176, h: 204 };
export const INSTINCT_PANEL_RECT = { x: 726, y: 78, w: 216, h: 256 };
export const FRISK_MENU_BAR_RECT = { x: 184, y: 576, w: 592, h: 46 };

export const SOUL_RADIUS = 7.5;
export const SOUL_BASE_SPEED = 162; // px/s en modo rojo y movimiento horizontal en azul
export const SOUL_GRAVITY = 560; // px/s^2 en modo azul
export const SOUL_JUMP_SPEED = 248; // px/s
export const SOUL_SLAM_SPEED = 540; // px/s impacto inicial de Soul Slam

export const FRISK_CANON_MAX_HP = 92;
export const FRISK_CANON_LV = 19;
export const MAX_KR = 40;

export const SANS_MAX_STAMINA = 100;
export const SANS_CANON_DODGES = 24;
export const SANS_STAMINA_REGEN_PER_TURN = 24;
export const SANS_BREATH_STAMINA_GAIN = 42;

export const TURN_DURATION_DEFAULT = 8.0; // segundos de turno ofensivo de Sans
export const FRISK_MENU_DURATION = 2.8; // segundos donde Frisk navega su menú (y puedes sabotearlo)
export const PRE_SLASH_TELEGRAPH_SEC = 0.65; // aviso previo "¡PREPÁRATE!" antes de que arranque cada tajo
export const POST_DODGE_BREATHER_SEC = 0.85; // respiro breve tras resolver la esquiva antes del siguiente turno

export const TOOL_COSTS: Record<CastTool, number> = {
  bone_white: 5,
  bone_blue: 7,
  bone_orange: 7,
  blaster: 14,
  soul_slam: 12,
  pattern_slot: 18,
};

export const TOOL_COOLDOWNS: Record<CastTool, number> = {
  bone_white: 0.24,
  bone_blue: 0.34,
  bone_orange: 0.34,
  blaster: 0.62,
  soul_slam: 0.9,
  pattern_slot: 1.5,
};

export const MENU_SABOTAGE_COST = 8;
export const MERCY_OFFER_COST = 4;

export const FRISK_MENU_LABELS = ['LUCHAR', 'ACTUAR', 'OBJETO', 'PIEDAD'] as const;
