import { describe, it, expect } from 'vitest';
import { FriskBrain } from '../src/ai/friskBrain';
import { SpatialMemory } from '../src/ai/spatialMemory';
import { InventoryPlanner } from '../src/ai/inventoryPlanner';
import { pickIntroDialogue, pickLastBreathDialogue } from '../src/data/dialogues.es';
import type { BattleState } from '../src/battle/types';
import {
  DEFAULT_BOX_CENTER_X,
  DEFAULT_BOX_CENTER_Y,
  DEFAULT_BOX_HEIGHT,
  DEFAULT_BOX_WIDTH,
  FRISK_CANON_LV,
  FRISK_CANON_MAX_HP,
  SANS_CANON_DODGES,
  SANS_MAX_STAMINA,
  SOUL_RADIUS,
} from '../src/battle/constants';
import { DEFAULT_SANDBOX_CONFIG } from '../src/core/storage';

function makeMockBattleState(overrides: Partial<BattleState> = {}): BattleState {
  const brain = new FriskBrain(4);
  const box = {
    x: DEFAULT_BOX_CENTER_X - DEFAULT_BOX_WIDTH / 2,
    y: DEFAULT_BOX_CENTER_Y - DEFAULT_BOX_HEIGHT / 2,
    w: DEFAULT_BOX_WIDTH,
    h: DEFAULT_BOX_HEIGHT,
  };
  return {
    mode: 'judgement',
    sandbox: { ...DEFAULT_SANDBOX_CONFIG },
    phase: 'sans_turn',
    phaseTimer: 0,
    turnNumber: 2,
    roundNumber: 1,
    turnTimeLeft: 5,
    turnDuration: 6.5,
    box,
    targetBox: { ...box },
    soul: {
      x: box.x + box.w / 2,
      y: box.y + box.h / 2,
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
      fatigue: 10,
      dodgesUsed: 0,
      maxCanonicalDodges: SANS_CANON_DODGES,
      expression: 'calm',
      eyeFlameTimer: 0,
      dodgeOffsetX: 0,
      sweatLevel: 0,
      slashScar: false,
      cooldownGlobal: 0,
      toolCooldowns: {
        bone_white: 0,
        bone_blue: 0,
        bone_orange: 0,
        blaster: 0,
        soul_slam: 0,
        pattern_slot: 0,
      },
      mercyTrapOffered: false,
      specialAttackReady: false,
      breathsTaken: 0,
    },
    frisk: {
      hp: FRISK_CANON_MAX_HP,
      maxHp: FRISK_CANON_MAX_HP,
      kr: 0,
      krTickTimer: 0,
      lv: FRISK_CANON_LV,
      atkBonus: 0,
      dustLevel: 0.2,
      mentalPhase: 'calm',
      pose: 'idle',
      poseTimer: 0,
      hurtShake: 0,
      inventory: brain.getInventory(),
      selectedMenuIndex: 0,
      menuIntent: 'FIGHT',
      menuCursorTimer: 0,
      menuCursorX: 0.12,
      lastItemUsedName: null,
    },
    selectedTool: 'bone_white',
    selectedPatternId: 'preset-first-greeting',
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
    },
    lastBreath: {
      active: false,
      phase: 0,
      crackIntensity: 0,
      gasterWhisperTimer: 0,
      hpDisplay: '1',
      turnsRemaining: 0,
      breachProgress: 0,
    },
    dialogue: null,
    floatingTexts: [],
    particles: [],
    aimPreview: { active: false, tool: 'bone_white', startX: 0, startY: 0, currentX: 0, currentY: 0 },
    adaptationReport: brain.getAdaptationReport(),
    temporalTension: 10,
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
    ...overrides,
  };
}

describe('SpatialMemory', () => {
  it('detects hottest zone in Spanish after hits and deaths', () => {
    const mem = new SpatialMemory();
    mem.record(0.5, 0.9, true, true);
    mem.record(0.52, 0.88, true, false);
    expect(mem.getDangerBias(0.5, 0.9)).toBeGreaterThan(mem.getDangerBias(0.1, 0.1));
    expect(mem.getHottestZoneLabel()).toBe('Suelo Central');
  });
});

