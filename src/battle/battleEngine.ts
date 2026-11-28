import type {
  GameMode,
  SandboxConfig,
  TimelineSaveData,
} from '../core/types';
import type { EventBus } from '../core/eventBus';
import { createDefaultSaveData, DEFAULT_SANDBOX_CONFIG } from '../core/storage';
import { FriskBrain } from '../ai/friskBrain';
import type { FriskMenuAction } from '../ai/types';
import { CANON_PRESET_PATTERNS } from '../data/presetPatterns';
import {
  pickFunWhisper,
  pickFriskKillDialogue,
  pickIntroDialogue,
  pickLastBreathDialogue,
  pickMercyRefusedDialogue,
  pickPerfectDodgeDialogue,
  pickTurnComment,
  type DialogueLine,
} from '../data/dialogues.es';
import {
  FRISK_CANON_LV,
  FRISK_CANON_MAX_HP,
  FRISK_MENU_DURATION,
  FRISK_STAGE_CENTER_X,
  FRISK_STAGE_CENTER_Y,
  MENU_SABOTAGE_COST,
  MERCY_OFFER_COST,
  SANS_BREATH_STAMINA_GAIN,
  SANS_CANON_DODGES,
  SANS_MAX_STAMINA,
  SANS_STAMINA_REGEN_PER_TURN,
  SOUL_RADIUS,
  TOOL_COOLDOWNS,
  TOOL_COSTS,
  TURN_DURATION_DEFAULT,
} from './constants';
import {
  getBoxNormalizedCoords,
  interpolateBattleBox,
  makeCenteredBox,
  updateSoulPhysics,
} from './boxPhysics';
import { applyHealToFrisk } from './karma';
import {
  spawnBlaster,
  spawnBone,
  spawnDunkedOnCage,
  spawnFloatingText,
  spawnMenuBone,
  spawnParticles,
  triggerSoulSlam,
  updateAttacksAndCollisions,
} from './attacks';
import {
  computePatternStaminaCost,
  executePatternEvent,
  PatternLibrary,
} from './patternEditor';
import {
  handleDodgeInput,
  startFriskSlash,
  updateDefense,
} from './defenseSystem';
import {
  activateLastBreath,
  canTriggerLastBreath,
  updateLastBreath,
} from './lastBreath';
import type {
  AttackPattern,
  BattleCommand,
  BattleState,
  CastTool,
  DialogueBoxState,
  SansExpression,
} from './types';

export interface CreateBattleStateOptions {
  mode?: GameMode;
  sandbox?: Partial<SandboxConfig>;
  roundNumber?: number;
  temporalTension?: number;
  brain?: FriskBrain;
  selectedPatternId?: string;
}

const MENU_BUTTON_CENTERS = [0.125, 0.375, 0.625, 0.875] as const;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createDialogueState(line: DialogueLine): DialogueBoxState {
  return {
    speaker: line.speaker,
    voice: line.speaker,
    fullText: line.text,
    visibleChars: 0,
    charTimer: 0,
    glitch: Boolean(line.glitch),
    duration: line.duration ?? Math.max(3.2, 1.8 + line.text.length * 0.028),
    elapsed: 0,
  };
}

function createInitialToolCooldowns(): Record<CastTool, number> {
  return {
    bone_white: 0,
    bone_blue: 0,
    bone_orange: 0,
    blaster: 0,
    soul_slam: 0,
    pattern_slot: 0,
  };
}

/**
 * Construye un `BattleState` inicial limpio, determinista y listo para simulación 60Hz.
 */
export function createInitialBattleState(options: CreateBattleStateOptions = {}): BattleState {
  const mode: GameMode = options.mode ?? 'judgement';
  const sandbox: SandboxConfig = {
    ...DEFAULT_SANDBOX_CONFIG,
    ...(options.sandbox ?? {}),
  };

  const box = makeCenteredBox(sandbox.boxWidth, sandbox.boxHeight);
  const targetBox = { ...box };
  const roundNumber = Math.max(1, options.roundNumber ?? 1);
  const temporalTension = clamp(options.temporalTension ?? 0, 0, 100);

  const friskMaxHp = mode === 'sandbox' ? clamp(Math.round(sandbox.friskMaxHp), 10, 999) : FRISK_CANON_MAX_HP;
  const friskLv = mode === 'sandbox' ? clamp(Math.round(sandbox.friskLv), 1, 20) : FRISK_CANON_LV;
  const turnDuration =
    mode === 'sandbox' ? clamp(sandbox.turnDurationSec, 2.5, 16) : TURN_DURATION_DEFAULT;

  const brain = options.brain ?? new FriskBrain(mode === 'sandbox' ? sandbox.initialAiLevel : 0);
  const inventory = brain.getInventory();
  const report = brain.getAdaptationReport({
    roundNumber,
    turnNumber: 1,
  });

  const state: BattleState = {
    mode,
    sandbox,
    phase: 'intro',
    phaseTimer: 0,
    turnNumber: 1,
    roundNumber,
    turnTimeLeft: turnDuration,
    turnDuration,
    box,
    targetBox,
    soul: {
      x: box.x + box.w * 0.5,
      y: box.y + box.h * 0.5,
      vx: 0,
      vy: 0,
      radius: SOUL_RADIUS,
      mode: 'red',
      gravityDir: 'down',
      grounded: false,
      jumpTimer: 0,
      isMoving: false,
      hurtFlash: 0,
      invulnFrames: 0,
    },
    sans: {
      stamina: SANS_MAX_STAMINA,
      maxStamina: SANS_MAX_STAMINA,
      fatigue: 0,
      dodgesUsed: 0,
      maxCanonicalDodges: SANS_CANON_DODGES,
      expression: 'calm',
      eyeFlameTimer: 0,
      dodgeOffsetX: 0,
      sweatLevel: 0,
      slashScar: false,
      cooldownGlobal: 0,
      toolCooldowns: createInitialToolCooldowns(),
      mercyTrapOffered: false,
      specialAttackReady: false,
      breathsTaken: 0,
    },
    frisk: {
      hp: friskMaxHp,
      maxHp: friskMaxHp,
      kr: 0,
      krTickTimer: 0,
      lv: friskLv,
      atkBonus: 0,
      dustLevel: clamp(0.14 + (roundNumber - 1) * 0.14, 0, 1),
      mentalPhase: report.mentalPhase,
      pose: 'idle',
      poseTimer: 0,
      hurtShake: 0,
      inventory,
      selectedMenuIndex: 0,
      menuIntent: 'FIGHT',
      menuCursorTimer: 0,
      menuCursorX: MENU_BUTTON_CENTERS[0],
      lastItemUsedName: null,
    },
    selectedTool: 'bone_white',
    selectedPatternId: options.selectedPatternId ?? CANON_PRESET_PATTERNS[0].id,
    bones: [],
    blasters: [],
    slamWarnings: [],
    menuBones: [],
    activePattern: null,
    defense: {
      active: false,
      slash: null,
      pendingSecondSlash: false,
      feintPaused: false,
      feintPauseTimer: 0,
      dodgeFeedback: '',
      dodgeFeedbackTimer: 0,
      lastDodgeDir: 0,
      telegraphTimer: 0,
      earlyStumbleLockout: 0,
      breatherTimer: 0,
      slowNextSlash: false,
    },
    lastBreath: {
      active: false,
      phase: 0,
      crackIntensity: 0,
      gasterWhisperTimer: 0,
      hpDisplay: '0.0001',
      turnsRemaining: 0,
      breachProgress: 0,
    },
    dialogue: null,
    floatingTexts: [],
    particles: [],
    aimPreview: {
      active: false,
      tool: 'bone_white',
      startX: 0,
      startY: 0,
      currentX: 0,
      currentY: 0,
    },
    adaptationReport: report,
    temporalTension,
    funAnomalyTimer: 0,
    funAnomalyType: 'none',
    shakeIntensity: 0,
    shakeTimer: 0,
    flashColor: null,
    flashTimer: 0,
    nextEntityId: 1,
    totalDamageDealtThisTurn: 0,
    castHistoryThisTurn: [],
    pendingAimPos: null,
  };

  return state;
}

