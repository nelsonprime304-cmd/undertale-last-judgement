/**
 * Contratos fundamentales compartidos por todo el motor multiversal
 * UNDERTALE: LAST JUDGEMENT (Fase 1 + cimientos Fases 2-5).
 */

export type AUId =
  | 'lt-000-classic'
  | 'au-last-breath'
  | 'au-dusttale'
  | 'au-underfell'
  | 'au-underswap-disbelief'
  | 'au-horrortale'
  | 'au-xtale';

export type BattleMode = 'sans-pov' | 'classic-soul';

export type VisualTheme = 'corridor-lit' | 'classic-bw';

export type Direction4 = 'up' | 'down' | 'left' | 'right';

export type ScreenId =
  | 'title'
  | 'battle'
  | 'editor'
  | 'sandbox-setup'
  | 'timeline-journal'
  | 'multiverse-breaches';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type GameMode = 'judgement' | 'sandbox';

export interface SandboxConfig {
  friskMaxHp: number;
  friskLv: number;
  initialAiLevel: number; // 0 a 10
  infiniteStamina: boolean;
  startInLastBreath: boolean;
  allowItems: boolean;
  allowMercyTrap: boolean;
  boxWidth: number;
  boxHeight: number;
  turnDurationSec: number;
  friskSpeedMultiplier: number;
}

export interface TimelineMetrics {
  totalResets: number;
  friskKills: number;
  sansDeaths: number;
  dunkedOnCount: number;
  perfectDodges: number;
  lastBreathTriggered: number;
  lastBreathVictories: number;
  highestRoundReached: number;
  temporalTension: number; // 0..100
  funValue: number; // 1..100 estilo Undertale
  breach01Unlocked: boolean;
  loreEntriesUnlocked: string[];
}

export interface UserSettings {
  visualTheme: VisualTheme;
  masterVolume: number; // 0..1
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  crtEffect: boolean;
  showInstinctPanel: boolean;
  forceTouchHud: boolean;
  screenShake: boolean;
}

export interface TimelineSaveData {
  version: number;
  metrics: TimelineMetrics;
  settings: UserSettings;
  aiMemoryJson: string | null;
  customPatternsJson: string | null;
}

export interface PointerBoxEvent {
  type: 'down' | 'move' | 'up';
  canvasX: number;
  canvasY: number;
  boxNormX: number; // 0..1 relativo a la caja de batalla
  boxNormY: number; // 0..1 relativo a la caja de batalla
  insideBox: boolean;
  pointerId: number;
  isTouch: boolean;
}
