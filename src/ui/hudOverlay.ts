import type { AttackPattern, BattlePhase, BattleState, CastTool } from '../battle/types';
import type { UserSettings } from '../core/types';
import {
  MENU_SABOTAGE_COST,
  MERCY_OFFER_COST,
  SANS_BREATH_STAMINA_GAIN,
  TOOL_COOLDOWNS,
  TOOL_COSTS,
} from '../battle/constants';

export interface BattleHudMountTargets {
  topBarContainer?: HTMLElement;
  bottomBarContainer: HTMLElement;
}

export interface BattleHudCallbacks {
  onSelectTool: (tool: CastTool) => void;
  onCastPattern: () => void;
  onSelectPattern: (patternId: string) => void;
  onOpenEditor: () => void;
  onSabotageMenu: () => void;
  onOfferMercy: () => void;
  onTakeBreath: () => void;
  onToggleTheme: () => void;
  onToggleInstinct: () => void;
  onToggleCrt: () => void;
  onToggleMute: () => void;
  onVolumeChange: (masterVolume: number) => void;
  onOpenSandbox: () => void;
  onTogglePause: () => void;
}

interface ArsenalToolMeta {
  tool: CastTool;
  keyLabel: string;
  label: string;
  accentClass: string;
}

const ARSENAL_TOOLS: readonly ArsenalToolMeta[] = [
  { tool: 'bone_white', keyLabel: '1', label: 'Hueso Blanco', accentClass: '' },
  { tool: 'bone_blue', keyLabel: '2', label: 'Hueso Azul', accentClass: 'accent-blue' },
  { tool: 'bone_orange', keyLabel: '3', label: 'Hueso Naranja', accentClass: 'accent-orange' },
  { tool: 'blaster', keyLabel: '4', label: 'Gaster Blaster', accentClass: 'accent-blaster' },
  { tool: 'soul_slam', keyLabel: '5', label: 'Soul Slam', accentClass: 'accent-slam' },
  { tool: 'pattern_slot', keyLabel: '6', label: 'Lanzar Patrón', accentClass: 'accent-pattern' },
];

interface ArsenalButtonRefs {
  tool: CastTool;
  btn: HTMLButtonElement;
  costEl: HTMLSpanElement;
  cdBarEl: HTMLSpanElement;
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
 * HUD interactivo de combate (barra superior de utilidades + dock inferior de arsenal y táctica).
 * Construye el DOM una sola vez y aplica actualizaciones incrementales ligeras por frame.
 */
export class BattleHudOverlay {
  readonly topBarEl: HTMLElement;
  readonly bottomBarEl: HTMLElement;

  // Referencias de barra superior
  private readonly themeBtn: HTMLButtonElement;
  private readonly instinctBtn: HTMLButtonElement;
  private readonly crtBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly volumeInput: HTMLInputElement;
  private readonly volumeLabel: HTMLSpanElement;
  private readonly sandboxBtn: HTMLButtonElement;
  private readonly pauseBtn: HTMLButtonElement;

  // Referencias de barra inferior
  private readonly hintTextEl: HTMLSpanElement;
  private readonly hintPhaseEl: HTMLSpanElement;
  private readonly hintStripEl: HTMLDivElement;
  private readonly arsenalRefs: ArsenalButtonRefs[] = [];
  private readonly patternSelect: HTMLSelectElement;
  private readonly editPatternsBtn: HTMLButtonElement;
  private readonly sabotageBtn: HTMLButtonElement;
  private readonly sabotageCostEl: HTMLSpanElement;
  private readonly mercyBtn: HTMLButtonElement;
  private readonly mercyCostEl: HTMLSpanElement;
  private readonly breathBtn: HTMLButtonElement;

  // Caches para evitar escrituras innecesarias al DOM a 60fps
  private lastHintText = '';
  private lastHintPhase = '';
  private lastHintUrgent = false;
  private lastPatternsSignature = '';
  private lastSelectedPatternId = '';
  private lastTheme: string | null = null;
  private lastInstinct: boolean | null = null;
  private lastCrt: boolean | null = null;
  private lastMuted: boolean | null = null;
  private lastVolumePct = -1;

