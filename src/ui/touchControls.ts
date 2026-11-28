import type { BattleState } from '../battle/types';
import type { Direction4 } from '../core/types';
import { MENU_SABOTAGE_COST, MERCY_OFFER_COST, TOOL_COSTS } from '../battle/constants';

export interface TouchControlsCallbacks {
  onSoulSlam: (direction: Direction4) => void;
  onDodge: () => void;
  onSabotageMenu: () => void;
  onOfferMercy: () => void;
  onCastPattern: () => void;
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

/**
 * HUD táctil ergonómico superpuesto a la escena de batalla (#touch-controls-mount).
 * Mantiene el centro de la caja libre para dibujar/apuntar huesos y Blasters,
 * colocando Soul Slam 4D a la izquierda y ¡ESQUIVAR! + acciones rápidas a la derecha.
 */
export class TouchControlsUI {
  readonly rootEl: HTMLDivElement;

  private readonly dpadButtons = new Map<Direction4, HTMLButtonElement>();
  private readonly dodgeBtn: HTMLButtonElement;
  private readonly dodgeSubEl: HTMLSpanElement;
  private readonly sabotageBtn: HTMLButtonElement;
  private readonly mercyBtn: HTMLButtonElement;
  private readonly patternBtn: HTMLButtonElement;

  private readonly isTouchHardware: boolean;
  private visible = false;
  private lastDodgeSub = '';

  constructor(
    container: HTMLElement,
    private readonly cb: TouchControlsCallbacks,
  ) {
    this.isTouchHardware = detectTouchDevice();

    this.rootEl = createEl('div', 'touch-hud-layer hidden');
    this.rootEl.style.touchAction = 'none';
    this.rootEl.style.userSelect = 'none';
    this.rootEl.setAttribute('aria-label', 'Controles táctiles de combate');
    this.rootEl.addEventListener('contextmenu', (e) => e.preventDefault());

    // 1. Grupo Izquierdo: Cruceta 4D de Soul Slam
    const leftGroup = createEl('div', 'touch-pad-group');
    leftGroup.style.touchAction = 'none';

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
      btn.style.touchAction = 'none';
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
    centerHeart.style.fontSize = '12px';
    dpad.append(centerHeart);

    leftGroup.append(slamTitle, dpad);

    // 2. Grupo Derecho: Acciones tácticas rápidas + Botón grande ¡ESQUIVAR!
    const rightGroup = createEl('div', 'touch-pad-group');
    rightGroup.style.touchAction = 'none';
    rightGroup.style.alignItems = 'stretch';

    const quickRow = createEl('div', '');
    quickRow.style.display = 'grid';
    quickRow.style.gridTemplateColumns = 'repeat(3, minmax(56px, 1fr))';
    quickRow.style.gap = '4px';

    this.sabotageBtn = createEl('button', 'touch-btn', 'MENÚ');
    this.sabotageBtn.type = 'button';
    this.sabotageBtn.style.minHeight = '34px';
    this.sabotageBtn.style.fontSize = '10px';
    this.sabotageBtn.style.padding = '4px';
    this.sabotageBtn.style.touchAction = 'none';
    this.sabotageBtn.setAttribute('aria-label', 'Sabotear Menú de Frisk');
    this.bindImmediatePress(this.sabotageBtn, () => this.cb.onSabotageMenu());

    this.mercyBtn = createEl('button', 'touch-btn', 'PERDÓN');
    this.mercyBtn.type = 'button';
    this.mercyBtn.style.minHeight = '34px';
    this.mercyBtn.style.fontSize = '10px';
    this.mercyBtn.style.padding = '4px';
    this.mercyBtn.style.borderColor = '#ffe24a';
    this.mercyBtn.style.touchAction = 'none';
    this.mercyBtn.setAttribute('aria-label', 'Ofrecer Perdón');
    this.bindImmediatePress(this.mercyBtn, () => this.cb.onOfferMercy());

    this.patternBtn = createEl('button', 'touch-btn', 'PATRÓN');
    this.patternBtn.type = 'button';
    this.patternBtn.style.minHeight = '34px';
    this.patternBtn.style.fontSize = '10px';
    this.patternBtn.style.padding = '4px';
    this.patternBtn.style.borderColor = '#ff9422';
    this.patternBtn.style.touchAction = 'none';
    this.patternBtn.setAttribute('aria-label', 'Lanzar Patrón activo');
    this.bindImmediatePress(this.patternBtn, () => this.cb.onCastPattern());

    quickRow.append(this.sabotageBtn, this.mercyBtn, this.patternBtn);

    this.dodgeBtn = createEl('button', 'touch-btn touch-dodge-btn');
    this.dodgeBtn.type = 'button';
    this.dodgeBtn.style.flexDirection = 'column';
    this.dodgeBtn.style.gap = '2px';
    this.dodgeBtn.style.touchAction = 'none';
    this.dodgeBtn.setAttribute('aria-label', 'Esquivar tajo de Frisk');

    const dodgeMain = createEl('span', '', '¡ESQUIVAR!');
    this.dodgeSubEl = createEl('span', '', 'Listo');
    this.dodgeSubEl.style.fontSize = '10px';
    this.dodgeSubEl.style.opacity = '0.85';
    this.dodgeBtn.append(dodgeMain, this.dodgeSubEl);
    this.bindImmediatePress(this.dodgeBtn, () => this.cb.onDodge());

    rightGroup.append(quickRow, this.dodgeBtn);

    this.rootEl.append(leftGroup, rightGroup);
    container.append(this.rootEl);
  }

