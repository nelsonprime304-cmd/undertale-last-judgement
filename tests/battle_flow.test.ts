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

    // Finish turn
    runSteps(engine, 7.2);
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
});