/**
 * Motor principal de simulación de batalla (100% puro, determinista y sin DOM).
 * Coordina fases, física, arsenal de Sans, defensa híbrida, IA de Frisk y Último Aliento.
 */
export class BattleEngine {
  private readonly bus: EventBus;
  private readonly brain: FriskBrain;
  private readonly patternLibrary: PatternLibrary;
  private saveData: TimelineSaveData;
  private state: BattleState;
  private pendingMenuAction: FriskMenuAction | null = null;
  private lastBreathOverloadLineShown = false;
  private sansTurnGraceTimer = 0;
  private breathUsedThisTurn = false;

  constructor(bus: EventBus, saveData?: TimelineSaveData) {
    this.bus = bus;
    this.saveData = saveData
      ? {
          ...saveData,
          metrics: {
            ...saveData.metrics,
            loreEntriesUnlocked: [...saveData.metrics.loreEntriesUnlocked],
          },
          settings: { ...saveData.settings },
        }
      : createDefaultSaveData();

    const initialRound = Math.max(1, this.saveData.metrics.totalResets + 1);
    this.patternLibrary = new PatternLibrary(this.saveData.customPatternsJson);
    this.brain = new FriskBrain(0, this.saveData.aiMemoryJson);
    this.brain.resetForNewAttempt(true, initialRound);
    this.state = this.buildFreshRoundState(
      'judgement',
      DEFAULT_SANDBOX_CONFIG,
      initialRound,
    );
    this.startIntroSequence();
  }

  public getState(): BattleState {
    return this.state;
  }

  public getBrain(): FriskBrain {
    return this.brain;
  }

  public getPatternLibrary(): PatternLibrary {
    return this.patternLibrary;
  }

  /**
   * Devuelve una instantánea sincronizada de los datos persistentes (métricas, memoria IA y patrones).
   */
  public getSaveData(): TimelineSaveData {
    this.saveData.aiMemoryJson = this.brain.serialize();
    this.saveData.customPatternsJson = this.patternLibrary.serializeCustomJson();
    this.saveData.metrics.temporalTension = Math.round(this.state.temporalTension);
    return {
      ...this.saveData,
      metrics: {
        ...this.saveData.metrics,
        loreEntriesUnlocked: [...this.saveData.metrics.loreEntriesUnlocked],
      },
      settings: { ...this.saveData.settings },
    };
  }

  /**
   * Inicia una nueva sesión de combate (Modo Juicio o Sandbox personalizado).
   */
  public startNewSession(
    mode: GameMode,
    sandboxConfig?: Partial<SandboxConfig>,
    saveData?: TimelineSaveData,
  ): BattleState {
    if (saveData) {
      this.saveData = {
        ...saveData,
        metrics: {
          ...saveData.metrics,
          loreEntriesUnlocked: [...saveData.metrics.loreEntriesUnlocked],
        },
        settings: { ...saveData.settings },
      };
      this.patternLibrary.loadCustomJson(this.saveData.customPatternsJson);
      if (mode === 'judgement') {
        if (this.saveData.aiMemoryJson) {
          this.brain.deserialize(this.saveData.aiMemoryJson);
        } else {
          this.brain.resetForNewAttempt(false);
        }
      }
    }

    const mergedSandbox: SandboxConfig = {
      ...DEFAULT_SANDBOX_CONFIG,
      ...(sandboxConfig ?? {}),
    };

    const roundNumber =
      mode === 'judgement' ? Math.max(1, this.saveData.metrics.totalResets + 1) : 1;

    if (mode === 'sandbox') {
      this.brain.resetForNewAttempt(false);
      this.brain.setBaseAiLevel(mergedSandbox.initialAiLevel);
    } else {
      this.brain.resetForNewAttempt(true, roundNumber);
      this.brain.setBaseAiLevel(0);
    }

    this.state = this.buildFreshRoundState(mode, mergedSandbox, roundNumber);
    this.pendingMenuAction = null;
    this.lastBreathOverloadLineShown = false;
    this.sansTurnGraceTimer = 0;
    this.breathUsedThisTurn = false;

    if (mode === 'sandbox' && mergedSandbox.startInLastBreath) {
      activateLastBreath(this.state, this.bus);
      this.setDialogue(pickLastBreathDialogue('crack'));
    } else {
      this.startIntroSequence();
    }

    return this.state;
  }

  /**
   * Inicia una prueba rápida inmediata de un patrón creado o seleccionado en el Editor.
   */
  public startPatternTest(pattern: AttackPattern): BattleState {
    const duration = clamp(pattern.durationSec + 1.5, 4.5, 10);
    this.startNewSession('sandbox', {
      infiniteStamina: true,
      initialAiLevel: 3,
      turnDurationSec: duration,
      allowItems: false,
      allowMercyTrap: false,
    });

    this.state.selectedPatternId = pattern.id;
    this.enterSansTurn(true);
    this.beginPatternPlayback(pattern);
    return this.state;
  }

