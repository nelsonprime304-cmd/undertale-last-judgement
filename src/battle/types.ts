import type { Direction4, GameMode, Rect, SandboxConfig, Vec2 } from '../core/types';
import type { AttackFamily, FriskAdaptationReport, FriskInventoryItem, FriskMentalPhase, FriskMenuIntent } from '../ai/types';
import type { VoiceId } from '../audio/types';

export type BattlePhase =
  | 'intro'
  | 'sans_turn'
  | 'frisk_menu'
  | 'frisk_attack'
  | 'frisk_item'
  | 'mercy_offer'
  | 'dunked_on'
  | 'frisk_dead'
  | 'reset_transition'
  | 'last_breath_cinematic'
  | 'sans_defeat'
  | 'last_breath_victory';

export type SoulMode = 'red' | 'blue';

export type BoneColor = 'white' | 'blue' | 'orange';

export type CastTool =
  | 'bone_white'
  | 'bone_blue'
  | 'bone_orange'
  | 'blaster'
  | 'soul_slam'
  | 'pattern_slot';

export interface SoulState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mode: SoulMode;
  gravityDir: Direction4;
  grounded: boolean;
  jumpTimer: number;
  isMoving: boolean;
  hurtFlash: number;
  invulnFrames: number; // En combate contra Sans es 0 por defecto (KR puro), opcional en Sandbox
}

export interface BoneAttack {
  id: number;
  color: BoneColor;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  family: AttackFamily;
  sourcePatternId?: string;
  risingDelay?: number; // para huesos de suelo/techo que salen con aviso
  warnTime?: number;
  damagedThisTick?: boolean;
}

export interface BlasterAttack {
  id: number;
  x: number;
  y: number;
  angle: number; // radianes hacia donde apunta el rayo
  scale: number;
  chargeTime: number;
  fireDuration: number;
  fadeDuration: number;
  elapsed: number;
  state: 'charging' | 'firing' | 'fading';
  beamWidth: number;
  beamLength: number;
  recoilOffset: number;
  family: AttackFamily;
  sourcePatternId?: string;
}

export interface SlamWarning {
  id: number;
  direction: Direction4;
  elapsed: number;
  warnDuration: number;
  spikeHeight: number;
  triggered: boolean;
}

export interface MenuBoneAttack {
  id: number;
  x: number; // 0..1 normalizado sobre los 4 botones del menú
  vx: number;
  width: number;
  life: number;
  hitCooldown: number;
}

export type PatternEventKind = 'bone_wave' | 'bone_wall' | 'blaster' | 'soul_slam' | 'box_resize';

export interface PatternEvent {
  id: string;
  timeSec: number; // 0..6.0
  kind: PatternEventKind;
  // Parámetros espaciales normalizados (0..1 respecto a la caja)
  edge?: Direction4;
  boneColor?: BoneColor;
  normX?: number;
  normY?: number;
  angleDeg?: number;
  lengthRatio?: number; // 0.15..0.85
  speed?: number; // px/s
  count?: number;
  gapRatio?: number;
  boxWidth?: number;
  boxHeight?: number;
}

export interface AttackPattern {
  id: string;
  name: string;
  description: string;
  author: 'canon' | 'player';
  durationSec: number;
  staminaCost: number;
  events: PatternEvent[];
}

export interface ActivePatternPlayback {
  pattern: AttackPattern;
  elapsed: number;
  firedEventIds: Set<string>;
}

export interface DefenseSlash {
  index: number;
  totalSlashes: number;
  isFeint: boolean;
  progress: number; // 0..1
  duration: number;
  sweetSpotStart: number; // ej 0.56
  sweetSpotEnd: number; // ej 0.84
  perfectStart: number; // ej 0.66
  perfectEnd: number; // ej 0.76
  direction: 'left' | 'right';
  resolved: boolean;
  outcome?: 'perfect' | 'good' | 'miss' | 'auto_dodge';
}

export interface DefenseState {
  active: boolean;
  slash: DefenseSlash | null;
  pendingSecondSlash: boolean;
  feintPaused: boolean;
  feintPauseTimer: number;
  dodgeFeedback: string;
  dodgeFeedbackTimer: number;
  lastDodgeDir: -1 | 0 | 1;
  telegraphTimer?: number;
  earlyStumbleLockout?: number;
  breatherTimer?: number;
  slowNextSlash?: boolean;
}

export interface LastBreathState {
  active: boolean;
  phase: 0 | 1 | 2; // 0 inactivo, 1 cinemática fractura, 2 ronda sobrecarga final
  crackIntensity: number; // 0..1
  gasterWhisperTimer: number;
  hpDisplay: string; // "0.0001"
  turnsRemaining: number;
  breachProgress: number; // 0..1
}

