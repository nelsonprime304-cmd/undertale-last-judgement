import type { Direction4 } from './types';
import type { SfxId, VoiceId } from '../audio/types';

export interface GameEventMap {
  sfx: { id: SfxId; intensity?: number };
  voice: { voice: VoiceId };
  dialogue: { speaker: 'sans' | 'frisk' | 'chara' | 'gaster' | 'narrator'; text: string; glitch?: boolean };
  screenShake: { intensity: number; duration: number };
  flash: { color: string; duration: number };
  friskDamaged: { amount: number; krAdded: number; x: number; y: number };
  friskKilled: { resetCount: number; dunkedOn: boolean };
  sansDodge: { perfect: boolean; staminaLeft: number };
  sansHit: { lethal: boolean; triggerLastBreath: boolean };
  soulSlam: { direction: Direction4 };
  lastBreathStart: { tension: number };
  breachUnlocked: { breachId: string; title: string };
  loreUnlocked: { entryId: string; title: string };
}

type Listener<T> = (payload: T) => void;

export class EventBus {
  private listeners = new Map<keyof GameEventMap, Set<Listener<unknown>>>();

  on<K extends keyof GameEventMap>(event: K, fn: Listener<GameEventMap[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn as Listener<unknown>);
    return () => {
      set?.delete(fn as Listener<unknown>);
    };
  }

  emit<K extends keyof GameEventMap>(event: K, payload: GameEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      (fn as Listener<GameEventMap[K]>)(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