  /**
   * Recibe todos los comandos unificados (PC, Táctil o tests) y los ejecuta en el estado actual.
   */
  public dispatch(cmd: BattleCommand): boolean {
    const s = this.state;

    switch (cmd.type) {
      case 'select_tool':
        s.selectedTool = cmd.tool;
        return true;

      case 'select_pattern':
        if (cmd.patternId) {
          s.selectedPatternId = cmd.patternId;
          return true;
        }
        return false;

      case 'skip_dialogue':
        return this.handleSkipDialogue();

      case 'cast_bone': {
        if (this.isAdvanceableDialoguePhase(s.phase)) {
          return this.handleSkipDialogue();
        }
        if (s.phase !== 'sans_turn') return false;

        const tool: CastTool =
          cmd.color === 'blue'
            ? 'bone_blue'
            : cmd.color === 'orange'
              ? 'bone_orange'
              : 'bone_white';
        if (!this.canUseTool(tool, TOOL_COSTS[tool])) return false;

        this.consumeToolResources(tool, TOOL_COSTS[tool], 1.1);
        const bone = spawnBone(s, cmd.color, cmd.edge, cmd.normPos, cmd.lengthRatio, cmd.speed);
        s.castHistoryThisTurn.push(bone.family);
        this.bus.emit('sfx', { id: 'bone_throw', intensity: 0.85 });
        return true;
      }

      case 'cast_blaster': {
        if (this.isAdvanceableDialoguePhase(s.phase)) {
          return this.handleSkipDialogue();
        }
        if (s.phase !== 'sans_turn') return false;

        if (!this.canUseTool('blaster', TOOL_COSTS.blaster)) return false;

        this.consumeToolResources('blaster', TOOL_COSTS.blaster, 2.6);
        const blaster = spawnBlaster(s, cmd.x, cmd.y, cmd.angle, cmd.scale ?? 1.0);
        s.castHistoryThisTurn.push(blaster.family);
        s.sans.eyeFlameTimer = Math.max(s.sans.eyeFlameTimer, 0.5);
        if (!s.lastBreath.active) s.sans.expression = 'blue_eye';
        this.bus.emit('sfx', { id: 'blaster_charge', intensity: 1.0 });
        return true;
      }

      case 'cast_soul_slam': {
        if (this.isAdvanceableDialoguePhase(s.phase)) {
          return this.handleSkipDialogue();
        }
        if (s.phase !== 'sans_turn') return false;

        if (!this.canUseTool('soul_slam', TOOL_COSTS.soul_slam)) return false;

        this.consumeToolResources('soul_slam', TOOL_COSTS.soul_slam, 2.2);
        triggerSoulSlam(s, cmd.direction, this.bus);
        s.castHistoryThisTurn.push('soul_slam');

        const { normX, normY } = getBoxNormalizedCoords(s.soul.x, s.soul.y, s.box);
        this.brain.recordAttackTelemetry({
          family: 'soul_slam',
          boxNormX: normX,
          boxNormY: normY,
          dealtDamage: false,
          slamDir: cmd.direction,
        });
        return true;
      }

      case 'cast_pattern': {
        if (this.isAdvanceableDialoguePhase(s.phase)) {
          return this.handleSkipDialogue();
        }
        if (s.phase !== 'sans_turn') return false;
        if (s.activePattern) return false;

        const cost = cmd.pattern.staminaCost || computePatternStaminaCost(cmd.pattern);
        if (!this.canUseTool('pattern_slot', cost)) return false;

        this.consumeToolResources('pattern_slot', cost, 4.0);
        this.beginPatternPlayback(cmd.pattern);
        return true;
      }

      case 'sabotage_menu': {
        if (s.phase !== 'frisk_menu') return false;
        if (s.sans.cooldownGlobal > 0) return false;
        if (!s.sandbox.infiniteStamina && s.sans.stamina < MENU_SABOTAGE_COST) {
          spawnFloatingText(s, 'SIN ESTAMINA', FRISK_STAGE_CENTER_X, FRISK_STAGE_CENTER_Y + 48, '#ff7777', 0.9, 0.65);
          return false;
        }
        if (!s.sandbox.infiniteStamina) {
          s.sans.stamina = Math.max(0, s.sans.stamina - MENU_SABOTAGE_COST);
        }
        s.sans.cooldownGlobal = 0.42;
        s.sans.fatigue = Math.min(100, s.sans.fatigue + 2.0);

        const fromRight = cmd.fromRight ?? (s.nextEntityId % 2 === 0);
        spawnMenuBone(s, fromRight);
        s.castHistoryThisTurn.push('menu_sabotage');
        this.bus.emit('sfx', { id: 'bone_throw', intensity: 0.9 });
        return true;
      }

      case 'offer_mercy': {
        if (s.phase !== 'sans_turn' && s.phase !== 'frisk_menu') return false;
        if (s.sans.mercyTrapOffered || s.lastBreath.active) return false;
        if (s.mode === 'sandbox' && !s.sandbox.allowMercyTrap) return false;
        if (!s.sandbox.infiniteStamina && s.sans.stamina < MERCY_OFFER_COST) return false;

        if (!s.sandbox.infiniteStamina) {
          s.sans.stamina = Math.max(0, s.sans.stamina - MERCY_OFFER_COST);
        }
        this.enterMercyOffer();
        return true;
      }

      case 'take_breath': {
        if (s.phase !== 'sans_turn' || this.breathUsedThisTurn) return false;
        this.breathUsedThisTurn = true;
        s.sans.stamina = Math.min(s.sans.maxStamina, s.sans.stamina + SANS_BREATH_STAMINA_GAIN);
        s.sans.fatigue = Math.max(0, s.sans.fatigue - 20);
        s.sans.breathsTaken += 1;
        s.sans.cooldownGlobal = 0.55;
        s.defense.slowNextSlash = true;
        s.sans.expression = s.lastBreath.active ? 'last_breath' : 'sweat';

        spawnFloatingText(
          s,
          `+${SANS_BREATH_STAMINA_GAIN} EN · REFLEJOS+`,
          FRISK_STAGE_CENTER_X,
          FRISK_STAGE_CENTER_Y + 34,
          '#66e6ff',
          1.0,
          1.0,
        );
        this.setDialogue({
          speaker: 'sans',
          text: 'huff... respiro hondo. el próximo golpe vendrá más lento.',
          duration: 2.2,
        });
        // Transición suave: deja que los proyectiles/Blasters activos terminen sin corte abrupto
        s.turnTimeLeft = Math.min(s.turnTimeLeft, 0.45);
        return true;
      }

      case 'dodge_input': {
        if (s.phase === 'frisk_attack') {
          const res = handleDodgeInput(s, cmd.direction, this.bus);
          if (res.perfect) {
            this.saveData.metrics.perfectDodges += 1;
            this.setDialogue(pickPerfectDodgeDialogue(s.roundNumber, s.sans.fatigue));
          }
          if (res.sansHit) {
            this.handleSansLethalHit();
          }
          return res.handled;
        }

        // Ergonomía: Espacio/Enter/Z/Botón Continuar avanza diálogos de intro, piedad, muerte o cinemática
        if (
          s.phase === 'intro' ||
          (s.phase === 'mercy_offer' && s.phaseTimer >= 0.4) ||
          (s.phase === 'frisk_dead' && s.phaseTimer >= 0.5) ||
          (s.phase === 'last_breath_cinematic' && s.phaseTimer >= 0.6)
        ) {
          return this.handleSkipDialogue();
        }
        return false;
      }

      case 'trigger_reset': {
        this.enterResetTransition();
        return true;
      }

      case 'restart_round': {
        this.brain.resetForNewAttempt(true, s.mode === 'judgement' ? s.roundNumber : undefined);
        const curMode = s.mode;
        const curSandbox = { ...s.sandbox };
        const curRound = s.roundNumber;
        this.state = this.buildFreshRoundState(curMode, curSandbox, curRound);
        this.pendingMenuAction = null;
        this.lastBreathOverloadLineShown = false;
        this.sansTurnGraceTimer = 0;
        this.breathUsedThisTurn = false;
        this.startIntroSequence();
        return true;
      }
    }
  }

