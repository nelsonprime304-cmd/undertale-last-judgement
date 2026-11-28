import type { VisualTheme } from '../core/types';
import type { PaletteTheme } from './types';

/**
 * Paletas maestras de UNDERTALE: LAST JUDGEMENT.
 * - 'corridor-lit': Corredor del Juicio con luz dorada cálida de atardecer,
 *   sombras ámbar ricas y mármol ocre.
 * - 'classic-bw': Estética fiel de Undertale en blanco y negro puro con
 *   acentos mecánicos canónicos.
 */
export const PALETTES: Record<VisualTheme, PaletteTheme> = {
  'corridor-lit': {
    id: 'corridor-lit',
    name: 'Corredor del Juicio Iluminado',
    bgSkyTop: '#1d1007',
    bgSkyBottom: '#6a3c14',
    pillarMain: '#7d4a1e',
    pillarShade: '#361c09',
    pillarHighlight: '#f0b954',
    windowGlow: '#ffe082',
    floorMain: '#5e3614',
    floorTileAlt: '#3f210b',
    boxFill: '#050408',
    boxBorder: '#ffffff',
    textPrimary: '#fffaf0',
    textMuted: '#d9bc8c',
    hpBarBg: '#c91b22',
    hpBarFill: '#ffec27',
    krFill: '#d633ff',
    staminaFill: '#28d8ff',
    staminaLow: '#ff424e',
    soulRed: '#ff2222',
    soulBlue: '#1f5eff',
    boneWhite: '#ffffff',
    boneBlue: '#28d8ff',
    boneOrange: '#ff9422',
    blasterCore: '#ffffff',
    blasterGlow: '#28d8ff',
    accentYellow: '#ffdf3b',
    dangerRed: '#ff2838',
  },
  'classic-bw': {
    id: 'classic-bw',
    name: 'Clásico Blanco y Negro',
    bgSkyTop: '#000000',
    bgSkyBottom: '#000000',
    pillarMain: '#141418',
    pillarShade: '#08080a',
    pillarHighlight: '#2a2a32',
    windowGlow: '#1c1c24',
    floorMain: '#09090c',
    floorTileAlt: '#030305',
    boxFill: '#000000',
    boxBorder: '#ffffff',
    textPrimary: '#ffffff',
    textMuted: '#9a9aa6',
    hpBarBg: '#ff0000',
    hpBarFill: '#ffff00',
    krFill: '#d633ff',
    staminaFill: '#28d8ff',
    staminaLow: '#ff2a38',
    soulRed: '#ff0000',
    soulBlue: '#003cff',
    boneWhite: '#ffffff',
    boneBlue: '#28d8ff',
    boneOrange: '#ff9422',
    blasterCore: '#ffffff',
    blasterGlow: '#28d8ff',
    accentYellow: '#ffff00',
    dangerRed: '#ff0028',
  },
};

export interface ExtendedThemeColors {
  panelBg: string;
  panelBgDeep: string;
  panelBorder: string;
  panelAccent: string;
  menuIdleBorder: string;
  menuIdleText: string;
  menuActiveBorder: string;
  menuActiveText: string;
  sunbeamColor: string;
  dustMoteColor: string;
  crackCore: string;
  crackGlow: string;
  crackVoid: string;
  bubbleFill: string;
  bubbleBorder: string;
  bubbleText: string;
  goodDodgeGreen: string;
  perfectDodgeGold: string;
}

export const EXTENDED_THEME_COLORS: Record<VisualTheme, ExtendedThemeColors> = {
  'corridor-lit': {
    panelBg: 'rgba(12, 8, 10, 0.88)',
    panelBgDeep: 'rgba(7, 4, 8, 0.94)',
    panelBorder: '#f6ebd4',
    panelAccent: '#f2ba52',
    menuIdleBorder: '#ff8c1a',
    menuIdleText: '#ff9422',
    menuActiveBorder: '#ffee3b',
    menuActiveText: '#ffee3b',
    sunbeamColor: 'rgba(255, 224, 130, 0.14)',
    dustMoteColor: '#ffea9f',
    crackCore: '#fffef5',
    crackGlow: '#ffcf48',
    crackVoid: '#09040e',
    bubbleFill: '#fffdf7',
    bubbleBorder: '#120a08',
    bubbleText: '#120a08',
    goodDodgeGreen: '#35e86e',
    perfectDodgeGold: '#ffdf3b',
  },
  'classic-bw': {
    panelBg: 'rgba(0, 0, 0, 0.94)',
    panelBgDeep: '#000000',
    panelBorder: '#ffffff',
    panelAccent: '#ffffff',
    menuIdleBorder: '#ff8000',
    menuIdleText: '#ff8000',
    menuActiveBorder: '#ffff00',
    menuActiveText: '#ffff00',
    sunbeamColor: 'rgba(255, 255, 255, 0.03)',
    dustMoteColor: '#888894',
    crackCore: '#ffffff',
    crackGlow: '#28d8ff',
    crackVoid: '#000000',
    bubbleFill: '#ffffff',
    bubbleBorder: '#000000',
    bubbleText: '#000000',
    goodDodgeGreen: '#2de062',
    perfectDodgeGold: '#ffff00',
  },
};

export function getPalette(theme: VisualTheme): PaletteTheme {
  return PALETTES[theme] ?? PALETTES['corridor-lit'];
}

export function getExtendedColors(theme: VisualTheme): ExtendedThemeColors {
  return EXTENDED_THEME_COLORS[theme] ?? EXTENDED_THEME_COLORS['corridor-lit'];
}
