import type { SandboxConfig, TimelineSaveData, UserSettings } from './types';

const STORAGE_KEY = 'ut_last_judgement_save_v1';

export const DEFAULT_SETTINGS: UserSettings = {
  visualTheme: 'corridor-lit',
  masterVolume: 0.72,
  musicVolume: 0.62,
  sfxVolume: 0.85,
  crtEffect: false,
  showInstinctPanel: true,
  forceTouchHud: false,
  screenShake: true,
};

export const DEFAULT_SANDBOX_CONFIG: SandboxConfig = {
  friskMaxHp: 92,
  friskLv: 19,
  initialAiLevel: 2,
  infiniteStamina: false,
  startInLastBreath: false,
  allowItems: true,
  allowMercyTrap: true,
  boxWidth: 340,
  boxHeight: 176,
  turnDurationSec: 8.0,
  friskSpeedMultiplier: 1.0,
};

function isTouchOrCompactViewport(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const hasTouch =
      'ontouchstart' in window ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
    const narrow = window.innerWidth > 0 && window.innerWidth <= 820;
    return coarse || hasTouch || narrow;
  } catch {
    return false;
  }
}

export function createDefaultSaveData(): TimelineSaveData {
  const defaultInstinct = !isTouchOrCompactViewport();
  return {
    version: 1,
    metrics: {
      totalResets: 0,
      friskKills: 0,
      sansDeaths: 0,
      dunkedOnCount: 0,
      perfectDodges: 0,
      lastBreathTriggered: 0,
      lastBreathVictories: 0,
      highestRoundReached: 1,
      temporalTension: 0,
      funValue: Math.floor(Math.random() * 100) + 1,
      breach01Unlocked: false,
      loreEntriesUnlocked: ['lt000-corridor'],
    },
    settings: {
      ...DEFAULT_SETTINGS,
      showInstinctPanel: defaultInstinct,
    },
    aiMemoryJson: null,
    customPatternsJson: null,
  };
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadTimelineSave(): TimelineSaveData {
  const fallback = createDefaultSaveData();
  const storage = getStorage();
  if (!storage) return fallback;

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<TimelineSaveData>;
    return {
      version: 1,
      metrics: {
        ...fallback.metrics,
        ...(parsed.metrics ?? {}),
        loreEntriesUnlocked: Array.isArray(parsed.metrics?.loreEntriesUnlocked)
          ? parsed.metrics.loreEntriesUnlocked
          : fallback.metrics.loreEntriesUnlocked,
      },
      settings: {
        ...fallback.settings,
        ...(parsed.settings ?? {}),
      },
      aiMemoryJson: typeof parsed.aiMemoryJson === 'string' ? parsed.aiMemoryJson : null,
      customPatternsJson: typeof parsed.customPatternsJson === 'string' ? parsed.customPatternsJson : null,
    };
  } catch {
    return fallback;
  }
}

export function saveTimelineSave(data: TimelineSaveData): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Silenciar errores de cuota privada
  }
}

export function resetTimelineSave(): TimelineSaveData {
  const fresh = createDefaultSaveData();
  saveTimelineSave(fresh);
  return fresh;
}
