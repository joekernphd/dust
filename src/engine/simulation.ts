import {
  DRAIN_BASE_COST,
  DRAIN_SIZE_TIERS,
  DrainNode,
  HardwareEraseFilter,
  HardwareFilter,
  SPOUT_BASE_COST,
  SPOUT_THROUGHPUT_TIERS,
  SpoutNode,
  WALL_COST,
} from './hardware';
import { MATERIAL_COUNT, MATERIALS, MaterialCategory, MaterialId } from './materials';
import { REACTIONS, getReactionIndex } from './reactions';

export type EraserFilter = Record<MaterialCategory, boolean>;

export const ALL_ERASER_FILTER: EraserFilter = {
  base: true,
  intermediate: true,
  keystone: true,
};

export interface WorkspaceSummary {
  totalParticles: number;
  capacity: number;
  totalValue: number;
  counts: Record<MaterialId, number>;
  wallCount: number;
  drainCount: number;
  spoutCount: number;
}

export interface StepResult {
  reactionsCount: number;
  formedMaterials: MaterialId[];
  triggeredRecipes: string[];
  autoSoldValue: number;
  autoSoldParticles: number;
  autoSpentValue: number;
}

export interface PaintResult {
  placed: number;
  spent: number;
}

export interface WallPaintResult {
  placed: number;
  spent: number;
  refunded: number;
}

export interface EraseResult {
  removed: number;
  refunded: number;
}

export interface WallHistoryResult {
  changed: boolean;
  spent: number;
  refunded: number;
}

export interface SnapResult {
  x: number;
  y: number;
  snapX: number | null;
  snapY: number | null;
}

export interface HardwareEraseResult {
  removedWalls: number;
  removedDrains: number;
  removedSpouts: number;
  refunded: number;
}

export interface SellResult {
  totalValue: number;
  particlesSold: number;
  breakdown: Array<{ materialId: MaterialId; count: number; value: number }>;
}

// 4 orthogonal + 4 diagonal neighbor offsets
const DX = [0, 1, 0, -1, 1, -1, 1, -1];
const DY = [-1, 0, 1, 0, -1, -1, 1, 1];

// Spout emission candidate offsets (prefer downward pouring, then center/sides, then upward)
const SPOUT_DX = [0, -1, 1, 0, -1, 1, -1, 1, 0];
const SPOUT_DY = [1, 1, 1, 0, 0, 0, -1, -1, -1];

