import type {
  AttackPattern,
  BoneColor,
  PatternEvent,
  PatternEventKind,
} from '../battle/types';
import type { Direction4 } from '../core/types';
import { DEFAULT_BOX_HEIGHT, DEFAULT_BOX_WIDTH } from '../battle/constants';

export interface PatternEditorCallbacks {
  onSavePattern: (pattern: AttackPattern) => void;
  onDeletePattern: (patternId: string) => void;
  onTestPattern: (pattern: AttackPattern) => void;
  onClose: () => void;
}

// Lienzo a escala 2x de la caja canónica 340×176 (aspect-ratio exacto 340/176)
const CANVAS_SCALE = 2;
const CANVAS_W = DEFAULT_BOX_WIDTH * CANVAS_SCALE; // 680
const CANVAS_H = DEFAULT_BOX_HEIGHT * CANVAS_SCALE; // 352

const KIND_LABELS: Record<PatternEventKind, string> = {
  bone_wave: 'Hueso Ola',
  bone_wall: 'Muro de Huesos',
  blaster: 'Gaster Blaster',
  soul_slam: 'Soul Slam',
  box_resize: 'Tamaño Caja',
};

const KIND_SHORT: Record<PatternEventKind, string> = {
  bone_wave: 'OLA',
  bone_wall: 'MURO',
  blaster: 'GB',
  soul_slam: 'SLAM',
  box_resize: 'CAJA',
};

const COLOR_HEX: Record<BoneColor, string> = {
  white: '#ffffff',
  blue: '#28d8ff',
  orange: '#ff9422',
};

const EDGE_LABELS: Record<Direction4, string> = {
  left: 'Izq',
  right: 'Der',
  up: 'Arriba',
  down: 'Abajo',
};

import { computePatternStaminaCost } from '../battle/patternEditor';

/**
 * Calcula un coste equilibrado de Energía usando la fórmula oficial del motor de batalla.
 */
