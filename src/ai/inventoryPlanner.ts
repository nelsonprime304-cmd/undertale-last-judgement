import type { FriskInventoryItem, FriskItemId } from './types';

const CANONICAL_ITEM_TEMPLATES: ReadonlyArray<Readonly<FriskInventoryItem>> = [
  {
    id: 'butterscotch_pie',
    name: 'Tarta de Caramelo y Canela',
    heal: 92,
    count: 1,
  },
  {
    id: 'instant_noodles',
    name: 'Fideos Instantáneos',
    heal: 90,
    count: 1,
  },
  {
    id: 'face_steak',
    name: 'Filete con Cara',
    heal: 60,
    count: 1,
  },
  {
    id: 'legendary_hero',
    name: 'Héroe Legendario',
    heal: 40,
    count: 3,
    atkBonus: 4,
  },
  {
    id: 'snowman_piece',
    name: 'Trozo de Muñeco de Nieve',
    heal: 45,
    count: 2,
  },
];

export function createCanonicalFriskInventory(): FriskInventoryItem[] {
  return CANONICAL_ITEM_TEMPLATES.map((item) => ({
    id: item.id,
    name: item.name,
    heal: item.heal,
    count: item.count,
    ...(item.atkBonus !== undefined ? { atkBonus: item.atkBonus } : {}),
  }));
}

/**
 * Escala el inventario curativo de Frisk según la ronda de Juicio para dar respiro
 * en los primeros intentos: Ronda 1 = 3 objetos, Rondas 2–3 = 5 objetos, Ronda 4+ = 8 canónicos.
 */
export function createInventoryForRound(roundNumber?: number): FriskInventoryItem[] {
  if (roundNumber === undefined || roundNumber >= 4) {
    return createCanonicalFriskInventory();
  }

  const pick = (id: FriskItemId, count: number): FriskInventoryItem => {
    const tpl = CANONICAL_ITEM_TEMPLATES.find((item) => item.id === id)!;
    return {
      id: tpl.id,
      name: tpl.name,
      heal: tpl.heal,
      count,
      ...(tpl.atkBonus !== undefined ? { atkBonus: tpl.atkBonus } : {}),
    };
  };

  if (roundNumber <= 1) {
    return [
      pick('face_steak', 1),
      pick('legendary_hero', 1),
      pick('snowman_piece', 1),
    ];
  }

  // Rondas 2–3: 5 objetos sin Tarta ni Fideos completos todavía
  return [
    pick('face_steak', 1),
    pick('legendary_hero', 2),
    pick('snowman_piece', 2),
  ];
}

/**
 * Planificador táctico del inventario canónico de Frisk.
 * Evita desperdiciar curaciones masivas (Tarta / Fideos) por rasguños menores
 * y evalúa tanto el HP visible como el veneno KARMA (KR) pendiente.
 */
export class InventoryPlanner {
  private items: FriskInventoryItem[];

  constructor() {
    this.items = createCanonicalFriskInventory();
  }

  public reset(roundNumber?: number): void {
    this.items = createInventoryForRound(roundNumber);
  }

  public getItems(): FriskInventoryItem[] {
    return this.items.map((item) => ({
      id: item.id,
      name: item.name,
      heal: item.heal,
      count: item.count,
      ...(item.atkBonus !== undefined ? { atkBonus: item.atkBonus } : {}),
    }));
  }

  public getTotalRemaining(): number {
    let total = 0;
    for (const item of this.items) {
      total += Math.max(0, item.count);
    }
    return total;
  }

  public hasItem(itemId: FriskItemId): boolean {
    const found = this.items.find((item) => item.id === itemId);
    return Boolean(found && found.count > 0);
  }

  private getAvailableItem(itemId: FriskItemId): FriskInventoryItem | null {
    const found = this.items.find((item) => item.id === itemId && item.count > 0);
    if (!found) return null;
    return {
      id: found.id,
      name: found.name,
      heal: found.heal,
      count: found.count,
      ...(found.atkBonus !== undefined ? { atkBonus: found.atkBonus } : {}),
    };
  }

  public consume(itemId: FriskItemId): FriskInventoryItem | null {
    const target = this.items.find((item) => item.id === itemId);
    if (!target || target.count <= 0) {
      return null;
    }
    target.count -= 1;
    return {
      id: target.id,
      name: target.name,
      heal: target.heal,
      count: target.count,
      ...(target.atkBonus !== undefined ? { atkBonus: target.atkBonus } : {}),
    };
  }