  constructor(
    target: HTMLElement | BattleHudMountTargets,
    private readonly cb: BattleHudCallbacks,
  ) {
    const isTargetObj = !(target instanceof HTMLElement);
    const bottomContainer = isTargetObj ? target.bottomBarContainer : target;
    const topContainer = isTargetObj ? target.topBarContainer : undefined;

    // 1. Barra superior compacta de utilidad (se monta en #battle-top-bar o sobre el dock)
    this.topBarEl = createEl('div', topContainer ? 'ut-dock-row' : 'battle-top-bar');
    this.topBarEl.style.width = '100%';
    this.topBarEl.style.justifyContent = 'space-between';
    this.topBarEl.setAttribute('role', 'toolbar');
    this.topBarEl.setAttribute('aria-label', 'Utilidades de combate');

    const topLeft = createEl('div', 'ut-dock-row');
    this.themeBtn = createEl('button', 'ut-mini-btn', '[V] Corredor');
    this.themeBtn.type = 'button';
    this.themeBtn.title = 'Alternar tema Corredor Iluminado / Clásico B&N (V)';
    this.themeBtn.addEventListener('click', () => this.cb.onToggleTheme());

    this.instinctBtn = createEl('button', 'ut-mini-btn', '[Tab] Instinto');
    this.instinctBtn.type = 'button';
    this.instinctBtn.title = 'Mostrar u ocultar el panel de Instinto de Frisk (Tab)';
    this.instinctBtn.addEventListener('click', () => this.cb.onToggleInstinct());

    this.crtBtn = createEl('button', 'ut-mini-btn', 'CRT');
    this.crtBtn.type = 'button';
    this.crtBtn.title = 'Activar o desactivar filtro CRT retro';
    this.crtBtn.addEventListener('click', () => this.cb.onToggleCrt());

    topLeft.append(this.themeBtn, this.instinctBtn, this.crtBtn);

    const topRight = createEl('div', 'ut-dock-row');
    const audioWrap = createEl('div', 'ut-dock-row');
    audioWrap.style.gap = '4px';

    this.muteBtn = createEl('button', 'ut-mini-btn', '🔊 Audio');
    this.muteBtn.type = 'button';
    this.muteBtn.title = 'Silenciar o reactivar audio';
    this.muteBtn.addEventListener('click', () => this.cb.onToggleMute());

    this.volumeInput = createEl('input', 'ut-range');
    this.volumeInput.type = 'range';
    this.volumeInput.min = '0';
    this.volumeInput.max = '100';
    this.volumeInput.step = '1';
    this.volumeInput.value = '72';
    this.volumeInput.style.width = '68px';
    this.volumeInput.setAttribute('aria-label', 'Volumen general');
    this.volumeInput.addEventListener('input', () => {
      const pct = Number(this.volumeInput.value);
      this.cb.onVolumeChange(Math.max(0, Math.min(1, pct / 100)));
    });

    this.volumeLabel = createEl('span', '', '72%');
    this.volumeLabel.style.fontSize = '11px';
    this.volumeLabel.style.minWidth = '30px';
    this.volumeLabel.style.color = '#9da3b0';

    audioWrap.append(this.muteBtn, this.volumeInput, this.volumeLabel);

    this.sandboxBtn = createEl('button', 'ut-mini-btn', 'Sandbox');
    this.sandboxBtn.type = 'button';
    this.sandboxBtn.title = 'Configurar parámetros del Modo Sandbox';
    this.sandboxBtn.addEventListener('click', () => this.cb.onOpenSandbox());

    this.pauseBtn = createEl('button', 'ut-mini-btn', 'Pausa / Menú');
    this.pauseBtn.type = 'button';
    this.pauseBtn.title = 'Pausar o abrir menú (Esc / P)';
    this.pauseBtn.addEventListener('click', () => this.cb.onTogglePause());

    topRight.append(audioWrap, this.sandboxBtn, this.pauseBtn);
    this.topBarEl.append(topLeft, topRight);

    // 2. Barra inferior de combate (.ut-dock)
    this.bottomBarEl = createEl('div', 'ut-dock');

    // Indicador contextual de ayuda en una línea (.ut-hint-strip)
    this.hintStripEl = createEl('div', 'ut-hint-strip');
    this.hintStripEl.setAttribute('role', 'status');
    this.hintStripEl.setAttribute('aria-live', 'polite');
    this.hintTextEl = createEl('span', '', '');
    this.hintPhaseEl = createEl('span', '', '');
    this.hintPhaseEl.style.color = '#9da3b0';
    this.hintPhaseEl.style.fontSize = '10px';
    this.hintStripEl.append(this.hintTextEl, this.hintPhaseEl);

    // Barra de Arsenal de Sans (6 botones con tecla, coste de Energía y barra de cooldown en vivo)
    const arsenalRow = createEl('div', 'ut-dock-row');
    for (const meta of ARSENAL_TOOLS) {
      const btn = createEl(
        'button',
        `ut-tool-btn${meta.accentClass ? ` ${meta.accentClass}` : ''}`,
      );
      btn.type = 'button';
      btn.dataset.tool = meta.tool;

      const labelEl = createEl('span', '', `[${meta.keyLabel}] ${meta.label}`);
      const metaEl = createEl('span', 'ut-tool-meta');
      const costEl = createEl('span', '', `${TOOL_COSTS[meta.tool]} EN`);
      const cdHint = createEl('span', '', '');
      metaEl.append(costEl, cdHint);

      const cdBarEl = createEl('span', 'ut-cd-bar');
      cdBarEl.style.width = '0%';

      btn.append(labelEl, metaEl, cdBarEl);
      btn.addEventListener('click', () => {
        this.cb.onSelectTool(meta.tool);
        if (meta.tool === 'pattern_slot') {
          this.cb.onCastPattern();
        }
      });

      arsenalRow.append(btn);
      this.arsenalRefs.push({ tool: meta.tool, btn, costEl, cdBarEl });
    }

    // Fila inferior: selector rápido de patrón + Editar Patrones + Acciones Tácticas [Q][E][R]
    const tacticalRow = createEl('div', 'ut-dock-row');
    tacticalRow.style.justifyContent = 'space-between';

    const patternGroup = createEl('div', 'ut-dock-row');
    const patternLabel = createEl('label', '', 'Patrón:');
    patternLabel.style.fontSize = '11px';
    patternLabel.style.color = '#9da3b0';

    this.patternSelect = createEl('select', 'ut-select');
    this.patternSelect.setAttribute('aria-label', 'Patrón activo de Sans');
    this.patternSelect.addEventListener('change', () => {
      if (this.patternSelect.value) {
        this.cb.onSelectPattern(this.patternSelect.value);
      }
    });

    this.editPatternsBtn = createEl('button', 'ut-mini-btn', '✎ Editar Patrones');
    this.editPatternsBtn.type = 'button';
    this.editPatternsBtn.style.borderColor = '#28d8ff';
    this.editPatternsBtn.style.color = '#28d8ff';
    this.editPatternsBtn.addEventListener('click', () => this.cb.onOpenEditor());

    patternGroup.append(patternLabel, this.patternSelect, this.editPatternsBtn);

    const actionsGroup = createEl('div', 'ut-dock-row');

    // [Q] Sabotear Menú (resalta en dorado durante frisk_menu)
    this.sabotageBtn = createEl('button', 'ut-tool-btn');
    this.sabotageBtn.type = 'button';
    this.sabotageBtn.style.flex = '0 1 auto';
    this.sabotageBtn.style.minHeight = '36px';
    this.sabotageBtn.style.padding = '4px 10px';
    const sabMeta = createEl('span', 'ut-tool-meta');
    this.sabotageCostEl = createEl('span', '', `${MENU_SABOTAGE_COST} EN`);
    sabMeta.append(this.sabotageCostEl);
    this.sabotageBtn.append(createEl('span', '', '[Q] Sabotear Menú'), sabMeta);
    this.sabotageBtn.addEventListener('click', () => this.cb.onSabotageMenu());

    // [E] Ofrecer Perdón
    this.mercyBtn = createEl('button', 'ut-tool-btn');
    this.mercyBtn.type = 'button';
    this.mercyBtn.style.flex = '0 1 auto';
    this.mercyBtn.style.minHeight = '36px';
    this.mercyBtn.style.padding = '4px 10px';
    const mercyMeta = createEl('span', 'ut-tool-meta');
    this.mercyCostEl = createEl('span', '', `${MERCY_OFFER_COST} EN`);
    mercyMeta.append(this.mercyCostEl);
    this.mercyBtn.append(createEl('span', '', '[E] Ofrecer Perdón'), mercyMeta);
    this.mercyBtn.addEventListener('click', () => this.cb.onOfferMercy());

    // [R] Respirar (+Energía)
    this.breathBtn = createEl('button', 'ut-tool-btn');
    this.breathBtn.type = 'button';
    this.breathBtn.style.flex = '0 1 auto';
    this.breathBtn.style.minHeight = '36px';
    this.breathBtn.style.padding = '4px 10px';
    const breathMeta = createEl('span', 'ut-tool-meta');
    const breathGain = createEl('span', '', `+${SANS_BREATH_STAMINA_GAIN} EN`);
    breathGain.style.color = '#28d8ff';
    breathMeta.append(breathGain);
    this.breathBtn.append(createEl('span', '', '[R] Respirar'), breathMeta);
    this.breathBtn.addEventListener('click', () => this.cb.onTakeBreath());

    actionsGroup.append(this.sabotageBtn, this.mercyBtn, this.breathBtn);
    tacticalRow.append(patternGroup, actionsGroup);

    this.bottomBarEl.append(this.hintStripEl, arsenalRow, tacticalRow);

    if (topContainer) {
      topContainer.textContent = '';
      topContainer.append(this.topBarEl);
    } else {
      bottomContainer.append(this.topBarEl);
    }
    bottomContainer.append(this.bottomBarEl);
  }

