import type { Direction4, GameMode, SandboxConfig, ScreenId, TimelineSaveData } from './core/types';
import { EventBus } from './core/eventBus';
import { GameLoop } from './core/gameLoop';
import { UnifiedInputManager } from './core/input';
import {
  DEFAULT_SANDBOX_CONFIG,
  loadTimelineSave,
  resetTimelineSave,
  saveTimelineSave,
} from './core/storage';
import { BattleEngine } from './battle/battleEngine';
import { FRISK_MENU_BAR_RECT } from './battle/constants';
import type { AttackPattern, BattlePhase, CastTool } from './battle/types';
import { BattleRenderer } from './render/battleRenderer';
import { GameAudioManager } from './audio/sfx';
import type { MusicMood } from './audio/types';
import { BattleHudOverlay } from './ui/hudOverlay';
import { PatternEditorUI } from './ui/editorUI';
import { SandboxUI } from './ui/sandboxUI';
import { TouchControlsUI, isCompactTouchViewport } from './ui/touchControls';
import { renderBreachesScreen, renderJournalScreen } from './ui/loreScreens';

function requireEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Elemento DOM requerido no encontrado: #${id}`);
  return el as T;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function determineNearestEdge(
  x: number,
  y: number,
  box: { x: number; y: number; w: number; h: number },
): { edge: Direction4; normPos: number } {
  const dLeft = Math.abs(x - box.x);
  const dRight = Math.abs(x - (box.x + box.w));
  const dTop = Math.abs(y - box.y);
  const dBottom = Math.abs(y - (box.y + box.h));
  const min = Math.min(dLeft, dRight, dTop, dBottom);

  const normX = clamp((x - box.x) / Math.max(1, box.w), 0.08, 0.92);
  const normY = clamp((y - box.y) / Math.max(1, box.h), 0.12, 0.88);

  if (min === dLeft) return { edge: 'left', normPos: normY };
  if (min === dRight) return { edge: 'right', normPos: normY };
  if (min === dTop) return { edge: 'up', normPos: normX };
  return { edge: 'down', normPos: normX };
}

function vectorToDirection4(dx: number, dy: number): Direction4 {
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'right' : 'left';
  }
  return dy >= 0 ? 'down' : 'up';
}

function oppositeDir(dir: Direction4): Direction4 {
  switch (dir) {
    case 'left':
      return 'right';
    case 'right':
      return 'left';
    case 'up':
      return 'down';
    case 'down':
      return 'up';
  }
}

class LastJudgementApp {
  private readonly screenTitle = requireEl<HTMLElement>('screen-title');
  private readonly screenBattle = requireEl<HTMLElement>('screen-battle');
  private readonly screenEditor = requireEl<HTMLElement>('screen-editor');
  private readonly screenSandbox = requireEl<HTMLElement>('screen-sandbox');
  private readonly screenJournal = requireEl<HTMLElement>('screen-journal');
  private readonly screenBreaches = requireEl<HTMLElement>('screen-breaches');
  private readonly instinctSheet = requireEl<HTMLElement>('instinct-sheet');
  private readonly pauseModal = requireEl<HTMLElement>('pause-modal');

  private readonly titleStatsStrip = requireEl<HTMLElement>('title-stats-strip');
  private readonly titleCodeEl = requireEl<HTMLElement>('title-timeline-code');
  private readonly battleCanvas = requireEl<HTMLCanvasElement>('battle-canvas');
  private readonly battleCtx: CanvasRenderingContext2D;
  private readonly battleTopBar = requireEl<HTMLElement>('battle-top-bar');
  private readonly battleHudMount = requireEl<HTMLElement>('battle-hud-mount');
  private readonly touchMount = requireEl<HTMLElement>('touch-controls-mount');
  private readonly battleOverlayBanner = requireEl<HTMLElement>('battle-overlay-banner');

  private readonly bus = new EventBus();
  private readonly audio = new GameAudioManager();
  private readonly renderer = new BattleRenderer();

  private saveData: TimelineSaveData;
  private sandboxConfig: SandboxConfig = { ...DEFAULT_SANDBOX_CONFIG };
  private engine: BattleEngine;
  private loop: GameLoop;
  private input: UnifiedInputManager;
  private hud: BattleHudOverlay;
  private editorUI: PatternEditorUI;
  private sandboxUI: SandboxUI;
  private touchUI: TouchControlsUI;

  private activeScreen: ScreenId = 'title';
  private returnScreenFromModal: ScreenId = 'title';
  private elapsedRenderSec = 0;
  private lastBannerPhase: BattlePhase | null = null;
  private lastMusicMood: MusicMood = 'silent';
  private pointerDragActive = false;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private instinctSheetOpen = false;
  private wasPausedBeforeInstinct = false;

