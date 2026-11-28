import type { AUId } from '../core/types';
import type { AUDefinition, AULoreEntry } from './types';
import { CLASSIC_LT000_AU } from './classic/index';

const ROADMAP_AUS: AUDefinition[] = [
  CLASSIC_LT000_AU,
  {
    id: 'au-last-breath',
    name: 'Undertale: Last Breath',
    subtitle: 'Brecha #01 — La Mano en la Grieta',
    code: 'AU-LB1',
    phaseTarget: 2,
    playableNow: false,
    supportedBattleModes: ['sans-pov', 'classic-soul'],
    defaultBattleMode: 'sans-pov',
    teaserDescription:
      'Una rama nacida directamente de tu Último Aliento: el Dr. G. interviene desde el vacío gris, desatando múltiples fases con el corredor hecho pedazos.',
    connectionToMain:
      'Se abre inmediatamente al sobrevivir o culminar la fase de Último Aliento en LT-000.',
    palette: {
      accentPrimary: '#ffffff',
      accentSecondary: '#ff3b3b',
      corridorGlow: '#a8b5c8',
      crackColor: '#ff4848',
    },
    assetPackId: 'pack-last-breath',
    overworldMaps: [
      { id: 'map-lb-fractured-hall', name: 'Corredor Fracturado', widthTiles: 110, heightTiles: 20, phaseTarget: 2 },
    ],
    breachCondition: 'Desencadenar la fase de Último Aliento en LT-000.',
    loreEntries: [],
  },
  {
    id: 'au-dusttale',
    name: 'Dusttale',
    subtitle: 'Brecha #02 — Nieve y Polvo (Mapa 2D Snowdin)',
    code: 'AU-DST',
    phaseTarget: 4,
    playableNow: false,
    supportedBattleModes: ['sans-pov', 'classic-soul'],
    defaultBattleMode: 'sans-pov',
    teaserDescription:
      'Después de cientos de rutas genocidas, este Sans decide adelantar al humano y recolectar LV recorriendo un Snowdin 2D completo perseguido por recuerdos de su hermano.',
    connectionToMain:
      'Sus cenizas heladas se filtran por los ventanales de LT-000 cuando superas los 4 Resets.',
    palette: {
      accentPrimary: '#ff2b5e',
      accentSecondary: '#58b8ff',
      corridorGlow: '#6e7b9e',
      crackColor: '#d92659',
    },
    assetPackId: 'pack-dusttale',
    overworldMaps: [
      { id: 'map-dust-snowdin', name: 'Snowdin de Ceniza (Extenso 2D)', widthTiles: 180, heightTiles: 120, phaseTarget: 4 },
    ],
    breachCondition: 'Acumular 5+ muertes de Frisk y abrir la Brecha #01 (Fase 4).',
    loreEntries: [],
  },
  {
    id: 'au-underfell',
    name: 'Underfell',
    subtitle: 'Brecha #03 — Ley Carmesí (Modo Clásico + POV)',
    code: 'AU-UFL',
    phaseTarget: 3,
    playableNow: false,
    supportedBattleModes: ['classic-soul', 'sans-pov'],
    defaultBattleMode: 'classic-soul',
    teaserDescription:
      'Un Subsuelo brutal donde matar o morir es ley absoluta. Incluye modo jugable estilo Undertale original controlando el Alma.',
    connectionToMain:
      'Los pilares del Corredor parpadean en rojo carmesí cuando la agresión de Frisk alcanza nivel Chara.',
    palette: {
      accentPrimary: '#ff2424',
      accentSecondary: '#ffd026',
      corridorGlow: '#9e1920',
      crackColor: '#ff3030',
    },
    assetPackId: 'pack-underfell',
    overworldMaps: [
      { id: 'map-uf-ruins-snowdin', name: 'Frontera Carmesí', widthTiles: 140, heightTiles: 80, phaseTarget: 3 },
    ],
    breachCondition: 'Próximamente en Fase 3 (Motor Modo Clásico).',
    loreEntries: [],
  },
  {
    id: 'au-underswap-disbelief',
    name: 'Underswap / Disbelief',
    subtitle: 'Brecha #04 — La Bufanda Naranja',
    code: 'AU-DIS',
    phaseTarget: 3,
    playableNow: false,
    supportedBattleModes: ['classic-soul', 'sans-pov'],
    defaultBattleMode: 'classic-soul',
    teaserDescription:
      'Roles invertidos y el arco más desgarrador: Papyrus se planta en el Corredor con huesos naranjas y determinación rota cuando su hermano ya no está.',
    connectionToMain:
      'Ecos de una risa distante resuenan cuando tu Estamina cae por debajo del 15%.',
    palette: {
      accentPrimary: '#ff9628',
      accentSecondary: '#46d1ff',
      corridorGlow: '#f5a642',
      crackColor: '#ff8a1f',
    },
    assetPackId: 'pack-disbelief',
    overworldMaps: [
      { id: 'map-dis-corridor', name: 'Corredor Invertido', widthTiles: 100, heightTiles: 22, phaseTarget: 3 },
    ],
    breachCondition: 'Próximamente en Fase 3.',
    loreEntries: [],
  },
  {
    id: 'au-horrortale',
    name: 'Horrortale',
    subtitle: 'Brecha #05 — El Núcleo Apagado',
    code: 'AU-HRT',
    phaseTarget: 4,
    playableNow: false,
    supportedBattleModes: ['classic-soul'],
    defaultBattleMode: 'classic-soul',
    teaserDescription:
      'Años después de una ruta neutral rota, el hambre devora Snowdin. Exploración 2D tensa con gestión de recursos y persecuciones.',
    connectionToMain:
      'Aparece en lecturas corruptas cuando el valor FUN cae en rangos oscuros.',
    palette: {
      accentPrimary: '#d91e2a',
      accentSecondary: '#7e908a',
      corridorGlow: '#3d282c',
      crackColor: '#b3121c',
    },
    assetPackId: 'pack-horrortale',
    overworldMaps: [
      { id: 'map-horror-snowdin', name: 'Bosque Hambriento (2D)', widthTiles: 160, heightTiles: 110, phaseTarget: 4 },
    ],
    breachCondition: 'Próximamente en Fase 4.',
    loreEntries: [],
  },
  {
    id: 'au-xtale',
    name: 'X-Tale / Underverse',
    subtitle: 'Brecha #06 — OVERWRITE y el Nexo',
    code: 'AU-XTL',
    phaseTarget: 5,
    playableNow: false,
    supportedBattleModes: ['sans-pov', 'classic-soul'],
    defaultBattleMode: 'sans-pov',
    teaserDescription:
      'La convergencia final: portales de tinta, hilos azules de Error y el botón púrpura OVERWRITE reescribiendo reglas de combate en vivo.',
    connectionToMain:
      'Cuando todas las brechas se alinean, la Instancia Principal LT-000 se revela como la piedra angular del Nexo.',
    palette: {
      accentPrimary: '#b84dff',
      accentSecondary: '#38e8ff',
      corridorGlow: '#d7dde8',
      crackColor: '#c06bff',
    },
    assetPackId: 'pack-xtale',
    overworldMaps: [
      { id: 'map-xtale-nexus', name: 'Doodle Sphere & Anti-Void', widthTiles: 200, heightTiles: 140, phaseTarget: 5 },
    ],
    breachCondition: 'Próximamente en Fase 5 (Convergencia Multiversal + AU Packs).',
    loreEntries: [],
  },
];

export class AURegistry {
  private map = new Map<AUId, AUDefinition>();

  constructor(initial: AUDefinition[] = ROADMAP_AUS) {
    for (const def of initial) {
      this.map.set(def.id, def);
    }
  }

  register(def: AUDefinition): void {
    this.map.set(def.id, def);
  }

  get(id: AUId): AUDefinition {
    const found = this.map.get(id);
    if (!found) {
      throw new Error(`AU no registrado: ${id}`);
    }
    return found;
  }

  listAll(): AUDefinition[] {
    return Array.from(this.map.values());
  }

  listPlayable(): AUDefinition[] {
    return this.listAll().filter((au) => au.playableNow);
  }

  listAllLore(): AULoreEntry[] {
    return this.listAll().flatMap((au) => au.loreEntries);
  }
}

export const auRegistry = new AURegistry();