  /**
   * Actualiza de forma eficiente el estado del HUD sin reconstruir el DOM.
   */
  update(
    state: BattleState,
    settings: UserSettings,
    patterns: readonly AttackPattern[],
    muted = false,
  ): void {
    this.syncTopBar(settings, muted);
    this.syncPatternsDropdown(patterns, state.selectedPatternId);

    const activePattern = patterns.find((p) => p.id === state.selectedPatternId);
    const infinite = state.sandbox.infiniteStamina;
    const isSansTurn = state.phase === 'sans_turn';
    const isFriskMenu = state.phase === 'frisk_menu';

    // 1. Arsenal de Sans (6 herramientas + barra de cooldown en vivo)
    for (const ref of this.arsenalRefs) {
      const cost =
        ref.tool === 'pattern_slot' && activePattern
          ? activePattern.staminaCost
          : TOOL_COSTS[ref.tool];
      const costText = infinite ? '∞ EN' : `${cost} EN`;
      if (ref.costEl.textContent !== costText) {
        ref.costEl.textContent = costText;
      }

      const cdLeft = Math.max(0, state.sans.toolCooldowns[ref.tool] ?? 0);
      const cdMax = Math.max(0.05, TOOL_COOLDOWNS[ref.tool] ?? 0.5);
      const cdRatio = Math.min(1, cdLeft / cdMax);
      ref.cdBarEl.style.width = `${(cdRatio * 100).toFixed(1)}%`;

      const selected = state.selectedTool === ref.tool;
      const lowStamina = !infinite && state.sans.stamina < cost;
      const onCooldown = cdLeft > 0.01;

      ref.btn.classList.toggle('active', selected);
      ref.btn.style.opacity = !isSansTurn || lowStamina || onCooldown ? '0.62' : '1';
      ref.btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    }

    // 2. Acciones tácticas [Q], [E], [R]
    const sabotageCostTxt = infinite ? '∞ EN' : `${MENU_SABOTAGE_COST} EN`;
    if (this.sabotageCostEl.textContent !== sabotageCostTxt) {
      this.sabotageCostEl.textContent = sabotageCostTxt;
    }
    const canSabotage = isFriskMenu && (infinite || state.sans.stamina >= MENU_SABOTAGE_COST);
    this.sabotageBtn.classList.toggle('highlight-pulse', isFriskMenu);
    this.sabotageBtn.disabled = !canSabotage;
    this.sabotageBtn.style.opacity = canSabotage ? '1' : '0.45';

    const mercyCostTxt = infinite ? '∞ EN' : `${MERCY_OFFER_COST} EN`;
    if (this.mercyCostEl.textContent !== mercyCostTxt) {
      this.mercyCostEl.textContent = mercyCostTxt;
    }
    const canMercy =
      state.sandbox.allowMercyTrap &&
      isSansTurn &&
      !state.sans.mercyTrapOffered &&
      (infinite || state.sans.stamina >= MERCY_OFFER_COST);
    this.mercyBtn.disabled = !canMercy;
    this.mercyBtn.style.opacity = canMercy ? '1' : '0.45';
    this.mercyBtn.title = !state.sandbox.allowMercyTrap
      ? 'Desactivado en Sandbox'
      : state.sans.mercyTrapOffered
        ? 'Ya ofreciste Perdón en esta ronda'
        : state.adaptationReport.trustsMercy
          ? 'Ofrecer Perdón: Frisk aún podría caer en tu trampa'
          : 'Frisk desconfía de tu Perdón tras intentos previos';

    const canBreath = isSansTurn && state.sans.stamina < state.sans.maxStamina - 1;
    const suggestBreath = isSansTurn && !infinite && state.sans.stamina < 28;
    this.breathBtn.disabled = !canBreath;
    this.breathBtn.classList.toggle('highlight-pulse', suggestBreath);
    this.breathBtn.style.opacity = canBreath ? '1' : '0.45';

    // 3. Indicador contextual de ayuda en una línea
    const { text, phaseTag, urgent } = this.computeContextualHint(state, activePattern);
    if (text !== this.lastHintText) {
      this.hintTextEl.textContent = text;
      this.lastHintText = text;
    }
    if (phaseTag !== this.lastHintPhase) {
      this.hintPhaseEl.textContent = phaseTag;
      this.lastHintPhase = phaseTag;
    }
    if (urgent !== this.lastHintUrgent) {
      this.lastHintUrgent = urgent;
      this.hintStripEl.style.borderLeftColor = urgent ? '#ff2b2b' : '#ff9422';
      this.hintStripEl.style.background = urgent ? '#240b0b' : '#12100a';
      this.hintStripEl.style.color = urgent ? '#ffffff' : '#ffe24a';
    }
  }