  constructor() {
    const ctx = this.battleCanvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo inicializar el contexto 2D del canvas.');
    this.battleCtx = ctx;

    this.saveData = loadTimelineSave();
    this.audio.setVolumes(
      this.saveData.settings.masterVolume,
      this.saveData.settings.musicVolume,
      this.saveData.settings.sfxVolume,
    );

    this.engine = new BattleEngine(this.bus, this.saveData);

    this.hud = new BattleHudOverlay(
      { topBarContainer: this.battleTopBar, bottomBarContainer: this.battleHudMount },
      {
        onSelectTool: (tool) => this.selectTool(tool),
        onCastPattern: () => this.castSelectedPattern(),
        onSelectPattern: (id) => {
          this.unlockAudio();
          this.engine.dispatch({ type: 'select_pattern', patternId: id });
        },
        onOpenEditor: () => this.openEditor('battle'),
        onSabotageMenu: () => this.sabotageMenu(),
        onOfferMercy: () => this.offerMercy(),
        onTakeBreath: () => this.takeBreath(),
        onToggleTheme: () => this.toggleTheme(),
        onToggleInstinct: () => this.toggleInstinct(),
        onToggleCrt: () => this.toggleCrt(),
        onToggleMute: () => this.toggleMute(),
        onVolumeChange: (vol) => this.setMasterVolume(vol),
        onOpenSandbox: () => this.openSandbox('battle'),
        onTogglePause: () => this.togglePause(),
      },
    );

    this.touchUI = new TouchControlsUI(this.touchMount, {
      onSoulSlam: (dir) => this.castSoulSlam(dir),
      onDodge: () => this.handleDodgeOrContinue(),
      onContinue: () => this.handleContinueDialogue(),
      onSabotageMenu: () => this.sabotageMenu(),
      onOfferMercy: () => this.offerMercy(),
      onTakeBreath: () => this.takeBreath(),
      onCastPattern: () => this.castSelectedPattern(),
      onSelectPattern: (id) => {
        this.unlockAudio();
        this.engine.dispatch({ type: 'select_pattern', patternId: id });
      },
    });

    this.editorUI = new PatternEditorUI(this.screenEditor, {
      onSavePattern: (pattern) => {
        const saved = this.engine.getPatternLibrary().saveCustom(pattern);
        this.engine.dispatch({ type: 'select_pattern', patternId: saved.id });
        this.persistAll();
        this.editorUI.setPatterns(this.engine.getPatternLibrary().listAll(), saved.id);
      },
      onDeletePattern: (patternId) => {
        this.engine.getPatternLibrary().deleteCustom(patternId);
        this.persistAll();
        const remaining = this.engine.getPatternLibrary().listAll();
        this.editorUI.setPatterns(remaining, remaining[0]?.id);
      },
      onTestPattern: (pattern) => {
        this.unlockAudio();
        const saved =
          pattern.author === 'player'
            ? this.engine.getPatternLibrary().saveCustom(pattern)
            : pattern;
        this.persistAll();
        this.editorUI.close();
        this.showScreen('battle');
        this.engine.startPatternTest(saved);
        this.lastBannerPhase = null;
        this.hideBattleBanner();
        this.loop.setPaused(false);
        this.syncMusic();
      },
      onClose: () => {
        this.showScreen(this.returnScreenFromModal);
      },
    });

    this.sandboxUI = new SandboxUI(this.screenSandbox, {
      onStartSandbox: (config) => {
        this.sandboxConfig = { ...config };
        this.sandboxUI.close();
        this.startBattle('sandbox', config);
      },
      onClose: () => {
        this.showScreen(this.returnScreenFromModal);
      },
      onChange: (config) => {
        this.sandboxConfig = { ...config };
      },
    });

    this.input = new UnifiedInputManager(
      this.battleCanvas,
      (clientX, clientY) => this.renderer.screenToLogical(this.battleCanvas, clientX, clientY),
      {
        onSelectTool: (tool) => {
          if (this.isBattleInputBlocked()) return;
          this.selectTool(tool);
        },
        onSoulSlam: (dir) => {
          if (this.isBattleInputBlocked()) return;
          this.castSoulSlam(dir);
        },
        onDodge: (dir) => {
          if (this.isBattleInputBlocked()) return;
          this.handleDodgeOrContinue(dir);
        },
        onSabotageMenu: () => {
          if (this.isBattleInputBlocked()) return;
          this.sabotageMenu();
        },
        onOfferMercy: () => {
          if (this.isBattleInputBlocked()) return;
          this.offerMercy();
        },
        onTakeBreath: () => {
          if (this.isBattleInputBlocked()) return;
          this.takeBreath();
        },
        onCastSelectedPattern: () => {
          if (this.isBattleInputBlocked()) return;
          this.castSelectedPattern();
        },
        onToggleTheme: () => {
          if (this.isBattleInputBlocked()) return;
          this.toggleTheme();
        },
        onToggleInstinct: () => {
          if (this.loop.isPaused() && !this.instinctSheetOpen) return;
          this.toggleInstinct();
        },
        onTogglePause: () => {
          if (this.instinctSheetOpen) {
            this.closeInstinctSheet();
            return;
          }
          this.togglePause();
        },
        onPointerDown: (x, y, isTouch) => this.handleCanvasPointerDown(x, y, isTouch),
        onPointerMove: (x, y, isTouch) => this.handleCanvasPointerMove(x, y, isTouch),
        onPointerUp: (x, y, isTouch) => this.handleCanvasPointerUp(x, y, isTouch),
      },
    );
    this.input.attach();
    this.input.setEnabled(false);

    this.bindBusEvents();
    this.bindTitleButtons();
    this.syncTouchModeClass();
    window.addEventListener('resize', () => this.syncTouchModeClass());
    this.renderTitleStats();

    this.loop = new GameLoop(
      (dt) => this.fixedUpdate(dt),
      () => this.renderFrame(),
    );
    this.loop.start();
    this.loop.setPaused(true);

    // Desbloqueo automático de audio al primer gesto en cualquier pantalla
    window.addEventListener(
      'pointerdown',
      () => {
        this.unlockAudio();
      },
      { once: true },
    );
  }