  /**
   * Avanza la simulación completa exactamente `dt` segundos (diseñado para 60Hz FIXED_DT).
   */
  public step(rawDt: number): void {
    const dt = clamp(rawDt, 0, 0.1);
    if (dt <= 0) return;

    const s = this.state;
    s.phaseTimer += dt;

    // 1. Temporizadores globales, cooldowns y VFX
    this.tickGlobalTimers(dt);
    this.tickDialogue(dt);
    interpolateBattleBox(s, dt);

    if (s.lastBreath.active) {
      const lbRes = updateLastBreath(s, dt, this.bus);
      if (s.phase === 'last_breath_cinematic') {
        if (!this.lastBreathOverloadLineShown && s.phaseTimer >= 1.65) {
          this.lastBreathOverloadLineShown = true;
          this.setDialogue(pickLastBreathDialogue('overload'));
        }
        if (lbRes.cinematicFinished) {
          this.enterSansTurn(true);
        }
      } else if (lbRes.whisperText && !s.dialogue) {
        this.setDialogue({
          speaker: 'gaster',
          text: lbRes.whisperText,
          glitch: true,
          duration: 2.8,
        });
      }
    }

    // 2. Máquina de estados por fase
    switch (s.phase) {
      case 'intro': {
        updateAttacksAndCollisions(s, null, this.bus, dt);
        const introLen = s.dialogue?.fullText.length ?? 0;
        const introMinDuration = Math.max(4.6, introLen * 0.028 + 1.8);
        if (s.phaseTimer >= introMinDuration) {
          this.enterSansTurn(false);
        }
        break;
      }

      case 'sans_turn': {
        this.stepSansTurn(dt);
        break;
      }

      case 'frisk_menu': {
        this.stepFriskMenu(dt);
        break;
      }

      case 'mercy_offer': {
        updateAttacksAndCollisions(s, null, this.bus, dt);
        if (s.phaseTimer >= 1.25) {
          this.resolveMercyOffer();
        }
        break;
      }

      case 'dunked_on': {
        const res = updateAttacksAndCollisions(s, this.brain, this.bus, dt);
        if (res.friskKilled || s.frisk.hp <= 0 || s.phaseTimer >= 1.15) {
          s.frisk.hp = 0;
          s.frisk.kr = 0;
          this.handleFriskDeath(true);
        }
        break;
      }

      case 'frisk_item': {
        updateAttacksAndCollisions(s, null, this.bus, dt);
        if (s.phaseTimer >= 1.45) {
          this.advanceToNextTurnAfterDefense();
        }
        break;
      }

      case 'frisk_attack': {
        updateAttacksAndCollisions(s, null, this.bus, dt);
        const defRes = updateDefense(s, this.bus, dt);
        if (defRes.sansHit) {
          this.handleSansLethalHit();
        } else if (defRes.finished) {
          this.advanceToNextTurnAfterDefense();
        }
        break;
      }

      case 'last_breath_cinematic': {
        updateAttacksAndCollisions(s, null, this.bus, dt);
        break;
      }

      case 'frisk_dead': {
        updateAttacksAndCollisions(s, null, this.bus, dt);
        if (s.phaseTimer >= 2.45) {
          this.enterResetTransition();
        }
        break;
      }

      case 'reset_transition': {
        updateAttacksAndCollisions(s, null, this.bus, dt);
        if (s.phaseTimer >= 1.4) {
          this.advanceToNextRound();
        }
        break;
      }

      case 'sans_defeat':
      case 'last_breath_victory': {
        updateAttacksAndCollisions(s, null, this.bus, dt);
        break;
      }
    }
  }

  private buildFreshRoundState(
    mode: GameMode,
    sandbox: SandboxConfig,
    roundNumber: number,
  ): BattleState {
    const prevPatternId = this.state?.selectedPatternId ?? CANON_PRESET_PATTERNS[0].id;
    const baseTension =
      mode === 'judgement'
        ? Math.max(this.saveData.metrics.temporalTension, (roundNumber - 1) * 14)
        : 0;

    return createInitialBattleState({
      mode,
      sandbox,
      roundNumber,
      temporalTension: baseTension,
      brain: this.brain,
      selectedPatternId: prevPatternId,
    });
  }