  private bindImmediatePress(btn: HTMLButtonElement, action: () => void): void {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (btn.disabled) return;
      btn.style.transform = 'scale(0.95)';
      action();
    });
    const release = () => {
      btn.style.transform = '';
    };
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('pointerleave', release);
  }

  /**
   * Actualiza visibilidad y estados interactivos sin destruir nodos DOM.
   */
  update(state: BattleState, forceTouchHud: boolean): void {
    const shouldShow = this.isTouchHardware || forceTouchHud;
    if (shouldShow !== this.visible) {
      this.visible = shouldShow;
      this.rootEl.classList.toggle('hidden', !shouldShow);
    }
    if (!shouldShow) return;

    const infinite = state.sandbox.infiniteStamina;
    const isSansTurn = state.phase === 'sans_turn';
    const isFriskMenu = state.phase === 'frisk_menu';
    const isFriskAttack = state.phase === 'frisk_attack';

    // 1. Cruceta Soul Slam
    const slamCd = (state.sans.toolCooldowns.soul_slam ?? 0) > 0.01;
    const slamReady =
      isSansTurn && !slamCd && (infinite || state.sans.stamina >= TOOL_COSTS.soul_slam);
    this.dpadButtons.forEach((btn) => {
      btn.disabled = !slamReady;
      btn.style.opacity = slamReady ? '1' : '0.42';
    });

    // 2. Botón grande pulsante ¡ESQUIVAR!
    this.dodgeBtn.classList.toggle('urgent', isFriskAttack);
    const nextSub = isFriskAttack
      ? state.defense.slash?.isFeint
        ? '¡AMAGUE!'
        : '¡TOCA AHORA!'
      : state.phase === 'intro'
        ? 'Continuar'
        : 'Defensa';
    if (nextSub !== this.lastDodgeSub) {
      this.dodgeSubEl.textContent = nextSub;
      this.lastDodgeSub = nextSub;
    }

    // 3. Sabotear Menú (resalta en dorado durante frisk_menu)
    const canSabotage = isFriskMenu && (infinite || state.sans.stamina >= MENU_SABOTAGE_COST);
    this.sabotageBtn.disabled = !canSabotage;
    this.sabotageBtn.style.opacity = canSabotage ? '1' : '0.42';
    this.sabotageBtn.style.borderColor = isFriskMenu ? '#ffe24a' : '#28d8ff';
    this.sabotageBtn.style.background = isFriskMenu
      ? 'rgba(182, 125, 36, 0.92)'
      : 'rgba(12, 14, 22, 0.88)';
    this.sabotageBtn.style.color = isFriskMenu ? '#050507' : '#f7f7f2';

    // 4. Perdón
    const canMercy =
      state.sandbox.allowMercyTrap &&
      isSansTurn &&
      !state.sans.mercyTrapOffered &&
      (infinite || state.sans.stamina >= MERCY_OFFER_COST);
    this.mercyBtn.disabled = !canMercy;
    this.mercyBtn.style.opacity = canMercy ? '1' : '0.42';

    // 5. Lanzar Patrón
    const patCd = (state.sans.toolCooldowns.pattern_slot ?? 0) > 0.01;
    const canPattern =
      isSansTurn && !patCd && (infinite || state.sans.stamina >= TOOL_COSTS.pattern_slot);
    this.patternBtn.disabled = !canPattern;
    this.patternBtn.style.opacity = canPattern ? '1' : '0.42';
  }

  isVisible(): boolean {
    return this.visible;
  }

  destroy(): void {
    this.rootEl.remove();
  }
}
