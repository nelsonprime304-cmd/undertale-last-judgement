import type { SpatialCellStats, SpatialMemorySnapshot } from './types';

export const SPATIAL_GRID_COLS = 8;
export const SPATIAL_GRID_ROWS = 6;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function sanitizeNonNegative(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return value;
}

type VerticalBand = 0 | 1 | 2;
type HorizontalBand = 0 | 1 | 2;

const ZONE_LABELS: Record<`${VerticalBand}-${HorizontalBand}`, string> = {
  '0-0': 'Esquina Superior Izquierda',
  '0-1': 'Centro Alto',
  '0-2': 'Esquina Superior Derecha',
  '1-0': 'Flanco Izquierdo',
  '1-1': 'Centro de la Caja',
  '1-2': 'Flanco Derecho',
  '2-0': 'Esquina Inferior Izquierda',
  '2-1': 'Suelo Central',
  '2-2': 'Esquina Inferior Derecha',
};

/**
 * Mapa de calor espacial 8x6 sobre la caja de batalla normalizada [0..1] x [0..1].
 * Permite a Frisk recordar dónde recibe daño o muere con más frecuencia entre turnos y resets.
 */
export class SpatialMemory {
  public readonly cols: number;
  public readonly rows: number;
  private cells: SpatialCellStats[];

  constructor(cols = SPATIAL_GRID_COLS, rows = SPATIAL_GRID_ROWS) {
    this.cols = Math.max(1, Math.floor(cols));
    this.rows = Math.max(1, Math.floor(rows));
    this.cells = this.createEmptyCells(this.cols * this.rows);
  }

  private createEmptyCells(length: number): SpatialCellStats[] {
    const out: SpatialCellStats[] = [];
    for (let i = 0; i < length; i += 1) {
      out.push({ hits: 0, deaths: 0, exposure: 0 });
    }
    return out;
  }

  public reset(): void {
    this.cells = this.createEmptyCells(this.cols * this.rows);
  }

  public decay(factor = 0.92): void {
    const clamped = Math.max(0, Math.min(1, factor));
    for (const cell of this.cells) {
      cell.exposure *= clamped;
      cell.hits *= clamped;
      cell.deaths *= clamped;
    }
  }

  private getCellCoords(normX: number, normY: number): { col: number; row: number; index: number } {
    const nx = clamp01(normX);
    const ny = clamp01(normY);
    const col = Math.min(this.cols - 1, Math.floor(nx * this.cols));
    const row = Math.min(this.rows - 1, Math.floor(ny * this.rows));
    return { col, row, index: row * this.cols + col };
  }

  public record(normX: number, normY: number, dealtDamage: boolean, causedDeath = false): void {
    const { index } = this.getCellCoords(normX, normY);
    const cell = this.cells[index];
    cell.exposure += 1;
    if (dealtDamage) {
      cell.hits += 1;
    }
    if (causedDeath) {
      cell.deaths += 1;
    }
  }

  public recordExposure(normX: number, normY: number, weight = 1): void {
    const { index } = this.getCellCoords(normX, normY);
    this.cells[index].exposure += Math.max(0, weight);
  }

  public recordHit(normX: number, normY: number): void {
    const { index } = this.getCellCoords(normX, normY);
    const cell = this.cells[index];
    cell.exposure += 1;
    cell.hits += 1;
  }

  public recordDeath(normX: number, normY: number): void {
    const { index } = this.getCellCoords(normX, normY);
    const cell = this.cells[index];
    cell.exposure += 1;
    cell.hits += 1;
    cell.deaths += 1;
  }

  private computeRawCellDanger(cell: SpatialCellStats): number {
    if (cell.exposure <= 0 && cell.hits <= 0 && cell.deaths <= 0) {
      return 0;
    }
    const hitRate = cell.exposure > 0 ? Math.min(1, cell.hits / cell.exposure) : 0;
    return cell.exposure * 0.28 + cell.hits * 2.1 + cell.deaths * 6.2 + hitRate * Math.min(3.5, cell.hits * 0.9);
  }

  /**
   * Devuelve un sesgo de peligro histórico suavizado en [0..1] para una coordenada normalizada.
   * Utiliza un kernel gaussiano local 3x3 para evitar saltos bruscos en los bordes de celda.
   */
  public getDangerBias(normX: number, normY: number): number {
    const nx = clamp01(normX);
    const ny = clamp01(normY);
    const { col, row } = this.getCellCoords(nx, ny);

    const sigmaX = 0.62 / this.cols;
    const sigmaY = 0.62 / this.rows;
    const twoSigmaX2 = 2 * sigmaX * sigmaX;
    const twoSigmaY2 = 2 * sigmaY * sigmaY;

    let weightedDanger = 0;
    let totalWeight = 0;

    for (let dr = -1; dr <= 1; dr += 1) {
      const r = row + dr;
      if (r < 0 || r >= this.rows) continue;
      const cy = (r + 0.5) / this.rows;
      const dy = ny - cy;

      for (let dc = -1; dc <= 1; dc += 1) {
        const c = col + dc;
        if (c < 0 || c >= this.cols) continue;
        const cx = (c + 0.5) / this.cols;
        const dx = nx - cx;

        const w = Math.exp(-((dx * dx) / twoSigmaX2 + (dy * dy) / twoSigmaY2));
        const raw = this.computeRawCellDanger(this.cells[r * this.cols + c]);
        const normalizedCell = 1 - Math.exp(-raw / 6.5);
        weightedDanger += normalizedCell * w;
        totalWeight += w;
      }
    }

    const smoothed = totalWeight > 0 ? weightedDanger / totalWeight : 0;
    const centerRaw = this.computeRawCellDanger(this.cells[row * this.cols + col]);
    const centerNormalized = 1 - Math.exp(-centerRaw / 6.5);
    return clamp01(Math.max(smoothed, centerNormalized * 0.78 + smoothed * 0.22));
  }

