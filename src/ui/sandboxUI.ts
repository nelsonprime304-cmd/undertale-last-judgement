import type { SandboxConfig } from '../core/types';
import { DEFAULT_SANDBOX_CONFIG } from '../core/storage';

export interface SandboxPreset {
  id: string;
  name: string;
  description: string;
  config: SandboxConfig;
}

export const SANDBOX_PRESETS: readonly SandboxPreset[] = [
  {
    id: 'standard',
    name: 'Juicio Estándar',
    description: 'Reglas canónicas del Corredor (92 HP, LV 19, IA adaptable desde nivel 2).',
    config: { ...DEFAULT_SANDBOX_CONFIG },
  },
  {
    id: 'nightmare_10',
    name: 'Frisk Pesadilla Nivel 10',
    description: 'IA al máximo desde el inicio, velocidad +35%, amagues y doble tajo frecuentes.',
    config: {
      friskMaxHp: 120,
      friskLv: 20,
      initialAiLevel: 10,
      infiniteStamina: false,
      startInLastBreath: false,
      allowItems: true,
      allowMercyTrap: true,
      boxWidth: 360,
      boxHeight: 184,
      turnDurationSec: 6.0,
      friskSpeedMultiplier: 1.35,
    },
  },
  {
    id: 'last_breath_practice',
    name: 'Práctica Último Aliento',
    description: 'Inicia directamente en la sobrecarga de Fase 2 (0.0001 HP) contra Frisk avanzado.',
    config: {
      friskMaxHp: 92,
      friskLv: 19,
      initialAiLevel: 7,
      infiniteStamina: false,
      startInLastBreath: true,
      allowItems: true,
      allowMercyTrap: false,
      boxWidth: 340,
      boxHeight: 176,
      turnDurationSec: 6.5,
      friskSpeedMultiplier: 1.15,
    },
  },
  {
    id: 'infinite_lab',
    name: 'Laboratorio Infinito',
    description: 'Estamina infinita, turnos de 10s y 200 HP para practicar combos y Blasters.',
    config: {
      friskMaxHp: 200,
      friskLv: 19,
      initialAiLevel: 4,
      infiniteStamina: true,
      startInLastBreath: false,
      allowItems: true,
      allowMercyTrap: true,
      boxWidth: 380,
      boxHeight: 196,
      turnDurationSec: 10.0,
      friskSpeedMultiplier: 1.0,
    },
  },
];

export interface SandboxUICallbacks {
  onStartSandbox: (config: SandboxConfig) => void;
  onClose: () => void;
  onChange?: (config: SandboxConfig) => void;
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

interface SliderBinding {
  input: HTMLInputElement;
  valueEl: HTMLSpanElement;
  format: (v: number) => string;
}

/**
 * Panel de configuración del Modo Sandbox con presets rápidos, sliders y toggles en español.
 * Integrado con las clases CSS semánticas de `styles/main.css`.
 */
export class SandboxUI {
  readonly rootEl: HTMLDivElement;

  private config: SandboxConfig = { ...DEFAULT_SANDBOX_CONFIG };
  private openFlag = false;

  private readonly presetButtons = new Map<string, HTMLButtonElement>();
  private readonly sliders: Record<
    | 'friskMaxHp'
    | 'friskLv'
    | 'initialAiLevel'
    | 'friskSpeedMultiplier'
    | 'turnDurationSec'
    | 'boxWidth'
    | 'boxHeight',
    SliderBinding
  >;
  private readonly toggles: Record<
    'infiniteStamina' | 'startInLastBreath' | 'allowItems' | 'allowMercyTrap',
    HTMLInputElement
  >;

  constructor(
    container: HTMLElement,
    private readonly cb: SandboxUICallbacks,
  ) {
    this.rootEl = createEl('div', 'ut-modal');
    this.rootEl.setAttribute('role', 'dialog');
    this.rootEl.setAttribute('aria-label', 'Configuración del Modo Sandbox');

    // Cabecera
    const header = createEl('div', 'ut-modal-header');
    const titleWrap = createEl('div', '');
    titleWrap.append(createEl('h2', '', 'MODO SANDBOX DEL CORREDOR'));
    const sub = createEl(
      'div',
      '',
      'Ajusta HP, LV, nivel de IA de Frisk, tamaño de caja y reglas especiales antes de iniciar.',
    );
    sub.style.fontSize = '11px';
    sub.style.color = '#9da3b0';
    sub.style.marginTop = '4px';
    titleWrap.append(sub);

    const closeBtn = createEl('button', 'ut-mini-btn', '✕ Volver');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => {
      this.openFlag = false;
      this.cb.onClose();
    });
    header.append(titleWrap, closeBtn);