export type SansExpression =
  | 'calm'
  | 'wink'
  | 'serious'
  | 'blue_eye'
  | 'sweat'
  | 'exhausted'
  | 'dunked'
  | 'last_breath'
  | 'hit';

export type FriskPose =
  | 'idle'
  | 'dodge'
  | 'hurt'
  | 'slash_windup'
  | 'slash_strike'
  | 'eat_item'
  | 'mercy_hesitate'
  | 'dead';

export interface SansState {
  stamina: number;
  maxStamina: number;
  fatigue: number; // 0..100
  dodgesUsed: number;
  maxCanonicalDodges: number;
  expression: SansExpression;
  eyeFlameTimer: number;
  dodgeOffsetX: number;
  sweatLevel: number; // 0..3
  slashScar: boolean;
  cooldownGlobal: number;
  toolCooldowns: Record<CastTool, number>;
  mercyTrapOffered: boolean;
  specialAttackReady: boolean;
  breathsTaken: number;
}

export interface FriskCombatState {
  hp: number;
  maxHp: number;
  kr: number; // veneno KARMA acumulado
  krTickTimer: number;
  lv: number;
  atkBonus: number;
  dustLevel: number; // 0..1 polvo visual acumulado
  mentalPhase: FriskMentalPhase;
  pose: FriskPose;
  poseTimer: number;
  hurtShake: number;
  inventory: FriskInventoryItem[];
  selectedMenuIndex: number; // 0: LUCHAR, 1: ACTUAR, 2: OBJETO, 3: PIEDAD
  menuIntent: FriskMenuIntent;
  menuCursorTimer: number;
  menuCursorX: number; // 0..1
  lastItemUsedName: string | null;
}

export interface FloatingText {
  id: number;
  text: string;
  x: number;
  y: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
}

export interface DialogueBoxState {
  speaker: 'sans' | 'frisk' | 'chara' | 'gaster' | 'narrator';
  voice: VoiceId;
  fullText: string;
  visibleChars: number;
  charTimer: number;
  glitch: boolean;
  duration: number;
  elapsed: number;
}

export interface BattleAimPreview {
  active: boolean;
  tool: CastTool;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

export interface BattleState {
  mode: GameMode;
  sandbox: SandboxConfig;
  phase: BattlePhase;
  phaseTimer: number;
  turnNumber: number;
  roundNumber: number; // incrementa en cada RESET / muerte de Frisk
  turnTimeLeft: number;
  turnDuration: number;
  box: Rect;
  targetBox: Rect;
  soul: SoulState;
  sans: SansState;
  frisk: FriskCombatState;
  selectedTool: CastTool;
  selectedPatternId: string;
  bones: BoneAttack[];
  blasters: BlasterAttack[];
  slamWarnings: SlamWarning[];
  menuBones: MenuBoneAttack[];
  activePattern: ActivePatternPlayback | null;
  defense: DefenseState;
  lastBreath: LastBreathState;
  dialogue: DialogueBoxState | null;
  floatingTexts: FloatingText[];
  particles: Particle[];
  aimPreview: BattleAimPreview;
  adaptationReport: FriskAdaptationReport;
  temporalTension: number; // 0..100
  funAnomalyTimer: number;
  funAnomalyType: 'none' | 'underfell_pillar' | 'dust_snow' | 'gaster_flicker';
  shakeIntensity: number;
  shakeTimer: number;
  flashColor: string | null;
  flashTimer: number;
  nextEntityId: number;
  /** Campos de apoyo para el modo Sandbox / pruebas */
  totalDamageDealtThisTurn: number;
  castHistoryThisTurn: AttackFamily[];
  pendingAimPos: Vec2 | null;
}

export type BattleCommand =
  | { type: 'select_tool'; tool: CastTool }
  | { type: 'select_pattern'; patternId: string }
  | { type: 'cast_bone'; color: BoneColor; edge: Direction4; normPos: number; lengthRatio?: number; speed?: number }
  | { type: 'cast_blaster'; x: number; y: number; angle: number; scale?: number }
  | { type: 'cast_soul_slam'; direction: Direction4 }
  | { type: 'cast_pattern'; pattern: AttackPattern }
  | { type: 'sabotage_menu'; fromRight?: boolean }
  | { type: 'offer_mercy' }
  | { type: 'take_breath' }
  | { type: 'dodge_input'; direction?: 'left' | 'right' }
  | { type: 'skip_dialogue' }
  | { type: 'trigger_reset' }
  | { type: 'restart_round' };
