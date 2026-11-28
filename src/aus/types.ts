import type { AUId, BattleMode } from '../core/types';
import type { OverworldMapRef } from '../overworld/types';

export interface AUPaletteOverrides {
  accentPrimary: string;
  accentSecondary: string;
  corridorGlow: string;
  crackColor: string;
}

export interface AULoreEntry {
  id: string;
  title: string;
  unlockHint: string;
  body: string[];
  auId: AUId;
  corrupted?: boolean;
}

export interface AUDefinition {
  id: AUId;
  name: string;
  subtitle: string;
  code: string;
  phaseTarget: number;
  playableNow: boolean;
  supportedBattleModes: BattleMode[];
  defaultBattleMode: BattleMode;
  teaserDescription: string;
  connectionToMain: string;
  palette: AUPaletteOverrides;
  assetPackId: string;
  overworldMaps: OverworldMapRef[];
  breachCondition: string;
  loreEntries: AULoreEntry[];
}