    // Presets rápidos
    const presetsPanel = createEl('div', 'ut-panel');
    presetsPanel.append(createEl('h3', '', 'Presets Rápidos'));
    const presetsGrid = createEl('div', '');
    presetsGrid.style.display = 'grid';
    presetsGrid.style.gridTemplateColumns = 'repeat(auto-fit, minmax(200px, 1fr))';
    presetsGrid.style.gap = '8px';

    for (const preset of SANDBOX_PRESETS) {
      const btn = createEl('button', 'ut-tool-btn');
      btn.type = 'button';
      btn.style.flex = 'unset';
      btn.style.minHeight = '64px';
      btn.style.padding = '8px 10px';
      btn.style.justifyContent = 'flex-start';

      const title = createEl('span', '', preset.name);
      const desc = createEl('span', '', preset.description);
      desc.style.fontSize = '10px';
      desc.style.fontWeight = '400';
      desc.style.color = '#9da3b0';
      desc.style.lineHeight = '1.35';
      desc.style.marginTop = '3px';

      btn.append(title, desc);
      btn.addEventListener('click', () => this.applyPreset(preset));
      this.presetButtons.set(preset.id, btn);
      presetsGrid.append(btn);
    }
    presetsPanel.append(presetsGrid);

    // Controles principales en 2 paneles
    const controlsGrid = createEl('div', '');
    controlsGrid.style.display = 'grid';
    controlsGrid.style.gridTemplateColumns = 'repeat(auto-fit, minmax(290px, 1fr))';
    controlsGrid.style.gap = '14px';

    const slidersPanel = createEl('div', 'ut-panel');
    slidersPanel.append(createEl('h3', '', 'Parámetros de Combate'));

    const hpBind = this.buildSlider(
      slidersPanel,
      'HP de Frisk',
      20,
      250,
      2,
      (v) => `${Math.round(v)} HP`,
      (v) => {
        this.config.friskMaxHp = Math.round(v);
        this.notifyChanged();
      },
    );

    const lvBind = this.buildSlider(
      slidersPanel,
      'LV de Frisk',
      1,
      20,
      1,
      (v) => `LV ${Math.round(v)}`,
      (v) => {
        this.config.friskLv = Math.round(v);
        this.notifyChanged();
      },
    );

    const aiBind = this.buildSlider(
      slidersPanel,
      'Nivel inicial IA (0–10)',
      0,
      10,
      1,
      (v) => `Nivel ${Math.round(v)}`,
      (v) => {
        this.config.initialAiLevel = Math.round(v);
        this.notifyChanged();
      },
    );

    const speedBind = this.buildSlider(
      slidersPanel,
      'Velocidad de Frisk',
      0.5,
      1.8,
      0.05,
      (v) => `${v.toFixed(2)}×`,
      (v) => {
        this.config.friskSpeedMultiplier = Math.round(v * 100) / 100;
        this.notifyChanged();
      },
    );

    const turnBind = this.buildSlider(
      slidersPanel,
      'Duración de turno',
      3.0,
      12.0,
      0.5,
      (v) => `${v.toFixed(1)}s`,
      (v) => {
        this.config.turnDurationSec = Math.round(v * 10) / 10;
        this.notifyChanged();
      },
    );

    const boxWBind = this.buildSlider(
      slidersPanel,
      'Ancho de caja',
      200,
      480,
      10,
      (v) => `${Math.round(v)} px`,
      (v) => {
        this.config.boxWidth = Math.round(v);
        this.notifyChanged();
      },
    );

    const boxHBind = this.buildSlider(
      slidersPanel,
      'Alto de caja',
      120,
      240,
      8,
      (v) => `${Math.round(v)} px`,
      (v) => {
        this.config.boxHeight = Math.round(v);
        this.notifyChanged();
      },
    );