  private startIntroSequence(): void {
    const s = this.state;
    s.phase = 'intro';
    s.phaseTimer = 0;

    const introLine = pickIntroDialogue(
      s.roundNumber,
      this.saveData.metrics.totalResets,
      this.saveData.metrics.funValue,
    );
    this.setDialogue(introLine);

    // Filtraciones visuales sutiles del multiverso conforme crece la Tensión Temporal
    if (s.mode === 'judgement') {
      if (this.saveData.metrics.funValue === 66 || s.roundNumber >= 6) {
        s.funAnomalyType = 'gaster_flicker';
        s.funAnomalyTimer = 1.6;
      } else if (s.roundNumber === 5) {
        s.funAnomalyType = 'underfell_pillar';
        s.funAnomalyTimer = 1.8;
      } else if (s.roundNumber === 4) {
        s.funAnomalyType = 'dust_snow';
        s.funAnomalyTimer = 2.4;
      }
    }
  }

  private enterSansTurn(silent = false): void {
    const s = this.state;
    this.sansTurnGraceTimer = 0;
    this.breathUsedThisTurn = false;
    s.phase = 'sans_turn';
    s.phaseTimer = 0;
    s.turnTimeLeft = s.turnDuration;
    s.totalDamageDealtThisTurn = 0;
    s.castHistoryThisTurn = [];
    s.aimPreview.active = false;
    s.sans.mercyTrapOffered = false;
    s.sans.specialAttackReady = s.turnNumber >= 4 || s.lastBreath.active;
    s.targetBox = makeCenteredBox(s.sandbox.boxWidth, s.sandbox.boxHeight);
    s.adaptationReport = this.brain.getAdaptationReport(s);
    s.frisk.mentalPhase = s.adaptationReport.mentalPhase;
    s.frisk.inventory = this.brain.getInventory();
    this.updateSansDefaultExpression();

    if (!silent) {
      // Posible susurro FUN ocasional en turnos pares a partir de ronda 2
      const funLine =
        s.mode === 'judgement' && s.turnNumber % 3 === 0
          ? pickFunWhisper(this.saveData.metrics.funValue, this.saveData.metrics.totalResets)
          : null;
      this.setDialogue(funLine ?? pickTurnComment(s));
    }
  }

  private stepSansTurn(dt: number): void {
    const s = this.state;
    s.turnTimeLeft = Math.max(0, s.turnTimeLeft - dt);

    // 1. Reproducción de patrón activo
    if (s.activePattern) {
      const ap = s.activePattern;
      ap.elapsed += dt;
      for (const ev of ap.pattern.events) {
        if (!ap.firedEventIds.has(ev.id) && ap.elapsed >= ev.timeSec) {
          ap.firedEventIds.add(ev.id);
          executePatternEvent(s, ev, ap.pattern.id, this.bus);
        }
      }
      if (ap.elapsed >= ap.pattern.durationSec) {
        s.activePattern = null;
      }
    }

    // 2. Dirección del alma por la IA adaptativa de Frisk
    const steering = this.brain.computeSteering(s, dt);
    updateSoulPhysics(s.soul, s.box, steering, s.sandbox.friskSpeedMultiplier, dt);

    if (s.frisk.poseTimer <= 0) {
      s.frisk.pose = steering.dangerLevel > 0.42 ? 'dodge' : 'idle';
    }

    // 3. Proyectiles, colisiones, veneno KR y telemetría
    const atkRes = updateAttacksAndCollisions(s, this.brain, this.bus, dt);
    if (atkRes.friskKilled || s.frisk.hp <= 0) {
      this.handleFriskDeath(false);
      return;
    }

    // 4. Fin del turno ofensivo -> dar hasta 0.95s de gracia para que terminen los Blasters cargando/disparando
    if (s.turnTimeLeft <= 0) {
      const hasLiveBlaster = s.blasters.some(
        (b) => b.state === 'charging' || b.state === 'firing',
      );
      if (hasLiveBlaster && this.sansTurnGraceTimer < 0.95) {
        this.sansTurnGraceTimer += dt;
        return;
      }
      this.endSansTurnAndEnterFriskMenu();
    }
  }

  private endSansTurnAndEnterFriskMenu(): void {
    const s = this.state;
    this.brain.onTurnEnd(s);

    // Limpiamos proyectiles y preview de puntería al salir del turno de Sans
    s.aimPreview.active = false;
    s.activePattern = null;
    s.bones = [];
    s.blasters = [];
    s.slamWarnings = [];
    s.soul.mode = 'red';
    s.soul.vx = 0;
    s.soul.vy = 0;
    s.soul.isMoving = false;
    s.targetBox = makeCenteredBox(s.sandbox.boxWidth, s.sandbox.boxHeight);

    s.adaptationReport = this.brain.getAdaptationReport(s);
    s.frisk.mentalPhase = s.adaptationReport.mentalPhase;
    s.frisk.inventory = this.brain.getInventory();

    this.pendingMenuAction = this.brain.chooseMenuAction(s, s.sans.mercyTrapOffered);
    s.frisk.menuIntent = this.pendingMenuAction.intent;
    s.frisk.menuCursorTimer = 0;
    s.phase = 'frisk_menu';
    s.phaseTimer = 0;
    s.frisk.pose = 'idle';
  }

  private stepFriskMenu(dt: number): void {
    const s = this.state;
    s.frisk.menuCursorTimer += dt;

    const desiredIntent = this.pendingMenuAction?.intent ?? 'FIGHT';
    const targetBtnIdx =
      desiredIntent === 'FIGHT'
        ? 0
        : desiredIntent === 'ACT'
          ? 1
          : desiredIntent === 'ITEM'
            ? 2
            : 3;

    let targetX: number = MENU_BUTTON_CENTERS[targetBtnIdx];

    // Si hay huesos de sabotaje en el menú y Frisk ya sospecha, intenta esquivarlos con el cursor
    if (s.menuBones.length > 0 && (s.adaptationReport.expectsMenuAttack || s.adaptationReport.aiTier >= 4)) {
      let nearestDist = Infinity;
      let nearestBoneX = 0;
      for (const mb of s.menuBones) {
        const d = Math.abs(mb.x - s.frisk.menuCursorX);
        if (d < nearestDist) {
          nearestDist = d;
          nearestBoneX = mb.x;
        }
      }
      if (nearestDist < 0.22) {
        const evadeDir = s.frisk.menuCursorX >= nearestBoneX ? 1 : -1;
        targetX = clamp(s.frisk.menuCursorX + evadeDir * 0.28, 0.08, 0.92);
      }
    } else if (s.phaseTimer < 0.85) {
      // Exploración natural del menú antes de fijar botón
      const browseIdx = Math.floor(s.phaseTimer / 0.42) % 4;
      targetX = MENU_BUTTON_CENTERS[browseIdx];
    }

    const cursorSpeed = s.adaptationReport.expectsMenuAttack ? 0.95 : 0.62;
    const delta = targetX - s.frisk.menuCursorX;
    if (Math.abs(delta) > 0.008) {
      s.frisk.menuCursorX = clamp(
        s.frisk.menuCursorX + Math.sign(delta) * Math.min(Math.abs(delta), cursorSpeed * dt),
        0.04,
        0.96,
      );
    }

    const newBtnIdx = clamp(Math.floor(s.frisk.menuCursorX * 4), 0, 3);
    if (newBtnIdx !== s.frisk.selectedMenuIndex) {
      s.frisk.selectedMenuIndex = newBtnIdx;
      this.bus.emit('sfx', { id: 'menu_move', intensity: 0.7 });
    }

    // Actualiza huesos de sabotaje del menú, veneno KR pasivo y VFX
    updateAttacksAndCollisions(s, this.brain, this.bus, dt);

    if (s.phaseTimer >= FRISK_MENU_DURATION) {
      this.bus.emit('sfx', { id: 'menu_select', intensity: 0.9 });
      s.menuBones = [];

      // Re-evaluamos la decisión justo al confirmar por si el sabotaje cambió la prioridad de curación
      const finalAction = this.brain.chooseMenuAction(s, s.sans.mercyTrapOffered);
      this.pendingMenuAction = finalAction;
      s.frisk.menuIntent = finalAction.intent;

      if (s.sans.mercyTrapOffered) {
        this.enterMercyOffer();
      } else if (finalAction.intent === 'ITEM' && finalAction.itemId) {
        this.enterFriskItem(finalAction.itemId);
      } else {
        this.enterFriskAttack(finalAction.isFeint, finalAction.isDoubleSlash);
      }
    }
  }