  /**
   * Devuelve el nombre en español de la región más peligrosa registrada por Frisk.
   */
  public getHottestZoneLabel(): string {
    const zoneSums: Record<`${VerticalBand}-${HorizontalBand}`, { score: number; count: number }> = {
      '0-0': { score: 0, count: 0 },
      '0-1': { score: 0, count: 0 },
      '0-2': { score: 0, count: 0 },
      '1-0': { score: 0, count: 0 },
      '1-1': { score: 0, count: 0 },
      '1-2': { score: 0, count: 0 },
      '2-0': { score: 0, count: 0 },
      '2-1': { score: 0, count: 0 },
      '2-2': { score: 0, count: 0 },
    };

    let totalActivity = 0;

    for (let r = 0; r < this.rows; r += 1) {
      const vNorm = (r + 0.5) / this.rows;
      const vBand: VerticalBand = vNorm < 1 / 3 ? 0 : vNorm < 2 / 3 ? 1 : 2;

      for (let c = 0; c < this.cols; c += 1) {
        const hNorm = (c + 0.5) / this.cols;
        const hBand: HorizontalBand = hNorm < 0.34 ? 0 : hNorm <= 0.66 ? 1 : 2;
        const key = `${vBand}-${hBand}` as const;

        const raw = this.computeRawCellDanger(this.cells[r * this.cols + c]);
        zoneSums[key].score += raw;
        zoneSums[key].count += 1;
        totalActivity += raw;
      }
    }

    if (totalActivity <= 0.01) {
      return 'Sin zona crítica aún';
    }

    let bestKey: `${VerticalBand}-${HorizontalBand}` = '1-1';
    let bestAverage = -1;

    (Object.keys(zoneSums) as Array<`${VerticalBand}-${HorizontalBand}`>).forEach((key) => {
      const entry = zoneSums[key];
      const avg = entry.count > 0 ? entry.score / entry.count : 0;
      if (avg > bestAverage) {
        bestAverage = avg;
        bestKey = key;
      }
    });

    return ZONE_LABELS[bestKey];
  }

  public getCellStats(col: number, row: number): SpatialCellStats {
    const c = Math.max(0, Math.min(this.cols - 1, Math.floor(col)));
    const r = Math.max(0, Math.min(this.rows - 1, Math.floor(row)));
    const cell = this.cells[r * this.cols + c];
    return {
      hits: cell.hits,
      deaths: cell.deaths,
      exposure: cell.exposure,
    };
  }

  public toSnapshot(): SpatialMemorySnapshot {
    return {
      cols: this.cols,
      rows: this.rows,
      cells: this.cells.map((cell) => ({
        hits: Math.round(cell.hits * 100) / 100,
        deaths: Math.round(cell.deaths * 100) / 100,
        exposure: Math.round(cell.exposure * 100) / 100,
      })),
    };
  }

  public fromSnapshot(snapshot: SpatialMemorySnapshot): void {
    if (!snapshot || !Array.isArray(snapshot.cells)) {
      this.reset();
      return;
    }

    const srcCols = Math.max(1, Math.floor(sanitizeNonNegative(snapshot.cols)));
    const srcRows = Math.max(1, Math.floor(sanitizeNonNegative(snapshot.rows)));

    if (srcCols === this.cols && srcRows === this.rows && snapshot.cells.length === this.cols * this.rows) {
      this.cells = snapshot.cells.map((raw) => ({
        hits: sanitizeNonNegative(raw?.hits),
        deaths: sanitizeNonNegative(raw?.deaths),
        exposure: sanitizeNonNegative(raw?.exposure),
      }));
      return;
    }

    // Reproyección segura si el snapshot proviene de una grilla con dimensiones distintas.
    this.reset();
    for (let sr = 0; sr < srcRows; sr += 1) {
      for (let sc = 0; sc < srcCols; sc += 1) {
        const srcIndex = sr * srcCols + sc;
        const raw = snapshot.cells[srcIndex];
        if (!raw) continue;
        const normX = (sc + 0.5) / srcCols;
        const normY = (sr + 0.5) / srcRows;
        const { index } = this.getCellCoords(normX, normY);
        this.cells[index].hits += sanitizeNonNegative(raw.hits);
        this.cells[index].deaths += sanitizeNonNegative(raw.deaths);
        this.cells[index].exposure += sanitizeNonNegative(raw.exposure);
      }
    }
  }
}