    this.sliders = {
      friskMaxHp: hpBind,
      friskLv: lvBind,
      initialAiLevel: aiBind,
      friskSpeedMultiplier: speedBind,
      turnDurationSec: turnBind,
      boxWidth: boxWBind,
      boxHeight: boxHBind,
    };

    const togglesPanel = createEl('div', 'ut-panel');
    togglesPanel.append(createEl('h3', '', 'Reglas Especiales'));

    const infiniteToggle = this.buildToggle(
      togglesPanel,
      'Estamina Infinita',
      'Lanza huesos, Blasters y patrones sin gastar Energía de Sans.',
      (checked) => {
        this.config.infiniteStamina = checked;
        this.notifyChanged();
      },
    );
    const lastBreathToggle = this.buildToggle(
      togglesPanel,
      'Empezar en Último Aliento',
      'Arranca la batalla en Fase 2 (0.0001 HP, música y ataques sobrecargados).',
      (checked) => {
        this.config.startInLastBreath = checked;
        this.notifyChanged();
      },
    );
    const itemsToggle = this.buildToggle(
      togglesPanel,
      'Permitir Ítems',
      'Frisk podrá curarse con Tarta, Fideos, Filete y Héroes Legendarios.',
      (checked) => {
        this.config.allowItems = checked;
        this.notifyChanged();
      },
    );
    const mercyToggle = this.buildToggle(
      togglesPanel,
      'Permitir Trampa de Perdón',
      'Habilita la acción [E] Ofrecer Perdón y el remate «dunked on».',
      (checked) => {
        this.config.allowMercyTrap = checked;
        this.notifyChanged();
      },
    );

    this.toggles = {
      infiniteStamina: infiniteToggle,
      startInLastBreath: lastBreathToggle,
      allowItems: itemsToggle,
      allowMercyTrap: mercyToggle,
    };

    controlsGrid.append(slidersPanel, togglesPanel);

    // Pie de acciones
    const footer = createEl('div', 'ut-dock-row');
    footer.style.justifyContent = 'space-between';
    footer.style.borderTop = '2px solid #2c3040';
    footer.style.paddingTop = '12px';