  /**
   * Decide estratégicamente si Frisk debe gastar un turno curándose y qué objeto usar.
   * Devuelve `null` si prefiere atacar y conservar sus objetos.
   */
  public chooseBestHealItem(
    hp: number,
    maxHp: number,
    kr: number,
    aiTier: number,
    turnsElapsed: number
  ): FriskInventoryItem | null {
    const safeMaxHp = Math.max(1, maxHp);
    const clampedHp = Math.max(0, Math.min(safeMaxHp, hp));
    const clampedKr = Math.max(0, kr);
    const clampedTier = Math.max(0, Math.min(10, aiTier));
    const available = this.items.filter((item) => item.count > 0);

    if (available.length === 0) {
      return null;
    }

    // A mayor nivel de IA, Frisk estima con mayor precisión cuánto daño real terminará drenando el KR.
    const krWeight = 0.48 + clampedTier * 0.047;
    const effectiveHp = Math.max(1, clampedHp - clampedKr * krWeight);
    const rawDeficit = Math.max(0, safeMaxHp - clampedHp);
    const effectiveDeficit = Math.max(rawDeficit, safeMaxHp - effectiveHp);
    const hpRatio = clampedHp / safeMaxHp;
    const effectiveRatio = effectiveHp / safeMaxHp;

    // Nunca desperdicia curaciones con poca pérdida de vida.
    if (effectiveDeficit < 26 && effectiveHp > safeMaxHp * 0.42) {
      return null;
    }

    const isCriticalEmergency =
      effectiveHp <= Math.max(18, safeMaxHp * 0.22) ||
      clampedHp <= Math.max(22, safeMaxHp * 0.25) ||
      effectiveDeficit >= safeMaxHp * 0.76;

    const isHighDanger =
      effectiveHp <= safeMaxHp * 0.36 ||
      effectiveDeficit >= safeMaxHp * 0.56 ||
      (clampedKr >= 18 && hpRatio <= 0.58);

    // En niveles altos de IA, Frisk apura más su vida antes de curarse salvo emergencia real.
    const mediumHealThresholdRatio = clampedTier >= 6 ? 0.48 : clampedTier >= 3 ? 0.53 : 0.58;
    const wantsMediumHeal =
      effectiveRatio <= mediumHealThresholdRatio && effectiveDeficit >= 32;

    if (!isCriticalEmergency && !isHighDanger && !wantsMediumHeal) {
      return null;
    }

    const pie = this.getAvailableItem('butterscotch_pie');
    const noodles = this.getAvailableItem('instant_noodles');
    const steak = this.getAvailableItem('face_steak');
    const snowman = this.getAvailableItem('snowman_piece');
    const hero = this.getAvailableItem('legendary_hero');

    // 1. Emergencia grave: usar curaciones completas, reservando la Tarta como último as si quedan Fideos.
    if (isCriticalEmergency) {
      if (noodles && (effectiveDeficit >= 66 || !steak)) {
        return noodles;
      }
      if (pie && (effectiveHp <= Math.max(16, safeMaxHp * 0.2) || effectiveDeficit >= 72 || (!noodles && !steak))) {
        return pie;
      }
      if (steak) return steak;
      if (snowman) return snowman;
      if (hero) return hero;
      return noodles ?? pie ?? null;
    }

    // 2. Peligro alto (déficit ~50-70 HP): prioriza Filete con Cara (+60), luego curas medianas.
    if (isHighDanger) {
      if (steak && effectiveDeficit >= 48) {
        return steak;
      }
      if (snowman && effectiveDeficit >= 40) {
        return snowman;
      }
      if (hero) {
        return hero;
      }
      if (steak) {
        return steak;
      }
      // Solo toca Fideos o Tarta aquí si no quedan objetos menores y la situación realmente aprieta.
      if (effectiveHp <= safeMaxHp * 0.3 || effectiveDeficit >= 64) {
        return noodles ?? pie ?? null;
      }
      return null;
    }

    // 3. Curación táctica estándar (déficit ~32-49 HP): nunca desperdiciar Tarta ni Fideos.
    if (hero && (effectiveDeficit <= 44 || turnsElapsed <= 6)) {
      return hero;
    }
    if (snowman) {
      return snowman;
    }
    if (hero) {
      return hero;
    }
    if (steak && (effectiveDeficit >= 46 || effectiveHp <= safeMaxHp * 0.38)) {
      return steak;
    }

    // Si solo quedan Tarta o Fideos, espera a que sea una emergencia grave.
    return null;
  }
}
