import type { AUId, BattleMode, Direction4 } from '../core/types';

/**
 * Contratos de cimientos para el motor de Mapa 2D Amplio (Overworld2D — Fases 2 a 5).
 * Soporta mapas anchos y largos divididos en chunks con capas, colisiones, NPCs,
 * portales entre AUs y encuentros de combate tanto en modo 'sans-pov' como 'classic-soul'.
 */

export interface OverworldMapRef {
  id: string;
  name: string;
  widthTiles: number;
  heightTiles: number;
  phaseTarget: number;
}

export interface TileLayer {
  name: 'ground' | 'decor' | 'walls' | 'overlay';
  tileIds: Uint16Array | number[];
}

export interface MapChunk {
  chunkX: number;
  chunkY: number;
  sizeTiles: number; // ej. 32x32 tiles por chunk
  layers: TileLayer[];
  collisionMask: Uint8Array | number[]; // 0 libre, 1 sólido, 2 trigger
}

export interface WorldEntity {
  id: string;
  kind: 'npc' | 'save-star' | 'interactable' | 'enemy-roam' | 'portal';
  name: string;
  tileX: number;
  tileY: number;
  facing: Direction4;
  spriteId: string;
  dialogueId?: string;
  encounterId?: string;
}

export interface PortalTrigger {
  id: string;
  fromMapId: string;
  tileX: number;
  tileY: number;
  widthTiles: number;
  heightTiles: number;
  targetAuId: AUId;
  targetMapId: string;
  targetSpawnX: number;
  targetSpawnY: number;
  requiresBreachId?: string;
}

export interface EncounterZone {
  id: string;
  bounds: { x: number; y: number; w: number; h: number };
  battleMode: BattleMode;
  enemyIds: string[];
  stepChance: number;
}

export interface OverworldMap2D {
  id: string;
  auId: AUId;
  name: string;
  tileSizePx: number;
  widthTiles: number;
  heightTiles: number;
  chunkSizeTiles: number;
  ambientTrackId: string;
  spawnTile: { x: number; y: number };
  chunks: MapChunk[];
  entities: WorldEntity[];
  portals: PortalTrigger[];
  encounterZones: EncounterZone[];
}
