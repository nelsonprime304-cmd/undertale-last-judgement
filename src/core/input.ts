import type { Direction4 } from './types';
import type { CastTool } from '../battle/types';

export interface UnifiedInputCallbacks {
  onSelectTool: (tool: CastTool) => void;
  onSoulSlam: (dir: Direction4) => void;
  onDodge: (dir?: 'left' | 'right') => void;
  onSabotageMenu: () => void;
  onOfferMercy: () => void;
  onTakeBreath: () => void;
  onCastSelectedPattern: () => void;
  onToggleTheme: () => void;
  onToggleInstinct: () => void;
  onTogglePause: () => void;
  onPointerDown: (logicalX: number, logicalY: number, isTouch: boolean) => void;
  onPointerMove: (logicalX: number, logicalY: number, isTouch: boolean) => void;
  onPointerUp: (logicalX: number, logicalY: number, isTouch: boolean) => void;
}

export class UnifiedInputManager {
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;
  private activePointerId: number | null = null;
  private enabled = true;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly mapCoords: (clientX: number, clientY: number) => { x: number; y: number },
    private readonly cb: UnifiedInputCallbacks,
  ) {
    this.boundKeyDown = (e) => this.handleKeyDown(e);
    this.boundPointerDown = (e) => this.handlePointerDown(e);
    this.boundPointerMove = (e) => this.handlePointerMove(e);
    this.boundPointerUp = (e) => this.handlePointerUp(e);
  }

  attach(): void {
    window.addEventListener('keydown', this.boundKeyDown);
    this.canvas.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerUp);
  }

  detach(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    this.canvas.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    window.removeEventListener('pointercancel', this.boundPointerUp);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.enabled) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const key = e.key.toLowerCase();
    switch (key) {
      case '1':
        this.cb.onSelectTool('bone_white');
        break;
      case '2':
        this.cb.onSelectTool('bone_blue');
        break;
      case '3':
        this.cb.onSelectTool('bone_orange');
        break;
      case '4':
        this.cb.onSelectTool('blaster');
        break;
      case '5':
        this.cb.onSelectTool('soul_slam');
        break;
      case '6':
        this.cb.onSelectTool('pattern_slot');
        this.cb.onCastSelectedPattern();
        break;
      case 'w':
      case 'arrowup':
        e.preventDefault();
        this.cb.onSoulSlam('up');
        break;
      case 's':
      case 'arrowdown':
        e.preventDefault();
        this.cb.onSoulSlam('down');
        break;
      case 'a':
      case 'arrowleft':
        e.preventDefault();
        this.cb.onSoulSlam('left');
        this.cb.onDodge('left');
        break;
      case 'd':
      case 'arrowright':
        e.preventDefault();
        this.cb.onSoulSlam('right');
        this.cb.onDodge('right');
        break;
      case ' ':
      case 'z':
      case 'enter':
        e.preventDefault();
        this.cb.onDodge();
        break;
      case 'q':
        this.cb.onSabotageMenu();
        break;
      case 'e':
        this.cb.onOfferMercy();
        break;
      case 'r':
        this.cb.onTakeBreath();
        break;
      case 'f':
        this.cb.onCastSelectedPattern();
        break;
      case 'v':
        this.cb.onToggleTheme();
        break;
      case 'tab':
        e.preventDefault();
        this.cb.onToggleInstinct();
        break;
      case 'escape':
      case 'p':
        this.cb.onTogglePause();
        break;
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    if (!this.enabled) return;
    if (this.activePointerId !== null) return;
    this.activePointerId = e.pointerId;
    const p = this.mapCoords(e.clientX, e.clientY);
    this.cb.onPointerDown(p.x, p.y, e.pointerType === 'touch');
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.enabled) return;
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    const p = this.mapCoords(e.clientX, e.clientY);
    this.cb.onPointerMove(p.x, p.y, e.pointerType === 'touch');
  }

  private handlePointerUp(e: PointerEvent): void {
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    this.activePointerId = null;
    if (!this.enabled) return;
    const p = this.mapCoords(e.clientX, e.clientY);
    this.cb.onPointerUp(p.x, p.y, e.pointerType === 'touch');
  }
}
