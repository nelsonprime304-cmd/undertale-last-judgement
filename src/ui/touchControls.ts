import type { AttackPattern, BattlePhase, BattleState } from '../battle/types';
import type { Direction4 } from '../core/types';
import {
  MENU_SABOTAGE_COST,
  MERCY_OFFER_COST,
  SANS_BREATH_STAMINA_GAIN,
  TOOL_COSTS,
} from '../battle/constants';
import { computePatternStaminaCost } from '../battle/patternEditor';

export interface TouchControlsCallbacks {
  onSoulSlam: (direction: Direction4) => void;
  onDodge: () => void;
  onContinue: () => void;
  onSabotageMenu: () => void;
  onOfferMercy: () => void;
  onTakeBreath: () => void;
  onCastPattern: () => void;
  onSelectPattern: (patternId: string) => void;
}

export function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const hasTouch =
      'ontouchstart' in window ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
    return coarse || hasTouch;
  } catch {
    return false;
  }
}

export function isCompactTouchViewport(forceTouchHud = false): boolean {
  if (forceTouchHud) return true;
  if (detectTouchDevice()) return true;
  if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth <= 820) {
    return true;
  }
  return false;
}

function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

type TouchPanelMode = 'continue' | 'dodge' | 'sabotage' | 'sans_turn' | 'status';

function phaseToTouchMode(phase: BattlePhase): TouchPanelMode {
  switch (phase) {
    case 'intro':
    case 'mercy_offer':
    case 'frisk_dead':
    case 'last_breath_cinematic':
      return 'continue';
    case 'frisk_attack':
      return 'dodge';
    case 'frisk_menu':
      return 'sabotage';
    case 'sans_turn':
      return 'sans_turn';
    default:
      return 'status';
  }
}

/**
 * Panel táctil contextual unificado (#touch-controls-mount).
 * Muestra solo los controles relevantes a la fase actual para eliminar sobrecarga visual en móvil:
 * - intro/mercy/frisk_dead/cinemática -> botón grande CONTINUAR
 * - frisk_attack -> botón gigante ¡ESQUIVAR!
 * - frisk_menu -> botón gigante SABOTEAR MENÚ
 * - sans_turn -> cruceta Soul Slam + selector/lanzar PATRÓN + PERDÓN + RESPIRAR
 */
export class TouchControlsUI {
  readonly rootEl: HTMLDivElement;

  private readonly continuePane: HTMLDivElement;
  private readonly continueBtn: HTMLButtonElement;
  private readonly continueSubEl: HTMLSpanElement;

  private readonly dodgePane: HTMLDivElement;
  private readonly dodgeBtn: HTMLButtonElement;
  private readonly dodgeMainEl: HTMLSpanElement;
  private readonly dodgeSubEl: HTMLSpanElement;

  private readonly sabotagePane: HTMLDivElement;
  private readonly sabotageBtn: HTMLButtonElement;
  private readonly sabotageSubEl: HTMLSpanElement;

  private readonly sansTurnPane: HTMLDivElement;
  private readonly dpadButtons = new Map<Direction4, HTMLButtonElement>();
  private readonly patternSelect: HTMLSelectElement;
  private readonly patternBtn: HTMLButtonElement;
  private readonly mercyBtn: HTMLButtonElement;
  private readonly breathBtn: HTMLButtonElement;

  private readonly statusPane: HTMLDivElement;
  private readonly statusTextEl: HTMLDivElement;

  private visible = false;
  private currentMode: TouchPanelMode | null = null;
  private lastDodgeMain = '';
  private lastDodgeSub = '';
  private lastPatternsSig = '';
  private lastSelectedPatternId = '';