  private enterMercyOffer(): void {
    const s = this.state;
    s.aimPreview.active = false;
    s.sans.mercyTrapOffered = true;
    s.activePattern = null;
    s.bones = [];
    s.blasters = [];
    s.slamWarnings = [];
    s.menuBones = [];
    s.soul.mode = 'red';
    s.phase = 'mercy_offer';
    s.phaseTimer = 0;
    s.frisk.pose = 'mercy_hesitate';
    s.frisk.poseTimer = 1.4;
    s.sans.expression = 'wink';

    this.pendingMenuAction = this.brain.chooseMenuAction(s, true);
    this.setDialogue({
      speaker: 'sans',
      text: 'oye, niño... sé que en el fondo podemos dejar de pelear. te perdono.',
      duration: 2.2,
    });
  }

  private resolveMercyOffer(): void {
    const s = this.state;
    const action = this.pendingMenuAction ?? this.brain.chooseMenuAction(s, true);

    if (action.acceptsMercyTrap) {
      // ¡DUNKED ON! Jaula letal de huesos
      s.phase = 'dunked_on';
      s.phaseTimer = 0;
      s.sans.expression = 'dunked';
      s.targetBox = makeCenteredBox(184, 152);
      s.box = { ...s.targetBox };
      s.soul.x = s.box.x + s.box.w * 0.5;
      s.soul.y = s.box.y + s.box.h * 0.5;
      s.soul.vx = 0;
      s.soul.vy = 0;

      spawnDunkedOnCage(s);
      this.bus.emit('sfx', { id: 'mercy_trap', intensity: 1.2 });
      this.bus.emit('screenShake', { intensity: 8, duration: 0.3 });
      this.setDialogue(pickFriskKillDialogue(this.saveData.metrics.friskKills + 1, true));
    } else {
      // Frisk recuerda la traición y ataca con furia inmediata
      this.brain.recordMercyTrapResult(false);
      this.unlockLoreEntry('lt000-dunked', 'Anomalía de Piedad — Memoria Muscular');
      s.sans.mercyTrapOffered = false;
      s.adaptationReport = this.brain.getAdaptationReport(s);
      s.frisk.mentalPhase = s.adaptationReport.mentalPhase;
      this.setDialogue(pickMercyRefusedDialogue(this.saveData.metrics.totalResets));

      const isFeint = s.adaptationReport.aiTier >= 3;
      const isDoubleSlash = s.adaptationReport.doubleSlashReady || s.lastBreath.active;
      this.enterFriskAttack(isFeint, isDoubleSlash);
    }
  }

  private enterFriskItem(itemId: NonNullable<FriskMenuAction['itemId']>): void {
    const s = this.state;
    const consumed = this.brain.consumeItem(itemId);
    if (!consumed) {
      this.enterFriskAttack(false, s.adaptationReport.doubleSlashReady);
      return;
    }

    const healRes = applyHealToFrisk(s.frisk, consumed.heal);
    if (consumed.atkBonus) {
      s.frisk.atkBonus += consumed.atkBonus;
    }

    s.frisk.inventory = this.brain.getInventory();
    s.frisk.lastItemUsedName = consumed.name;
    s.frisk.pose = 'eat_item';
    s.frisk.poseTimer = 1.45;
    s.phase = 'frisk_item';
    s.phaseTimer = 0;

    spawnFloatingText(
      s,
      `+${Math.round(healRes.healed)} HP (${consumed.name})`,
      FRISK_STAGE_CENTER_X,
      FRISK_STAGE_CENTER_Y - 18,
      '#5cff78',
      1.05,
      1.2,
    );
    spawnParticles(s, FRISK_STAGE_CENTER_X, FRISK_STAGE_CENTER_Y + 8, 14, '#5cff78', 110, -40);
    this.bus.emit('sfx', { id: 'frisk_heal', intensity: 1.0 });
    this.setDialogue({
      speaker: 'narrator',
      text: `Frisk usó ${consumed.name} y recuperó ${Math.round(healRes.healed)} HP.`,
      duration: 2.0,
    });
  }

  private enterFriskAttack(isFeint: boolean, isDoubleSlash: boolean): void {
    const s = this.state;
    s.aimPreview.active = false;
    s.phase = 'frisk_attack';
    s.phaseTimer = 0;
    startFriskSlash(s, isFeint, isDoubleSlash, this.bus);
  }