  private syncTopBar(settings: UserSettings, muted: boolean): void {
    if (this.lastTheme !== settings.visualTheme) {
      this.lastTheme = settings.visualTheme;
      this.themeBtn.textContent =
        settings.visualTheme === 'corridor-lit' ? '[V] Corredor' : '[V] Clásico B&N';
      this.themeBtn.classList.toggle('active', settings.visualTheme === 'corridor-lit');
    }

    if (this.lastInstinct !== settings.showInstinctPanel) {
      this.lastInstinct = settings.showInstinctPanel;
      this.instinctBtn.classList.toggle('active', settings.showInstinctPanel);
    }

    if (this.lastCrt !== settings.crtEffect) {
      this.lastCrt = settings.crtEffect;
      this.crtBtn.classList.toggle('active', settings.crtEffect);
    }

    const effectiveMuted = muted || settings.masterVolume <= 0.001;
    if (this.lastMuted !== effectiveMuted) {
      this.lastMuted = effectiveMuted;
      this.muteBtn.textContent = effectiveMuted ? '🔇 Silencio' : '🔊 Audio';
      this.muteBtn.classList.toggle('active', !effectiveMuted);
    }

    const volPct = Math.round(settings.masterVolume * 100);
    if (this.lastVolumePct !== volPct) {
      this.lastVolumePct = volPct;
      if (document.activeElement !== this.volumeInput) {
        this.volumeInput.value = String(volPct);
      }
      this.volumeLabel.textContent = `${volPct}%`;
    }
  }