  private isBattleInputBlocked(): boolean {
    return this.activeScreen !== 'battle' || this.loop.isPaused() || this.instinctSheetOpen;
  }

  private syncTouchModeClass(): boolean {
    const touchMode = isCompactTouchViewport(this.saveData.settings.forceTouchHud);
    document.body.classList.toggle('touch-mode', touchMode);
    return touchMode;
  }

  private unlockAudio(): void {
    this.audio.unlock();
    this.syncMusic();
  }

  private bindBusEvents(): void {
    this.bus.on('sfx', ({ id, intensity }) => {
      this.audio.playSfx(id, intensity);
    });
    this.bus.on('voice', ({ voice }) => {
      this.audio.playVoice(voice);
    });
    this.bus.on('friskKilled', () => {
      this.persistAll();
    });
    this.bus.on('lastBreathStart', () => {
      this.persistAll();
      this.syncMusic();
    });
    this.bus.on('breachUnlocked', () => {
      this.persistAll();
    });
    this.bus.on('loreUnlocked', () => {
      this.persistAll();
    });
  }

  private bindTitleButtons(): void {
    requireEl<HTMLButtonElement>('btn-play-judgement').addEventListener('click', () => {
      this.unlockAudio();
      this.audio.playSfx('menu_select');
      this.startBattle('judgement');
    });

    requireEl<HTMLButtonElement>('btn-play-sandbox').addEventListener('click', () => {
      this.unlockAudio();
      this.audio.playSfx('menu_select');
      this.openSandbox('title');
    });

    requireEl<HTMLButtonElement>('btn-open-editor').addEventListener('click', () => {
      this.unlockAudio();
      this.audio.playSfx('menu_select');
      this.openEditor('title');
    });

    requireEl<HTMLButtonElement>('btn-open-journal').addEventListener('click', () => {
      this.unlockAudio();
      this.audio.playSfx('menu_select');
      this.openJournal();
    });

    requireEl<HTMLButtonElement>('btn-open-breaches').addEventListener('click', () => {
      this.unlockAudio();
      this.audio.playSfx('menu_select');
      this.openBreaches();
    });
  }

  private showScreen(screen: ScreenId): void {
    this.activeScreen = screen;
    this.screenTitle.classList.toggle('hidden', screen !== 'title');
    this.screenBattle.classList.toggle('hidden', screen !== 'battle');
    this.screenEditor.classList.toggle('hidden', screen !== 'editor');
    this.screenSandbox.classList.toggle('hidden', screen !== 'sandbox-setup');
    this.screenJournal.classList.toggle('hidden', screen !== 'timeline-journal');
    this.screenBreaches.classList.toggle('hidden', screen !== 'multiverse-breaches');
    this.pauseModal.classList.add('hidden');
    this.closeInstinctSheet(false);
    this.pointerDragActive = false;

    const inBattle = screen === 'battle';
    this.input.setEnabled(inBattle);
    this.loop.setPaused(!inBattle);

    if (screen === 'title') {
      this.renderTitleStats();
    }
    this.syncTouchModeClass();
    this.syncMusic();
    try {
      window.scrollTo(0, 0);
    } catch {
      // Entornos sin scroll
    }
  }

  private startBattle(mode: GameMode, sandboxOverride?: SandboxConfig): void {
    this.saveData = this.engine.getSaveData();
    this.engine.startNewSession(mode, sandboxOverride ?? this.sandboxConfig, this.saveData);
    this.lastBannerPhase = null;
    this.hideBattleBanner();
    this.showScreen('battle');
    this.syncMusic();
  }

  private openEditor(returnTo: ScreenId): void {
    this.returnScreenFromModal = returnTo;
    this.showScreen('editor');
    const patterns = this.engine.getPatternLibrary().listAll();
    this.editorUI.open(patterns, this.engine.getState().selectedPatternId);
  }

  private openSandbox(returnTo: ScreenId): void {
    this.returnScreenFromModal = returnTo;
    this.showScreen('sandbox-setup');
    this.sandboxUI.open(this.sandboxConfig);
  }

  private openJournal(): void {
    this.saveData = this.engine.getSaveData();
    this.showScreen('timeline-journal');
    renderJournalScreen(this.screenJournal, this.saveData.metrics, {
      onBackToTitle: () => this.showScreen('title'),
      onStartJudgement: () => this.startBattle('judgement'),
      onResetAllProgress: () => {
        this.saveData = resetTimelineSave();
        this.engine = new BattleEngine(this.bus, this.saveData);
        this.openJournal();
      },
    });
  }