export class DustSimulation {
  width: number;
  height: number;
  cells: Uint8Array;
  walls: Uint8Array;
  colorVar: Uint8Array;
  flash: Uint8Array;
  drains: DrainNode[] = [];
  spouts: SpoutNode[] = [];
  private wallCount = 0;
  private wallUndoStack: Uint8Array[] = [];
  private wallRedoStack: Uint8Array[] = [];
  private static readonly MAX_WALL_HISTORY = 30;
  private updated: Uint8Array;
  private counts: Uint32Array;
  private formedFlags = new Uint8Array(MATERIAL_COUNT);
  private triggeredFlags = new Uint8Array(REACTIONS.length);
  private formedMaterialsBuf: MaterialId[] = [];
  private triggeredRecipesBuf: string[] = [];
  private stepResult: StepResult = {
    reactionsCount: 0,
    formedMaterials: [],
    triggeredRecipes: [],
    autoSoldValue: 0,
    autoSoldParticles: 0,
    autoSpentValue: 0,
  };
  private lastImageData: ImageData | null = null;
  private lastPixelView: Uint32Array | null = null;
  tickCount = 0;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    const len = width * height;
    this.cells = new Uint8Array(len);
    this.walls = new Uint8Array(len);
    this.colorVar = new Uint8Array(len);
    this.flash = new Uint8Array(len);
    this.updated = new Uint8Array(len);
    this.counts = new Uint32Array(MATERIAL_COUNT);
    this.counts[MaterialId.EMPTY] = len;
  }

  get capacity(): number {
    return this.width * this.height;
  }

  getCount(id: MaterialId): number {
    return this.counts[id];
  }

  getWallCount(): number {
    return this.wallCount;
  }

  get canUndoWalls(): boolean {
    return this.wallUndoStack.length > 0;
  }

  get canRedoWalls(): boolean {
    return this.wallRedoStack.length > 0;
  }

  pushWallHistory(): void {
    this.wallUndoStack.push(new Uint8Array(this.walls));
    if (this.wallUndoStack.length > DustSimulation.MAX_WALL_HISTORY) {
      this.wallUndoStack.shift();
    }
    this.wallRedoStack = [];
  }

  private applyWallSnapshot(
    targetWalls: Uint8Array,
    availableFunds: number
  ): WallHistoryResult {
    let spent = 0;
    let refunded = 0;
    let changed = false;

    const len = Math.min(this.walls.length, targetWalls.length);

    // First pass: remove walls that should be cleared (credits refunds first)
    for (let i = 0; i < len; i++) {
      if (this.walls[i] !== 0 && targetWalls[i] === 0) {
        this.walls[i] = 0;
        this.wallCount--;
        refunded += WALL_COST;
        changed = true;
      }
    }

    // Second pass: restore walls that were previously present (respects funds)
    for (let i = 0; i < len; i++) {
      if (this.walls[i] === 0 && targetWalls[i] !== 0) {
        const existingMat = this.cells[i] as MaterialId;
        const displaceRefund =
          existingMat !== MaterialId.EMPTY ? MATERIALS[existingMat].sellValue : 0;

        if (spent + WALL_COST > availableFunds + refunded + displaceRefund) {
          continue;
        }

        if (existingMat !== MaterialId.EMPTY) {
          this.setCell(i, MaterialId.EMPTY);
          this.flash[i] = 0;
          refunded += displaceRefund;
        }

        this.walls[i] = 1;
        this.wallCount++;
        spent += WALL_COST;
        changed = true;
      }
    }

    return { changed, spent, refunded };
  }

  undoWalls(availableFunds: number): WallHistoryResult {
    const prev = this.wallUndoStack.pop();
    if (!prev) return { changed: false, spent: 0, refunded: 0 };
    const before = new Uint8Array(this.walls);
    const res = this.applyWallSnapshot(prev, availableFunds);
    if (!res.changed) {
      this.wallUndoStack.push(prev);
      return res;
    }
    this.wallRedoStack.push(before);
    return res;
  }

  redoWalls(availableFunds: number): WallHistoryResult {
    const next = this.wallRedoStack.pop();
    if (!next) return { changed: false, spent: 0, refunded: 0 };
    const before = new Uint8Array(this.walls);
    const res = this.applyWallSnapshot(next, availableFunds);
    if (!res.changed) {
      this.wallRedoStack.push(next);
      return res;
    }
    this.wallUndoStack.push(before);
    return res;
  }

  private getLowestAvailableId(items: Array<{ id: number }>): number {
    const used = new Set<number>();
    for (const item of items) {
      used.add(item.id);
    }
    let id = 1;
    while (used.has(id)) {
      id++;
    }
    return id;
  }

  snapHardwarePosition(
    x: number,
    y: number,
    excludeKind?: 'drain' | 'spout',
    excludeId?: number
  ): SnapResult {
    // Gentle snap threshold: 1 cell on small grids, up to 2 cells on large grids
    const threshold = this.width >= 120 ? 2 : 1;
    let bestDx = threshold + 1;
    let bestDy = threshold + 1;
    let snapX: number | null = null;
    let snapY: number | null = null;

    for (const d of this.drains) {
      if (excludeKind === 'drain' && d.id === excludeId) continue;
      const adx = Math.abs(d.x - x);
      const ady = Math.abs(d.y - y);
      if (adx <= threshold && adx < bestDx) {
        bestDx = adx;
        snapX = d.x;
      }
      if (ady <= threshold && ady < bestDy) {
        bestDy = ady;
        snapY = d.y;
      }
    }

    for (const s of this.spouts) {
      if (excludeKind === 'spout' && s.id === excludeId) continue;
      const adx = Math.abs(s.x - x);
      const ady = Math.abs(s.y - y);
      if (adx <= threshold && adx < bestDx) {
        bestDx = adx;
        snapX = s.x;
      }
      if (ady <= threshold && ady < bestDy) {
        bestDy = ady;
        snapY = s.y;
      }
    }

    return {
      x: snapX !== null ? snapX : x,
      y: snapY !== null ? snapY : y,
      snapX,
      snapY,
    };
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && x < this.width && y >= 0 && y < this.height;
  }

  index(x: number, y: number): number {
    return y * this.width + x;
  }

  setCell(idx: number, mat: MaterialId, variation?: number): void {
    const prev = this.cells[idx] as MaterialId;
    if (prev !== mat) {
      this.counts[prev]--;
      this.counts[mat]++;
      this.cells[idx] = mat;
    }
    if (mat === MaterialId.EMPTY) {
      this.colorVar[idx] = 0;
    } else if (variation !== undefined) {
      this.colorVar[idx] = variation;
    } else {
      this.colorVar[idx] = (Math.random() * 256) | 0;
    }
  }

  private swapCells(a: number, b: number): void {
    const tmpMat = this.cells[a];
    this.cells[a] = this.cells[b];
    this.cells[b] = tmpMat;

    const tmpVar = this.colorVar[a];
    this.colorVar[a] = this.colorVar[b];
    this.colorVar[b] = tmpVar;

    const tmpFlash = this.flash[a];
    this.flash[a] = this.flash[b];
    this.flash[b] = tmpFlash;
  }

  /**
   * Paints a circular brush of `mat` into EMPTY non-wall cells only.
   * Respects `availableFunds` so the player can never spend more than they have.
   */
  paintDisc(
    cx: number,
    cy: number,
    radius: number,
    mat: MaterialId,
    availableFunds: number
  ): PaintResult {
    const def = MATERIALS[mat];
    const unitCost = def.buyCost ?? 0;
    let placed = 0;
    let spent = 0;

    const r = Math.max(0, Math.floor(radius));
    const rSq = r === 0 ? 0 : (r + 0.35) * (r + 0.35);

    const minX = Math.max(0, cx - r);
    const maxX = Math.min(this.width - 1, cx + r);
    const minY = Math.max(0, cy - r);
    const maxY = Math.min(this.height - 1, cy + r);

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        if (dx * dx + dy * dy > rSq) continue;

        // Slight organic grain for larger powder/gas brushes so pouring feels tactile
        if (r >= 3 && def.behavior === 'powder' && Math.random() < 0.28) {
          continue;
        }

        const idx = y * this.width + x;
        if (this.walls[idx] !== 0 || this.cells[idx] !== MaterialId.EMPTY) continue;

        if (unitCost > 0 && spent + unitCost > availableFunds) {
          return { placed, spent };
        }

        this.setCell(idx, mat);
        placed++;
        spent += unitCost;
      }
    }

    return { placed, spent };
  }

  /**
   * Paints a continuous stroke between two grid points using Bresenham interpolation.
   */
  paintLine(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    radius: number,
    mat: MaterialId,
    availableFunds: number
  ): PaintResult {
    let totalPlaced = 0;
    let totalSpent = 0;

    let cx = x0;
    let cy = y0;
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;

    while (true) {
      const res = this.paintDisc(cx, cy, radius, mat, availableFunds - totalSpent);
      totalPlaced += res.placed;
      totalSpent += res.spent;

      if (cx === x1 && cy === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        cx += sx;
      }
      if (e2 < dx) {
        err += dx;
        cy += sy;
      }
    }

    return { placed: totalPlaced, spent: totalSpent };
  }

  /**
   * Paints permanent non-melting Wall hardware cells ($100k each).
   * Any displaced loose material is refunded its exact sell value.
   */
  paintWallDisc(
    cx: number,
    cy: number,
    radius: number,
    availableFunds: number
  ): WallPaintResult {
    let placed = 0;
    let spent = 0;
    let refunded = 0;

    const r = Math.max(0, Math.floor(radius));
    const rSq = r === 0 ? 0 : (r + 0.35) * (r + 0.35);

    const minX = Math.max(0, cx - r);
    const maxX = Math.min(this.width - 1, cx + r);
    const minY = Math.max(0, cy - r);
    const maxY = Math.min(this.height - 1, cy + r);

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        if (dx * dx + dy * dy > rSq) continue;

        const idx = y * this.width + x;
        if (this.walls[idx] !== 0) continue;

        const existingMat = this.cells[idx] as MaterialId;
        const displaceRefund =
          existingMat !== MaterialId.EMPTY ? MATERIALS[existingMat].sellValue : 0;

        if (spent + WALL_COST > availableFunds + refunded + displaceRefund) {
          return { placed, spent, refunded };
        }

        if (existingMat !== MaterialId.EMPTY) {
          this.setCell(idx, MaterialId.EMPTY);
          this.flash[idx] = 0;
          refunded += displaceRefund;
        }

        this.walls[idx] = 1;
        this.wallCount++;
        placed++;
        spent += WALL_COST;
      }
    }

    return { placed, spent, refunded };
  }

  paintWallLine(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    radius: number,
    availableFunds: number
  ): WallPaintResult {
    let totalPlaced = 0;
    let totalSpent = 0;
    let totalRefunded = 0;

    let cx = x0;
    let cy = y0;
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;

    while (true) {
      const res = this.paintWallDisc(
        cx,
        cy,
        radius,
        availableFunds + totalRefunded - totalSpent
      );
      totalPlaced += res.placed;
      totalSpent += res.spent;
      totalRefunded += res.refunded;

      if (cx === x1 && cy === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        cx += sx;
      }
      if (e2 < dx) {
        err += dx;
        cy += sy;
      }
    }

    return { placed: totalPlaced, spent: totalSpent, refunded: totalRefunded };
  }

  /**
   * Erases loose material cells in a disc matching `filter` and returns their exact sell value.
   * Never touches hardware (Walls, Drains, Spouts).
   */
  eraseDisc(
    cx: number,
    cy: number,
    radius: number,
    filter?: EraserFilter
  ): EraseResult {
    let removed = 0;
    let refunded = 0;

    const r = Math.max(0, Math.floor(radius));
    const rSq = r === 0 ? 0 : (r + 0.35) * (r + 0.35);

    const minX = Math.max(0, cx - r);
    const maxX = Math.min(this.width - 1, cx + r);
    const minY = Math.max(0, cy - r);
    const maxY = Math.min(this.height - 1, cy + r);

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        if (dx * dx + dy * dy > rSq) continue;

        const idx = y * this.width + x;
        const mat = this.cells[idx] as MaterialId;
        if (mat === MaterialId.EMPTY) continue;

        const def = MATERIALS[mat];
        if (filter && !filter[def.category]) continue;

        refunded += def.sellValue;
        this.setCell(idx, MaterialId.EMPTY);
        this.flash[idx] = 0;
        removed++;
      }
    }

    return { removed, refunded };
  }

  eraseLine(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    radius: number,
    filter?: EraserFilter
  ): EraseResult {
    let totalRemoved = 0;
    let totalRefunded = 0;

    let cx = x0;
    let cy = y0;
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;

    while (true) {
      const res = this.eraseDisc(cx, cy, radius, filter);
      totalRemoved += res.removed;
      totalRefunded += res.refunded;

      if (cx === x1 && cy === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        cx += sx;
      }
      if (e2 < dx) {
        err += dx;
        cy += sy;
      }
    }

    return { removed: totalRemoved, refunded: totalRefunded };
  }

  /**
   * Hardware Eraser: removes Walls, Drains, and Spouts in a disc matching `filter`
   * and refunds exact invested value. Never touches loose materials.
   */
  eraseHardwareDisc(
    cx: number,
    cy: number,
    radius: number,
    filter?: HardwareEraseFilter
  ): HardwareEraseResult {
    let removedWalls = 0;
    let removedDrains = 0;
    let removedSpouts = 0;
    let refunded = 0;

    const allowWall = filter ? filter.wall : true;
    const allowDrain = filter ? filter.drain : true;
    const allowSpout = filter ? filter.spout : true;
    if (!allowWall && !allowDrain && !allowSpout) {
      return { removedWalls, removedDrains, removedSpouts, refunded };
    }

    const r = Math.max(0, Math.floor(radius));
    const rSq = r === 0 ? 0 : (r + 0.35) * (r + 0.35);

    if (allowWall) {
      const minX = Math.max(0, cx - r);
      const maxX = Math.min(this.width - 1, cx + r);
      const minY = Math.max(0, cy - r);
      const maxY = Math.min(this.height - 1, cy + r);

      for (let y = minY; y <= maxY; y++) {
        const dy = y - cy;
        for (let x = minX; x <= maxX; x++) {
          const dx = x - cx;
          if (dx * dx + dy * dy > rSq) continue;
          const idx = y * this.width + x;
          if (this.walls[idx] !== 0) {
            this.walls[idx] = 0;
            this.wallCount--;
            removedWalls++;
            refunded += WALL_COST;
          }
        }
      }
    }

    const nodeRadius = Math.max(r, 2);
    const nodeRSq = (nodeRadius + 0.5) * (nodeRadius + 0.5);

    if (allowDrain) {
      for (let i = this.drains.length - 1; i >= 0; i--) {
        const d = this.drains[i];
        const dx = d.x - cx;
        const dy = d.y - cy;
        if (dx * dx + dy * dy <= nodeRSq) {
          refunded += d.investedCost;
          this.drains.splice(i, 1);
          removedDrains++;
        }
      }
    }

    if (allowSpout) {
      for (let i = this.spouts.length - 1; i >= 0; i--) {
        const s = this.spouts[i];
        const dx = s.x - cx;
        const dy = s.y - cy;
        if (dx * dx + dy * dy <= nodeRSq) {
          refunded += s.investedCost;
          this.spouts.splice(i, 1);
          removedSpouts++;
        }
      }
    }

    return { removedWalls, removedDrains, removedSpouts, refunded };
  }

  eraseHardwareLine(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    radius: number,
    filter?: HardwareEraseFilter
  ): HardwareEraseResult {
    let removedWalls = 0;
    let removedDrains = 0;
    let removedSpouts = 0;
    let refunded = 0;

    let cx = x0;
    let cy = y0;
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;

    while (true) {
      const res = this.eraseHardwareDisc(cx, cy, radius, filter);
      removedWalls += res.removedWalls;
      removedDrains += res.removedDrains;
      removedSpouts += res.removedSpouts;
      refunded += res.refunded;

      if (cx === x1 && cy === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        cx += sx;
      }
      if (e2 < dx) {
        err += dx;
        cy += sy;
      }
    }

    return { removedWalls, removedDrains, removedSpouts, refunded };
  }

  private hasNodeNear(
    x: number,
    y: number,
    minDist = 2,
    excludeKind?: 'drain' | 'spout',
    excludeId?: number
  ): boolean {
    const minSq = minDist * minDist;
    for (const d of this.drains) {
      if (excludeKind === 'drain' && d.id === excludeId) continue;
      const dx = d.x - x;
      const dy = d.y - y;
      if (dx * dx + dy * dy <= minSq) return true;
    }
    for (const s of this.spouts) {
      if (excludeKind === 'spout' && s.id === excludeId) continue;
      const dx = s.x - x;
      const dy = s.y - y;
      if (dx * dx + dy * dy <= minSq) return true;
    }
    return false;
  }

  moveDrain(id: number, x: number, y: number): boolean {
    if (!this.inBounds(x, y)) return false;
    const drain = this.drains.find((d) => d.id === id);
    if (!drain) return false;
    if (drain.x === x && drain.y === y) return false;
    if (this.hasNodeNear(x, y, 2, 'drain', id)) return false;
    drain.x = x;
    drain.y = y;
    return true;
  }

  moveSpout(id: number, x: number, y: number): boolean {
    if (!this.inBounds(x, y)) return false;
    const spout = this.spouts.find((s) => s.id === id);
    if (!spout) return false;
    if (spout.x === x && spout.y === y) return false;
    if (this.hasNodeNear(x, y, 2, 'spout', id)) return false;
    spout.x = x;
    spout.y = y;
    return true;
  }

  nudgeHardware(
    kind: 'drain' | 'spout',
    id: number,
    dx: number,
    dy: number
  ): boolean {
    if (kind === 'drain') {
      const d = this.drains.find((item) => item.id === id);
      if (!d) return false;
      return this.moveDrain(id, d.x + dx, d.y + dy);
    }
    const s = this.spouts.find((item) => item.id === id);
    if (!s) return false;
    return this.moveSpout(id, s.x + dx, s.y + dy);
  }

  toggleSpoutPaused(id: number): boolean | null {
    const spout = this.spouts.find((s) => s.id === id);
    if (!spout) return null;
    spout.paused = !spout.paused;
    return spout.paused;
  }

  placeDrain(
    x: number,
    y: number,
    filter: HardwareFilter,
    availableFunds: number
  ): { node: DrainNode; spent: number } | null {
    if (!this.inBounds(x, y)) return null;
    if (availableFunds < DRAIN_BASE_COST) return null;
    if (this.hasNodeNear(x, y, 2)) return null;

    const node: DrainNode = {
      id: this.getLowestAvailableId(this.drains),
      x,
      y,
      sizeLevel: 0,
      filter: { ...filter },
      investedCost: DRAIN_BASE_COST,
    };
    this.drains.push(node);
    return { node, spent: DRAIN_BASE_COST };
  }

  placeSpout(
    x: number,
    y: number,
    materialId: MaterialId,
    availableFunds: number
  ): { node: SpoutNode; spent: number } | null {
    if (!this.inBounds(x, y)) return null;
    if (availableFunds < SPOUT_BASE_COST) return null;
    if (this.hasNodeNear(x, y, 2)) return null;

    const node: SpoutNode = {
      id: this.getLowestAvailableId(this.spouts),
      x,
      y,
      materialId,
      throughputLevel: 0,
      cooldown: 0,
      investedCost: SPOUT_BASE_COST,
      paused: false,
    };
    this.spouts.push(node);
    return { node, spent: SPOUT_BASE_COST };
  }

  upgradeDrainSize(
    id: number,
    availableFunds: number
  ): { node: DrainNode; spent: number } | null {
    const drain = this.drains.find((d) => d.id === id);
    if (!drain) return null;
    const nextTier = DRAIN_SIZE_TIERS[drain.sizeLevel + 1];
    if (!nextTier || availableFunds < nextTier.upgradeCost) return null;

    drain.sizeLevel = nextTier.level;
    drain.investedCost += nextTier.upgradeCost;
    return { node: drain, spent: nextTier.upgradeCost };
  }

  downgradeDrainSize(id: number): { node: DrainNode; refunded: number } | null {
    const drain = this.drains.find((d) => d.id === id);
    if (!drain || drain.sizeLevel <= 0) return null;
    const currentTier = DRAIN_SIZE_TIERS[drain.sizeLevel];
    const refund = currentTier?.upgradeCost ?? 0;

    drain.sizeLevel -= 1;
    drain.investedCost = Math.max(DRAIN_BASE_COST, drain.investedCost - refund);
    return { node: drain, refunded: refund };
  }

  setDrainFilter(id: number, filter: HardwareFilter): boolean {
    const drain = this.drains.find((d) => d.id === id);
    if (!drain) return false;
    drain.filter = { ...filter };
    return true;
  }

  setDrainMaterialFilter(
    id: number,
    materialFilter: MaterialId[] | undefined
  ): boolean {
    const drain = this.drains.find((d) => d.id === id);
    if (!drain) return false;
    drain.materialFilter = materialFilter ? Array.from(new Set(materialFilter)) : undefined;
    return true;
  }

  upgradeSpoutThroughput(
    id: number,
    availableFunds: number
  ): { node: SpoutNode; spent: number } | null {
    const spout = this.spouts.find((s) => s.id === id);
    if (!spout) return null;
    const nextTier = SPOUT_THROUGHPUT_TIERS[spout.throughputLevel + 1];
    if (!nextTier || availableFunds < nextTier.upgradeCost) return null;

    spout.throughputLevel = nextTier.level;
    spout.investedCost += nextTier.upgradeCost;
    return { node: spout, spent: nextTier.upgradeCost };
  }

  downgradeSpoutThroughput(id: number): { node: SpoutNode; refunded: number } | null {
    const spout = this.spouts.find((s) => s.id === id);
    if (!spout || spout.throughputLevel <= 0) return null;
    const currentTier = SPOUT_THROUGHPUT_TIERS[spout.throughputLevel];
    const refund = currentTier?.upgradeCost ?? 0;

    spout.throughputLevel -= 1;
    spout.cooldown = 0;
    spout.investedCost = Math.max(SPOUT_BASE_COST, spout.investedCost - refund);
    return { node: spout, refunded: refund };
  }

  setSpoutMaterial(id: number, materialId: MaterialId): boolean {
    const spout = this.spouts.find((s) => s.id === id);
    if (!spout) return false;
    spout.materialId = materialId;
    return true;
  }

  removeDrain(id: number): number {
    const idx = this.drains.findIndex((d) => d.id === id);
    if (idx === -1) return 0;
    const [removed] = this.drains.splice(idx, 1);
    return removed.investedCost;
  }

  removeSpout(id: number): number {
    const idx = this.spouts.findIndex((s) => s.id === id);
    if (idx === -1) return 0;
    const [removed] = this.spouts.splice(idx, 1);
    return removed.investedCost;
  }

  findHardwareAt(
    x: number,
    y: number,
    maxDist = 5
  ): { kind: 'drain' | 'spout'; id: number } | null {
    let best: { kind: 'drain' | 'spout'; id: number } | null = null;
    let bestDistSq = maxDist * maxDist;

    for (const d of this.drains) {
      const dx = d.x - x;
      const dy = d.y - y;
      const distSq = dx * dx + dy * dy;
      if (distSq <= bestDistSq) {
        bestDistSq = distSq;
        best = { kind: 'drain', id: d.id };
      }
    }

    for (const s of this.spouts) {
      const dx = s.x - x;
      const dy = s.y - y;
      const distSq = dx * dx + dy * dy;
      if (distSq <= bestDistSq) {
        bestDistSq = distSq;
        best = { kind: 'spout', id: s.id };
      }
    }

    return best;
  }

  /**
   * Sells placed hardware matching `filter` and returns exact invested cost refund.
   */
  sellHardware(filter: HardwareEraseFilter): HardwareEraseResult {
    let removedWalls = 0;
    let removedDrains = 0;
    let removedSpouts = 0;
    let refunded = 0;

    if (filter.wall && this.wallCount > 0) {
      this.pushWallHistory();
      removedWalls = this.wallCount;
      refunded += removedWalls * WALL_COST;
      this.walls.fill(0);
      this.wallCount = 0;
    }

    if (filter.drain && this.drains.length > 0) {
      for (const d of this.drains) {
        refunded += d.investedCost;
        removedDrains++;
      }
      this.drains = [];
    }

    if (filter.spout && this.spouts.length > 0) {
      for (const s of this.spouts) {
        refunded += s.investedCost;
        removedSpouts++;
      }
      this.spouts = [];
    }

    return { removedWalls, removedDrains, removedSpouts, refunded };
  }

  /**
   * Clears only placed Drains & Spouts (leaves Walls intact) and returns exact invested refund.
   */
  clearDevices(): number {
    let refunded = 0;
    for (const d of this.drains) {
      refunded += d.investedCost;
    }
    for (const s of this.spouts) {
      refunded += s.investedCost;
    }

    this.drains = [];
    this.spouts = [];
    return refunded;
  }

  clearHardware(): number {
    let refunded = this.wallCount * WALL_COST;
    for (const d of this.drains) {
      refunded += d.investedCost;
    }
    for (const s of this.spouts) {
      refunded += s.investedCost;
    }

    this.walls.fill(0);
    this.wallCount = 0;
    this.wallUndoStack = [];
    this.wallRedoStack = [];
    this.drains = [];
    this.spouts = [];
    return refunded;
  }

  /**
   * Advances the cellular automata simulation + hardware by 1 tick.
   */
  step(availableFunds = Infinity): StepResult {
    this.tickCount++;
    const stamp = (this.tickCount % 255) + 1;
    if (stamp === 1) {
      this.updated.fill(0);
    }

    const w = this.width;
    const h = this.height;
    const leftToRight = (this.tickCount & 1) === 0;

    let reactionsCount = 0;
    if (this.formedMaterialsBuf.length > 0) {
      for (let i = 0; i < this.formedMaterialsBuf.length; i++) {
        this.formedFlags[this.formedMaterialsBuf[i]] = 0;
      }
      this.formedMaterialsBuf.length = 0;
    }
    if (this.triggeredRecipesBuf.length > 0) {
      this.triggeredFlags.fill(0);
      this.triggeredRecipesBuf.length = 0;
    }

    // Decay reaction flash highlights
    const flash = this.flash;
    for (let i = 0; i < flash.length; i++) {
      if (flash[i] > 0) {
        flash[i] = flash[i] > 18 ? flash[i] - 18 : 0;
      }
    }

    // Pass 1: bottom-to-top for falling materials (powder, liquid, solid reactions)
    for (let y = h - 1; y >= 0; y--) {
      const rowOffset = y * w;
      for (let i = 0; i < w; i++) {
        const x = leftToRight ? i : w - 1 - i;
        const idx = rowOffset + x;
        if (this.updated[idx] === stamp) continue;

        const mat = this.cells[idx] as MaterialId;
        if (mat === MaterialId.EMPTY) continue;

        const def = MATERIALS[mat];
        if (def.behavior === 'gas') continue;

        // 1) Check chemical/thermal reactions with neighbors
        if (this.tryReact(x, y, idx, mat, stamp)) {
          reactionsCount++;
          continue;
        }

        // 2) Physics movement
        if (def.behavior === 'powder') {
          this.stepPowder(x, y, idx, def.density, stamp);
        } else if (def.behavior === 'liquid') {
          this.stepLiquid(x, y, idx, def.density, def.dispersion, stamp);
        } else {
          this.updated[idx] = stamp;
        }
      }
    }

    // Pass 2: top-to-bottom for buoyant gases (Steam, Ion Mist)
    for (let y = 0; y < h; y++) {
      const rowOffset = y * w;
      for (let i = 0; i < w; i++) {
        const x = leftToRight ? w - 1 - i : i;
        const idx = rowOffset + x;
        if (this.updated[idx] === stamp) continue;

        const mat = this.cells[idx] as MaterialId;
        if (mat === MaterialId.EMPTY) continue;

        const def = MATERIALS[mat];
        if (def.behavior !== 'gas') continue;

        if (this.tryReact(x, y, idx, mat, stamp)) {
          reactionsCount++;
          continue;
        }

        this.stepGas(x, y, idx, def.density, def.dispersion, stamp);
      }
    }

    // Pass 3: Filtered Drains (instant collection every tick)
    let autoSoldValue = 0;
    let autoSoldParticles = 0;
    const drains = this.drains;
    for (let dIdx = 0; dIdx < drains.length; dIdx++) {
      const drain = drains[dIdx];
      const tier = DRAIN_SIZE_TIERS[drain.sizeLevel] ?? DRAIN_SIZE_TIERS[0];
      const r = tier.radius;
      const rSq = (r + 0.35) * (r + 0.35);
      const minX = Math.max(0, drain.x - r);
      const maxX = Math.min(w - 1, drain.x + r);
      const minY = Math.max(0, drain.y - r);
      const maxY = Math.min(h - 1, drain.y + r);

      const mf = drain.materialFilter;
      for (let y = minY; y <= maxY; y++) {
        const dy = y - drain.y;
        const rowOffset = y * w;
        for (let x = minX; x <= maxX; x++) {
          const dx = x - drain.x;
          if (dx * dx + dy * dy > rSq) continue;
          const idx = rowOffset + x;
          const mat = this.cells[idx] as MaterialId;
          if (mat === MaterialId.EMPTY) continue;

          const def = MATERIALS[mat];
          if (mf !== undefined) {
            let matched = false;
            for (let k = 0; k < mf.length; k++) {
              if (mf[k] === mat) {
                matched = true;
                break;
              }
            }
            if (!matched) continue;
          } else if (!drain.filter[def.category]) {
            continue;
          }

          autoSoldValue += def.sellValue;
          autoSoldParticles++;
          this.setCell(idx, MaterialId.EMPTY);
          this.flash[idx] = 180;
        }
      }
    }

    // Pass 4: Material Spouts (emit per independent throughput interval)
    let autoSpentValue = 0;
    let remainingFunds = availableFunds + autoSoldValue;
    const spouts = this.spouts;
    for (let sIdx = 0; sIdx < spouts.length; sIdx++) {
      const spout = spouts[sIdx];
      if (spout.paused) continue;
      const tier =
        SPOUT_THROUGHPUT_TIERS[spout.throughputLevel] ?? SPOUT_THROUGHPUT_TIERS[0];
      spout.cooldown++;
      if (spout.cooldown < tier.intervalTicks) continue;
      spout.cooldown = 0;

      const matDef = MATERIALS[spout.materialId];
      const unitCost = matDef.buyCost ?? 0;
      let emitted = 0;

      for (let k = 0; k < SPOUT_DX.length && emitted < tier.cellsPerBurst; k++) {
        if (unitCost > 0 && remainingFunds < unitCost) break;

        const nx = spout.x + SPOUT_DX[k];
        const ny = spout.y + SPOUT_DY[k];
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;

        const nIdx = ny * w + nx;
        if (this.walls[nIdx] !== 0 || this.cells[nIdx] !== MaterialId.EMPTY) continue;

        this.setCell(nIdx, spout.materialId);
        this.flash[nIdx] = 140;
        remainingFunds -= unitCost;
        autoSpentValue += unitCost;
        emitted++;
      }
    }

    const out = this.stepResult;
    out.reactionsCount = reactionsCount;
    out.formedMaterials = this.formedMaterialsBuf;
    out.triggeredRecipes = this.triggeredRecipesBuf;
    out.autoSoldValue = autoSoldValue;
    out.autoSoldParticles = autoSoldParticles;
    out.autoSpentValue = autoSpentValue;
    return out;
  }

  private tryReact(
    x: number,
    y: number,
    idx: number,
    mat: MaterialId,
    stamp: number
  ): boolean {
    const startOffset = (Math.random() * 8) | 0;
    for (let k = 0; k < 8; k++) {
      const dir = (startOffset + k) & 7;
      const nx = x + DX[dir];
      const ny = y + DY[dir];
      if (nx < 0 || nx >= this.width || ny < 0 || ny >= this.height) continue;

      const nIdx = ny * this.width + nx;
      if (this.walls[nIdx] !== 0) continue;
      const nMat = this.cells[nIdx] as MaterialId;
      if (nMat === MaterialId.EMPTY || nMat === mat) continue;

      const ruleIdx = getReactionIndex(mat, nMat);
      if (ruleIdx < 0) continue;
      const rule = REACTIONS[ruleIdx];

      if (Math.random() < rule.chance) {
        let product: MaterialId;
        if (rule.transformOnly) {
          const { from, to } = rule.transformOnly;
          const targetIdx = mat === from ? idx : nIdx;
          this.setCell(targetIdx, to);
          this.flash[targetIdx] = 255;
          this.updated[idx] = stamp;
          this.updated[nIdx] = stamp;
          product = to;
        } else {
          this.setCell(idx, rule.product);
          this.setCell(nIdx, MaterialId.EMPTY);
          this.flash[idx] = 255;
          this.flash[nIdx] = 140;
          this.updated[idx] = stamp;
          this.updated[nIdx] = stamp;
          product = rule.product;
        }

        if (this.formedFlags[product] === 0) {
          this.formedFlags[product] = 1;
          this.formedMaterialsBuf.push(product);
        }
        if (this.triggeredFlags[ruleIdx] === 0) {
          this.triggeredFlags[ruleIdx] = 1;
          this.triggeredRecipesBuf.push(rule.id);
        }
        return true;
      }
    }
    return false;
  }

  private canDisplace(targetIdx: number, moverDensity: number): boolean {
    if (this.walls[targetIdx] !== 0) return false;
    const targetMat = this.cells[targetIdx] as MaterialId;
    if (targetMat === MaterialId.EMPTY) return true;
    const targetDef = MATERIALS[targetMat];
    if (targetDef.behavior === 'solid') return false;
    return moverDensity > targetDef.density;
  }

  private stepPowder(
    x: number,
    y: number,
    idx: number,
    density: number,
    stamp: number
  ): void {
    const w = this.width;
    const h = this.height;
    if (y >= h - 1) {
      this.updated[idx] = stamp;
      return;
    }

    const belowIdx = idx + w;
    if (this.canDisplace(belowIdx, density)) {
      this.swapCells(idx, belowIdx);
      this.updated[belowIdx] = stamp;
      this.updated[idx] = stamp;
      return;
    }

    const dir = Math.random() < 0.5 ? -1 : 1;
    const x1 = x + dir;
    if (x1 >= 0 && x1 < w) {
      const diag1 = belowIdx + dir;
      if (this.canDisplace(diag1, density)) {
        this.swapCells(idx, diag1);
        this.updated[diag1] = stamp;
        this.updated[idx] = stamp;
        return;
      }
    }

    const x2 = x - dir;
    if (x2 >= 0 && x2 < w) {
      const diag2 = belowIdx - dir;
      if (this.canDisplace(diag2, density)) {
        this.swapCells(idx, diag2);
        this.updated[diag2] = stamp;
        this.updated[idx] = stamp;
        return;
      }
    }

    this.updated[idx] = stamp;
  }

  private stepLiquid(
    x: number,
    y: number,
    idx: number,
    density: number,
    dispersion: number,
    stamp: number
  ): void {
    const w = this.width;
    const h = this.height;

    if (y < h - 1) {
      const belowIdx = idx + w;
      if (this.canDisplace(belowIdx, density)) {
        this.swapCells(idx, belowIdx);
        this.updated[belowIdx] = stamp;
        this.updated[idx] = stamp;
        return;
      }

      const dir = Math.random() < 0.5 ? -1 : 1;
      for (let s = 0; s < 2; s++) {
        const d = s === 0 ? dir : -dir;
        const nx = x + d;
        if (nx >= 0 && nx < w) {
          const diagIdx = belowIdx + d;
          if (this.canDisplace(diagIdx, density)) {
            this.swapCells(idx, diagIdx);
            this.updated[diagIdx] = stamp;
            this.updated[idx] = stamp;
            return;
          }
        }
      }
    }

    // Horizontal flow
    const dir = Math.random() < 0.5 ? -1 : 1;
    for (let s = 0; s < 2; s++) {
      const d = s === 0 ? dir : -dir;
      let bestIdx = -1;
      for (let dist = 1; dist <= dispersion; dist++) {
        const nx = x + d * dist;
        if (nx < 0 || nx >= w) break;
        const sideIdx = y * w + nx;
        if (this.walls[sideIdx] !== 0) break;
        const sideMat = this.cells[sideIdx] as MaterialId;
        if (sideMat === MaterialId.EMPTY) {
          bestIdx = sideIdx;
        } else if (
          MATERIALS[sideMat].behavior === 'gas' ||
          (MATERIALS[sideMat].behavior === 'liquid' &&
            density > MATERIALS[sideMat].density &&
            dist === 1)
        ) {
          bestIdx = sideIdx;
          break;
        } else {
          break;
        }
      }
      if (bestIdx !== -1) {
        this.swapCells(idx, bestIdx);
        this.updated[bestIdx] = stamp;
        this.updated[idx] = stamp;
        return;
      }
    }

    this.updated[idx] = stamp;
  }

  private stepGas(
    x: number,
    y: number,
    idx: number,
    density: number,
    dispersion: number,
    stamp: number
  ): void {
    const w = this.width;

    // Gases rise gently with organic drift
    if (y > 0 && Math.random() < 0.85) {
      const aboveIdx = idx - w;
      if (this.walls[aboveIdx] === 0) {
        const aboveMat = this.cells[aboveIdx] as MaterialId;
        if (
          aboveMat === MaterialId.EMPTY ||
          (MATERIALS[aboveMat].behavior === 'gas' &&
            density < MATERIALS[aboveMat].density)
        ) {
          this.swapCells(idx, aboveIdx);
          this.updated[aboveIdx] = stamp;
          this.updated[idx] = stamp;
          return;
        }
      }

      const dir = Math.random() < 0.5 ? -1 : 1;
      for (let s = 0; s < 2; s++) {
        const d = s === 0 ? dir : -dir;
        const nx = x + d;
        if (nx >= 0 && nx < w) {
          const diagUp = aboveIdx + d;
          if (this.walls[diagUp] === 0 && this.cells[diagUp] === MaterialId.EMPTY) {
            this.swapCells(idx, diagUp);
            this.updated[diagUp] = stamp;
            this.updated[idx] = stamp;
            return;
          }
        }
      }
    }

    // Horizontal drift across the ceiling
    const dir = Math.random() < 0.5 ? -1 : 1;
    const maxStep = 1 + ((Math.random() * dispersion) | 0);
    for (let s = 0; s < 2; s++) {
      const d = s === 0 ? dir : -dir;
      let bestIdx = -1;
      for (let dist = 1; dist <= maxStep; dist++) {
        const nx = x + d * dist;
        if (nx < 0 || nx >= w) break;
        const sideIdx = y * w + nx;
        if (this.walls[sideIdx] === 0 && this.cells[sideIdx] === MaterialId.EMPTY) {
          bestIdx = sideIdx;
        } else {
          break;
        }
      }
      if (bestIdx !== -1) {
        this.swapCells(idx, bestIdx);
        this.updated[bestIdx] = stamp;
        this.updated[idx] = stamp;
        return;
      }
    }

    this.updated[idx] = stamp;
  }

  getSummary(): WorkspaceSummary {
    let totalParticles = 0;
    let totalValue = 0;
    const counts = {} as Record<MaterialId, number>;

    for (let id = 0; id < MATERIAL_COUNT; id++) {
      const matId = id as MaterialId;
      const count = this.counts[id];
      counts[matId] = count;
      if (matId !== MaterialId.EMPTY && count > 0) {
        totalParticles += count;
        totalValue += count * MATERIALS[matId].sellValue;
      }
    }

    return {
      totalParticles,
      capacity: Math.max(1, this.capacity - this.wallCount),
      totalValue,
      counts,
      wallCount: this.wallCount,
      drainCount: this.drains.length,
      spoutCount: this.spouts.length,
    };
  }

  /**
   * Sells loose materials matching `filter` while leaving placed hardware intact.
   * When `filter` is omitted or all categories are enabled, clears all loose materials.
   */
  sellAll(filter?: EraserFilter): SellResult {
    const sellAllCategories =
      !filter || (filter.base && filter.intermediate && filter.keystone);

    let totalValue = 0;
    let particlesSold = 0;
    const breakdown: SellResult['breakdown'] = [];

    if (sellAllCategories) {
      for (let id = 1; id < MATERIAL_COUNT; id++) {
        const matId = id as MaterialId;
        const count = this.counts[id];
        if (count > 0) {
          const value = count * MATERIALS[matId].sellValue;
          totalValue += value;
          particlesSold += count;
          breakdown.push({ materialId: matId, count, value });
        }
      }

      this.cells.fill(MaterialId.EMPTY);
      this.colorVar.fill(0);
      this.flash.fill(0);
      this.updated.fill(0);
      this.counts.fill(0);
      this.counts[MaterialId.EMPTY] = this.capacity;
    } else {
      const soldByMat = new Uint32Array(MATERIAL_COUNT);
      for (let i = 0; i < this.cells.length; i++) {
        const matId = this.cells[i] as MaterialId;
        if (matId === MaterialId.EMPTY) continue;
        const def = MATERIALS[matId];
        if (!filter[def.category]) continue;

        this.setCell(i, MaterialId.EMPTY);
        this.flash[i] = 0;
        soldByMat[matId]++;
        particlesSold++;
        totalValue += def.sellValue;
      }

      for (let id = 1; id < MATERIAL_COUNT; id++) {
        const count = soldByMat[id];
        if (count > 0) {
          const matId = id as MaterialId;
          breakdown.push({
            materialId: matId,
            count,
            value: count * MATERIALS[matId].sellValue,
          });
        }
      }
    }

    breakdown.sort((a, b) => b.value - a.value);
    return { totalValue, particlesSold, breakdown };
  }

  /**
   * Resizes the workspace while preserving particles and placed hardware anchored at bottom-center.
   */
  resize(newWidth: number, newHeight: number): void {
    if (newWidth === this.width && newHeight === this.height) return;

    const oldWidth = this.width;
    const oldHeight = this.height;
    const oldCells = this.cells;
    const oldWalls = this.walls;
    const oldVar = this.colorVar;

    const newLen = newWidth * newHeight;
    this.width = newWidth;
    this.height = newHeight;
    this.cells = new Uint8Array(newLen);
    this.walls = new Uint8Array(newLen);
    this.wallCount = 0;
    this.wallUndoStack = [];
    this.wallRedoStack = [];
    this.colorVar = new Uint8Array(newLen);
    this.flash = new Uint8Array(newLen);
    this.updated = new Uint8Array(newLen);
    this.counts = new Uint32Array(MATERIAL_COUNT);
    this.counts[MaterialId.EMPTY] = newLen;

    const xOffset = Math.floor((newWidth - oldWidth) / 2);
    const yOffset = newHeight - oldHeight;

    for (let y = 0; y < oldHeight; y++) {
      const ny = y + yOffset;
      if (ny < 0 || ny >= newHeight) continue;
      for (let x = 0; x < oldWidth; x++) {
        const nx = x + xOffset;
        if (nx < 0 || nx >= newWidth) continue;
        const oldIdx = y * oldWidth + x;
        const newIdx = ny * newWidth + nx;
        if (oldWalls[oldIdx] !== 0) {
          this.walls[newIdx] = 1;
          this.wallCount++;
        } else {
          const mat = oldCells[oldIdx] as MaterialId;
          if (mat !== MaterialId.EMPTY) {
            this.setCell(newIdx, mat, oldVar[oldIdx]);
          }
        }
      }
    }

    for (const d of this.drains) {
      d.x = Math.max(0, Math.min(newWidth - 1, d.x + xOffset));
      d.y = Math.max(0, Math.min(newHeight - 1, d.y + yOffset));
    }
    for (const s of this.spouts) {
      s.x = Math.max(0, Math.min(newWidth - 1, s.x + xOffset));
      s.y = Math.max(0, Math.min(newHeight - 1, s.y + yOffset));
    }
  }

  loadCells(width: number, height: number, rawCells: Uint8Array): void {
    const len = width * height;
    this.width = width;
    this.height = height;
    this.cells = new Uint8Array(len);
    this.walls = new Uint8Array(len);
    this.wallCount = 0;
    this.wallUndoStack = [];
    this.wallRedoStack = [];
    this.drains = [];
    this.spouts = [];
    this.colorVar = new Uint8Array(len);
    this.flash = new Uint8Array(len);
    this.updated = new Uint8Array(len);
    this.counts = new Uint32Array(MATERIAL_COUNT);
    this.counts[MaterialId.EMPTY] = len;

    const copyLen = Math.min(len, rawCells.length);
    for (let i = 0; i < copyLen; i++) {
      const mat = rawCells[i] as MaterialId;
      if (mat > 0 && mat < MATERIAL_COUNT) {
        this.setCell(i, mat);
      }
    }
  }

  loadHardware(
    rawWalls: Uint8Array | null,
    drains: DrainNode[],
    spouts: SpoutNode[]
  ): void {
    const len = this.width * this.height;
    this.walls = new Uint8Array(len);
    this.wallCount = 0;

    if (rawWalls) {
      const copyLen = Math.min(len, rawWalls.length);
      for (let i = 0; i < copyLen; i++) {
        if (rawWalls[i] !== 0) {
          this.walls[i] = 1;
          this.wallCount++;
          if (this.cells[i] !== MaterialId.EMPTY) {
            this.setCell(i, MaterialId.EMPTY);
          }
        }
      }
    }

    this.drains = drains
      .filter((d) => this.inBounds(d.x, d.y))
      .map((d) => ({
        ...d,
        sizeLevel: Math.max(0, Math.min(DRAIN_SIZE_TIERS.length - 1, d.sizeLevel)),
        filter: { ...d.filter },
        materialFilter: d.materialFilter ? [...d.materialFilter] : undefined,
      }));

    this.spouts = spouts
      .filter((s) => this.inBounds(s.x, s.y))
      .map((s) => ({
        ...s,
        throughputLevel: Math.max(
          0,
          Math.min(SPOUT_THROUGHPUT_TIERS.length - 1, s.throughputLevel)
        ),
        cooldown: 0,
        paused: Boolean(s.paused),
      }));
  }

  /**
   * Renders the current simulation grid into an RGBA ImageData buffer (little-endian ABGR Uint32Array).
   */
  renderToImageData(imageData: ImageData): void {
    if (this.lastImageData !== imageData || !this.lastPixelView) {
      this.lastImageData = imageData;
      this.lastPixelView = new Uint32Array(imageData.data.buffer);
    }
    const pixels = this.lastPixelView;
    const w = this.width;
    const h = this.height;
    const cells = this.cells;
    const walls = this.walls;
    const colorVar = this.colorVar;
    const flash = this.flash;
    const phase = this.tickCount * 0.14;

    for (let y = 0; y < h; y++) {
      const rowOffset = y * w;
      const tileY = (y >> 3) & 1;
      for (let x = 0; x < w; x++) {
        const idx = rowOffset + x;

        if (walls[idx] !== 0) {
          const brick = ((x + (y & 2)) & 3) === 0 || (y & 1) === 0;
          const r = brick ? 96 : 74;
          const g = brick ? 112 : 88;
          const b = brick ? 136 : 110;
          pixels[idx] = (255 << 24) | (b << 16) | (g << 8) | r;
          continue;
        }

        const mat = cells[idx] as MaterialId;

        if (mat === MaterialId.EMPTY) {
          const check = ((x >> 3) & 1) ^ tileY;
          const r = check ? 17 : 13;
          const g = check ? 23 : 18;
          const b = check ? 34 : 28;
          const f = flash[idx];
          if (f > 0) {
            const boost = f >> 2;
            pixels[idx] =
              (255 << 24) |
              (Math.min(255, b + boost) << 16) |
              (Math.min(255, g + boost) << 8) |
              Math.min(255, r + boost);
          } else {
            pixels[idx] = (255 << 24) | (b << 16) | (g << 8) | r;
          }
          continue;
        }

        const def = MATERIALS[mat];
        const v = (colorVar[idx] / 255 - 0.5) * 2 * def.colorJitter;
        let shimmerDelta = 0;
        if (def.shimmer) {
          shimmerDelta = Math.sin(phase + colorVar[idx] * 0.17) * 14;
        }
        const f = flash[idx];
        const flashBoost = f > 0 ? f * 0.45 : 0;

        const r = Math.max(0, Math.min(255, (def.color[0] + v + shimmerDelta + flashBoost) | 0));
        const g = Math.max(0, Math.min(255, (def.color[1] + v + shimmerDelta + flashBoost) | 0));
        const b = Math.max(0, Math.min(255, (def.color[2] + v + shimmerDelta + flashBoost) | 0));

        pixels[idx] = (255 << 24) | (b << 16) | (g << 8) | r;
      }
    }
  }
}