  private advanceToNextTurnAfterDefense(): void {
    const s = this.state;

    if (s.lastBreath.active) {
      s.lastBreath.turnsRemaining -= 1;
      if (s.lastBreath.turnsRemaining <= 0) {
        this.saveData.metrics.sansDeaths += 1;
        s.phase = 'sans_defeat';
        s.phaseTimer = 0;
        s.sans.expression = 'hit';
        this.setDialogue({
          speaker: 'sans',
          text: 'huff... hasta aquí llegó ese último 0.0001 de vida... me voy a Grillby’s...',
          duration: 4.6,
        });
        return;
      }
    }

    s.turnNumber += 1;
    // Regeneración táctica de Estamina entre turnos (mínimo 14 incluso con fatiga alta)
    const fatiguePenalty = Math.floor(s.sans.fatigue * 0.08);
    const regen = Math.max(14, SANS_STAMINA_REGEN_PER_TURN - fatiguePenalty);
    s.sans.stamina = Math.min(s.sans.maxStamina, s.sans.stamina + regen);

    this.enterSansTurn(false);
  }

  private handleSansLethalHit(): void {
    const s = this.state;
    s.aimPreview.active = false;
    const triggerLB = canTriggerLastBreath(s);
    this.bus.emit('sansHit', { lethal: true, triggerLastBreath: triggerLB });

    if (triggerLB) {
      this.saveData.metrics.lastBreathTriggered += 1;
      this.lastBreathOverloadLineShown = false;
      activateLastBreath(s, this.bus);
      this.setDialogue(pickLastBreathDialogue('crack'));
      return;
    }

    this.saveData.metrics.sansDeaths += 1;
    s.phase = 'sans_defeat';
    s.phaseTimer = 0;
    s.sans.expression = 'hit';
    this.setDialogue({
      speaker: 'sans',
      text: '...así que eso es todo, ¿eh? ...bueno. me voy a Grillby’s. papyrus... ¿quieres algo?',
      duration: 5.0,
    });
  }

  private handleFriskDeath(dunkedOn: boolean): void {
    const s = this.state;
    if (s.phase === 'frisk_dead' || s.phase === 'last_breath_victory' || s.phase === 'reset_transition') {
      return;
    }

    s.aimPreview.active = false;
    s.frisk.hp = 0;
    s.frisk.kr = 0;
    s.frisk.pose = 'dead';
    s.frisk.poseTimer = 3.0;
    s.activePattern = null;
    s.bones = [];
    s.blasters = [];
    s.slamWarnings = [];
    s.menuBones = [];

    this.saveData.metrics.friskKills += 1;
    if (dunkedOn) {
      this.saveData.metrics.dunkedOnCount += 1;
    }

    this.brain.onFriskDeath(s, dunkedOn);
    s.adaptationReport = this.brain.getAdaptationReport(s);

    spawnParticles(s, s.soul.x, s.soul.y, 24, '#ff2c40', 175, 220);
    s.shakeIntensity = Math.max(s.shakeIntensity, 11);
    s.shakeTimer = Math.max(s.shakeTimer, 0.35);

    this.bus.emit('friskKilled', {
      resetCount: this.saveData.metrics.totalResets + 1,
      dunkedOn,
    });
    this.bus.emit('sfx', { id: 'frisk_die', intensity: 1.2 });
    this.bus.emit('screenShake', { intensity: 11, duration: 0.35 });

    // Desbloqueos de Diario del Corredor
    if (this.saveData.metrics.friskKills >= 2) {
      this.unlockLoreEntry('lt000-machine', 'Nota del Taller — La Máquina Cubierta');
    }
    if (dunkedOn) {
      this.unlockLoreEntry('lt000-dunked', 'Anomalía de Piedad — Memoria Muscular');
    }

    // Clímax: si derrotas a Frisk durante Último Aliento -> ¡VICTORIA + BRECHA #01!
    if (s.lastBreath.active) {
      s.phase = 'last_breath_victory';
      s.phaseTimer = 0;
      s.lastBreath.breachProgress = 1.0;
      this.saveData.metrics.lastBreathVictories += 1;
      this.saveData.metrics.breach01Unlocked = true;

      this.unlockLoreEntry('lt000-fracture', 'Entrada 17-B — Eco en el Último Aliento');
      this.bus.emit('sfx', { id: 'breach_open', intensity: 1.3 });
      this.bus.emit('breachUnlocked', {
        breachId: 'au-last-breath',
        title: 'Brecha #01 — Undertale: Last Breath',
      });
      this.setDialogue(pickLastBreathDialogue('victory'));
      return;
    }

    s.phase = 'frisk_dead';
    s.phaseTimer = 0;
    this.setDialogue(pickFriskKillDialogue(this.saveData.metrics.friskKills, dunkedOn));
  }

  private enterResetTransition(): void {
    const s = this.state;
    s.aimPreview.active = false;
    s.phase = 'reset_transition';
    s.phaseTimer = 0;
    s.flashColor = 'rgba(255, 255, 255, 0.65)';
    s.flashTimer = 0.28;
    s.shakeIntensity = 9;
    s.shakeTimer = 0.3;

    this.bus.emit('sfx', { id: 'reset_glitch', intensity: 1.1 });
    this.bus.emit('flash', { color: 'rgba(255, 255, 255, 0.65)', duration: 0.28 });
    this.setDialogue({
      speaker: 'narrator',
      text: '* Cargando archivo SAVE... la línea temporal se dobla sobre sí misma.',
      glitch: true,
      duration: 1.4,
    });
  }

  private advanceToNextRound(): void {
    const prev = this.state;
    const nextRound = prev.roundNumber + 1;

    this.saveData.metrics.totalResets += 1;
    this.saveData.metrics.highestRoundReached = Math.max(
      this.saveData.metrics.highestRoundReached,
      nextRound,
    );
    const nextTension = clamp(prev.temporalTension + 16, 0, 100);
    this.saveData.metrics.temporalTension = Math.round(nextTension);

    // Frisk conserva toda su memoria adaptativa pero recarga inventario escalado por ronda y vida
    this.brain.resetForNewAttempt(true, prev.mode === 'judgement' ? nextRound : undefined);

    this.state = createInitialBattleState({
      mode: prev.mode,
      sandbox: prev.sandbox,
      roundNumber: nextRound,
      temporalTension: nextTension,
      brain: this.brain,
      selectedPatternId: prev.selectedPatternId,
    });
    this.pendingMenuAction = null;
    this.lastBreathOverloadLineShown = false;
    this.sansTurnGraceTimer = 0;
    this.breathUsedThisTurn = false;

    this.startIntroSequence();
  }

  private beginPatternPlayback(pattern: AttackPattern): void {
    const s = this.state;
    s.activePattern = {
      pattern,
      elapsed: 0,
      firedEventIds: new Set<string>(),
    };
    s.turnTimeLeft = Math.max(s.turnTimeLeft, Math.min(pattern.durationSec + 0.55, s.turnDuration + 1.5));
    s.castHistoryThisTurn.push('custom_pattern');
    s.sans.eyeFlameTimer = Math.max(s.sans.eyeFlameTimer, 1.0);
    if (!s.lastBreath.active) s.sans.expression = 'blue_eye';
  }