  private openBreaches(): void {
    this.saveData = this.engine.getSaveData();
    this.showScreen('multiverse-breaches');
    renderBreachesScreen(this.screenBreaches, this.saveData.metrics, {
      onBackToTitle: () => this.showScreen('title'),
      onStartJudgement: () => this.startBattle('judgement'),
      onResetAllProgress: () => {},
    });
  }

  private renderTitleStats(): void {
    const m = this.engine.getSaveData().metrics;
    this.titleCodeEl.textContent = m.breach01Unlocked
      ? `INSTANCIA PRINCIPAL · LT-000 · BRECHA #01 FRACTURADA`
      : `INSTANCIA PRINCIPAL · LT-000 · FUN ${m.funValue}`;

    this.titleStatsStrip.innerHTML = `
      <span>Resets: <strong>${m.totalResets}</strong></span>
      <span>Muertes de Frisk: <strong>${m.friskKills}</strong></span>
      <span>Ronda Máx: <strong>#${m.highestRoundReached}</strong></span>
      <span>Tensión Temporal: <strong>${Math.round(m.temporalTension)}%</strong></span>
      ${
        m.breach01Unlocked
          ? `<span class="stat-breach">★ BRECHA #01 DESBLOQUEADA</span>`
          : `<span>Lore: <strong>${m.loreEntriesUnlocked.length}/4</strong></span>`
      }
    `;
  }

  // ==================== ACCIONES DE COMBATE ====================

  private selectTool(tool: CastTool): void {
    if (this.isBattleInputBlocked()) return;
    this.unlockAudio();
    this.engine.dispatch({ type: 'select_tool', tool });
    this.audio.playSfx('menu_move', 0.6);
  }

  private castSoulSlam(dir: Direction4): void {
    if (this.isBattleInputBlocked()) return;
    this.unlockAudio();
    const state = this.engine.getState();
    if (state.phase === 'sans_turn') {
      this.engine.dispatch({ type: 'cast_soul_slam', direction: dir });
    }
  }

  private castSelectedPattern(): void {
    if (this.isBattleInputBlocked()) return;
    this.unlockAudio();
    const state = this.engine.getState();
    const pattern: AttackPattern | undefined = this.engine
      .getPatternLibrary()
      .getById(state.selectedPatternId);
    if (pattern) {
      this.engine.dispatch({ type: 'cast_pattern', pattern });
    }
  }

  private sabotageMenu(): void {
    if (this.isBattleInputBlocked()) return;
    this.unlockAudio();
    this.engine.dispatch({ type: 'sabotage_menu', fromRight: Math.random() > 0.5 });
  }

  private offerMercy(): void {
    if (this.isBattleInputBlocked()) return;
    this.unlockAudio();
    this.engine.dispatch({ type: 'offer_mercy' });
  }

  private takeBreath(): void {
    if (this.isBattleInputBlocked()) return;
    this.unlockAudio();
    this.engine.dispatch({ type: 'take_breath' });
  }

  private isAdvanceablePhase(phase: BattlePhase): boolean {
    return (
      phase === 'intro' ||
      phase === 'mercy_offer' ||
      phase === 'frisk_dead' ||
      phase === 'last_breath_cinematic'
    );
  }

  private handleContinueDialogue(): void {
    if (this.isBattleInputBlocked()) return;
    this.unlockAudio();
    if (this.isAdvanceablePhase(this.engine.getState().phase)) {
      this.engine.dispatch({ type: 'skip_dialogue' });
    }
  }

  private handleDodgeOrContinue(dir?: 'left' | 'right'): void {
    if (this.isBattleInputBlocked()) return;
    this.unlockAudio();
    const phase = this.engine.getState().phase;
    if (this.isAdvanceablePhase(phase)) {
      this.engine.dispatch({ type: 'skip_dialogue' });
      return;
    }
    if (phase === 'frisk_attack') {
      this.engine.dispatch({ type: 'dodge_input', direction: dir });
    }
  }

  // ==================== INTERACCIÓN PUNTERO / TÁCTIL SOBRE CANVAS ====================

  private handleCanvasPointerDown(x: number, y: number, _isTouch: boolean): void {
    if (this.isBattleInputBlocked()) return;
    this.unlockAudio();
    const state = this.engine.getState();

    if (this.isAdvanceablePhase(state.phase)) {
      this.engine.dispatch({ type: 'skip_dialogue' });
      return;
    }

    if (state.phase === 'frisk_attack') {
      const dir = x < 480 ? 'left' : 'right';
      this.engine.dispatch({ type: 'dodge_input', direction: dir });
      return;
    }

    if (state.phase === 'frisk_menu') {
      // Zona ampliada táctil (mitad inferior del lienzo: y >= 320) para sabotear fácilmente
      if (y >= Math.min(320, FRISK_MENU_BAR_RECT.y - 24)) {
        this.engine.dispatch({ type: 'sabotage_menu', fromRight: x > 480 });
      }
      return;
    }

    if (state.phase !== 'sans_turn') return;

    if (state.selectedTool === 'pattern_slot') {
      this.castSelectedPattern();
      return;
    }

    this.pointerDragActive = true;
    this.pointerStartX = x;
    this.pointerStartY = y;
    state.aimPreview = {
      active: true,
      tool: state.selectedTool,
      startX: x,
      startY: y,
      currentX: x,
      currentY: y,
    };
  }

  private handleCanvasPointerMove(x: number, y: number, _isTouch: boolean): void {
    if (!this.pointerDragActive) return;
    const state = this.engine.getState();
    state.aimPreview.currentX = x;
    state.aimPreview.currentY = y;
  }

  private handleCanvasPointerUp(x: number, y: number, _isTouch: boolean): void {
    if (!this.pointerDragActive) return;
    this.pointerDragActive = false;
    const state = this.engine.getState();
    state.aimPreview.active = false;

    if (state.phase !== 'sans_turn') return;

    const dx = x - this.pointerStartX;
    const dy = y - this.pointerStartY;
    const dragDist = Math.hypot(dx, dy);
    const box = state.box;
    const tool = state.selectedTool;

    if (tool === 'soul_slam') {
      if (dragDist >= 16) {
        this.engine.dispatch({ type: 'cast_soul_slam', direction: vectorToDirection4(dx, dy) });
      } else {
        const nearest = determineNearestEdge(x, y, box);
        this.engine.dispatch({ type: 'cast_soul_slam', direction: nearest.edge });
      }
      return;
    }

    if (tool === 'blaster') {
      let spawnX = this.pointerStartX;
      let spawnY = this.pointerStartY;
      let angle: number;

      if (dragDist >= 18) {
        angle = Math.atan2(dy, dx);
        const inside =
          spawnX > box.x + 12 &&
          spawnX < box.x + box.w - 12 &&
          spawnY > box.y + 12 &&
          spawnY < box.y + box.h - 12;
        if (inside) {
          spawnX -= Math.cos(angle) * 78;
          spawnY -= Math.sin(angle) * 78;
        }
      } else {
        const nearest = determineNearestEdge(this.pointerStartX, this.pointerStartY, box);
        const margin = 46;
        if (nearest.edge === 'left') {
          spawnX = box.x - margin;
          spawnY = clamp(this.pointerStartY, box.y + 16, box.y + box.h - 16);
        } else if (nearest.edge === 'right') {
          spawnX = box.x + box.w + margin;
          spawnY = clamp(this.pointerStartY, box.y + 16, box.y + box.h - 16);
        } else if (nearest.edge === 'up') {
          spawnX = clamp(this.pointerStartX, box.x + 20, box.x + box.w - 20);
          spawnY = box.y - margin;
        } else {
          spawnX = clamp(this.pointerStartX, box.x + 20, box.x + box.w - 20);
          spawnY = box.y + box.h + margin;
        }
        angle = Math.atan2(this.pointerStartY - spawnY, this.pointerStartX - spawnX);
      }

      this.engine.dispatch({ type: 'cast_blaster', x: spawnX, y: spawnY, angle, scale: 1.0 });
      return;
    }

    // Herramientas de Huesos (Blanco / Azul / Naranja)
    const color = tool === 'bone_blue' ? 'blue' : tool === 'bone_orange' ? 'orange' : 'white';
    if (dragDist >= 22) {
      const moveDir = vectorToDirection4(dx, dy);
      const spawnEdge = oppositeDir(moveDir);
      const normPos =
        spawnEdge === 'left' || spawnEdge === 'right'
          ? clamp((this.pointerStartY - box.y) / Math.max(1, box.h), 0.12, 0.88)
          : clamp((this.pointerStartX - box.x) / Math.max(1, box.w), 0.12, 0.88);
      const speed = clamp(165 + dragDist * 0.85, 165, 310);
      this.engine.dispatch({
        type: 'cast_bone',
        color,
        edge: spawnEdge,
        normPos,
        lengthRatio: color === 'white' ? 0.44 : 0.72,
        speed,
      });
    } else {
      const nearest = determineNearestEdge(this.pointerStartX, this.pointerStartY, box);
      this.engine.dispatch({
        type: 'cast_bone',
        color,
        edge: nearest.edge,
        normPos: nearest.normPos,
        lengthRatio: color === 'white' ? 0.46 : 0.74,
        speed: 205,
      });
    }
  }

  // ==================== AJUSTES, HOJA INSTINTO MÓVIL Y PAUSA ====================

  private toggleTheme(): void {
    this.saveData.settings.visualTheme =
      this.saveData.settings.visualTheme === 'corridor-lit' ? 'classic-bw' : 'corridor-lit';
    this.persistAll();
  }

  private toggleInstinct(): void {
    if (isCompactTouchViewport(this.saveData.settings.forceTouchHud)) {
      if (this.instinctSheetOpen) {
        this.closeInstinctSheet(true);
      } else {
        this.openInstinctSheet();
      }
      return;
    }
    this.saveData.settings.showInstinctPanel = !this.saveData.settings.showInstinctPanel;
    this.persistAll();
  }

  private openInstinctSheet(): void {
    if (this.activeScreen !== 'battle') return;
    this.wasPausedBeforeInstinct = this.loop.isPaused();
    this.loop.setPaused(true);
    this.instinctSheetOpen = true;
    const state = this.engine.getState();
    const r = state.adaptationReport;
    const adaptsHtml =
      r.topAdaptations.length > 0
        ? r.topAdaptations
            .map(
              (entry) => `
          <div class="instinct-adapt-row">
            <div style="display:flex;justify-content:space-between;">
              <span>${entry.label}</span>
              <strong style="color:#ffe24a">${entry.level}%</strong>
            </div>
            <div class="instinct-bar-track">
              <div class="instinct-bar-fill" style="width:${Math.min(100, entry.level)}%"></div>
            </div>
          </div>
        `,
            )
            .join('')
        : '<p style="font-size:12px;color:#9da3b0;margin:0;">* Frisk aún está estudiando tus primeros ataques.</p>';

    this.instinctSheet.innerHTML = `
      <div class="battle-overlay-card" style="text-align:left;border-color:#28d8ff;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
          <h2 style="margin:0;color:#28d8ff;font-size:18px;">INSTINTO DE SANS</h2>
          <button id="instinct-close" class="ut-mini-btn" type="button">✕ Cerrar</button>
        </div>
        <div class="title-stats-strip" style="margin:0 0 12px 0;">
          <span>IA Nivel: <strong>${r.aiTier.toFixed(1)}</strong></span>
          <span>Estado: <strong style="color:#ffe24a">${r.mentalLabel}</strong></span>
          <span>Resets: <strong>${r.resetsRemembered}</strong></span>
          <span>Ítems Frisk: <strong>${r.itemsRemaining}</strong></span>
          <span>Perdón: <strong>${r.trustsMercy ? 'Confía' : 'Desconfía'}</strong></span>
          <span>Zona caliente: <strong>${r.hottestZoneLabel}</strong></span>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
          ${adaptsHtml}
        </div>
        <p style="font-size:12px;line-height:1.5;color:#ffe24a;border-left:3px solid #ffe24a;padding-left:10px;margin-bottom:14px;">
          * ${r.tacticalHint}
        </p>
        <button id="instinct-close-bottom" class="ut-btn ut-btn-primary" type="button" style="justify-content:center;">
          VOLVER AL COMBATE
        </button>
      </div>
    `;
    this.instinctSheet.classList.remove('hidden');
    this.instinctSheet.querySelector('#instinct-close')?.addEventListener('click', () => this.closeInstinctSheet(true));
    this.instinctSheet.querySelector('#instinct-close-bottom')?.addEventListener('click', () => this.closeInstinctSheet(true));
  }

  private closeInstinctSheet(restorePause = true): void {
    if (!this.instinctSheetOpen && this.instinctSheet.classList.contains('hidden')) return;
    this.instinctSheetOpen = false;
    this.instinctSheet.classList.add('hidden');
    this.instinctSheet.innerHTML = '';
    if (restorePause && this.activeScreen === 'battle') {
      this.loop.setPaused(this.wasPausedBeforeInstinct);
    }
  }

  private toggleCrt(): void {
    this.saveData.settings.crtEffect = !this.saveData.settings.crtEffect;
    this.persistAll();
  }

  private toggleMute(): void {
    this.unlockAudio();
    this.audio.setMuted(!this.audio.isMuted());
  }

  private setMasterVolume(vol: number): void {
    this.unlockAudio();
    this.saveData.settings.masterVolume = clamp(vol, 0, 1);
    this.audio.setMuted(vol <= 0.001);
    this.audio.setVolumes(
      this.saveData.settings.masterVolume,
      this.saveData.settings.musicVolume,
      this.saveData.settings.sfxVolume,
    );
    this.persistAll();
  }

  private togglePause(): void {
    if (this.activeScreen !== 'battle') return;
    this.closeInstinctSheet(false);
    const nowPaused = !this.loop.isPaused();
    this.loop.setPaused(nowPaused);
    if (nowPaused) {
      this.renderPauseModal();
      this.pauseModal.classList.remove('hidden');
    } else {
      this.pauseModal.classList.add('hidden');
    }
  }

  private renderPauseModal(): void {
    const s = this.saveData.settings;
    const volPct = Math.round(s.masterVolume * 100);
    this.pauseModal.innerHTML = `
      <div class="battle-overlay-card">
        <h2>PAUSA · CORREDOR LT-000</h2>
        <p>* tómate un segundo, chico. la línea temporal puede esperar un momento.</p>
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:10px;">
          <button id="pause-resume" class="ut-btn ut-btn-primary" type="button"><span class="ut-soul-dot">♥</span>REANUDAR COMBATE</button>
          <button id="pause-restart" class="ut-btn" type="button"><span class="ut-soul-dot">♥</span>REINICIAR RONDA ACTUAL</button>
          <div class="ut-panel" style="padding:10px;gap:8px;text-align:left;">
            <label style="display:flex;justify-content:space-between;font-size:12px;">
              <span>Volumen General</span>
              <strong id="pause-vol-label" style="color:#ffe24a">${volPct}%</strong>
            </label>
            <input id="pause-vol-slider" class="ut-range" type="range" min="0" max="100" step="1" value="${volPct}" aria-label="Volumen general" />
          </div>
          <button id="pause-toggle-theme" class="ut-btn ut-btn-compact" type="button">TEMA VISUAL: ${s.visualTheme === 'corridor-lit' ? 'CORREDOR ILUMINADO' : 'CLÁSICO B&N'}</button>
          <button id="pause-toggle-crt" class="ut-btn ut-btn-compact" type="button">FILTRO CRT RETRO: ${s.crtEffect ? 'SÍ' : 'NO'}</button>
          <button id="pause-toggle-touch" class="ut-btn ut-btn-compact" type="button">HUD TÁCTIL: ${s.forceTouchHud ? 'SIEMPRE' : 'AUTO'}</button>
          <button id="pause-toggle-shake" class="ut-btn ut-btn-compact" type="button">TEMBLOR DE PANTALLA: ${s.screenShake ? 'SÍ' : 'NO'}</button>
          <div class="title-secondary-row">
            <button id="pause-sandbox" class="ut-btn ut-btn-compact" type="button">MODO SANDBOX</button>
            <button id="pause-editor" class="ut-btn ut-btn-compact" type="button">EDITOR PATRONES</button>
          </div>
          <button id="pause-title" class="ut-btn ut-btn-compact ut-btn-danger" type="button">VOLVER AL MENÚ PRINCIPAL</button>
        </div>
      </div>
    `;

    this.pauseModal.querySelector('#pause-resume')?.addEventListener('click', () => this.togglePause());
    this.pauseModal.querySelector('#pause-restart')?.addEventListener('click', () => {
      this.pauseModal.classList.add('hidden');
      this.loop.setPaused(false);
      this.engine.dispatch({ type: 'restart_round' });
      this.lastBannerPhase = null;
      this.hideBattleBanner();
    });
    const volSlider = this.pauseModal.querySelector('#pause-vol-slider') as HTMLInputElement | null;
    const volLabel = this.pauseModal.querySelector('#pause-vol-label');
    volSlider?.addEventListener('input', () => {
      const pct = Number(volSlider.value);
      if (!Number.isFinite(pct)) return;
      if (volLabel) volLabel.textContent = `${Math.round(pct)}%`;
      this.setMasterVolume(pct / 100);
    });
    this.pauseModal.querySelector('#pause-toggle-theme')?.addEventListener('click', () => {
      this.toggleTheme();
      this.renderPauseModal();
    });
    this.pauseModal.querySelector('#pause-toggle-crt')?.addEventListener('click', () => {
      this.toggleCrt();
      this.renderPauseModal();
    });
    this.pauseModal.querySelector('#pause-toggle-touch')?.addEventListener('click', () => {
      this.saveData.settings.forceTouchHud = !this.saveData.settings.forceTouchHud;
      this.syncTouchModeClass();
      this.persistAll();
      this.renderPauseModal();
    });
    this.pauseModal.querySelector('#pause-toggle-shake')?.addEventListener('click', () => {
      this.saveData.settings.screenShake = !this.saveData.settings.screenShake;
      this.persistAll();
      this.renderPauseModal();
    });
    this.pauseModal.querySelector('#pause-sandbox')?.addEventListener('click', () => {
      this.pauseModal.classList.add('hidden');
      this.openSandbox('battle');
    });
    this.pauseModal.querySelector('#pause-editor')?.addEventListener('click', () => {
      this.pauseModal.classList.add('hidden');
      this.openEditor('battle');
    });
    this.pauseModal.querySelector('#pause-title')?.addEventListener('click', () => {
      this.persistAll();
      this.showScreen('title');
    });
  }

  // ==================== BUCLE PRINCIPAL 60HZ ====================

  private fixedUpdate(dt: number): void {
    if (this.activeScreen !== 'battle') return;
    this.elapsedRenderSec += dt;
    this.engine.step(dt);
    this.syncMusic();
    this.syncOutcomeBanner();
  }

  private renderFrame(): void {
    if (this.activeScreen !== 'battle') return;
    const state = this.engine.getState();
    const touchMode = this.syncTouchModeClass();
    const patterns = this.engine.getPatternLibrary().listAll();

    // Respetar preferencia de screen shake
    const savedShake = state.shakeIntensity;
    if (!this.saveData.settings.screenShake) {
      state.shakeIntensity = 0;
    }

    this.renderer.render(this.battleCtx, state, {
      theme: this.saveData.settings.visualTheme,
      crtEffect: this.saveData.settings.crtEffect,
      showInstinctPanel: !touchMode && this.saveData.settings.showInstinctPanel,
      showGridGuides: state.aimPreview.active,
      timeSec: this.elapsedRenderSec,
      width: this.battleCanvas.width,
      height: this.battleCanvas.height,
    });

    state.shakeIntensity = savedShake;

    this.hud.update(
      state,
      this.saveData.settings,
      patterns,
      this.audio.isMuted(),
      touchMode,
    );
    this.touchUI.update(state, this.saveData.settings.forceTouchHud, patterns);
  }

  private syncMusic(): void {
    let target: MusicMood = 'silent';
    let intensity = 0.5;

    if (this.activeScreen === 'title' || this.activeScreen === 'timeline-journal' || this.activeScreen === 'multiverse-breaches') {
      target = 'title';
      intensity = 0.45;
    } else if (this.activeScreen === 'editor' || this.activeScreen === 'sandbox-setup') {
      target = 'judgement_calm';
      intensity = 0.4;
    } else if (this.activeScreen === 'battle') {
      const state = this.engine.getState();
      if (state.phase === 'dunked_on') {
        target = 'dunked_on';
        intensity = 0.8;
      } else if (state.lastBreath.active || state.phase === 'last_breath_cinematic' || state.phase === 'last_breath_victory') {
        target = 'last_breath';
        intensity = 0.95;
      } else if (state.phase === 'intro' || state.phase === 'sans_defeat') {
        target = 'judgement_calm';
        intensity = 0.5;
      } else if (
        state.roundNumber >= 4 ||
        state.adaptationReport.aiTier >= 6 ||
        state.frisk.mentalPhase === 'chara'
      ) {
        target = 'judgement_intense';
        intensity = clamp(0.65 + state.adaptationReport.aiTier * 0.035, 0.65, 1);
      } else {
        target = 'judgement_active';
        intensity = clamp(0.45 + state.roundNumber * 0.08, 0.45, 0.85);
      }
    }

    if (target !== this.lastMusicMood) {
      this.lastMusicMood = target;
      this.audio.setMusicMood(target, intensity);
    }
  }

  private syncOutcomeBanner(): void {
    const state = this.engine.getState();
    if (state.phase === this.lastBannerPhase) return;

    if (state.phase === 'sans_defeat') {
      this.lastBannerPhase = state.phase;
      this.persistAll();
      this.showBattleBanner(
        'EL CORREDOR HA CAÍDO',
        `* ...bueno, eso era de esperarse. llegaste hasta la ronda #${state.roundNumber} con ${this.engine.getSaveData().metrics.friskKills} eliminaciones de frisk. ¿intentamos retenerlo una vez más?`,
        false,
      );
    } else if (state.phase === 'last_breath_victory') {
      this.lastBannerPhase = state.phase;
      this.persistAll();
      this.showBattleBanner(
        '★ ÚLTIMO ALIENTO COMPLETADO · BRECHA #01 ABIERTA',
        `* con 0.0001 HP lograste tumbar al humano una vez más. la grieta detrás del corredor ya no se cierra: el rastro hacia otros AUs ha quedado registrado en tu red multiversal.`,
        true,
      );
    } else if (this.lastBannerPhase !== null) {
      this.lastBannerPhase = null;
      this.hideBattleBanner();
    }
  }

  private showBattleBanner(title: string, body: string, isVictory: boolean): void {
    this.battleOverlayBanner.innerHTML = `
      <div class="battle-overlay-card" style="border-color:${isVictory ? '#ffe24a' : '#ff4040'}">
        <h2 style="color:${isVictory ? '#ffe24a' : '#ff5555'}">${title}</h2>
        <p>${body}</p>
        <div class="battle-overlay-actions">
          <button id="banner-retry" class="ut-btn ut-btn-primary" type="button" style="width:auto;">
            <span class="ut-soul-dot">♥</span>${isVictory ? 'SEGUIR EN EL BUCLE DE RESETS' : 'REINTENTAR JUICIO'}
          </button>
          <button id="banner-breaches" class="ut-btn ut-btn-compact" type="button" style="width:auto;">
            VER BRECHAS MULTIVERSO
          </button>
          <button id="banner-title" class="ut-btn ut-btn-compact" type="button" style="width:auto;">
            MENÚ PRINCIPAL
          </button>
        </div>
      </div>
    `;
    this.battleOverlayBanner.classList.remove('hidden');

    this.battleOverlayBanner.querySelector('#banner-retry')?.addEventListener('click', () => {
      this.hideBattleBanner();
      this.lastBannerPhase = null;
      if (isVictory) {
        this.engine.dispatch({ type: 'trigger_reset' });
      } else {
        this.engine.dispatch({ type: 'restart_round' });
      }
      this.syncMusic();
    });
    this.battleOverlayBanner.querySelector('#banner-breaches')?.addEventListener('click', () => {
      this.hideBattleBanner();
      this.openBreaches();
    });
    this.battleOverlayBanner.querySelector('#banner-title')?.addEventListener('click', () => {
      this.hideBattleBanner();
      this.showScreen('title');
    });
  }

  private hideBattleBanner(): void {
    this.battleOverlayBanner.classList.add('hidden');
    this.battleOverlayBanner.innerHTML = '';
  }

  private persistAll(): void {
    const engineSave = this.engine.getSaveData();
    engineSave.settings = { ...this.saveData.settings };
    this.saveData = engineSave;
    saveTimelineSave(this.saveData);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => new LastJudgementApp(), { once: true });
} else {
  new LastJudgementApp();
}
