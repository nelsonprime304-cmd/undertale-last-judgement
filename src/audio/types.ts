export type VoiceId = 'sans' | 'frisk' | 'chara' | 'gaster' | 'narrator';

export type SfxId =
  | 'bone_throw'
  | 'bone_wall'
  | 'blaster_charge'
  | 'blaster_fire'
  | 'soul_slam'
  | 'soul_blue'
  | 'soul_hurt'
  | 'kr_tick'
  | 'slash_swing'
  | 'slash_feint'
  | 'sans_dodge'
  | 'sans_dodge_perfect'
  | 'sans_hit'
  | 'frisk_heal'
  | 'menu_move'
  | 'menu_select'
  | 'mercy_trap'
  | 'frisk_die'
  | 'reset_glitch'
  | 'last_breath_crack'
  | 'breach_open';

export type MusicMood =
  | 'silent'
  | 'title'
  | 'judgement_calm'
  | 'judgement_active'
  | 'judgement_intense'
  | 'last_breath'
  | 'dunked_on';

export interface AudioController {
  unlock(): void;
  setVolumes(master: number, music: number, sfx: number): void;
  setMusicMood(mood: MusicMood, intensity?: number): void;
  playSfx(id: SfxId, intensity?: number): void;
  playVoice(voice: VoiceId): void;
  stopAll(): void;
}