  constructor(
    container: HTMLElement,
    private readonly cb: TouchControlsCallbacks,
  ) {
    this.rootEl = createEl('div', 'touch-hud-layer hidden');
    this.rootEl.style.userSelect = 'none';
    this.rootEl.setAttribute('aria-label', 'Controles táctiles de combate');
    this.rootEl.addEventListener('contextmenu', (e) => e.preventDefault());

    // 1. Panel CONTINUAR (intro / frisk_dead / mercy_offer / last_breath_cinematic)
    this.continuePane = createEl('div', 'touch-phase-row hidden');
    this.continueBtn = createEl('button', 'touch-btn touch-cta-big touch-continue-btn');
    this.continueBtn.type = 'button';
    this.continueBtn.setAttribute('aria-label', 'Continuar diálogo o escena');
    const contMain = createEl('span', '', '▶ CONTINUAR');
    this.continueSubEl = createEl('span', '', 'Toca para avanzar');
    this.continueSubEl.style.fontSize = '11px';
    this.continueSubEl.style.opacity = '0.85';
    this.continueBtn.append(contMain, this.continueSubEl);
    this.bindImmediatePress(this.continueBtn, () => this.cb.onContinue());
    this.continuePane.append(this.continueBtn);

    // 2. Panel DEFENSA (frisk_attack): botón gigante ¡ESQUIVAR!
    this.dodgePane = createEl('div', 'touch-phase-row hidden');
    this.dodgeBtn = createEl('button', 'touch-btn touch-dodge-btn');
    this.dodgeBtn.type = 'button';
    this.dodgeBtn.setAttribute('aria-label', 'Esquivar tajo de Frisk');
    this.dodgeMainEl = createEl('span', '', '¡ESQUIVAR!');
    this.dodgeSubEl = createEl('span', '', 'Espera la zona verde/dorada');
    this.dodgeSubEl.style.fontSize = '11px';
    this.dodgeSubEl.style.opacity = '0.9';
    this.dodgeBtn.append(this.dodgeMainEl, this.dodgeSubEl);
    this.bindImmediatePress(this.dodgeBtn, () => this.cb.onDodge());
    this.dodgePane.append(this.dodgeBtn);

    // 3. Panel SABOTAJE (frisk_menu): botón gigante SABOTEAR MENÚ
    this.sabotagePane = createEl('div', 'touch-phase-row hidden');
    this.sabotageBtn = createEl('button', 'touch-btn touch-cta-big touch-sabotage-btn');
    this.sabotageBtn.type = 'button';
    this.sabotageBtn.setAttribute('aria-label', 'Sabotear Menú de Frisk');
    const sabMain = createEl('span', '', '🦴 SABOTEAR MENÚ');
    this.sabotageSubEl = createEl('span', '', `${MENU_SABOTAGE_COST} EN · Toca rápido para lanzar huesos`);
    this.sabotageSubEl.style.fontSize = '11px';
    this.sabotageBtn.append(sabMain, this.sabotageSubEl);
    this.bindImmediatePress(this.sabotageBtn, () => this.cb.onSabotageMenu());
    this.sabotagePane.append(this.sabotageBtn);

    // 4. Panel TURNO DE SANS: Cruceta 4D Soul Slam + Selector/Botón Patrón + Perdón + Respirar
    this.sansTurnPane = createEl('div', 'touch-phase-row hidden');

    const leftGroup = createEl('div', 'touch-pad-group');
    const slamTitle = createEl('span', '', 'SOUL SLAM');
    slamTitle.style.fontSize = '10px';
    slamTitle.style.letterSpacing = '0.08em';
    slamTitle.style.textAlign = 'center';
    slamTitle.style.color = '#28d8ff';

    const dpad = createEl('div', 'touch-dpad');
    const dirs: readonly {
      dir: Direction4;
      symbol: string;
      col: string;
      row: string;
      aria: string;
    }[] = [
      { dir: 'up', symbol: '↑', col: '2', row: '1', aria: 'Soul Slam Arriba' },
      { dir: 'left', symbol: '←', col: '1', row: '2', aria: 'Soul Slam Izquierda' },
      { dir: 'right', symbol: '→', col: '3', row: '2', aria: 'Soul Slam Derecha' },
      { dir: 'down', symbol: '↓', col: '2', row: '3', aria: 'Soul Slam Abajo' },
    ];

    for (const item of dirs) {
      const btn = createEl('button', 'touch-btn', item.symbol);
      btn.type = 'button';
      btn.style.gridColumn = item.col;
      btn.style.gridRow = item.row;
      btn.setAttribute('aria-label', item.aria);
      this.bindImmediatePress(btn, () => this.cb.onSoulSlam(item.dir));
      this.dpadButtons.set(item.dir, btn);
      dpad.append(btn);
    }

    const centerHeart = createEl('div', '', '♥');
    centerHeart.style.gridColumn = '2';
    centerHeart.style.gridRow = '2';
    centerHeart.style.display = 'flex';
    centerHeart.style.alignItems = 'center';
    centerHeart.style.justifyContent = 'center';
    centerHeart.style.color = '#28d8ff';
    centerHeart.style.fontSize = '13px';
    dpad.append(centerHeart);

    leftGroup.append(slamTitle, dpad);

    const rightGroup = createEl('div', 'touch-pad-group touch-pad-group-grow');

    this.patternSelect = createEl('select', 'ut-select');
    this.patternSelect.style.minHeight = '36px';
    this.patternSelect.style.padding = '4px 6px';
    this.patternSelect.style.fontSize = '11px';
    this.patternSelect.setAttribute('aria-label', 'Elegir patrón de Sans');
    this.patternSelect.addEventListener('change', () => {
      if (this.patternSelect.value) {
        this.cb.onSelectPattern(this.patternSelect.value);
      }
    });

    this.patternBtn = createEl('button', 'touch-btn', '★ PATRÓN');
    this.patternBtn.type = 'button';
    this.patternBtn.style.borderColor = '#ff9422';
    this.patternBtn.style.color = '#ffe24a';
    this.patternBtn.style.fontSize = '12px';
    this.patternBtn.setAttribute('aria-label', 'Lanzar Patrón activo');
    this.bindImmediatePress(this.patternBtn, () => this.cb.onCastPattern());

    const pairRow = createEl('div', 'touch-action-pair');

    this.mercyBtn = createEl('button', 'touch-btn', '♥ PERDÓN');
    this.mercyBtn.type = 'button';
    this.mercyBtn.style.borderColor = '#ffe24a';
    this.mercyBtn.style.fontSize = '11px';
    this.mercyBtn.setAttribute('aria-label', 'Ofrecer Perdón');
    this.bindImmediatePress(this.mercyBtn, () => this.cb.onOfferMercy());

    this.breathBtn = createEl('button', 'touch-btn', `RESPIRAR +${SANS_BREATH_STAMINA_GAIN}`);
    this.breathBtn.type = 'button';
    this.breathBtn.style.borderColor = '#28d8ff';
    this.breathBtn.style.color = '#8ceeff';
    this.breathBtn.style.fontSize = '11px';
    this.breathBtn.setAttribute('aria-label', 'Respirar para recuperar Estamina');
    this.bindImmediatePress(this.breathBtn, () => this.cb.onTakeBreath());

    pairRow.append(this.mercyBtn, this.breathBtn);
    rightGroup.append(this.patternSelect, this.patternBtn, pairRow);

    this.sansTurnPane.append(leftGroup, rightGroup);

    // 5. Panel ESTADO (frisk_item / dunked_on / reset_transition / defeat / victory)
    this.statusPane = createEl('div', 'touch-phase-row hidden');
    this.statusTextEl = createEl('div', 'touch-status-pill', '');
    this.statusPane.append(this.statusTextEl);

    this.rootEl.append(
      this.continuePane,
      this.dodgePane,
      this.sabotagePane,
      this.sansTurnPane,
      this.statusPane,
    );
    container.append(this.rootEl);
  }

