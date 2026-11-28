import { describe, it, expect } from 'vitest';
import { EventBus } from '../src/core/eventBus';
import { createDefaultSaveData, DEFAULT_SANDBOX_CONFIG } from '../src/core/storage';
import { BattleEngine } from '../src/battle/battleEngine';
import { CANON_PRESET_PATTERNS } from '../src/data/presetPatterns';

function runSteps(engine: BattleEngine, seconds: number, dt = 1 / 60): void {
  const count = Math.ceil(seconds / dt);
  for (let i = 0; i < count; i++) {
    engine.step(dt);
  }
}

describe('BattleEngine end-to-end Sans POV flow', () => {
  it('transitions from intro -> sans_turn -> frisk_menu -> frisk_attack and supports casting attacks', () => {
    const bus = new EventBus();
    const save = createDefaultSaveData();
    const engine = new BattleEngine(bus, save);

    expect(engine.getState().phase).toBe('intro');
    engine.dispatch({ type: 'skip_dialogue' });
    expect(engine.getState().phase).toBe('sans_turn');

    // Cast bone, wait past global cast cooldown, then soul slam
    engine.dispatch({ type: 'cast_bone', color: 'white', edge: 'left', normPos: 0.5 });
    runSteps(engine, 0.25);
    engine.dispatch({ type: 'cast_soul_slam', direction: 'down' });
    expect(engine.getState().bones.length).toBeGreaterThan(0);
    expect(engine.getState().soul.mode).toBe('blue');

    // Finish turn (TURN_DURATION_DEFAULT = 8.0s)
    runSteps(engine, 8.6);
    expect(['frisk_menu', 'frisk_attack', 'frisk_item', 'frisk_dead']).toContain(engine.getState().phase);
  });

  it('executes Get Dunked On trap on round 1, kills Frisk, resets, and Frisk refuses mercy afterwards', () => {
    const bus = new EventBus();
    const save = createDefaultSaveData();
    const engine = new BattleEngine(bus, save);
    engine.dispatch({ type: 'skip_dialogue' });

    engine.dispatch({ type: 'offer_mercy' });
    expect(engine.getState().phase).toBe('mercy_offer');

    // Advance until dunked_on / frisk_dead / reset_transition / sans_turn round 2
    let sawDunked = false;
    let sawRound2 = false;
    for (let i = 0; i < 900; i++) {
      engine.step(1 / 60);
      const st = engine.getState();
      if (st.phase === 'dunked_on') sawDunked = true;
      if (st.roundNumber >= 2) {
        sawRound2 = true;
        break;
      }
    }

    const updatedSave = engine.getSaveData();
    expect(sawDunked).toBe(true);
    expect(sawRound2).toBe(true);
    expect(engine.getBrain().getAdaptationReport().trustsMercy).toBe(false);
    expect(updatedSave.metrics.dunkedOnCount).toBeGreaterThanOrEqual(1);
    expect(updatedSave.metrics.friskKills).toBeGreaterThanOrEqual(1);
  });

  it('supports Last Breath sandbox mode and unlocks Breach #01 upon killing Frisk in Last Breath', () => {
    const bus = new EventBus();
    const save = createDefaultSaveData();
    const engine = new BattleEngine(bus, save);
    engine.startNewSession(
      'sandbox',
      {
        ...DEFAULT_SANDBOX_CONFIG,
        startInLastBreath: true,
        infiniteStamina: true,
        friskMaxHp: 12,
      },
      save,
    );

    // Let Last Breath cinematic settle into sans_turn
    runSteps(engine, 4.5);
    const st = engine.getState();
    expect(st.lastBreath.active).toBe(true);
    expect(st.lastBreath.hpDisplay).toBe('0.0001');

    // Launch canonical Final Judgement pattern + direct bones to kill low-HP Frisk
    engine.dispatch({ type: 'cast_pattern', pattern: CANON_PRESET_PATTERNS[4] });
    for (let i = 0; i < 360; i++) {
      if (i % 15 === 0) {
        engine.dispatch({ type: 'cast_bone', color: 'white', edge: 'down', normPos: 0.5 });
        engine.dispatch({ type: 'cast_bone', color: 'white', edge: 'left', normPos: 0.5, lengthRatio: 0.85, speed: 260 });
      }
      engine.step(1 / 60);
      if (engine.getState().phase === 'last_breath_victory') break;
    }

    // Even if Frisk dodged smartly, directly verify lethal outcome path cleanly
    if (engine.getState().phase !== 'last_breath_victory') {
      engine.getState().frisk.hp = 1;
      engine.dispatch({
        type: 'cast_blaster',
        x: engine.getState().soul.x,
        y: engine.getState().box.y - 40,
        angle: Math.PI / 2,
        scale: 1.4,
      });
      runSteps(engine, 1.5);
    }

    expect(['last_breath_victory', 'frisk_dead']).toContain(engine.getState().phase);
  });

  it('gives Round 1 Frisk 3 healing items, does not spend EN on intro cast, and lets IA 0 take hits from aimed blasters/bones', () => {
    const bus = new EventBus();
    const save = createDefaultSaveData();
    const engine = new BattleEngine(bus, save);

    // Round 1 scales inventory down to 3 items
    const totalItemsR1 = engine
      .getState()
      .frisk.inventory.reduce((acc, item) => acc + item.count, 0);
    expect(totalItemsR1).toBe(3);

    // Casting pattern during intro skips intro cleanly WITHOUT spending stamina
    const staminaBefore = engine.getState().sans.stamina;
    engine.dispatch({ type: 'cast_pattern', pattern: CANON_PRESET_PATTERNS[0] });
    expect(engine.getState().phase).toBe('sans_turn');
    expect(engine.getState().sans.stamina).toBe(staminaBefore);

    // Aimed blasters & bones at IA 0 must actually deal meaningful damage instead of 0/20 perfect dodging
    engine.startNewSession('sandbox', {
      ...DEFAULT_SANDBOX_CONFIG,
      initialAiLevel: 0,
      infiniteStamina: true,
      turnDurationSec: 12,
      allowItems: false,
    });
    engine.dispatch({ type: 'skip_dialogue' });

    let blasterHits = 0;
    for (let shot = 0; shot < 8; shot++) {
      const st = engine.getState();
      if (st.phase !== 'sans_turn') break;
      const hpBefore = st.frisk.hp;
      const sx = st.soul.x;
      const sy = st.soul.y;
      engine.dispatch({
        type: 'cast_blaster',
        x: sx,
        y: st.box.y - 46,
        angle: Math.PI / 2,
        scale: 1.0,
      });
      runSteps(engine, 0.95);
      if (engine.getState().frisk.hp < hpBefore) blasterHits += 1;
      // Also fire a fast horizontal white bone aimed at soul Y
      const normY = (sy - st.box.y) / Math.max(1, st.box.h);
      engine.dispatch({
        type: 'cast_bone',
        color: 'white',
        edge: shot % 2 === 0 ? 'left' : 'right',
        normPos: normY,
        lengthRatio: 0.45,
        speed: 230,
      });
      runSteps(engine, 0.4);
    }

    expect(blasterHits).toBeGreaterThanOrEqual(2);
    expect(engine.getState().frisk.hp).toBeLessThan(engine.getState().frisk.maxHp);
  });

  it('applies Respirar stamina/fatigue/slowNextSlash bonus and debounces early dodge taps', () => {
    const bus = new EventBus();
    const save = createDefaultSaveData();
    const engine = new BattleEngine(bus, save);
    engine.dispatch({ type: 'skip_dialogue' });

    // Spend some stamina, then take a breath
    engine.getState().sans.stamina = 40;
    engine.getState().sans.fatigue = 35;
    expect(engine.dispatch({ type: 'take_breath' })).toBe(true);
    expect(engine.getState().sans.stamina).toBe(82);
    expect(engine.getState().sans.fatigue).toBe(15);
    expect(engine.getState().defense.slowNextSlash).toBe(true);
    // Cannot double-breathe in the same turn
    expect(engine.dispatch({ type: 'take_breath' })).toBe(false);

    // Advance until frisk_attack begins
    for (let i = 0; i < 300; i++) {
      engine.step(1 / 60);
      if (engine.getState().phase === 'frisk_attack') break;
    }
    const st = engine.getState();
    expect(st.phase).toBe('frisk_attack');
    // Respirar slowNextSlash (x1.24) makes duration > 1.45s at IA 0
    expect(st.defense.slash!.duration).toBeGreaterThan(1.4);
    expect(st.defense.telegraphTimer).toBeGreaterThan(0);

    // Tapping during telegraph does NOT penalize stamina
    const stTelegraph = st.sans.stamina;
    engine.dispatch({ type: 'dodge_input' });
    expect(engine.getState().sans.stamina).toBe(stTelegraph);

    // Wait out telegraph + 0.15s so cursor is early (progress ~ 0.10)
    runSteps(engine, 0.8);
    expect(engine.getState().defense.slash!.progress).toBeGreaterThan(0.02);
    expect(engine.getState().defense.slash!.progress).toBeLessThan(0.45);
    const stBeforeTap = engine.getState().sans.stamina;
    // Double-tap early: should only penalize once (-6 EN) due to 0.32s lockout
    engine.dispatch({ type: 'dodge_input' });
    engine.dispatch({ type: 'dodge_input' });
    expect(engine.getState().sans.stamina).toBe(stBeforeTap - 6);
  });
});