export function calculatePatternStaminaCost(
  events: readonly PatternEvent[],
  durationSec: number,
): number {
  return computePatternStaminaCost({ events: [...events], durationSec });
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function clonePattern(p: AttackPattern): AttackPattern {
  return {
    ...p,
    events: p.events.map((e) => ({ ...e })),
  };
}

function createEmptyPattern(): AttackPattern {
  return {
    id: makeId('pat'),
    name: 'Nuevo Combo de Huesos',
    description: 'Patrón personalizado creado en el Editor del Corredor.',
    author: 'player',
    durationSec: 4.0,
    staminaCost: 12,
    events: [],
  };
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

interface DragState {
  active: boolean;
  startNormX: number;
  startNormY: number;
  currNormX: number;
  currNormY: number;
  startCanvasX: number;
  startCanvasY: number;
  currCanvasX: number;
  currCanvasY: number;
}

/**
 * Editor visual completo de Patrones / Combos en la Caja de Batalla (340×176 escalado).
 * Integrado con las clases CSS semánticas de `styles/main.css`.
 */
export class PatternEditorUI {
  readonly rootEl: HTMLDivElement;

  private patterns: AttackPattern[] = [];
  private draft: AttackPattern = createEmptyPattern();
  private selectedEventId: string | null = null;
  private openFlag = false;

  // Herramienta activa
  private activeKind: PatternEventKind = 'bone_wave';
  private activeColor: BoneColor = 'white';
  private activeEdge: Direction4 = 'right';
  private activeSpeed = 230;
  private activeLengthRatio = 0.45;
  private activeCount = 3;
  private activeGapRatio = 0.34;
  private activeBoxWidth = DEFAULT_BOX_WIDTH;
  private activeBoxHeight = DEFAULT_BOX_HEIGHT;
  private scrubTime = 0;

  // Reproducción de vista previa
  private playingPreview = false;
  private rafId: number | null = null;
  private lastRafMs = 0;

  private drag: DragState = {
    active: false,
    startNormX: 0.5,
    startNormY: 0.5,
    currNormX: 0.5,
    currNormY: 0.5,
    startCanvasX: CANVAS_W / 2,
    startCanvasY: CANVAS_H / 2,
    currCanvasX: CANVAS_W / 2,
    currCanvasY: CANVAS_H / 2,
  };

  // Referencias DOM
  private readonly listEl: HTMLDivElement;
  private readonly deleteBtn: HTMLButtonElement;
  private readonly nameInput: HTMLInputElement;
  private readonly descInput: HTMLInputElement;
  private readonly canonNoticeEl: HTMLSpanElement;
  private readonly durationSlider: HTMLInputElement;
  private readonly durationValueEl: HTMLSpanElement;
  private readonly costBadgeEl: HTMLSpanElement;

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly canvasTipEl: HTMLDivElement;

  private readonly kindButtons = new Map<PatternEventKind, HTMLButtonElement>();
  private readonly colorButtons = new Map<BoneColor, HTMLButtonElement>();
  private readonly edgeButtons = new Map<Direction4, HTMLButtonElement>();
  private readonly colorGroupEl: HTMLDivElement;
  private readonly edgeGroupEl: HTMLDivElement;
  private readonly countWrapEl: HTMLDivElement;
  private readonly gapWrapEl: HTMLDivElement;
  private readonly boxSizeWrapEl: HTMLDivElement;

  private readonly timeSlider: HTMLInputElement;
  private readonly timeValueEl: HTMLSpanElement;
  private readonly speedSlider: HTMLInputElement;
  private readonly speedValueEl: HTMLSpanElement;
  private readonly lengthSlider: HTMLInputElement;
  private readonly lengthValueEl: HTMLSpanElement;
  private readonly countSlider: HTMLInputElement;
  private readonly countValueEl: HTMLSpanElement;
  private readonly gapSlider: HTMLInputElement;
  private readonly gapValueEl: HTMLSpanElement;
  private readonly boxWSlider: HTMLInputElement;
  private readonly boxWValueEl: HTMLSpanElement;
  private readonly boxHSlider: HTMLInputElement;
  private readonly boxHValueEl: HTMLSpanElement;

  private readonly playPreviewBtn: HTMLButtonElement;
  private readonly deleteEventBtn: HTMLButtonElement;
  private readonly timelineTrackEl: HTMLDivElement;
  private readonly timelinePlayheadEl: HTMLDivElement;
  private readonly scrubSlider: HTMLInputElement;
  private readonly scrubReadoutEl: HTMLSpanElement;
  private readonly eventsListEl: HTMLDivElement;
  private readonly statusToastEl: HTMLDivElement;

  private readonly jsonPanelEl: HTMLDivElement;
  private readonly jsonTextarea: HTMLTextAreaElement;
  private readonly fileInput: HTMLInputElement;

  constructor(
    container: HTMLElement,
    private readonly cb: PatternEditorCallbacks,
  ) {
    this.rootEl = el('div', 'ut-modal');
    this.rootEl.setAttribute('role', 'dialog');
    this.rootEl.setAttribute('aria-label', 'Editor de Patrones en la Caja');

    // --- Cabecera ---
    const header = el('div', 'ut-modal-header');
    const titleWrap = el('div', '');
    titleWrap.append(
      el('h2', '', 'EDITOR DE PATRONES Y COMBOS'),
    );
    const sub = el('div', '', 'Coloca olas de huesos, muros, Gaster Blasters y Soul Slams en la caja (340×176).');
    sub.style.fontSize = '11px';
    sub.style.color = '#9da3b0';
    sub.style.marginTop = '4px';
    titleWrap.append(sub);

    const closeBtn = el('button', 'ut-mini-btn', '✕ Volver');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => {
      this.stopPreviewPlayback();
      this.openFlag = false;
      this.cb.onClose();
    });
    header.append(titleWrap, closeBtn);

    // --- Cuerpo 2 columnas (.ut-grid-2) ---
    const grid = el('div', 'ut-grid-2');

    // Columna Izquierda: Lista lateral de patrones + botones de gestión + JSON
    const sidebar = el('aside', 'ut-panel');
    sidebar.append(el('h3', '', 'Biblioteca de Patrones'));

    const sideActions = el('div', 'ut-dock-row');
    const newBtn = el('button', 'ut-mini-btn', '+ Nuevo');
    newBtn.type = 'button';
    newBtn.style.borderColor = '#ffe24a';
    newBtn.style.color = '#ffe24a';
    newBtn.addEventListener('click', () => this.createNewDraft());

    const dupBtn = el('button', 'ut-mini-btn', 'Duplicar');
    dupBtn.type = 'button';
    dupBtn.addEventListener('click', () => this.duplicateCurrentDraft());

    this.deleteBtn = el('button', 'ut-mini-btn ut-btn-danger', 'Eliminar');
    this.deleteBtn.type = 'button';
    this.deleteBtn.addEventListener('click', () => this.deleteCurrentPattern());

    sideActions.append(newBtn, dupBtn, this.deleteBtn);

    this.listEl = el('div', '');
    this.listEl.style.display = 'flex';
    this.listEl.style.flexDirection = 'column';
    this.listEl.style.gap = '6px';
    this.listEl.style.maxHeight = '340px';
    this.listEl.style.overflowY = 'auto';

    const jsonActions = el('div', 'ut-dock-row');
    const exportBtn = el('button', 'ut-mini-btn', 'Exportar JSON');
    exportBtn.type = 'button';
    exportBtn.addEventListener('click', () => this.handleExportJson());

    const importBtn = el('button', 'ut-mini-btn', 'Importar JSON');
    importBtn.type = 'button';
    importBtn.addEventListener('click', () => this.toggleJsonPanel(true));

    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = '.json,application/json';
    this.fileInput.className = 'hidden';
    this.fileInput.addEventListener('change', () => this.handleFileImport());

    jsonActions.append(exportBtn, importBtn, this.fileInput);

    // Panel inline para Importar/Exportar JSON
    this.jsonPanelEl = el('div', 'hidden');
    this.jsonPanelEl.style.display = 'flex';
    this.jsonPanelEl.style.flexDirection = 'column';
    this.jsonPanelEl.style.gap = '6px';
    this.jsonTextarea = document.createElement('textarea');
    this.jsonTextarea.className = 'ut-textarea';
    this.jsonTextarea.rows = 5;
    this.jsonTextarea.placeholder = 'Pega aquí el JSON del patrón...';

    const jsonDrawerBtns = el('div', 'ut-dock-row');
    const applyJsonBtn = el('button', 'ut-mini-btn', 'Cargar JSON');
    applyJsonBtn.type = 'button';
    applyJsonBtn.style.borderColor = '#28d8ff';
    applyJsonBtn.addEventListener('click', () => this.importFromText(this.jsonTextarea.value));

    const loadFileBtn = el('button', 'ut-mini-btn', 'Archivo...');
    loadFileBtn.type = 'button';
    loadFileBtn.addEventListener('click', () => this.fileInput.click());

    const hideJsonBtn = el('button', 'ut-mini-btn', 'Cerrar');
    hideJsonBtn.type = 'button';
    hideJsonBtn.addEventListener('click', () => this.toggleJsonPanel(false));

    jsonDrawerBtns.append(applyJsonBtn, loadFileBtn, hideJsonBtn);
    this.jsonPanelEl.append(this.jsonTextarea, jsonDrawerBtns);

    sidebar.append(sideActions, this.listEl, jsonActions, this.jsonPanelEl);

    // Columna Derecha: Metadatos + Lienzo + Paleta + Línea de tiempo
    const workspace = el('section', 'ut-panel');

    // Metadatos del patrón (nombre, descripción, duración 2.0s-6.0s, coste Energía)
    const metaRow = el('div', '');
    metaRow.style.display = 'grid';
    metaRow.style.gridTemplateColumns = 'repeat(auto-fit, minmax(170px, 1fr))';
    metaRow.style.gap = '10px';

    const nameField = el('div', 'ut-field');
    nameField.append(el('label', '', 'Nombre del Patrón'));
    this.nameInput = el('input', 'ut-input');
    this.nameInput.type = 'text';
    this.nameInput.maxLength = 42;
    this.nameInput.addEventListener('input', () => {
      this.draft.name = this.nameInput.value;
    });
    this.canonNoticeEl = el('span', '', '');
    this.canonNoticeEl.style.fontSize = '10px';
    this.canonNoticeEl.style.color = '#9da3b0';
    nameField.append(this.nameInput, this.canonNoticeEl);

    const descField = el('div', 'ut-field');
    descField.append(el('label', '', 'Descripción'));
    this.descInput = el('input', 'ut-input');
    this.descInput.type = 'text';
    this.descInput.maxLength = 90;
    this.descInput.addEventListener('input', () => {
      this.draft.description = this.descInput.value;
    });
    descField.append(this.descInput);

    const durField = el('div', 'ut-field');
    const durLbl = el('label', '');
    durLbl.append(el('span', '', 'Duración (2.0s–6.0s)'));
    this.durationValueEl = el('strong', '', '4.0s');
    this.durationValueEl.style.color = '#ffe24a';
    durLbl.append(this.durationValueEl);
    this.durationSlider = el('input', 'ut-range');
    this.durationSlider.type = 'range';
    this.durationSlider.min = '2.0';
    this.durationSlider.max = '6.0';
    this.durationSlider.step = '0.1';
    this.durationSlider.value = '4.0';
    this.durationSlider.addEventListener('input', () => {
      this.draft.durationSec = round2(Number(this.durationSlider.value));
      this.durationValueEl.textContent = `${this.draft.durationSec.toFixed(1)}s`;
      this.scrubSlider.max = String(this.draft.durationSec);
      this.timeSlider.max = String(this.draft.durationSec);
      if (this.scrubTime > this.draft.durationSec) {
        this.setScrubTime(this.draft.durationSec);
      }
      this.recomputeCost();
      this.renderTimeline();
      this.renderCanvas();
    });
    durField.append(durLbl, this.durationSlider);

    const costField = el('div', 'ut-field');
    costField.append(el('label', '', 'Coste Calculado'));
    this.costBadgeEl = el('span', '', '12 EN');
    this.costBadgeEl.style.display = 'inline-block';
    this.costBadgeEl.style.alignSelf = 'flex-start';
    this.costBadgeEl.style.padding = '6px 10px';
    this.costBadgeEl.style.border = '2px solid #ffe24a';
    this.costBadgeEl.style.color = '#ffe24a';
    this.costBadgeEl.style.fontWeight = '700';
    this.costBadgeEl.style.fontSize = '14px';
    costField.append(this.costBadgeEl);

    metaRow.append(nameField, descField, durField, costField);

    // Zona central: Lienzo interactivo 340×176 + Controles del evento (1 columna en <=820px)
    const stageRow = el('div', 'editor-stage-grid');

    const canvasCol = el('div', '');
    canvasCol.style.display = 'flex';
    canvasCol.style.flexDirection = 'column';
    canvasCol.style.gap = '6px';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'editor-canvas-box';
    this.canvas.width = CANVAS_W;
    this.canvas.height = CANVAS_H;
    this.ctx = this.canvas.getContext('2d');
    this.bindCanvasEvents();

    this.canvasTipEl = el('div', 'ut-hint-strip', 'Haz clic o arrastra sobre la caja para colocar un evento.');
    canvasCol.append(this.canvas, this.canvasTipEl);

    // Controles de evento
    const paletteCol = el('div', '');
    paletteCol.style.display = 'flex';
    paletteCol.style.flexDirection = 'column';
    paletteCol.style.gap = '8px';

    // Tipo de evento
    const kindBlock = el('div', 'ut-field');
    kindBlock.append(el('label', '', 'Tipo de Evento'));
    const kindRow = el('div', 'ut-dock-row');
    (['bone_wave', 'bone_wall', 'blaster', 'soul_slam', 'box_resize'] as const).forEach((kind) => {
      const b = el('button', 'ut-mini-btn', KIND_LABELS[kind]);
      b.type = 'button';
      b.addEventListener('click', () => this.setActiveKind(kind));
      this.kindButtons.set(kind, b);
      kindRow.append(b);
    });
    kindBlock.append(kindRow);

    // Color de hueso
    this.colorGroupEl = el('div', 'ut-field');
    this.colorGroupEl.append(el('label', '', 'Color de Hueso'));
    const colorRow = el('div', 'ut-dock-row');
    (
      [
        ['white', 'Blanco'],
        ['blue', 'Azul'],
        ['orange', 'Naranja'],
      ] as const
    ).forEach(([col, lbl]) => {
      const b = el('button', 'ut-mini-btn', lbl);
      b.type = 'button';
      b.style.borderLeft = `4px solid ${COLOR_HEX[col]}`;
      b.addEventListener('click', () => this.setActiveColor(col));
      this.colorButtons.set(col, b);
      colorRow.append(b);
    });
    this.colorGroupEl.append(colorRow);

    // Borde
    this.edgeGroupEl = el('div', 'ut-field');
    this.edgeGroupEl.append(el('label', '', 'Borde / Dirección'));
    const edgeRow = el('div', 'ut-dock-row');
    (['left', 'right', 'up', 'down'] as const).forEach((edge) => {
      const b = el('button', 'ut-mini-btn', EDGE_LABELS[edge]);
      b.type = 'button';
      b.addEventListener('click', () => this.setActiveEdge(edge));
      this.edgeButtons.set(edge, b);
      edgeRow.append(b);
    });
    this.edgeGroupEl.append(edgeRow);

    // Sliders
    const timeCtrl = this.makeRangeField('Tiempo (s)', 0, 6, 0.05, 0, '0.00s', (v) => {
      this.setScrubTime(v);
    });
    this.timeSlider = timeCtrl.input;
    this.timeValueEl = timeCtrl.valueEl;

    const speedCtrl = this.makeRangeField('Velocidad', 100, 460, 10, this.activeSpeed, '230 px/s', (v) => {
      this.activeSpeed = Math.round(v);
      this.speedValueEl.textContent = `${this.activeSpeed} px/s`;
    });
    this.speedSlider = speedCtrl.input;
    this.speedValueEl = speedCtrl.valueEl;

    const lenCtrl = this.makeRangeField('Longitud', 0.15, 0.85, 0.05, this.activeLengthRatio, '45%', (v) => {
      this.activeLengthRatio = round2(v);
      this.lengthValueEl.textContent = `${Math.round(this.activeLengthRatio * 100)}%`;
    });
    this.lengthSlider = lenCtrl.input;
    this.lengthValueEl = lenCtrl.valueEl;

    const countCtrl = this.makeRangeField('Huesos por Ola', 1, 6, 1, this.activeCount, '3', (v) => {
      this.activeCount = Math.round(v);
      this.countValueEl.textContent = String(this.activeCount);
    });
    this.countWrapEl = countCtrl.wrap;
    this.countSlider = countCtrl.input;
    this.countValueEl = countCtrl.valueEl;

    const gapCtrl = this.makeRangeField('Hueco del Muro', 0.18, 0.56, 0.02, this.activeGapRatio, '34%', (v) => {
      this.activeGapRatio = round2(v);
      this.gapValueEl.textContent = `${Math.round(this.activeGapRatio * 100)}%`;
    });
    this.gapWrapEl = gapCtrl.wrap;
    this.gapSlider = gapCtrl.input;
    this.gapValueEl = gapCtrl.valueEl;

    this.boxSizeWrapEl = el('div', '');
    this.boxSizeWrapEl.style.display = 'flex';
    this.boxSizeWrapEl.style.flexDirection = 'column';
    this.boxSizeWrapEl.style.gap = '6px';

    const bwCtrl = this.makeRangeField('Ancho Caja', 180, 460, 10, this.activeBoxWidth, `${this.activeBoxWidth}px`, (v) => {
      this.activeBoxWidth = Math.round(v);
      this.boxWValueEl.textContent = `${this.activeBoxWidth}px`;
      this.renderCanvas();
    });
    this.boxWSlider = bwCtrl.input;
    this.boxWValueEl = bwCtrl.valueEl;

    const bhCtrl = this.makeRangeField('Alto Caja', 120, 240, 8, this.activeBoxHeight, `${this.activeBoxHeight}px`, (v) => {
      this.activeBoxHeight = Math.round(v);
      this.boxHValueEl.textContent = `${this.activeBoxHeight}px`;
      this.renderCanvas();
    });
    this.boxHSlider = bhCtrl.input;
    this.boxHValueEl = bhCtrl.valueEl;
    this.boxSizeWrapEl.append(bwCtrl.wrap, bhCtrl.wrap);

    paletteCol.append(
      kindBlock,
      this.colorGroupEl,
      this.edgeGroupEl,
      timeCtrl.wrap,
      speedCtrl.wrap,
      lenCtrl.wrap,
      this.countWrapEl,
      this.gapWrapEl,
      this.boxSizeWrapEl,
    );

    stageRow.append(canvasCol, paletteCol);

    // --- Línea de Tiempo Visual (0s–6s) ---
    const timelineWrap = el('div', '');
    timelineWrap.style.display = 'flex';
    timelineWrap.style.flexDirection = 'column';
    timelineWrap.style.gap = '6px';

    const tlHeader = el('div', 'ut-dock-row');
    tlHeader.style.justifyContent = 'space-between';

    const tlLeft = el('div', 'ut-dock-row');
    tlLeft.append(el('h3', '', 'Línea de Tiempo (0s–6s)'));
    this.playPreviewBtn = el('button', 'ut-mini-btn', '▶ Vista Previa');
    this.playPreviewBtn.type = 'button';
    this.playPreviewBtn.style.borderColor = '#28d8ff';
    this.playPreviewBtn.addEventListener('click', () => this.togglePreviewPlayback());
    tlLeft.append(this.playPreviewBtn);

    const tlRight = el('div', 'ut-dock-row');
    this.scrubReadoutEl = el('span', '', '0.00s / 4.0s');
    this.scrubReadoutEl.style.fontSize = '12px';
    this.scrubReadoutEl.style.color = '#ffe24a';

    this.deleteEventBtn = el('button', 'ut-mini-btn ut-btn-danger', '🗑 Eliminar evento');
    this.deleteEventBtn.type = 'button';
    this.deleteEventBtn.disabled = true;
    this.deleteEventBtn.addEventListener('click', () => {
      if (this.selectedEventId) {
        this.removeEvent(this.selectedEventId);
        this.showStatus('Evento eliminado.');
      }
    });

    const clearBtn = el('button', 'ut-mini-btn ut-btn-danger', 'Vaciar');
    clearBtn.type = 'button';
    clearBtn.addEventListener('click', () => {
      this.draft.events = [];
      this.selectedEventId = null;
      this.recomputeCost();
      this.renderTimeline();
      this.renderCanvas();
    });
    tlRight.append(this.scrubReadoutEl, this.deleteEventBtn, clearBtn);
    tlHeader.append(tlLeft, tlRight);

    this.timelineTrackEl = el('div', 'editor-timeline');
    this.timelinePlayheadEl = el('div', 'editor-playhead');
    this.timelineTrackEl.append(this.timelinePlayheadEl);

    this.scrubSlider = el('input', 'ut-range');
    this.scrubSlider.type = 'range';
    this.scrubSlider.min = '0';
    this.scrubSlider.max = '4.0';
    this.scrubSlider.step = '0.02';
    this.scrubSlider.value = '0';
    this.scrubSlider.setAttribute('aria-label', 'Slider de tiempo del patrón');
    this.scrubSlider.addEventListener('input', () => {
      const next = Number(this.scrubSlider.value);
      if (!Number.isFinite(next)) return;
      this.stopPreviewPlayback();
      this.setScrubTime(next);
    });

    this.eventsListEl = el('div', 'ut-dock-row');
    this.eventsListEl.style.maxHeight = '120px';
    this.eventsListEl.style.overflowY = 'auto';

    timelineWrap.append(tlHeader, this.timelineTrackEl, this.scrubSlider, this.eventsListEl);

    // --- Pie de acciones sticky ---
    const footer = el('div', 'ut-dock-row ut-modal-sticky-footer');

    this.statusToastEl = el('div', '', '');
    this.statusToastEl.style.fontSize = '11px';
    this.statusToastEl.style.color = '#28d8ff';

    const footerActions = el('div', 'ut-dock-row');
    const saveBtn = el('button', 'ut-btn ut-btn-compact', 'Guardar Patrón');
    saveBtn.type = 'button';
    saveBtn.style.width = 'auto';
    saveBtn.style.padding = '10px 16px';
    saveBtn.style.borderColor = '#28d8ff';
    saveBtn.addEventListener('click', () => this.handleSavePattern());

    const testBtn = el('button', 'ut-btn ut-btn-primary ut-btn-compact', '▶ Probar contra IA de Frisk');
    testBtn.type = 'button';
    testBtn.style.width = 'auto';
    testBtn.style.padding = '10px 18px';
    testBtn.addEventListener('click', () => this.handleTestPattern());

    footerActions.append(saveBtn, testBtn);
    footer.append(this.statusToastEl, footerActions);

    workspace.append(metaRow, stageRow, timelineWrap, footer);
    grid.append(sidebar, workspace);
    this.rootEl.append(header, grid);
    container.append(this.rootEl);

    this.setActiveKind('bone_wave');
    this.setActiveColor('white');
    this.setActiveEdge('right');
  }

  private makeRangeField(
    label: string,
    min: number,
    max: number,
    step: number,
    initial: number,
    initialText: string,
    onChange: (value: number) => void,
  ): { wrap: HTMLDivElement; input: HTMLInputElement; valueEl: HTMLSpanElement } {
    const wrap = el('div', 'ut-field');
    const lbl = el('label', '');
    lbl.append(el('span', '', label));
    const valueEl = el('strong', '', initialText);
    valueEl.style.color = '#ffe24a';
    lbl.append(valueEl);

    const input = el('input', 'ut-range');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(initial);
    input.addEventListener('input', () => {
      const v = Number(input.value);
      if (Number.isFinite(v)) onChange(v);
    });

    wrap.append(lbl, input);
    return { wrap, input, valueEl };
  }

  open(patterns: readonly AttackPattern[], activePatternId?: string): void {
    this.rootEl.classList.remove('hidden');
    this.openFlag = true;
    this.setPatterns(patterns, activePatternId);
  }

  close(): void {
    this.stopPreviewPlayback();
    this.openFlag = false;
  }

  isOpen(): boolean {
    return this.openFlag;
  }

  setPatterns(patterns: readonly AttackPattern[], activePatternId?: string): void {
    this.rootEl.classList.remove('hidden');
    this.patterns = patterns.map(clonePattern);
    const found =
      (activePatternId ? this.patterns.find((p) => p.id === activePatternId) : undefined) ??
      this.patterns.find((p) => p.id === this.draft.id) ??
      this.patterns[0];

    if (found) {
      this.loadDraft(found);
    } else {
      this.draft = createEmptyPattern();
    }
    this.renderAll();
  }

  private loadDraft(pattern: AttackPattern): void {
    this.stopPreviewPlayback();
    this.draft = clonePattern(pattern);
    this.selectedEventId = null;
    this.scrubTime = 0;
    this.syncDraftInputs();
  }

  private syncDraftInputs(): void {
    this.nameInput.value = this.draft.name;
    this.descInput.value = this.draft.description;
    this.durationSlider.value = String(this.draft.durationSec);
    this.durationValueEl.textContent = `${this.draft.durationSec.toFixed(1)}s`;
    this.scrubSlider.max = String(this.draft.durationSec);
    this.timeSlider.max = String(this.draft.durationSec);
    this.setScrubTime(Math.min(this.scrubTime, this.draft.durationSec));
    this.recomputeCost();

    const isCanon = this.draft.author === 'canon';
    this.canonNoticeEl.textContent = isCanon
      ? 'Preset canónico (al guardar se crea copia propia)'
      : 'Patrón personalizado';
    this.deleteBtn.disabled = isCanon || !this.patterns.some((p) => p.id === this.draft.id);
    this.deleteBtn.style.opacity = this.deleteBtn.disabled ? '0.45' : '1';
  }

  private recomputeCost(): void {
    this.draft.staminaCost = calculatePatternStaminaCost(
      this.draft.events,
      this.draft.durationSec,
    );
    this.costBadgeEl.textContent = `${this.draft.staminaCost} EN`;
  }

  private setActiveKind(kind: PatternEventKind): void {
    this.activeKind = kind;
    this.kindButtons.forEach((btn, k) => btn.classList.toggle('active', k === kind));

    const usesColor = kind === 'bone_wave' || kind === 'bone_wall';
    const usesEdge = kind === 'bone_wave' || kind === 'bone_wall' || kind === 'soul_slam';
    this.colorGroupEl.classList.toggle('hidden', !usesColor);
    this.edgeGroupEl.classList.toggle('hidden', !usesEdge);
    this.countWrapEl.classList.toggle('hidden', kind !== 'bone_wave');
    this.gapWrapEl.classList.toggle('hidden', kind !== 'bone_wall');
    this.boxSizeWrapEl.classList.toggle('hidden', kind !== 'box_resize');

    const tips: Record<PatternEventKind, string> = {
      bone_wave: 'Haz clic en la caja para colocar una ola de huesos desde el borde elegido.',
      bone_wall: 'Haz clic en la caja para ubicar el hueco del muro de huesos.',
      blaster: 'Haz clic para situar el Gaster Blaster y arrastra para apuntar el rayo.',
      soul_slam: 'Haz clic o arrastra hacia la pared donde azotarás el Alma.',
      box_resize: 'Ajusta Ancho/Alto y haz clic en la caja para programar el cambio de tamaño.',
    };
    this.canvasTipEl.textContent = tips[kind];
    this.renderCanvas();
  }

  private setActiveColor(color: BoneColor): void {
    this.activeColor = color;
    this.colorButtons.forEach((btn, c) => btn.classList.toggle('active', c === color));
  }

  private setActiveEdge(edge: Direction4): void {
    this.activeEdge = edge;
    this.edgeButtons.forEach((btn, e) => btn.classList.toggle('active', e === edge));
  }

  private setScrubTime(t: number): void {
    const clamped = clamp(round2(t), 0, this.draft.durationSec);
    this.scrubTime = clamped;
    this.scrubSlider.value = String(clamped);
    this.timeSlider.value = String(clamped);
    this.timeValueEl.textContent = `${clamped.toFixed(2)}s`;
    this.scrubReadoutEl.textContent = `${clamped.toFixed(2)}s / ${this.draft.durationSec.toFixed(1)}s`;
    const pct = this.draft.durationSec > 0 ? (clamped / this.draft.durationSec) * 100 : 0;
    this.timelinePlayheadEl.style.left = `${pct.toFixed(2)}%`;
    this.renderCanvas();
  }

  private createNewDraft(): void {
    const fresh = createEmptyPattern();
    this.loadDraft(fresh);
    this.renderAll();
    this.showStatus('Nuevo patrón en blanco listo para diseñar.');
  }

  private duplicateCurrentDraft(): void {
    const copy = clonePattern(this.draft);
    copy.id = makeId('pat');
    copy.author = 'player';
    copy.name = `${this.draft.name.slice(0, 32)} (Copia)`;
    copy.events = copy.events.map((ev) => ({ ...ev, id: makeId('ev') }));
    this.patterns.push(copy);
    this.loadDraft(copy);
    this.cb.onSavePattern(clonePattern(copy));
    this.renderAll();
    this.showStatus(`Duplicado como «${copy.name}».`);
  }

  private deleteCurrentPattern(): void {
    if (this.draft.author === 'canon') {
      this.showStatus('Los presets canónicos no se eliminan; usa Duplicar.');
      return;
    }
    const targetId = this.draft.id;
    this.patterns = this.patterns.filter((p) => p.id !== targetId);
    this.cb.onDeletePattern(targetId);
    const next = this.patterns[0] ?? createEmptyPattern();
    this.loadDraft(next);
    this.renderAll();
    this.showStatus('Patrón eliminado.');
  }

  private buildFinalizedDraftForSave(): AttackPattern {
    const clean = clonePattern(this.draft);
    clean.name = clean.name.trim() || 'Combo Sin Nombre';
    clean.description = clean.description.trim() || 'Patrón personalizado de Sans.';
    clean.durationSec = clamp(round2(clean.durationSec), 2.0, 6.0);
    clean.events = clean.events
      .map((ev) => ({ ...ev, timeSec: clamp(round2(ev.timeSec), 0, clean.durationSec) }))
      .sort((a, b) => a.timeSec - b.timeSec);
    clean.staminaCost = calculatePatternStaminaCost(clean.events, clean.durationSec);

    if (clean.author === 'canon') {
      clean.id = makeId('pat');
      clean.author = 'player';
      if (!clean.name.includes('(Edit)')) {
        clean.name = `${clean.name.slice(0, 34)} (Edit)`;
      }
    }
    return clean;
  }

  private handleSavePattern(): void {
    const saved = this.buildFinalizedDraftForSave();
    const idx = this.patterns.findIndex((p) => p.id === saved.id);
    if (idx >= 0) {
      this.patterns[idx] = clonePattern(saved);
    } else {
      this.patterns.push(clonePattern(saved));
    }
    this.loadDraft(saved);
    this.cb.onSavePattern(clonePattern(saved));
    this.renderAll();
    this.showStatus(`Guardado: «${saved.name}» (${saved.events.length} ev · ${saved.staminaCost} EN).`);
  }

  private handleTestPattern(): void {
    const playable = clonePattern(this.draft);
    playable.name = playable.name.trim() || 'Prueba Rápida';
    playable.events = [...playable.events].sort((a, b) => a.timeSec - b.timeSec);
    playable.staminaCost = calculatePatternStaminaCost(playable.events, playable.durationSec);
    this.stopPreviewPlayback();
    this.openFlag = false;
    this.cb.onTestPattern(playable);
  }

  private handleExportJson(): void {
    const json = JSON.stringify(this.draft, null, 2);
    this.jsonTextarea.value = json;
    this.toggleJsonPanel(true);

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(json).catch(() => {});
      }
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${this.draft.id || 'patron-sans'}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.showStatus('JSON exportado y listo en el panel.');
    } catch {
      this.showStatus('JSON generado en el panel inferior.');
    }
  }

  private toggleJsonPanel(show: boolean): void {
    this.jsonPanelEl.classList.toggle('hidden', !show);
  }

  private handleFileImport(): void {
    const file = this.fileInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        this.importFromText(reader.result);
      }
      this.fileInput.value = '';
    };
    reader.readAsText(file);
  }

  private importFromText(raw: string): void {
    try {
      const parsed: unknown = JSON.parse(raw);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      let importedCount = 0;
      let lastImported: AttackPattern | null = null;

      for (const item of items) {
        const sanitized = this.sanitizeImportedPattern(item);
        if (sanitized) {
          this.patterns.push(sanitized);
          this.cb.onSavePattern(clonePattern(sanitized));
          lastImported = sanitized;
          importedCount++;
        }
      }

      if (!lastImported || importedCount === 0) {
        this.showStatus('JSON inválido: no contiene patrones reconocibles.');
        return;
      }

      this.loadDraft(lastImported);
      this.toggleJsonPanel(false);
      this.renderAll();
      this.showStatus(`Importado(s) ${importedCount} patrón(es).`);
    } catch {
      this.showStatus('Error de sintaxis en el JSON.');
    }
  }

  private sanitizeImportedPattern(obj: unknown): AttackPattern | null {
    if (!obj || typeof obj !== 'object') return null;
    const rec = obj as Record<string, unknown>;
    const rawEvents = Array.isArray(rec.events) ? rec.events : [];
    const durationSec = clamp(
      typeof rec.durationSec === 'number' && Number.isFinite(rec.durationSec)
        ? rec.durationSec
        : 4.0,
      2.0,
      6.0,
    );

    const validKinds = new Set<PatternEventKind>([
      'bone_wave',
      'bone_wall',
      'blaster',
      'soul_slam',
      'box_resize',
    ]);
    const validColors = new Set<BoneColor>(['white', 'blue', 'orange']);
    const validEdges = new Set<Direction4>(['up', 'down', 'left', 'right']);

    const events: PatternEvent[] = [];
    for (const rawEv of rawEvents) {
      if (!rawEv || typeof rawEv !== 'object') continue;
      const e = rawEv as Record<string, unknown>;
      if (typeof e.kind !== 'string' || !validKinds.has(e.kind as PatternEventKind)) continue;

      const ev: PatternEvent = {
        id: makeId('ev'),
        kind: e.kind as PatternEventKind,
        timeSec: clamp(
          typeof e.timeSec === 'number' && Number.isFinite(e.timeSec) ? e.timeSec : 0,
          0,
          durationSec,
        ),
      };
      if (typeof e.edge === 'string' && validEdges.has(e.edge as Direction4)) {
        ev.edge = e.edge as Direction4;
      }
      if (typeof e.boneColor === 'string' && validColors.has(e.boneColor as BoneColor)) {
        ev.boneColor = e.boneColor as BoneColor;
      }
      if (typeof e.normX === 'number' && Number.isFinite(e.normX)) {
        ev.normX = clamp(e.normX, -0.25, 1.25);
      }
      if (typeof e.normY === 'number' && Number.isFinite(e.normY)) {
        ev.normY = clamp(e.normY, -0.35, 1.35);
      }
      if (typeof e.angleDeg === 'number' && Number.isFinite(e.angleDeg)) {
        ev.angleDeg = e.angleDeg;
      }
      if (typeof e.lengthRatio === 'number' && Number.isFinite(e.lengthRatio)) {
        ev.lengthRatio = clamp(e.lengthRatio, 0.15, 0.85);
      }
      if (typeof e.speed === 'number' && Number.isFinite(e.speed)) {
        ev.speed = clamp(e.speed, 80, 520);
      }
      if (typeof e.count === 'number' && Number.isFinite(e.count)) {
        ev.count = Math.round(clamp(e.count, 1, 8));
      }
      if (typeof e.gapRatio === 'number' && Number.isFinite(e.gapRatio)) {
        ev.gapRatio = clamp(e.gapRatio, 0.15, 0.65);
      }
      if (typeof e.boxWidth === 'number' && Number.isFinite(e.boxWidth)) {
        ev.boxWidth = Math.round(clamp(e.boxWidth, 160, 480));
      }
      if (typeof e.boxHeight === 'number' && Number.isFinite(e.boxHeight)) {
        ev.boxHeight = Math.round(clamp(e.boxHeight, 100, 260));
      }
      events.push(ev);
    }

    return {
      id: makeId('pat'),
      name:
        typeof rec.name === 'string' && rec.name.trim().length > 0
          ? rec.name.trim().slice(0, 42)
          : 'Patrón Importado',
      description:
        typeof rec.description === 'string'
          ? rec.description.slice(0, 90)
          : 'Importado desde JSON.',
      author: 'player',
      durationSec: round2(durationSec),
      staminaCost: calculatePatternStaminaCost(events, durationSec),
      events: events.sort((a, b) => a.timeSec - b.timeSec),
    };
  }

  private showStatus(msg: string): void {
    this.statusToastEl.textContent = msg;
  }

  // --- Interacción Pointer sobre la Caja ---

  private mapCanvasPoint(e: PointerEvent): { cx: number; cy: number; nx: number; ny: number } {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = CANVAS_W / Math.max(1, rect.width);
    const scaleY = CANVAS_H / Math.max(1, rect.height);
    const cx = clamp((e.clientX - rect.left) * scaleX, 0, CANVAS_W);
    const cy = clamp((e.clientY - rect.top) * scaleY, 0, CANVAS_H);
    const nx = cx / CANVAS_W;
    const ny = cy / CANVAS_H;
    return { cx, cy, nx, ny };
  }

  private bindCanvasEvents(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.stopPreviewPlayback();
      this.canvas.setPointerCapture(e.pointerId);
      const pt = this.mapCanvasPoint(e);
      this.drag = {
        active: true,
        startNormX: pt.nx,
        startNormY: pt.ny,
        currNormX: pt.nx,
        currNormY: pt.ny,
        startCanvasX: pt.cx,
        startCanvasY: pt.cy,
        currCanvasX: pt.cx,
        currCanvasY: pt.cy,
      };
      this.renderCanvas();
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.drag.active) return;
      const pt = this.mapCanvasPoint(e);
      this.drag.currNormX = pt.nx;
      this.drag.currNormY = pt.ny;
      this.drag.currCanvasX = pt.cx;
      this.drag.currCanvasY = pt.cy;
      this.renderCanvas();
    });

    const finishDrag = (e: PointerEvent) => {
      if (!this.drag.active) return;
      const pt = this.mapCanvasPoint(e);
      this.drag.currNormX = pt.nx;
      this.drag.currNormY = pt.ny;
      this.drag.currCanvasX = pt.cx;
      this.drag.currCanvasY = pt.cy;
      this.drag.active = false;
      this.commitEventFromDrag();
    };

    this.canvas.addEventListener('pointerup', finishDrag);
    this.canvas.addEventListener('pointercancel', () => {
      this.drag.active = false;
      this.renderCanvas();
    });
  }

  private commitEventFromDrag(): void {
    const dx = this.drag.currCanvasX - this.drag.startCanvasX;
    const dy = this.drag.currCanvasY - this.drag.startCanvasY;
    const dist = Math.hypot(dx, dy);

    const clampedNX = round2(clamp(this.drag.startNormX, 0.04, 0.96));
    const clampedNY = round2(clamp(this.drag.startNormY, 0.04, 0.96));

    let ev: PatternEvent;
    switch (this.activeKind) {
      case 'blaster': {
        let angleDeg: number;
        if (dist > 18) {
          angleDeg = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);
        } else {
          angleDeg = Math.round(
            (Math.atan2(CANVAS_H / 2 - this.drag.startCanvasY, CANVAS_W / 2 - this.drag.startCanvasX) *
              180) /
              Math.PI,
          );
        }
        ev = {
          id: makeId('ev'),
          timeSec: this.scrubTime,
          kind: 'blaster',
          normX: clampedNX,
          normY: clampedNY,
          angleDeg,
        };
        break;
      }

      case 'soul_slam': {
        let dir: Direction4 = this.activeEdge;
        if (dist > 22) {
          dir = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'down' : 'up';
          this.setActiveEdge(dir);
        }
        ev = {
          id: makeId('ev'),
          timeSec: this.scrubTime,
          kind: 'soul_slam',
          edge: dir,
        };
        break;
      }

      case 'bone_wall': {
        ev = {
          id: makeId('ev'),
          timeSec: this.scrubTime,
          kind: 'bone_wall',
          edge: this.activeEdge,
          boneColor: this.activeColor,
          normX: clampedNX,
          normY: clampedNY,
          gapRatio: this.activeGapRatio,
          speed: this.activeSpeed,
        };
        break;
      }

      case 'box_resize': {
        ev = {
          id: makeId('ev'),
          timeSec: this.scrubTime,
          kind: 'box_resize',
          boxWidth: this.activeBoxWidth,
          boxHeight: this.activeBoxHeight,
        };
        break;
      }

      case 'bone_wave':
      default: {
        ev = {
          id: makeId('ev'),
          timeSec: this.scrubTime,
          kind: 'bone_wave',
          edge: this.activeEdge,
          boneColor: this.activeColor,
          normX: clampedNX,
          normY: clampedNY,
          lengthRatio: this.activeLengthRatio,
          speed: this.activeSpeed,
          count: this.activeCount,
        };
        break;
      }
    }

    this.draft.events.push(ev);
    this.draft.events.sort((a, b) => a.timeSec - b.timeSec);
    this.selectedEventId = ev.id;
    this.recomputeCost();
    this.renderTimeline();
    this.renderCanvas();
    this.showStatus(`Añadido: ${KIND_LABELS[ev.kind]} en ${ev.timeSec.toFixed(2)}s.`);
  }

  // --- Vista previa animada ---

  private togglePreviewPlayback(): void {
    if (this.playingPreview) {
      this.stopPreviewPlayback();
    } else {
      if (this.scrubTime >= this.draft.durationSec - 0.05) {
        this.setScrubTime(0);
      }
      this.playingPreview = true;
      this.playPreviewBtn.textContent = '⏸ Pausar';
      this.lastRafMs = performance.now();
      const tick = (now: number) => {
        if (!this.playingPreview) return;
        const dt = Math.min(0.1, (now - this.lastRafMs) / 1000);
        this.lastRafMs = now;
        const next = this.scrubTime + dt;
        if (next >= this.draft.durationSec) {
          this.setScrubTime(0);
        } else {
          this.setScrubTime(next);
        }
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }
  }

  private stopPreviewPlayback(): void {
    this.playingPreview = false;
    this.playPreviewBtn.textContent = '▶ Vista Previa';
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  // --- Renderizado UI ---

  private renderAll(): void {
    this.renderSidebarList();
    this.renderTimeline();
    this.renderCanvas();
  }

  private renderSidebarList(): void {
    this.listEl.textContent = '';
    for (const pat of this.patterns) {
      const btn = el('button', 'ut-tool-btn');
      btn.type = 'button';
      btn.style.flex = '0 0 auto';
      btn.style.width = '100%';
      btn.style.minHeight = '42px';
      if (pat.id === this.draft.id) btn.classList.add('active');

      const title = el(
        'span',
        '',
        `${pat.author === 'canon' ? '[CANON] ' : '★ '}${pat.name}`,
      );
      const meta = el('span', 'ut-tool-meta');
      meta.append(
        el('span', '', `${pat.events.length} ev · ${pat.durationSec.toFixed(1)}s`),
        el('span', '', `${pat.staminaCost} EN`),
      );

      btn.append(title, meta);
      btn.addEventListener('click', () => {
        this.loadDraft(pat);
        this.renderAll();
      });
      this.listEl.append(btn);
    }
  }

  private renderTimeline(): void {
    this.timelineTrackEl.textContent = '';
    this.timelineTrackEl.append(this.timelinePlayheadEl);

    const dur = Math.max(0.5, this.draft.durationSec);

    // Marcadores de segundos en el fondo del track
    for (let s = 1; s < Math.ceil(dur); s++) {
      const tick = el('span', '', `${s}s`);
      tick.style.position = 'absolute';
      tick.style.left = `${(s / dur) * 100}%`;
      tick.style.bottom = '1px';
      tick.style.fontSize = '9px';
      tick.style.color = '#6b7280';
      tick.style.pointerEvents = 'none';
      this.timelineTrackEl.append(tick);
    }

    // Marcadores clicables por evento (.editor-event-chip)
    for (const ev of this.draft.events) {
      const chip = el('button', 'editor-event-chip', KIND_SHORT[ev.kind]);
      chip.type = 'button';
      if (ev.id === this.selectedEventId) chip.classList.add('selected');
      chip.style.left = `${clamp((ev.timeSec / dur) * 100, 3, 97).toFixed(2)}%`;

      const bg =
        ev.kind === 'blaster'
          ? '#1e293b'
          : ev.kind === 'soul_slam'
            ? '#0c2c47'
            : ev.kind === 'box_resize'
              ? '#3d2f0c'
              : '#14141c';
      chip.style.background = bg;
      chip.style.borderColor = ev.boneColor
        ? COLOR_HEX[ev.boneColor]
        : ev.kind === 'soul_slam'
          ? '#28d8ff'
          : '#ffe24a';
      chip.style.color = '#ffffff';
      chip.title = `${KIND_LABELS[ev.kind]} (${ev.timeSec.toFixed(2)}s) · Clic: ir / Clic derecho: eliminar`;

      chip.addEventListener('click', () => {
        this.selectedEventId = ev.id;
        this.setScrubTime(ev.timeSec);
        this.renderTimeline();
      });
      chip.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this.removeEvent(ev.id);
      });
      this.timelineTrackEl.append(chip);
    }

    // Sincronizar botón visible "🗑 Eliminar evento" para móvil y escritorio
    const hasSelected = Boolean(
      this.selectedEventId && this.draft.events.some((e) => e.id === this.selectedEventId),
    );
    this.deleteEventBtn.disabled = !hasSelected;

    // Lista inferior táctil para seleccionar o borrar eventos con 1 toque
    this.eventsListEl.textContent = '';
    if (this.draft.events.length === 0) {
      const empty = el('span', '', 'Sin eventos todavía — toca sobre la caja para añadir.');
      empty.style.fontSize = '11px';
      empty.style.color = '#9da3b0';
      this.eventsListEl.append(empty);
      return;
    }

    for (const ev of this.draft.events) {
      const pill = el('span', '');
      pill.style.display = 'inline-flex';
      pill.style.alignItems = 'center';
      pill.style.gap = '6px';
      pill.style.border =
        ev.id === this.selectedEventId ? '2px solid #ffe24a' : '1px solid #3c4257';
      pill.style.background = ev.id === this.selectedEventId ? '#1e190c' : '#0a0a10';
      pill.style.padding = '4px 8px';
      pill.style.minHeight = '36px';
      pill.style.fontSize = '11px';

      const goBtn = el('button', '', `${ev.timeSec.toFixed(2)}s ${this.describeEvent(ev)}`);
      goBtn.type = 'button';
      goBtn.style.background = 'none';
      goBtn.style.border = 'none';
      goBtn.style.color = '#f7f7f2';
      goBtn.style.fontFamily = 'inherit';
      goBtn.style.fontSize = '11px';
      goBtn.style.minHeight = '28px';
      goBtn.style.cursor = 'pointer';
      goBtn.addEventListener('click', () => {
        this.selectedEventId = ev.id;
        this.setScrubTime(ev.timeSec);
        this.renderTimeline();
      });

      const delBtn = el('button', '', '×');
      delBtn.type = 'button';
      delBtn.title = 'Eliminar evento';
      delBtn.setAttribute('aria-label', 'Eliminar evento');
      delBtn.style.background = '#240b0e';
      delBtn.style.border = '1px solid #ff6262';
      delBtn.style.color = '#ff8080';
      delBtn.style.fontWeight = '700';
      delBtn.style.fontSize = '15px';
      delBtn.style.minWidth = '30px';
      delBtn.style.minHeight = '30px';
      delBtn.style.cursor = 'pointer';
      delBtn.addEventListener('click', () => this.removeEvent(ev.id));

      pill.append(goBtn, delBtn);
      this.eventsListEl.append(pill);
    }
  }

  private describeEvent(ev: PatternEvent): string {
    switch (ev.kind) {
      case 'bone_wave':
        return `Ola ${ev.boneColor ?? 'white'} (${EDGE_LABELS[ev.edge ?? 'right']} ×${ev.count ?? 1})`;
      case 'bone_wall':
        return `Muro ${ev.boneColor ?? 'white'} (${EDGE_LABELS[ev.edge ?? 'right']})`;
      case 'blaster':
        return `Blaster ${Math.round(ev.angleDeg ?? 0)}°`;
      case 'soul_slam':
        return `Slam ${EDGE_LABELS[ev.edge ?? 'down']}`;
      case 'box_resize':
        return `Caja ${ev.boxWidth ?? DEFAULT_BOX_WIDTH}×${ev.boxHeight ?? DEFAULT_BOX_HEIGHT}`;
    }
  }

  private removeEvent(eventId: string): void {
    this.draft.events = this.draft.events.filter((e) => e.id !== eventId);
    if (this.selectedEventId === eventId) {
      this.selectedEventId = null;
    }
    this.recomputeCost();
    this.renderTimeline();
    this.renderCanvas();
  }

  // --- Renderizado Canvas 2× (340×176 -> 680×352) ---

  private renderCanvas(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Cuadrícula guía de la caja
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 6]);
    for (let i = 1; i < 4; i++) {
      const gx = (CANVAS_W / 4) * i;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, CANVAS_H);
      ctx.stroke();
    }
    for (let j = 1; j < 2; j++) {
      const gy = (CANVAS_H / 2) * j;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(CANVAS_W, gy);
      ctx.stroke();
    }
    ctx.restore();

    // Tamaño activo según box_resize previos al instante actual
    let curBoxW = DEFAULT_BOX_WIDTH;
    let curBoxH = DEFAULT_BOX_HEIGHT;
    for (const ev of this.draft.events) {
      if (ev.kind === 'box_resize' && ev.timeSec <= this.scrubTime) {
        if (ev.boxWidth) curBoxW = ev.boxWidth;
        if (ev.boxHeight) curBoxH = ev.boxHeight;
      }
    }
    if (curBoxW !== DEFAULT_BOX_WIDTH || curBoxH !== DEFAULT_BOX_HEIGHT) {
      const sw = (curBoxW / DEFAULT_BOX_WIDTH) * CANVAS_W;
      const sh = (curBoxH / DEFAULT_BOX_HEIGHT) * CANVAS_H;
      ctx.save();
      ctx.strokeStyle = '#ffe24a';
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 6]);
      ctx.strokeRect((CANVAS_W - sw) / 2, (CANVAS_H - sh) / 2, sw, sh);
      ctx.restore();
    }

    // Alma de referencia en el centro
    this.drawMiniSoul(ctx, CANVAS_W / 2, CANVAS_H / 2);

    // Previsualizar todos los eventos relevantes al instante actual
    for (const ev of this.draft.events) {
      const dt = this.scrubTime - ev.timeSec;
      const isSelected = ev.id === this.selectedEventId;
      if (!isSelected && (dt < -0.65 || dt > 1.75)) continue;
      this.drawPreviewEvent(ctx, ev, dt, isSelected);
    }

    // Vista en vivo durante el arrastre
    if (this.drag.active) {
      this.drawActiveDragPreview(ctx);
    }
  }

  private drawMiniSoul(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 43, 43, 0.78)';
    ctx.beginPath();
    ctx.moveTo(x, y + 11);
    ctx.lineTo(x - 11, y);
    ctx.lineTo(x - 6, y - 9);
    ctx.lineTo(x, y - 3);
    ctx.lineTo(x + 6, y - 9);
    ctx.lineTo(x + 11, y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawPreviewEvent(
    ctx: CanvasRenderingContext2D,
    ev: PatternEvent,
    dt: number,
    isSelected: boolean,
  ): void {
    const ghost = dt < 0;
    const alpha = ghost
      ? isSelected
        ? 0.62
        : 0.34
      : Math.max(0.2, 1 - Math.max(0, dt - 1.1) * 1.3);

    ctx.save();
    ctx.globalAlpha = alpha;

    switch (ev.kind) {
      case 'bone_wave': {
        const edge = ev.edge ?? 'right';
        const color = COLOR_HEX[ev.boneColor ?? 'white'];
        const speed = (ev.speed ?? 220) * CANVAS_SCALE;
        const lenRatio = ev.lengthRatio ?? 0.45;
        const count = ev.count ?? 1;
        const t = Math.max(0, dt);

        ctx.fillStyle = color;
        ctx.strokeStyle = isSelected ? '#ffe24a' : '#000000';
        ctx.lineWidth = isSelected ? 3 : 2;

        for (let i = 0; i < count; i++) {
          const offsetPx = t * speed - i * 48;
          if (offsetPx < -32 && !ghost && !isSelected) continue;
          const travel = Math.max(0, offsetPx);

          let bx = 0;
          let by = 0;
          let bw = 18;
          let bh = 18;

          if (edge === 'left' || edge === 'right') {
            bw = 18;
            bh = Math.round(CANVAS_H * lenRatio);
            bx = edge === 'left' ? travel : CANVAS_W - bw - travel;
            const anchorY = ev.normY ?? 0.75;
            by = clamp(anchorY * CANVAS_H - bh / 2, 0, CANVAS_H - bh);
          } else {
            bh = 18;
            bw = Math.round(CANVAS_W * lenRatio);
            by = edge === 'up' ? travel : CANVAS_H - bh - travel;
            const anchorX = ev.normX ?? 0.5;
            bx = clamp(anchorX * CANVAS_W - bw / 2, 0, CANVAS_W - bw);
          }

          if (bx + bw >= -16 && bx <= CANVAS_W + 16 && by + bh >= -16 && by <= CANVAS_H + 16) {
            ctx.fillRect(bx, by, bw, bh);
            ctx.strokeRect(bx, by, bw, bh);
          }
        }
        break;
      }

      case 'bone_wall': {
        const edge = ev.edge ?? 'right';
        const color = COLOR_HEX[ev.boneColor ?? 'white'];
        const speed = (ev.speed ?? 200) * CANVAS_SCALE;
        const gapRatio = ev.gapRatio ?? 0.34;
        const travel = Math.max(0, dt) * speed;

        ctx.fillStyle = color;
        ctx.strokeStyle = isSelected ? '#ffe24a' : '#000000';
        ctx.lineWidth = isSelected ? 3 : 2;

        if (edge === 'left' || edge === 'right') {
          const bx = edge === 'left' ? travel : CANVAS_W - 22 - travel;
          const gapH = CANVAS_H * gapRatio;
          const gapCenter = clamp(ev.normY ?? 0.5, 0.18, 0.82) * CANVAS_H;
          const topH = Math.max(0, gapCenter - gapH / 2);
          const botY = gapCenter + gapH / 2;
          const botH = Math.max(0, CANVAS_H - botY);
          if (topH > 4) {
            ctx.fillRect(bx, 0, 22, topH);
            ctx.strokeRect(bx, 0, 22, topH);
          }
          if (botH > 4) {
            ctx.fillRect(bx, botY, 22, botH);
            ctx.strokeRect(bx, botY, 22, botH);
          }
        } else {
          const by = edge === 'up' ? travel : CANVAS_H - 22 - travel;
          const gapW = CANVAS_W * gapRatio;
          const gapCenter = clamp(ev.normX ?? 0.5, 0.18, 0.82) * CANVAS_W;
          const leftW = Math.max(0, gapCenter - gapW / 2);
          const rightX = gapCenter + gapW / 2;
          const rightW = Math.max(0, CANVAS_W - rightX);
          if (leftW > 4) {
            ctx.fillRect(0, by, leftW, 22);
            ctx.strokeRect(0, by, leftW, 22);
          }
          if (rightW > 4) {
            ctx.fillRect(rightX, by, rightW, 22);
            ctx.strokeRect(rightX, by, rightW, 22);
          }
        }
        break;
      }

      case 'blaster': {
        const bx = clamp((ev.normX ?? 0.5) * CANVAS_W, 22, CANVAS_W - 22);
        const by = clamp((ev.normY ?? 0.12) * CANVAS_H, 22, CANVAS_H - 22);
        const rad = ((ev.angleDeg ?? 90) * Math.PI) / 180;
        const isFiring = dt >= 0.42 && dt <= 1.05;

        ctx.translate(bx, by);
        ctx.rotate(rad);

        if (isFiring) {
          ctx.fillStyle = 'rgba(40, 216, 255, 0.42)';
          ctx.fillRect(18, -32, 780, 64);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
          ctx.fillRect(18, -20, 780, 40);
        } else {
          ctx.strokeStyle = isSelected ? '#ffe24a' : 'rgba(40, 216, 255, 0.85)';
          ctx.lineWidth = 3;
          ctx.setLineDash([10, 8]);
          ctx.beginPath();
          ctx.moveTo(20, 0);
          ctx.lineTo(680, 0);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Cráneo estilizado del Gaster Blaster
        ctx.fillStyle = '#f7f7f2';
        ctx.strokeStyle = isSelected ? '#ffe24a' : '#28d8ff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-22, -18, 44, 36, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#050507';
        ctx.fillRect(-8, -9, 10, 6);
        ctx.fillRect(-8, 3, 10, 6);
        ctx.restore();
        break;
      }

      case 'soul_slam': {
        const dir = ev.edge ?? 'down';
        ctx.strokeStyle = isSelected ? '#ffe24a' : '#28d8ff';
        ctx.fillStyle = 'rgba(40, 216, 255, 0.24)';
        ctx.lineWidth = 4;

        if (dir === 'down') {
          ctx.fillRect(0, CANVAS_H - 38, CANVAS_W, 38);
        } else if (dir === 'up') {
          ctx.fillRect(0, 0, CANVAS_W, 38);
        } else if (dir === 'left') {
          ctx.fillRect(0, 0, 38, CANVAS_H);
        } else {
          ctx.fillRect(CANVAS_W - 38, 0, 38, CANVAS_H);
        }

        const cx = CANVAS_W / 2;
        const cy = CANVAS_H / 2;
        const vec =
          dir === 'down'
            ? { x: 0, y: 74 }
            : dir === 'up'
              ? { x: 0, y: -74 }
              : dir === 'left'
                ? { x: -96, y: 0 }
                : { x: 96, y: 0 };

        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + vec.x, cy + vec.y);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx + vec.x, cy + vec.y, 9, 0, Math.PI * 2);
        ctx.fillStyle = '#28d8ff';
        ctx.fill();
        break;
      }

      case 'box_resize': {
        const sw = ((ev.boxWidth ?? DEFAULT_BOX_WIDTH) / DEFAULT_BOX_WIDTH) * CANVAS_W;
        const sh = ((ev.boxHeight ?? DEFAULT_BOX_HEIGHT) / DEFAULT_BOX_HEIGHT) * CANVAS_H;
        ctx.strokeStyle = isSelected ? '#ffe24a' : 'rgba(255, 226, 74, 0.72)';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.strokeRect((CANVAS_W - sw) / 2, (CANVAS_H - sh) / 2, sw, sh);
        break;
      }
    }

    ctx.restore();
  }

  private drawActiveDragPreview(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.strokeStyle = '#ffe24a';
    ctx.fillStyle = 'rgba(255, 226, 74, 0.25)';
    ctx.lineWidth = 3;

    if (this.activeKind === 'blaster') {
      ctx.beginPath();
      ctx.arc(this.drag.startCanvasX, this.drag.startCanvasY, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(this.drag.startCanvasX, this.drag.startCanvasY);
      ctx.lineTo(this.drag.currCanvasX, this.drag.currCanvasY);
      ctx.stroke();
    } else if (this.activeKind === 'soul_slam') {
      ctx.beginPath();
      ctx.moveTo(this.drag.startCanvasX, this.drag.startCanvasY);
      ctx.lineTo(this.drag.currCanvasX, this.drag.currCanvasY);
      ctx.stroke();
    } else if (this.activeKind === 'box_resize') {
      const sw = (this.activeBoxWidth / DEFAULT_BOX_WIDTH) * CANVAS_W;
      const sh = (this.activeBoxHeight / DEFAULT_BOX_HEIGHT) * CANVAS_H;
      ctx.setLineDash([10, 6]);
      ctx.strokeRect((CANVAS_W - sw) / 2, (CANVAS_H - sh) / 2, sw, sh);
    } else {
      ctx.fillStyle = COLOR_HEX[this.activeColor];
      ctx.beginPath();
      ctx.arc(this.drag.startCanvasX, this.drag.startCanvasY, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  destroy(): void {
    this.stopPreviewPlayback();
    this.rootEl.remove();
  }
}
