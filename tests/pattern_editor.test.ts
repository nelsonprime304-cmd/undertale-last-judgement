import { describe, it, expect } from 'vitest';
import { PatternLibrary, computePatternStaminaCost, validatePattern } from '../src/battle/patternEditor';
import { CANON_PRESET_PATTERNS } from '../src/data/presetPatterns';

describe('PatternLibrary and Editor serialization', () => {
  it('loads all 5 canonical presets and validates them cleanly', () => {
    const lib = new PatternLibrary();
    expect(CANON_PRESET_PATTERNS.length).toBe(5);
    expect(lib.listAll().length).toBe(5);

    for (const preset of lib.listAll()) {
      const check = validatePattern(preset);
      expect(check.valid).toBe(true);
      expect(computePatternStaminaCost(preset)).toBeGreaterThanOrEqual(10);
    }
  });

  it('supports creating, saving, exporting, importing, and deleting custom patterns', () => {
    const lib = new PatternLibrary();
    const custom = lib.createBlank('Mi Combo Mortal');
    custom.events.push(
      { id: 'ev-1', timeSec: 0.2, kind: 'soul_slam', edge: 'down' },
      { id: 'ev-2', timeSec: 0.7, kind: 'blaster', normX: 0.5, normY: 0.5, angleDeg: 45 },
      { id: 'ev-3', timeSec: 1.2, kind: 'bone_wave', edge: 'left', boneColor: 'blue', count: 4, speed: 180 },
    );

    const saved = lib.saveCustom(custom);
    expect(saved.author).toBe('player');
    expect(lib.listCustom().length).toBe(1);

    const exported = lib.exportJson(saved.id);
    expect(exported).not.toBeNull();

    const freshLib = new PatternLibrary();
    const imported = freshLib.importJson(exported!);
    expect(imported.ok).toBe(true);
    expect(imported.pattern?.name).toBe('Mi Combo Mortal');
    expect(freshLib.listCustom().length).toBe(1);

    expect(lib.deleteCustom(saved.id)).toBe(true);
    expect(lib.listCustom().length).toBe(0);
  });
});
