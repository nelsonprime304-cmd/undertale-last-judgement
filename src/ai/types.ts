import type { Direction4 } from '../core/types';

export type AttackFamily =
  | 'bone_white_low'
  | 'bone_white_high'
  | 'bone_blue'
  | 'bone_orange'
  | 'blaster_cardinal'
  | 'blaster_diagonal'
  | 'soul_slam'
  | 'menu_sabotage'
  | 'mercy_trap'
  | 'custom_pattern';

export type FriskMentalPhase = 'calm' | 'focused' | 'frustrated' | 'determined' | 'chara';

export type FriskItemId =
  | 'butterscotch_pie'
  | 'instant_noodles'
  | 'face_steak'
  | 'legendary_hero'
  | 'snowman_piece';

export interface FriskInventoryItem {
  id: FriskItemId;
  name: string;
  heal: number;
  count: number;
  atkBonus?: number;
}

export interface SpatialCellStats {
  hits: number;
  deaths: number;
  exposure: number;
}

export interface SpatialMemorySnapshot {
  cols: number;
  rows: number;
  cells: SpatialCellStats[];
}

export interface AdaptationEntry {
  family: AttackFamily;
  label: string;
  level: number; // 0..100
  exposures: number;
  hitsTaken: number;
  recentSpamScore: number; // 0..1
}

export interface FriskAdaptationReport {
  aiTier: number; // 0..10
  mentalPhase: FriskMentalPhase;
  mentalLabel: string;
  resetsRemembered: number;
  trustsMercy: boolean;
  expectsMenuAttack: boolean;
  feintProbability: number; // 0..1
  doubleSlashReady: boolean;
  topAdaptations: AdaptationEntry[];
  hottestZoneLabel: string;
  tacticalHint: string;
  itemsRemaining: number;
}

export type FriskMenuIntent = 'FIGHT' | 'ACT' | 'ITEM' | 'MERCY';

export interface FriskMenuAction {
  intent: FriskMenuIntent;
  itemId?: FriskItemId;
  acceptsMercyTrap: boolean;
  isFeint: boolean;
  isDoubleSlash: boolean;
}

export interface FriskSteeringOutput {
  moveX: number; // -1..1
  moveY: number; // -1..1
  wantJump: boolean;
  stopForBlue: boolean;
  keepMovingForOrange: boolean;
  dangerLevel: number; // 0..1
}

export interface FriskBrainSnapshot {
  resetsRemembered: number;
  totalTurnsObserved: number;
  trustsMercy: boolean;
  menuAttacksObserved: number;
  spatial: SpatialMemorySnapshot;
  familyScores: Record<AttackFamily, { level: number; exposures: number; hitsTaken: number }>;
  customPatternMemory: Record<string, number>;
}

export interface FriskAttackTelemetry {
  family: AttackFamily;
  patternId?: string;
  boxNormX: number;
  boxNormY: number;
  dealtDamage: boolean;
  causedDeath?: boolean;
  slamDir?: Direction4;
}
