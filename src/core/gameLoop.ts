export const FIXED_FPS = 60;
export const FIXED_DT = 1 / FIXED_FPS;
const MAX_FRAME_DELTA = 0.1;

export class GameLoop {
  private rafId: number | null = null;
  private lastTime = 0;
  private accumulator = 0;
  private running = false;
  private paused = false;

  constructor(
    private readonly onFixedUpdate: (dt: number) => void,
    private readonly onRender: (alpha: number) => void,
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.accumulator = 0;
    const tick = (now: number) => {
      if (!this.running) return;
      const rawDt = Math.min((now - this.lastTime) / 1000, MAX_FRAME_DELTA);
      this.lastTime = now;

      if (!this.paused) {
        this.accumulator += rawDt;
        let steps = 0;
        while (this.accumulator >= FIXED_DT && steps < 5) {
          this.onFixedUpdate(FIXED_DT);
          this.accumulator -= FIXED_DT;
          steps++;
        }
      }

      this.onRender(this.accumulator / FIXED_DT);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) {
      this.lastTime = performance.now();
      this.accumulator = 0;
    }
  }

  isPaused(): boolean {
    return this.paused;
  }
}