  private bindImmediatePress(btn: HTMLButtonElement, action: () => void): void {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (btn.disabled) return;
      btn.style.transform = 'scale(0.97)';
      action();
    });
    const release = () => {
      btn.style.transform = '';
    };
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('pointerleave', release);
  }

  private syncModeVisibility(mode: TouchPanelMode): void {
    if (this.currentMode === mode) return;
    this.currentMode = mode;
    this.continuePane.classList.toggle('hidden', mode !== 'continue');
    this.dodgePane.classList.toggle('hidden', mode !== 'dodge');
    this.sabotagePane.classList.toggle('hidden', mode !== 'sabotage');
    this.sansTurnPane.classList.toggle('hidden', mode !== 'sans_turn');
    this.statusPane.classList.toggle('hidden', mode !== 'status');
  }

  private syncPatternSelect(patterns: readonly AttackPattern[], selectedId: string): void {
    const sig = patterns.map((p) => `${p.id}:${p.name}:${p.staminaCost}`).join('|');
    if (sig !== this.lastPatternsSig) {
      this.lastPatternsSig = sig;
      this.patternSelect.textContent = '';
      for (const pat of patterns) {
        const cost = pat.staminaCost || computePatternStaminaCost(pat);
        const opt = document.createElement('option');
        opt.value = pat.id;
        opt.textContent = `${pat.author === 'canon' ? '' : '★ '}${pat.name} (${cost} EN)`;
        this.patternSelect.append(opt);
      }
      this.lastSelectedPatternId = '';
    }
    if (selectedId !== this.lastSelectedPatternId) {
      this.lastSelectedPatternId = selectedId;
      if (this.patternSelect.value !== selectedId) {
        this.patternSelect.value = selectedId;
      }
    }
  }

  /**
   * Actualiza visibilidad contextual y estados interactivos sin destruir nodos DOM.
   */
  update(
    state: BattleState,
    forceTouchHud: boolean,
    patterns: readonly AttackPattern[] = [],
  ): void {
    const shouldShow = isCompactTouchViewport(forceTouchHud);
    if (shouldShow !== this.visible) {
      this.visible = shouldShow;
      this.rootEl.classList.toggle('hidden', !shouldShow);
    }
    if (!shouldShow) return;

    const mode = phaseToTouchMode(state.phase);
    this.syncModeVisibility(mode);

    const infinite = state.sandbox.infiniteStamina;

    if (mode === 'continue') {
      const subText =
        state.phase === 'intro'
          ? 'Toca para comenzar tu turno'
          : state.phase === 'frisk_dead'
            ? 'Toca para avanzar al RESET'
            : state.phase === 'mercy_offer'
              ? 'Toca para resolver el Perdón'
              : 'Toca para continuar al Último Aliento';
      if (this.continueSubEl.textContent !== subText) {
        this.continueSubEl.textContent = subText;
      }
      return;
    }

    if (mode === 'dodge') {
      const teleLeft = state.defense.telegraphTimer ?? 0;
      const slash = state.defense.slash;
      const isTelegraph = teleLeft > 0;
      const isFeint = Boolean(slash?.isFeint || state.defense.feintPaused);
      const isDouble = Boolean(
        (slash && slash.totalSlashes > 1) || state.defense.pendingSecondSlash,
      );

      this.dodgeBtn.classList.toggle('telegraph', isTelegraph);
      this.dodgeBtn.classList.toggle('urgent', !isTelegraph);

      const nextMain = isTelegraph
        ? '¡PREPÁRATE!'
        : state.defense.feintPaused
          ? '¡ESPERA EL AMAGUE!'
          : '¡ESQUIVAR!';
      const nextSub = isTelegraph
        ? isDouble
          ? 'Doble Tajo entrante — espera la barra'
          : 'Espera a que la barra entre en verde/dorado'
        : isFeint
          ? '¡Cuidado! Espera a que termine el amague'
          : isDouble
            ? `Corte ${(slash?.index ?? 0) + 1}/2 — ¡TOCA EN VERDE!`
            : '¡TOCA EN LA ZONA VERDE / DORADA!';

      if (nextMain !== this.lastDodgeMain) {
        this.dodgeMainEl.textContent = nextMain;
        this.lastDodgeMain = nextMain;
      }
      if (nextSub !== this.lastDodgeSub) {
        this.dodgeSubEl.textContent = nextSub;
        this.lastDodgeSub = nextSub;
      }
      return;
    }

    if (mode === 'sabotage') {
      const canSabotage = infinite || state.sans.stamina >= MENU_SABOTAGE_COST;
      this.sabotageBtn.disabled = !canSabotage;
      const sabLabel = infinite
        ? '∞ EN · Toca rápido para lanzar huesos al menú'
        : `${MENU_SABOTAGE_COST} EN · Toca rápido para sabotear a Frisk`;
      if (this.sabotageSubEl.textContent !== sabLabel) {
        this.sabotageSubEl.textContent = sabLabel;
      }
      return;
    }

    if (mode === 'status') {
      const statusMsg =
        state.phase === 'frisk_item'
          ? `Frisk usó ${state.frisk.lastItemUsedName ?? 'un objeto'}...`
          : state.phase === 'dunked_on'
            ? '«gettttttt dunked on!!!»'
            : state.phase === 'reset_transition'
              ? '* Cargando archivo SAVE...'
              : 'Combate pausado / finalizado';
      if (this.statusTextEl.textContent !== statusMsg) {
        this.statusTextEl.textContent = statusMsg;
      }
      return;
    }

    // mode === 'sans_turn'
    if (patterns.length > 0) {
      this.syncPatternSelect(patterns, state.selectedPatternId);
    }

    // 1. Cruceta Soul Slam
    const slamCd = (state.sans.toolCooldowns.soul_slam ?? 0) > 0.01;
    const slamReady =
      state.turnTimeLeft > 0 &&
      !slamCd &&
      (infinite || state.sans.stamina >= TOOL_COSTS.soul_slam);
    this.dpadButtons.forEach((btn) => {
      btn.disabled = !slamReady;
    });

    // 2. Patrón activo usando su coste REAL (computePatternStaminaCost)
    const activePattern = patterns.find((p) => p.id === state.selectedPatternId);
    const patternCost = activePattern
      ? activePattern.staminaCost || computePatternStaminaCost(activePattern)
      : TOOL_COSTS.pattern_slot;
    const patCd = (state.sans.toolCooldowns.pattern_slot ?? 0) > 0.01;
    const canPattern =
      state.turnTimeLeft > 0 &&
      !state.activePattern &&
      !patCd &&
      (infinite || state.sans.stamina >= patternCost);
    this.patternBtn.disabled = !canPattern;
    const patText = infinite ? '★ PATRÓN (∞)' : `★ PATRÓN (${patternCost} EN)`;
    if (this.patternBtn.textContent !== patText) {
      this.patternBtn.textContent = patText;
    }

    // 3. Perdón
    const canMercy =
      state.sandbox.allowMercyTrap &&
      !state.lastBreath.active &&
      !state.sans.mercyTrapOffered &&
      (infinite || state.sans.stamina >= MERCY_OFFER_COST);
    this.mercyBtn.disabled = !canMercy;

    // 4. Respirar (+42 EN, -20 Fatiga, próximo tajo más lento)
    const canBreath =
      state.turnTimeLeft > 0 &&
      (state.sans.stamina < state.sans.maxStamina - 1 || state.sans.fatigue > 4);
    const lowEnergy = !infinite && state.sans.stamina < 30;
    this.breathBtn.disabled = !canBreath;
    this.breathBtn.classList.toggle('highlight-pulse', canBreath && lowEnergy);
  }

  isVisible(): boolean {
    return this.visible;
  }

  destroy(): void {
    this.rootEl.remove();
  }
}
