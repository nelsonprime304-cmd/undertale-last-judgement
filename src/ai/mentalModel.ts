import type { AdaptationEntry, AttackFamily, FriskMentalPhase } from './types';

export interface MentalEvaluationInput {
  roundNumber: number;
  turnNumber: number;
  sansFatigue: number; // 0..100
  friskHpRatio: number; // 0..1
  aiTier: number; // 0..10
  lastBreathActive: boolean;
}

export interface MentalAssessment {
  phase: FriskMentalPhase;
  label: string;
  trustsMercy: boolean;
  expectsMenuAttack: boolean;
  feintProbability: number;
  doubleSlashReady: boolean;
}

const MENTAL_PHASE_LABELS: Record<FriskMentalPhase, string> = {
  calm: 'Sereno',
  focused: 'Concentrado',
  frustrated: 'Frustrado',
  determined: 'Determinado',
  chara: 'Mirada Vacía (CHARA)',
};

const FAMILY_COUNTER_HINTS: Record<AttackFamily, string> = {
  blaster_cardinal:
    'Predice tus Gaster Blasters cardinales; prueba ángulos diagonales o mezcla Soul Slam + Hueso Naranja.',
  blaster_diagonal:
    'Ya anticipa tus Blasters diagonales; acorrálalo con huesos bajos + rayo horizontal rápido.',
  bone_white_low:
    'Salta tus huesos bajos por reflejo; alterna huesos altos o mete un Hueso Azul al aterrizar.',
  bone_white_high:
    'Se agacha bajo tus huesos altos; combínalos con Soul Slam al techo o barrido de suelo.',
  bone_blue:
    'Frena en seco ante tus Huesos Azules; lanza un Hueso Naranja justo detrás para romper su ritmo.',
  bone_orange:
    'Atraviesa tus Huesos Naranjas sin dudar; corta su inercia con un Hueso Azul sorpresa.',
  soul_slam:
    'Espera el Soul Slam para saltar al instante; varía la pared de impacto o retrasa el hueso.',
  menu_sabotage:
    'Ya vigila el menú entre turnos; no gastes estamina de más ahí, castígalo al volver a la caja.',
  mercy_trap:
    'Ya no confía en PERDONAR; ahorra esa estamina y presiona con combinaciones de color.',
  custom_pattern:
    'Memorizó tu patrón personalizado; altera los tiempos o improvisa golpes manuales entre fases.',
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Modelo psicológico de Frisk a lo largo de la batalla y entre resets.
 * Controla la progresión emocional, confianza en PERDONAR, vigilancia del menú,
 * fintas, Doble Tajo y pistas tácticas para el panel "Instinto de Sans".
 */
export class MentalModel {
  public resetsRemembered = 0;
  public trustsMercy = true;
  public menuAttacksObserved = 0;

  public reset(): void {
    this.resetsRemembered = 0;
    this.trustsMercy = true;
    this.menuAttacksObserved = 0;
  }

  public get expectsMenuAttack(): boolean {
    return this.menuAttacksObserved >= 2;
  }

  public recordReset(): void {
    this.resetsRemembered += 1;
  }

  public recordMenuSabotage(hit: boolean): void {
    // Si logra golpearlo en el menú, Frisk se pone en alerta de inmediato;
    // si falla, al segundo intento ya sabe que el menú no es seguro.
    this.menuAttacksObserved += hit ? 2 : 1;
  }

  public recordMercyTrapResult(dunkedOn: boolean): void {
    if (dunkedOn) {
      this.trustsMercy = false;
    }
  }

  public getPhaseLabel(phase: FriskMentalPhase): string {
    return MENTAL_PHASE_LABELS[phase];
  }

  public computePhase(input: MentalEvaluationInput): FriskMentalPhase {
    const round = Math.max(1, input.roundNumber);
    const turn = Math.max(0, input.turnNumber);
    const fatigue = clamp(input.sansFatigue, 0, 100);
    const hpRatio = clamp(input.friskHpRatio, 0, 1);
    const aiTier = clamp(input.aiTier, 0, 10);

    if (
      input.lastBreathActive ||
      this.resetsRemembered >= 4 ||
      aiTier >= 8.5 ||
      (round >= 4 && (fatigue >= 65 || turn >= 7))
    ) {
      return 'chara';
    }

    if (
      this.resetsRemembered >= 3 ||
      aiTier >= 6.4 ||
      fatigue >= 72 ||
      (round >= 3 && (turn >= 4 || fatigue >= 50))
    ) {
      return 'determined';
    }

    if (
      this.resetsRemembered >= 2 ||
      aiTier >= 4.0 ||
      (round >= 2 && (turn >= 3 || hpRatio <= 0.52)) ||
      (turn >= 6 && hpRatio <= 0.68)
    ) {
      return 'frustrated';
    }

    if (
      this.resetsRemembered >= 1 ||
      round >= 2 ||
      turn >= 3 ||
      aiTier >= 1.8 ||
      hpRatio <= 0.72
    ) {
      return 'focused';
    }

    return 'calm';
  }

  public computeFeintProbability(
    phase: FriskMentalPhase,
    aiTier: number,
    sansFatigue: number
  ): number {
    const tier = clamp(aiTier, 0, 10);
    const fatigue = clamp(sansFatigue, 0, 100);

    if (phase === 'calm' && tier < 2.2) {
      return 0;
    }

    let base = 0;
    switch (phase) {
      case 'calm':
        base = 0.04;
        break;
      case 'focused':
        base = 0.14;
        break;
      case 'frustrated':
        base = 0.27;
        break;
      case 'determined':
        base = 0.42;
        break;
      case 'chara':
        base = 0.56;
        break;
    }

    const tierBonus = tier * 0.022;
    const resetBonus = Math.min(0.1, this.resetsRemembered * 0.025);
    const fatigueBonus = fatigue >= 60 ? 0.05 : 0;

    return clamp(Number((base + tierBonus + resetBonus + fatigueBonus).toFixed(2)), 0, 0.75);
  }

  public isDoubleSlashReady(
    roundNumber: number,
    sansFatigue: number,
    phase: FriskMentalPhase,
    aiTier: number
  ): boolean {
    return (
      roundNumber >= 3 ||
      sansFatigue >= 62 ||
      phase === 'determined' ||
      phase === 'chara' ||
      aiTier >= 7.2
    );
  }

  public evaluate(input: MentalEvaluationInput): MentalAssessment {
    const phase = this.computePhase(input);
    return {
      phase,
      label: this.getPhaseLabel(phase),
      trustsMercy: this.trustsMercy,
      expectsMenuAttack: this.expectsMenuAttack,
      feintProbability: this.computeFeintProbability(phase, input.aiTier, input.sansFatigue),
      doubleSlashReady: this.isDoubleSlashReady(
        input.roundNumber,
        input.sansFatigue,
        phase,
        input.aiTier
      ),
    };
  }

  /**
   * Construye una pista táctica concisa en español para el panel "Instinto de Sans".
   */
  public buildTacticalHint(params: {
    topAdaptations: AdaptationEntry[];
    hottestZoneLabel: string;
    assessment: MentalAssessment;
    lastBreathActive: boolean;
  }): string {
    const { topAdaptations, hottestZoneLabel, assessment, lastBreathActive } = params;

    if (lastBreathActive) {
      return 'Fase de Último Aliento: encadena cortes dobles con finta; mezcla Blasters diagonales y Soul Slam sin repetir.';
    }

    const topCombat = topAdaptations.find((entry) => entry.family !== 'mercy_trap');
    const top = topCombat ?? topAdaptations[0];

    if (top && top.recentSpamScore >= 0.65 && top.level >= 28) {
      return `¡Repetición detectada! Lee ${top.label.toLowerCase()} casi sin fallos. ${FAMILY_COUNTER_HINTS[top.family]}`;
    }

    if (top && top.level >= 22) {
      return FAMILY_COUNTER_HINTS[top.family];
    }

    if (assessment.doubleSlashReady) {
      return 'Prepara un Doble Tajo y posibles fintas; mantén reflejos listos tras el primer esquive.';
    }

    if (!assessment.trustsMercy) {
      return 'Ya no caerá en PERDONAR; alterna Hueso Azul y Naranja para romper su posición.';
    }

    if (hottestZoneLabel && hottestZoneLabel !== 'Sin zona crítica aún') {
      return `Empieza a evitar "${hottestZoneLabel}"; ataca desde el flanco opuesto o cambia de color.`;
    }

    return 'Aún está midiendo tu ritmo; alterna Hueso Azul, Hueso Naranja y Blasters para frenar su adaptación.';
  }
}
