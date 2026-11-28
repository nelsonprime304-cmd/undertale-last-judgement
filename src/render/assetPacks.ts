import type { AssetPack } from './types';

export const DEFAULT_ASSET_PACK_ID = 'pack-lt000-default';

const DEFAULT_LT000_PACK: AssetPack = {
  id: DEFAULT_ASSET_PACK_ID,
  name: 'Último Corredor — Pixel Art Artesanal (LT-000)',
  auId: 'lt-000-classic',
  spriteOverrides: {},
  audioOverrides: {},
};

/**
 * Registro central de packs de spritesheets y audio por AU.
 * Permite inyectar overrides externos en Fases 2–5 sin modificar el renderer base.
 */
export class AssetPackRegistry {
  private readonly packs = new Map<string, AssetPack>();
  private activePackId: string = DEFAULT_ASSET_PACK_ID;

  constructor() {
    this.register({
      ...DEFAULT_LT000_PACK,
      spriteOverrides: { ...DEFAULT_LT000_PACK.spriteOverrides },
      audioOverrides: { ...DEFAULT_LT000_PACK.audioOverrides },
    });
  }

  public register(pack: AssetPack): void {
    this.packs.set(pack.id, {
      ...pack,
      spriteOverrides: pack.spriteOverrides ? { ...pack.spriteOverrides } : {},
      audioOverrides: pack.audioOverrides ? { ...pack.audioOverrides } : {},
    });
  }

  public get(id: string): AssetPack | undefined {
    return this.packs.get(id);
  }

  public has(id: string): boolean {
    return this.packs.has(id);
  }

  public list(): AssetPack[] {
    return Array.from(this.packs.values());
  }

  public getActiveId(): string {
    return this.activePackId;
  }

  public getActive(): AssetPack {
    return (
      this.packs.get(this.activePackId) ??
      this.packs.get(DEFAULT_ASSET_PACK_ID) ??
      DEFAULT_LT000_PACK
    );
  }

  public setActive(id: string): boolean {
    if (!this.packs.has(id)) {
      return false;
    }
    this.activePackId = id;
    return true;
  }

  public resolveSprite(
    key: string,
    packId?: string,
  ): HTMLImageElement | HTMLCanvasElement | undefined {
    const target = packId ? this.packs.get(packId) : this.getActive();
    const override = target?.spriteOverrides?.[key];
    if (override) {
      return override;
    }
    if (target && target.id !== DEFAULT_ASSET_PACK_ID) {
      return this.packs.get(DEFAULT_ASSET_PACK_ID)?.spriteOverrides?.[key];
    }
    return undefined;
  }

  public resolveAudio(key: string, packId?: string): string | undefined {
    const target = packId ? this.packs.get(packId) : this.getActive();
    const override = target?.audioOverrides?.[key];
    if (override) {
      return override;
    }
    if (target && target.id !== DEFAULT_ASSET_PACK_ID) {
      return this.packs.get(DEFAULT_ASSET_PACK_ID)?.audioOverrides?.[key];
    }
    return undefined;
  }

  public registerSpriteOverride(
    packId: string,
    key: string,
    source: HTMLImageElement | HTMLCanvasElement,
  ): void {
    const pack = this.packs.get(packId);
    if (!pack) {
      return;
    }
    if (!pack.spriteOverrides) {
      pack.spriteOverrides = {};
    }
    pack.spriteOverrides[key] = source;
  }

  public registerAudioOverride(packId: string, key: string, url: string): void {
    const pack = this.packs.get(packId);
    if (!pack) {
      return;
    }
    if (!pack.audioOverrides) {
      pack.audioOverrides = {};
    }
    pack.audioOverrides[key] = url;
  }
}

export const assetPackRegistry = new AssetPackRegistry();