describe('InventoryPlanner', () => {
  it('saves Pie for critical emergencies and picks smaller heals first', () => {
    const planner = new InventoryPlanner();
    expect(planner.chooseBestHealItem(90, 92, 0, 5, 2)).toBeNull();
    const midHeal = planner.chooseBestHealItem(45, 92, 8, 6, 3);
    expect(midHeal).not.toBeNull();
    expect(midHeal?.id).not.toBe('butterscotch_pie');

    const emergencyHeal = planner.chooseBestHealItem(12, 92, 18, 6, 4);
    expect(emergencyHeal).not.toBeNull();
    expect(['butterscotch_pie', 'instant_noodles']).toContain(emergencyHeal?.id);
  });
});

describe('FriskBrain adaptive AI', () => {
  it('stops deliberately for an overlapping blue bone at mid-high AI tier', () => {
    const brain = new FriskBrain(6);
    const state = makeMockBattleState();
    state.bones.push({
      id: 1,
      color: 'blue',
      x: state.soul.x - 14,
      y: state.box.y,
      w: 28,
      h: state.box.h,
      vx: 140,
      vy: 0,
      life: 2,
      maxLife: 2,
      family: 'bone_blue',
    });
    const steer = brain.computeSteering(state, 1 / 60);
    expect(steer.stopForBlue).toBe(true);
    expect(steer.moveX).toBe(0);
    expect(steer.moveY).toBe(0);
  });

  it('keeps moving deliberately through an approaching orange bone', () => {
    const brain = new FriskBrain(6);
    const state = makeMockBattleState();
    state.bones.push({
      id: 2,
      color: 'orange',
      x: state.soul.x - 10,
      y: state.box.y,
      w: 26,
      h: state.box.h,
      vx: 130,
      vy: 0,
      life: 2,
      maxLife: 2,
      family: 'bone_orange',
    });
    const steer = brain.computeSteering(state, 1 / 60);
    expect(steer.keepMovingForOrange).toBe(true);
    expect(Math.hypot(steer.moveX, steer.moveY)).toBeGreaterThan(0.2);
  });

  it('remembers MERCY betrayal and refuses to fall for Get Dunked On a second time', () => {
    const brain = new FriskBrain(0);
    const state = makeMockBattleState();
    expect(brain.getAdaptationReport(state).trustsMercy).toBe(true);

    brain.recordMercyTrapResult(true);
    brain.onFriskDeath(state, true);

    const after = brain.getAdaptationReport(state);
    expect(after.trustsMercy).toBe(false);

    const decision = brain.chooseMenuAction(state, true);
    expect(decision.acceptsMercyTrap).toBe(false);
    expect(decision.intent).toBe('FIGHT');
  });

  it('increases adaptation on repeated attacks and preserves memory through serialization', () => {
    const brain = new FriskBrain(1);
    for (let i = 0; i < 5; i++) {
      brain.recordAttackTelemetry({
        family: 'blaster_cardinal',
        boxNormX: 0.5,
        boxNormY: 0.5,
        dealtDamage: i < 2,
      });
    }
    const before = brain.getAdaptationReport();
    const blasterEntry = before.topAdaptations.find((e) => e.family === 'blaster_cardinal');
    expect(blasterEntry).toBeDefined();
    expect(blasterEntry!.level).toBeGreaterThan(30);

    const json = brain.serialize();
    const restored = new FriskBrain(0, json);
    const after = restored.getAdaptationReport();
    const restoredEntry = after.topAdaptations.find((e) => e.family === 'blaster_cardinal');
    expect(restoredEntry?.level).toBeCloseTo(blasterEntry!.level, 1);
  });

  it('provides authentic Spanish dialogues for intro and Last Breath', () => {
    const intro = pickIntroDialogue(1, 0, 42);
    expect(intro.speaker).toBe('sans');
    expect(intro.text.length).toBeGreaterThan(10);

    const lb = pickLastBreathDialogue('crack');
    expect(lb.text.length).toBeGreaterThan(10);
  });
});