  private isAdvanceableDialoguePhase(phase: BattleState['phase']): boolean {
    return (
      phase === 'intro' ||
      phase === 'mercy_offer' ||
      phase === 'frisk_dead' ||
      phase === 'last_breath_cinematic'
    );
  }

  private canUseTool(tool: CastTool, staminaCost: number): boolean {
    const s = this.state;
    if (s.turnTimeLeft <= 0) {
      return false;
    }
    if (s.sans.cooldownGlobal > 0 || s.sans.toolCooldowns[tool] > 0) {
      return false;
    }
    if (!s.sandbox.infiniteStamina && s.sans.stamina < staminaCost) {
      spawnFloatingText(
        s,
        '¡SIN ESTAMINA!',
        FRISK_STAGE_CENTER_X,
        FRISK_STAGE_CENTER_Y + 46,
        '#ff6b6b',
        0.92,
        0.65,
      );
      return false;
    }
    return true;
  }

  private consumeToolResources(tool: CastTool, staminaCost: number, fatigueGain: number): void {
    const s = this.state;
    if (!s.sandbox.infiniteStamina) {
      s.sans.stamina = Math.max(0, s.sans.stamina - staminaCost);
    }
    s.sans.fatigue = Math.min(100, s.sans.fatigue + fatigueGain);
    s.sans.cooldownGlobal = 0.08;
    s.sans.toolCooldowns[tool] = TOOL_COOLDOWNS[tool];
  }

  private handleSkipDialogue(): boolean {
    const s = this.state;
    if (s.dialogue && s.dialogue.visibleChars < s.dialogue.fullText.length) {
      s.dialogue.visibleChars = s.dialogue.fullText.length;
      if (s.phase !== 'intro') return true;
    }

    switch (s.phase) {
      case 'intro':
        this.enterSansTurn(true);
        return true;
      case 'mercy_offer':
        this.resolveMercyOffer();
        return true;
      case 'frisk_dead':
        this.enterResetTransition();
        return true;
      case 'last_breath_cinematic':
        if (s.phaseTimer >= 0.6) {
          s.lastBreath.phase = 2;
          s.lastBreath.crackIntensity = 1;
          this.enterSansTurn(true);
          return true;
        }
        return false;
      default:
        return false;
    }
  }

  private setDialogue(line: DialogueLine): void {
    this.state.dialogue = createDialogueState(line);
    this.bus.emit('dialogue', {
      speaker: line.speaker,
      text: line.text,
      glitch: line.glitch,
    });
  }

  private tickDialogue(dt: number): void {
    const d = this.state.dialogue;
    if (!d) return;

    d.elapsed += dt;
    if (d.visibleChars < d.fullText.length) {
      d.charTimer += dt;
      const charInterval = 0.024;
      while (d.charTimer >= charInterval && d.visibleChars < d.fullText.length) {
        d.charTimer -= charInterval;
        d.visibleChars += 1;
        const ch = d.fullText[d.visibleChars - 1];
        if (ch && ch !== ' ' && d.visibleChars % 3 === 0) {
          this.bus.emit('voice', { voice: d.voice });
        }
      }
    }

    if (
      d.elapsed >= d.duration &&
      this.state.phase !== 'intro' &&
      this.state.phase !== 'last_breath_cinematic' &&
      this.state.phase !== 'sans_defeat' &&
      this.state.phase !== 'last_breath_victory'
    ) {
      this.state.dialogue = null;
    }
  }

  private tickGlobalTimers(dt: number): void {
    const s = this.state;

    s.shakeTimer = Math.max(0, s.shakeTimer - dt);
    if (s.shakeTimer <= 0) s.shakeIntensity = 0;

    s.flashTimer = Math.max(0, s.flashTimer - dt);
    if (s.flashTimer <= 0) s.flashColor = null;

    s.funAnomalyTimer = Math.max(0, s.funAnomalyTimer - dt);
    if (s.funAnomalyTimer <= 0) s.funAnomalyType = 'none';

    s.frisk.hurtShake = Math.max(0, s.frisk.hurtShake - dt);
    s.frisk.poseTimer = Math.max(0, s.frisk.poseTimer - dt);

    s.sans.eyeFlameTimer = Math.max(0, s.sans.eyeFlameTimer - dt);
    s.sans.cooldownGlobal = Math.max(0, s.sans.cooldownGlobal - dt);
    const tools: CastTool[] = [
      'bone_white',
      'bone_blue',
      'bone_orange',
      'blaster',
      'soul_slam',
      'pattern_slot',
    ];
    for (const t of tools) {
      s.sans.toolCooldowns[t] = Math.max(0, s.sans.toolCooldowns[t] - dt);
    }

    // Nivel de sudor visual de Sans
    if (s.sans.fatigue >= 75 || s.sans.stamina <= 18) {
      s.sans.sweatLevel = 3;
    } else if (s.sans.fatigue >= 48 || s.sans.stamina <= 38) {
      s.sans.sweatLevel = 2;
    } else if (s.sans.fatigue >= 22 || s.sans.stamina <= 64) {
      s.sans.sweatLevel = 1;
    } else {
      s.sans.sweatLevel = 0;
    }

    if (s.phase === 'sans_turn' && s.sans.eyeFlameTimer <= 0) {
      this.updateSansDefaultExpression();
    }
  }

  private updateSansDefaultExpression(): void {
    const s = this.state;
    if (s.lastBreath.active) {
      s.sans.expression = 'last_breath';
      return;
    }
    let expr: SansExpression = 'calm';
    if (s.sans.fatigue >= 78 || s.sans.stamina <= 16) {
      expr = 'exhausted';
    } else if (s.sans.fatigue >= 46 || s.sans.stamina <= 36) {
      expr = 'sweat';
    } else if (s.adaptationReport.mentalPhase === 'chara' || s.roundNumber >= 4) {
      expr = 'serious';
    }
    s.sans.expression = expr;
  }

  private unlockLoreEntry(entryId: string, title: string): void {
    if (!this.saveData.metrics.loreEntriesUnlocked.includes(entryId)) {
      this.saveData.metrics.loreEntriesUnlocked.push(entryId);
      this.bus.emit('loreUnlocked', { entryId, title });
    }
  }
}