  private syncPatternsDropdown(patterns: readonly AttackPattern[], selectedId: string): void {
    const signature = patterns
      .map((p) => `${p.id}:${p.name}:${p.author}:${p.staminaCost}`)
      .join('|');

    if (signature !== this.lastPatternsSignature) {
      this.lastPatternsSignature = signature;
      this.patternSelect.textContent = '';

      const canonPatterns = patterns.filter((p) => p.author === 'canon');
      const customPatterns = patterns.filter((p) => p.author !== 'canon');

      if (canonPatterns.length > 0) {
        const group = document.createElement('optgroup');
        group.label = 'Presets Canónicos';
        for (const pat of canonPatterns) {
          const opt = document.createElement('option');
          opt.value = pat.id;
          opt.textContent = `${pat.name} (${pat.staminaCost} EN)`;
          group.append(opt);
        }
        this.patternSelect.append(group);
      }

      if (customPatterns.length > 0) {
        const group = document.createElement('optgroup');
        group.label = 'Patrones Propios';
        for (const pat of customPatterns) {
          const opt = document.createElement('option');
          opt.value = pat.id;
          opt.textContent = `★ ${pat.name} (${pat.staminaCost} EN)`;
          group.append(opt);
        }
        this.patternSelect.append(group);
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

  private computeContextualHint(
    state: BattleState,
    activePattern?: AttackPattern,
  ): { text: string; phaseTag: string; urgent: boolean } {
    const phase: BattlePhase = state.phase;
    const roundTag = `RONDA ${state.roundNumber} · IA NV.${state.adaptationReport.aiTier}`;

    switch (phase) {
      case 'frisk_attack':
        return {
          text: state.defense.slash?.isFeint
            ? '¡AMAGUE DE FRISK! Espera el corte real y PULSA ESPACIO O TOCA PARA ESQUIVAR.'
            : '¡PULSA ESPACIO O TOCA PARA ESQUIVAR!',
          phaseTag: `DEFENSA · ${roundTag}`,
          urgent: true,
        };
      case 'frisk_menu':
        return {
          text: '¡Frisk navega su menú! Pulsa [Q] para sabotear sus botones con huesos.',
          phaseTag: `MENÚ FRISK · ${roundTag}`,
          urgent: true,
        };
      case 'mercy_offer':
        return {
          text: 'Has ofrecido Perdón... observa si Frisk cae en tu trampa.',
          phaseTag: `PERDÓN · ${roundTag}`,
          urgent: false,
        };
      case 'dunked_on':
        return {
          text: '¡TRAMPA COMPLETADA! «gettttttt dunked on!!!»',
          phaseTag: roundTag,
          urgent: true,
        };
      case 'frisk_item':
        return {
          text: `Frisk está usando ${state.frisk.lastItemUsedName ?? 'un objeto'} para curarse...`,
          phaseTag: `OBJETO · ${roundTag}`,
          urgent: false,
        };
      case 'last_breath_cinematic':
        return {
          text: 'SOBRECARGA DE ÚLTIMO ALIENTO — Algo en el vacío te mantiene en pie.',
          phaseTag: 'HP 0.0001 · FASE 2',
          urgent: true,
        };
      case 'frisk_dead':
      case 'reset_transition':
        return {
          text: 'El alma de Frisk se fractura... la Determinación prepara otro RESET.',
          phaseTag: 'RESET INMINENTE',
          urgent: false,
        };
      case 'sans_defeat':
        return {
          text: 'Has caído en el Corredor. Usa el botón de reintentar o Pausa/Menú.',
          phaseTag: 'DERROTA',
          urgent: false,
        };
      case 'last_breath_victory':
        return {
          text: '¡Sobreviviste al Último Aliento! Brecha multiversal desbloqueada.',
          phaseTag: 'BRECHA 01',
          urgent: true,
        };
      case 'intro':
        return {
          text: 'Pulsa [Espacio] o haz clic para continuar el diálogo del Corredor.',
          phaseTag: roundTag,
          urgent: false,
        };
      case 'sans_turn':
      default:
        break;
    }

    switch (state.selectedTool) {
      case 'bone_white':
        return {
          text: 'Haz clic o arrastra en la caja para lanzar Huesos Blancos (daño directo + KARMA).',
          phaseTag: `TURNO SANS · ${state.turnTimeLeft.toFixed(1)}s`,
          urgent: false,
        };
      case 'bone_blue':
        return {
          text: 'Lanza Huesos Azules: dañan a Frisk si se MUEVE al cruzarlos.',
          phaseTag: `TURNO SANS · ${state.turnTimeLeft.toFixed(1)}s`,
          urgent: false,
        };
      case 'bone_orange':
        return {
          text: 'Lanza Huesos Naranjas: obligan a Frisk a MOVERSE para atravesarlos.',
          phaseTag: `TURNO SANS · ${state.turnTimeLeft.toFixed(1)}s`,
          urgent: false,
        };
      case 'blaster':
        return {
          text: 'Arrastra en la caja para apuntar tu Gaster Blaster y suelta para disparar.',
          phaseTag: `TURNO SANS · ${state.turnTimeLeft.toFixed(1)}s`,
          urgent: false,
        };
      case 'soul_slam':
        return {
          text: 'Usa WASD / Flechas o arrastra en la caja para azotar el Alma contra una pared.',
          phaseTag: `TURNO SANS · ${state.turnTimeLeft.toFixed(1)}s`,
          urgent: false,
        };
      case 'pattern_slot':
        return {
          text: `Pulsa [6] o [F] para lanzar «${activePattern?.name ?? 'Patrón'}» en la caja.`,
          phaseTag: `TURNO SANS · ${state.turnTimeLeft.toFixed(1)}s`,
          urgent: false,
        };
      default:
        return {
          text: 'Selecciona un ataque [1–6] y ataca el Alma dentro de la caja.',
          phaseTag: `TURNO SANS · ${state.turnTimeLeft.toFixed(1)}s`,
          urgent: false,
        };
    }
  }

  setVisible(visible: boolean): void {
    this.topBarEl.classList.toggle('hidden', !visible);
    this.bottomBarEl.classList.toggle('hidden', !visible);
  }

  destroy(): void {
    this.topBarEl.remove();
    this.bottomBarEl.remove();
  }
}