    const resetBtn = createEl('button', 'ut-mini-btn', 'Restablecer');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', () => {
      this.setConfig({ ...DEFAULT_SANDBOX_CONFIG });
      this.notifyChanged();
    });

    const footerRight = createEl('div', 'ut-dock-row');
    const cancelBtn = createEl('button', 'ut-btn ut-btn-compact', 'Cancelar');
    cancelBtn.type = 'button';
    cancelBtn.style.width = 'auto';
    cancelBtn.style.padding = '10px 16px';
    cancelBtn.addEventListener('click', () => {
      this.openFlag = false;
      this.cb.onClose();
    });

    const startBtn = createEl('button', 'ut-btn ut-btn-primary ut-btn-compact', '♥ Iniciar Sandbox');
    startBtn.type = 'button';
    startBtn.style.width = 'auto';
    startBtn.style.padding = '10px 22px';
    startBtn.addEventListener('click', () => {
      const copy = this.getConfig();
      this.openFlag = false;
      this.cb.onStartSandbox(copy);
    });

    footerRight.append(cancelBtn, startBtn);
    footer.append(resetBtn, footerRight);

    this.rootEl.append(header, presetsPanel, controlsGrid, footer);
    container.append(this.rootEl);

    this.syncControls();
  }

  private buildSlider(
    parent: HTMLElement,
    label: string,
    min: number,
    max: number,
    step: number,
    format: (v: number) => string,
    onChange: (v: number) => void,
  ): SliderBinding {
    const field = createEl('div', 'ut-field');
    const lbl = createEl('label', '');
    lbl.append(createEl('span', '', label));
    const valueEl = createEl('strong', '', format(min));
    valueEl.style.color = '#ffe24a';
    lbl.append(valueEl);

    const input = createEl('input', 'ut-range');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.addEventListener('input', () => {
      const val = Number(input.value);
      valueEl.textContent = format(val);
      onChange(val);
    });

    field.append(lbl, input);
    parent.append(field);
    return { input, valueEl, format };
  }

  private buildToggle(
    parent: HTMLElement,
    title: string,
    description: string,
    onChange: (checked: boolean) => void,
  ): HTMLInputElement {
    const wrap = createEl('label', 'ut-checkbox-row');
    wrap.style.alignItems = 'flex-start';
    wrap.style.padding = '8px 10px';
    wrap.style.background = '#08080d';
    wrap.style.border = '2px solid #2b2f40';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.style.marginTop = '2px';
    input.style.accentColor = '#ffe24a';
    input.addEventListener('change', () => onChange(input.checked));

    const textCol = createEl('span', '');
    textCol.style.display = 'flex';
    textCol.style.flexDirection = 'column';
    textCol.style.gap = '2px';

    const titleEl = createEl('strong', '', title);
    titleEl.style.color = '#f7f7f2';
    const descEl = createEl('span', '', description);
    descEl.style.fontSize = '10px';
    descEl.style.color = '#9da3b0';
    descEl.style.lineHeight = '1.35';

    textCol.append(titleEl, descEl);
    wrap.append(input, textCol);
    parent.append(wrap);
    return input;
  }

  private applyPreset(preset: SandboxPreset): void {
    this.setConfig({ ...preset.config });
    this.notifyChanged();
  }

  private notifyChanged(): void {
    this.updateActivePresetHighlight();
    this.cb.onChange?.(this.getConfig());
  }

  private syncControls(): void {
    this.setSliderValue('friskMaxHp', this.config.friskMaxHp);
    this.setSliderValue('friskLv', this.config.friskLv);
    this.setSliderValue('initialAiLevel', this.config.initialAiLevel);
    this.setSliderValue('friskSpeedMultiplier', this.config.friskSpeedMultiplier);
    this.setSliderValue('turnDurationSec', this.config.turnDurationSec);
    this.setSliderValue('boxWidth', this.config.boxWidth);
    this.setSliderValue('boxHeight', this.config.boxHeight);

    this.toggles.infiniteStamina.checked = this.config.infiniteStamina;
    this.toggles.startInLastBreath.checked = this.config.startInLastBreath;
    this.toggles.allowItems.checked = this.config.allowItems;
    this.toggles.allowMercyTrap.checked = this.config.allowMercyTrap;

    this.updateActivePresetHighlight();
  }

  private setSliderValue(key: keyof SandboxUI['sliders'], value: number): void {
    const bind = this.sliders[key];
    bind.input.value = String(value);
    bind.valueEl.textContent = bind.format(value);
  }

  private updateActivePresetHighlight(): void {
    for (const preset of SANDBOX_PRESETS) {
      const btn = this.presetButtons.get(preset.id);
      if (!btn) continue;
      btn.classList.toggle('active', this.configsEqual(this.config, preset.config));
    }
  }

  private configsEqual(a: SandboxConfig, b: SandboxConfig): boolean {
    return (
      a.friskMaxHp === b.friskMaxHp &&
      a.friskLv === b.friskLv &&
      a.initialAiLevel === b.initialAiLevel &&
      a.infiniteStamina === b.infiniteStamina &&
      a.startInLastBreath === b.startInLastBreath &&
      a.allowItems === b.allowItems &&
      a.allowMercyTrap === b.allowMercyTrap &&
      a.boxWidth === b.boxWidth &&
      a.boxHeight === b.boxHeight &&
      Math.abs(a.turnDurationSec - b.turnDurationSec) < 0.01 &&
      Math.abs(a.friskSpeedMultiplier - b.friskSpeedMultiplier) < 0.01
    );
  }

  open(initialConfig?: SandboxConfig): void {
    if (initialConfig) {
      this.config = { ...initialConfig };
    }
    this.rootEl.classList.remove('hidden');
    this.syncControls();
    this.openFlag = true;
  }

  close(): void {
    this.openFlag = false;
  }

  isOpen(): boolean {
    return this.openFlag;
  }

  setConfig(config: SandboxConfig): void {
    this.config = { ...config };
    this.syncControls();
  }

  getConfig(): SandboxConfig {
    return { ...this.config };
  }

  destroy(): void {
    this.rootEl.remove();
  }
}
