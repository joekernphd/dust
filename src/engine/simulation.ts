import {
  DRAIN_BASE_COST,
  DRAIN_SIZE_TIERS,
  DrainNode,
  HardwareEraseFilter,
  HardwareFilter,
  MAGIC_WALL_META,
  MagicGateConfig,
  MagicGateMode,
  MagicWallChannel,
  RIFT_BASE_COST,
  RIFT_SIZE_TIERS,
  RiftNode,
  SPOUT_BASE_COST,
  SPOUT_THROUGHPUT_TIERS,
  SpoutNode,
  WallType,
  createDefaultMagicGates,
  getWallCellCost,
  isMagicGateClosed,
} from './hardware';
import { MaterialCategory } from './materials';
import { SoundBits } from './soundEvents';
import { WORLD_1_DEF } from './world1';
import {
  CellMaterialId,
  LightCondition,
  PlantGrowthRule,
  SunlightBits,
  WorldDef,
  WorldMaterialDef,
} from './worlds';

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
  counts: Record<number, number>;
  wallCount: number;
  wallValue: number;
  drainCount: number;
  spoutCount: number;
  riftCount: number;
}

export interface StepResult {
  reactionsCount: number;
  formedMaterials: CellMaterialId[];
  triggeredRecipes: string[];
  autoSoldValue: number;
  autoSoldParticles: number;
  autoStockpiledParticles: number;
  autoSpentValue: number;
  /** Bitmask of active physical actions and phase changes on this tick (SoundBits) */
  soundMask: number;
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

export interface LinePointSnapResult {
  x: number;
  y: number;
  snapped: boolean;
}

export interface LineEndSnapResult {
  x: number;
  y: number;
  axis: 'horizontal' | 'vertical' | 'diagonal' | null;
  snappedToEndpoint: boolean;
}

export interface HardwareEraseResult {
  removedWalls: number;
  removedDrains: number;
  removedSpouts: number;
  removedRifts: number;
  refunded: number;
}

export type HardwarePickResult =
  | { kind: 'drain'; id: number }
  | { kind: 'spout'; id: number }
  | { kind: 'rift'; id: number; end: 'in' | 'out' };

export interface SellResult {
  totalValue: number;
  particlesSold: number;
  harvestedCrops?: number;
  breakdown: Array<{ materialId: CellMaterialId; count: number; value: number }>;
}

// 4 orthogonal + 4 diagonal neighbor offsets
const DX = [0, 1, 0, -1, 1, -1, 1, -1];
const DY = [-1, 0, 1, 0, -1, -1, 1, 1];

// Spout emission candidate offsets (prefer downward pouring, then center/sides, then upward)
const SPOUT_DX = [0, -1, 1, 0, -1, 1, -1, 1, 0];
const SPOUT_DY = [1, 1, 1, 0, 0, 0, -1, -1, -1];

function isDisplacingWall(wallType: number): boolean {
  return (
    wallType === WallType.STONE ||
    wallType === WallType.TIMBER ||
    wallType === WallType.GLASS
  );
}

export class DustSimulation {
  readonly world: WorldDef;
  width: number;
  height: number;
  cells: Uint8Array;
  walls: Uint8Array;
  sunlight: Uint8Array;
  stockpile: Uint32Array;
  colorVar: Uint8Array;
  flash: Uint8Array;
  dropDist: Uint8Array;
  drains: DrainNode[] = [];
  spouts: SpoutNode[] = [];
  rifts: RiftNode[] = [];
  magicGates: [MagicGateConfig, MagicGateConfig, MagicGateConfig];
  private wallSolid = new Uint8Array(8);
  private stockpileMask: Uint8Array;
  private plantFamilyMask: Uint8Array;
  private sunlightDirty = true;
  private bfsQueue = new Int32Array(512);
  private bfsVisited: Uint32Array;
  private bfsStamp = 0;
  private wallCount = 0;
  private wallValue = 0;
  private wallVersion = 0;
  private _renderVersion = 0;
  private cachedWallEndpointVersion = -1;
  private cachedWallEndpoints: Array<{ x: number; y: number }> = [];
  private lineEndpoints: Array<{ x: number; y: number }> = [];
  private static readonly MAX_LINE_ENDPOINTS = 128;
  private wallUndoStack: Uint8Array[] = [];
  private wallRedoStack: Uint8Array[] = [];
  private static readonly MAX_WALL_HISTORY = 30;
  private updated: Uint8Array;
  private displaced: Uint8Array;
  private teleported: Uint8Array;
  private counts: Uint32Array;
  private formedFlags: Uint8Array;
  private triggeredFlags: Uint8Array;
  private recipeIndexById: Map<string, number>;
  private formedMaterialsBuf: CellMaterialId[] = [];
  private triggeredRecipesBuf: string[] = [];
  private soundMask = 0;
  private stepResult: StepResult = {
    reactionsCount: 0,
    formedMaterials: [],
    triggeredRecipes: [],
    autoSoldValue: 0,
    autoSoldParticles: 0,
    autoStockpiledParticles: 0,
    autoSpentValue: 0,
    soundMask: 0,
  };
  private lastImageData: ImageData | null = null;
  private lastPixelView: Uint32Array | null = null;
  tickCount = 0;

  constructor(width: number, height: number, worldDef: WorldDef = WORLD_1_DEF) {
    this.world = worldDef;
    this.width = width;
    this.height = height;
    const len = width * height;
    this.cells = new Uint8Array(len);
    this.walls = new Uint8Array(len);
    this.sunlight = new Uint8Array(len);
    this.stockpile = new Uint32Array(worldDef.materialCount);
    this.stockpileMask = new Uint8Array(worldDef.materialCount);
    if (worldDef.supportsStockpile) {
      for (const id of worldDef.stockpileMaterialIds) {
        if (id > 0 && id < worldDef.materialCount) {
          this.stockpileMask[id] = 1;
        }
      }
    }
    this.plantFamilyMask = new Uint8Array(worldDef.materialCount);
    this.bfsVisited = new Uint32Array(len);
    this.colorVar = new Uint8Array(len);
    this.flash = new Uint8Array(len);
    this.dropDist = new Uint8Array(len);
    this.updated = new Uint8Array(len);
    this.displaced = new Uint8Array(len);
    this.teleported = new Uint8Array(len);
    this.counts = new Uint32Array(worldDef.materialCount);
    this.counts[0] = len;
    this.formedFlags = new Uint8Array(worldDef.materialCount);
    this.triggeredFlags = new Uint8Array(worldDef.reactions.length);
    this.recipeIndexById = new Map<string, number>();
    for (let i = 0; i < worldDef.reactions.length; i++) {
      this.recipeIndexById.set(worldDef.reactions[i].id, i);
    }
    this.magicGates = createDefaultMagicGates();
    this.refreshWallSolid();
    if (worldDef.supportsSunlight) {
      this.recomputeSunlight();
    }
    this._renderVersion++;
  }

  private refreshWallSolid(): void {
    this.wallSolid[WallType.NONE] = 0;
    this.wallSolid[WallType.STONE] = 1;
    this.wallSolid[WallType.MAGIC_RED] = isMagicGateClosed(this.magicGates[0]) ? 1 : 0;
    this.wallSolid[WallType.MAGIC_BLUE] = isMagicGateClosed(this.magicGates[1]) ? 1 : 0;
    this.wallSolid[WallType.MAGIC_GOLD] = isMagicGateClosed(this.magicGates[2]) ? 1 : 0;
    this.wallSolid[WallType.GRATE] = 1;
    this.wallSolid[WallType.TIMBER] = 1;
    this.wallSolid[WallType.GLASS] = 1;
  }

  /**
   * Recomputes top-down sunlight rays column by column (zero allocations).
   * Encodes `SunlightBits.LIT` (bit 0) for open Sunlight and `SunlightBits.ROOF_SHADE` (bit 1)
   * for structural shade cast by opaque walls (Timber/Stone).
   * Empty cells, Greenhouse Glass, Grates, powders, and sunlightTransparent liquids pass rays through;
   * opaque walls block rays and cast structural roof shade below; solid plants & opaque liquids cast shade below.
   */
  recomputeSunlight(): void {
    if (!this.world.supportsSunlight) return;
    const w = this.width;
    const h = this.height;
    const cells = this.cells;
    const walls = this.walls;
    const wallSolid = this.wallSolid;
    const sun = this.sunlight;
    const materials = this.world.materials;
    for (let x = 0; x < w; x++) {
      let lit = 1;
      let roofShaded = 0;
      for (let y = 0; y < h; y++) {
        const idx = y * w + x;
        const wt = walls[idx];
        if (
          wt !== WallType.NONE &&
          wt !== WallType.GLASS &&
          wt !== WallType.GRATE &&
          wallSolid[wt] !== 0
        ) {
          sun[idx] = SunlightBits.ROOF_SHADE;
          lit = 0;
          roofShaded = SunlightBits.ROOF_SHADE;
          continue;
        }
        sun[idx] = (lit !== 0 ? SunlightBits.LIT : 0) | roofShaded;
        if (lit !== 0) {
          const mat = cells[idx];
          if (mat !== 0) {
            const matDef = materials[mat];
            if (
              matDef &&
              matDef.behavior !== 'powder' &&
              !matDef.sunlightTransparent
            ) {
              lit = 0;
            }
          }
        }
      }
    }
    this.sunlightDirty = false;
  }

  isLit(idx: number): boolean {
    return (this.sunlight[idx] & SunlightBits.LIT) !== 0;
  }

  isRoofShaded(idx: number): boolean {
    return (this.sunlight[idx] & SunlightBits.ROOF_SHADE) !== 0;
  }

  private matchesLight(idx: number, req: LightCondition): boolean {
    const bits = this.sunlight[idx];
    if (req === 'sun') return (bits & SunlightBits.LIT) !== 0;
    if (req === 'roof-shade') return (bits & SunlightBits.ROOF_SHADE) !== 0;
    return (bits & SunlightBits.LIT) === 0;
  }

  isStockpileMaterial(mat: CellMaterialId): boolean {
    return mat > 0 && mat < this.stockpileMask.length && this.stockpileMask[mat] !== 0;
  }

  getStockpileCount(mat: CellMaterialId): number {
    if (!this.isStockpileMaterial(mat)) return 0;
    return this.stockpile[mat];
  }

  getStockpileSnapshot(): Record<number, number> {
    const out: Record<number, number> = {};
    if (!this.world.supportsStockpile) return out;
    for (const id of this.world.stockpileMaterialIds) {
      const count = this.stockpile[id];
      if (count > 0) {
        out[id] = count;
      }
    }
    return out;
  }

  getTotalStockpileCount(): number {
    if (!this.world.supportsStockpile) return 0;
    let total = 0;
    for (const id of this.world.stockpileMaterialIds) {
      total += this.stockpile[id];
    }
    return total;
  }

  getTotalStockpileValue(): number {
    if (!this.world.supportsStockpile) return 0;
    let total = 0;
    for (const id of this.world.stockpileMaterialIds) {
      const count = this.stockpile[id];
      if (count > 0) {
        total += count * (this.world.materials[id]?.sellValue ?? 0);
      }
    }
    return total;
  }

  loadStockpile(raw: Record<number, number> | null | undefined): void {
    this.stockpile.fill(0);
    if (!this.world.supportsStockpile || !raw) return;
    for (const id of this.world.stockpileMaterialIds) {
      const val = Math.floor(Number(raw[id]) || 0);
      if (val > 0) {
        this.stockpile[id] = val;
      }
    }
  }

  /**
   * Liquidates stockpiled crops at exact `sellValue` into currency (zero soft-lock guarantee).
   */
  sellStockpile(materialId?: CellMaterialId): SellResult {
    const breakdown: SellResult['breakdown'] = [];
    if (!this.world.supportsStockpile) {
      return { totalValue: 0, particlesSold: 0, breakdown };
    }
    let totalValue = 0;
    let particlesSold = 0;
    const materials = this.world.materials;

    for (const id of this.world.stockpileMaterialIds) {
      if (materialId !== undefined && id !== materialId) continue;
      const count = this.stockpile[id];
      if (count <= 0) continue;
      const value = count * (materials[id]?.sellValue ?? 0);
      this.stockpile[id] = 0;
      totalValue += value;
      particlesSold += count;
      breakdown.push({ materialId: id, count, value });
    }
    return { totalValue, particlesSold, breakdown };
  }

  private isBlockedWall(idx: number): boolean {
    return this.wallSolid[this.walls[idx]] !== 0;
  }

  /** True when a cell's wall blocks fluids (Grates are permeable to both liquids & gases) */
  private isBlockedForFluid(idx: number): boolean {
    const wt = this.walls[idx];
    if (wt === WallType.GRATE) return false;
    return this.wallSolid[wt] !== 0;
  }

  /** True for walls, closed Magic Walls, and any solid material (keystone crusts, etc.) */
  private isSolidCell(idx: number, forFluid = false): boolean {
    if (forFluid ? this.isBlockedForFluid(idx) : this.wallSolid[this.walls[idx]] !== 0) {
      return true;
    }
    const mat = this.cells[idx];
    if (mat === 0) return false;
    return this.world.materials[mat]?.behavior === 'solid';
  }

  private setWallCell(idx: number, nextType: number): void {
    const prev = this.walls[idx];
    if (prev === nextType) return;
    if (prev !== WallType.NONE) {
      this.wallCount--;
      this.wallValue -= getWallCellCost(prev);
    }
    if (nextType !== WallType.NONE) {
      this.wallCount++;
      this.wallValue += getWallCellCost(nextType);
    }
    this.walls[idx] = nextType;
    this.wallVersion++;
    this.sunlightDirty = true;
    this._renderVersion++;
  }

  private recordFormed(product: CellMaterialId, recipeId: string): void {
    if (this.formedFlags[product] === 0) {
      this.formedFlags[product] = 1;
      this.formedMaterialsBuf.push(product);
    }
    const ruleIdx = this.recipeIndexById.get(recipeId);
    if (ruleIdx !== undefined && this.triggeredFlags[ruleIdx] === 0) {
      this.triggeredFlags[ruleIdx] = 1;
      this.triggeredRecipesBuf.push(recipeId);
    }
  }

  get capacity(): number {
    return this.width * this.height;
  }

  /** Increments whenever rendered pixels (cells, walls, gates, or tick) may have changed */
  get renderVersion(): number {
    return this._renderVersion;
  }

  getCount(id: CellMaterialId): number {
    return this.counts[id];
  }

  getWallCount(): number {
    return this.wallCount;
  }

  getWallValue(): number {
    return this.wallValue;
  }

  getMagicGateConfig(channel: MagicWallChannel): MagicGateConfig {
    return { ...this.magicGates[channel] };
  }

  setMagicGateConfig(
    channel: MagicWallChannel,
    patch: Partial<MagicGateConfig>
  ): void {
    const cur = this.magicGates[channel];
    this.magicGates[channel] = {
      mode: patch.mode ?? cur.mode,
    };
    this.refreshWallSolid();
    this._renderVersion++;
  }

  setAllMagicGates(
    gates: [MagicGateConfig, MagicGateConfig, MagicGateConfig]
  ): void {
    for (let ch = 0; ch < 3; ch++) {
      this.setMagicGateConfig(ch as MagicWallChannel, gates[ch]);
    }
  }

  toggleMagicGate(channel: MagicWallChannel): MagicGateMode {
    const currentlyClosed = this.isMagicGateClosed(channel);
    const nextMode: MagicGateMode = currentlyClosed ? 'open' : 'closed';
    this.setMagicGateConfig(channel, { mode: nextMode });
    return nextMode;
  }

  isMagicGateClosed(channel: MagicWallChannel): boolean {
    return isMagicGateClosed(this.magicGates[channel]);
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

    // First pass: clear walls or downgrade to cheaper wall types (credits refunds first)
    for (let i = 0; i < len; i++) {
      const cur = this.walls[i];
      const tgt = targetWalls[i];
      if (cur === tgt) continue;
      const curCost = getWallCellCost(cur);
      const tgtCost = getWallCellCost(tgt);
      if (tgt === WallType.NONE) {
        this.setWallCell(i, WallType.NONE);
        refunded += curCost;
        changed = true;
      } else if (curCost > tgtCost) {
        const existingMat = this.cells[i];
        const existingBehavior =
          existingMat !== 0 ? this.world.materials[existingMat]?.behavior : undefined;
        const displace =
          existingMat !== 0 &&
          (isDisplacingWall(tgt) ||
            (tgt === WallType.GRATE &&
              existingBehavior !== 'gas' &&
              existingBehavior !== 'liquid'));
        if (displace) {
          refunded += this.world.materials[existingMat].sellValue;
          this.setCell(i, 0);
          this.flash[i] = 0;
        }
        this.setWallCell(i, tgt);
        refunded += curCost;
        spent += tgtCost;
        changed = true;
      }
    }

    // Second pass: restore walls or upgrade to costlier wall types (respects funds)
    for (let i = 0; i < len; i++) {
      const cur = this.walls[i];
      const tgt = targetWalls[i];
      if (cur === tgt || tgt === WallType.NONE) continue;

      const curCost = getWallCellCost(cur);
      const tgtCost = getWallCellCost(tgt);
      const existingMat = this.cells[i];
      const existingBehavior =
        existingMat !== 0 ? this.world.materials[existingMat]?.behavior : undefined;
      const displaceCell =
        existingMat !== 0 &&
        (isDisplacingWall(tgt) ||
          (tgt === WallType.GRATE &&
            existingBehavior !== 'gas' &&
            existingBehavior !== 'liquid'));
      const displaceRefund = displaceCell
        ? this.world.materials[existingMat].sellValue
        : 0;

      if (spent + tgtCost > availableFunds + refunded + curCost + displaceRefund) {
        continue;
      }

      if (displaceCell) {
        this.setCell(i, 0);
        this.flash[i] = 0;
        refunded += displaceRefund;
      }

      if (curCost > 0) {
        refunded += curCost;
      }
      this.setWallCell(i, tgt);
      spent += tgtCost;
      changed = true;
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
    excludeKind?: 'drain' | 'spout' | 'rift',
    excludeId?: number,
    excludeEnd?: 'in' | 'out'
  ): SnapResult {
    // Gentle snap threshold: 1 cell on small grids, up to 2 cells on large grids
    const threshold = this.width >= 120 ? 2 : 1;
    let bestDx = threshold + 1;
    let bestDy = threshold + 1;
    let snapX: number | null = null;
    let snapY: number | null = null;

    const consider = (px: number, py: number) => {
      const adx = Math.abs(px - x);
      const ady = Math.abs(py - y);
      if (adx <= threshold && adx < bestDx) {
        bestDx = adx;
        snapX = px;
      }
      if (ady <= threshold && ady < bestDy) {
        bestDy = ady;
        snapY = py;
      }
    };

    for (const d of this.drains) {
      if (excludeKind === 'drain' && d.id === excludeId) continue;
      consider(d.x, d.y);
    }

    for (const s of this.spouts) {
      if (excludeKind === 'spout' && s.id === excludeId) continue;
      consider(s.x, s.y);
    }

    for (const r of this.rifts) {
      if (!(excludeKind === 'rift' && r.id === excludeId && excludeEnd === 'in')) {
        consider(r.inX, r.inY);
      }
      if (!(excludeKind === 'rift' && r.id === excludeId && excludeEnd === 'out')) {
        consider(r.outX, r.outY);
      }
    }

    return {
      x: snapX !== null ? snapX : x,
      y: snapY !== null ? snapY : y,
      snapX,
      snapY,
    };
  }

  private pushLineEndpoint(x: number, y: number): void {
    if (!this.inBounds(x, y)) return;
    for (let i = 0; i < this.lineEndpoints.length; i++) {
      const ep = this.lineEndpoints[i];
      if (ep.x === x && ep.y === y) {
        // Refresh recency
        this.lineEndpoints.splice(i, 1);
        this.lineEndpoints.push(ep);
        return;
      }
    }
    this.lineEndpoints.push({ x, y });
    if (this.lineEndpoints.length > DustSimulation.MAX_LINE_ENDPOINTS) {
      this.lineEndpoints.shift();
    }
  }

  /**
   * Records start and end points of a drawn line so subsequent lines can gently
   * snap to them. Points are validated live against occupied cells/walls.
   */
  recordLineEndpoints(x0: number, y0: number, x1: number, y1: number): void {
    if (x0 === x1 && y0 === y1) return;
    this.pushLineEndpoint(x0, y0);
    this.pushLineEndpoint(x1, y1);
  }

  private refreshWallEndpointCache(): void {
    if (this.cachedWallEndpointVersion === this.wallVersion) return;
    this.cachedWallEndpointVersion = this.wallVersion;
    const endpoints: Array<{ x: number; y: number }> = [];
    if (this.wallCount === 0) {
      this.cachedWallEndpoints = endpoints;
      return;
    }

    const w = this.width;
    const h = this.height;
    const walls = this.walls;

    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        if (walls[row + x] === WallType.NONE) continue;

        const hasUp = y > 0 && walls[row - w + x] !== WallType.NONE;
        const hasDown = y < h - 1 && walls[row + w + x] !== WallType.NONE;
        const hasLeft = x > 0 && walls[row + x - 1] !== WallType.NONE;
        const hasRight = x < w - 1 && walls[row + x + 1] !== WallType.NONE;

        const hasUL = y > 0 && x > 0 && walls[row - w + x - 1] !== WallType.NONE;
        const hasUR = y > 0 && x < w - 1 && walls[row - w + x + 1] !== WallType.NONE;
        const hasDL = y < h - 1 && x > 0 && walls[row + w + x - 1] !== WallType.NONE;
        const hasDR = y < h - 1 && x < w - 1 && walls[row + w + x + 1] !== WallType.NONE;

        const orthoCount =
          (hasUp ? 1 : 0) + (hasDown ? 1 : 0) + (hasLeft ? 1 : 0) + (hasRight ? 1 : 0);
        const diagCount =
          (hasUL ? 1 : 0) + (hasUR ? 1 : 0) + (hasDL ? 1 : 0) + (hasDR ? 1 : 0);
        const totalNeighbors = orthoCount + diagCount;

        // Degree-1 tip of a wall line, or a clean 90-degree L-corner
        const isTip = totalNeighbors === 1;
        const isCorner =
          orthoCount === 2 &&
          diagCount === 0 &&
          !(hasLeft && hasRight) &&
          !(hasUp && hasDown);

        if (isTip || isCorner) {
          endpoints.push({ x, y });
        }
      }
    }

    this.cachedWallEndpoints = endpoints;
  }

  private getLineEndpointSnapThreshold(): number {
    return Math.max(1, Math.min(4, Math.round(this.width * 0.02)));
  }

  /**
   * Gently snaps a new line's start (or end) point to the nearest start/end point
   * of an existing line if within a small radius.
   */
  snapLineStart(
    x: number,
    y: number,
    excludeX?: number,
    excludeY?: number
  ): LinePointSnapResult {
    const threshold = this.getLineEndpointSnapThreshold();
    let bestX = x;
    let bestY = y;
    let bestDistSq = Infinity;
    let snapped = false;

    const consider = (px: number, py: number) => {
      if (excludeX !== undefined && excludeY !== undefined && px === excludeX && py === excludeY) {
        return;
      }
      const adx = Math.abs(px - x);
      const ady = Math.abs(py - y);
      if (adx > threshold || ady > threshold) return;
      const distSq = adx * adx + ady * ady;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestX = px;
        bestY = py;
        snapped = true;
      }
    };

    // 1) Recorded endpoints from lines drawn this session (validated live)
    for (let i = 0; i < this.lineEndpoints.length; i++) {
      const ep = this.lineEndpoints[i];
      if (!this.inBounds(ep.x, ep.y)) continue;
      const idx = ep.y * this.width + ep.x;
      if (this.walls[idx] === WallType.NONE && this.cells[idx] === 0) continue;
      consider(ep.x, ep.y);
    }

    // 2) Geometric wall endpoints/corners (works even after loading a save/blueprint)
    this.refreshWallEndpointCache();
    for (let i = 0; i < this.cachedWallEndpoints.length; i++) {
      const ep = this.cachedWallEndpoints[i];
      consider(ep.x, ep.y);
    }

    return { x: bestX, y: bestY, snapped };
  }

  /**
   * Gently snaps a line's end point to existing line endpoints (if very close)
   * or locks nearly-horizontal / nearly-vertical lines cleanly onto the axis.
   */
  snapLineEnd(
    x0: number,
    y0: number,
    rawX1: number,
    rawY1: number
  ): LineEndSnapResult {
    const adx = Math.abs(rawX1 - x0);
    const ady = Math.abs(rawY1 - y0);

    if (adx === 0 && ady === 0) {
      return { x: rawX1, y: rawY1, axis: null, snappedToEndpoint: false };
    }

    // Snap end to another existing line endpoint when dragging close to it
    if (adx + ady >= 2) {
      const epSnap = this.snapLineStart(rawX1, rawY1, x0, y0);
      if (epSnap.snapped) {
        const sdx = Math.abs(epSnap.x - x0);
        const sdy = Math.abs(epSnap.y - y0);
        const axis =
          sdy === 0 && sdx !== 0
            ? 'horizontal'
            : sdx === 0 && sdy !== 0
              ? 'vertical'
              : sdx === sdy && sdx !== 0
                ? 'diagonal'
                : null;
        return { x: epSnap.x, y: epSnap.y, axis, snappedToEndpoint: true };
      }
    }

    if (ady === 0) {
      return { x: rawX1, y: y0, axis: 'horizontal', snappedToEndpoint: false };
    }
    if (adx === 0) {
      return { x: x0, y: rawY1, axis: 'vertical', snappedToEndpoint: false };
    }
    if (adx === ady) {
      return { x: rawX1, y: rawY1, axis: 'diagonal', snappedToEndpoint: false };
    }

    // Gentle axis snap (~10 deg max angle, capped at 2-5 cells depending on workspace size)
    const maxDev = Math.max(2, Math.min(5, Math.round(this.width * 0.025)));
    const tanThreshold = 0.176;

    if (adx > ady && ady <= maxDev && ady <= adx * tanThreshold) {
      return { x: rawX1, y: y0, axis: 'horizontal', snappedToEndpoint: false };
    }
    if (ady > adx && adx <= maxDev && adx <= ady * tanThreshold) {
      return { x: x0, y: rawY1, axis: 'vertical', snappedToEndpoint: false };
    }

    // Gentle 45-degree diagonal snap
    const diagDiff = Math.abs(adx - ady);
    const maxAxis = Math.max(adx, ady);
    if (diagDiff <= maxDev && diagDiff <= maxAxis * tanThreshold) {
      const sx = rawX1 >= x0 ? 1 : -1;
      const sy = rawY1 >= y0 ? 1 : -1;
      const maxLenX = sx > 0 ? this.width - 1 - x0 : x0;
      const maxLenY = sy > 0 ? this.height - 1 - y0 : y0;
      const len = Math.min(maxLenX, maxLenY, Math.round((adx + ady) / 2));
      if (len > 0) {
        return {
          x: x0 + sx * len,
          y: y0 + sy * len,
          axis: 'diagonal',
          snappedToEndpoint: false,
        };
      }
    }

    return { x: rawX1, y: rawY1, axis: null, snappedToEndpoint: false };
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && x < this.width && y >= 0 && y < this.height;
  }

  index(x: number, y: number): number {
    return y * this.width + x;
  }

  setCell(idx: number, mat: CellMaterialId, variation?: number): void {
    const prev = this.cells[idx];
    if (prev !== mat) {
      this.counts[prev]--;
      this.counts[mat]++;
      this.cells[idx] = mat;
    }
    this.dropDist[idx] = 0;
    if (mat === 0) {
      this.colorVar[idx] = 0;
    } else if (variation !== undefined) {
      this.colorVar[idx] = variation;
    } else {
      this.colorVar[idx] = (Math.random() * 256) | 0;
    }
    this.sunlightDirty = true;
    this._renderVersion++;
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

    const tmpDrop = this.dropDist[a];
    this.dropDist[a] = this.dropDist[b];
    this.dropDist[b] = tmpDrop;
  }

  /**
   * Paints a circular brush of `mat` into EMPTY non-blocked cells only.
   * Respects `availableFunds` so the player can never spend more than they have.
   */
  paintDisc(
    cx: number,
    cy: number,
    radius: number,
    mat: CellMaterialId,
    availableFunds: number
  ): PaintResult {
    const def = this.world.materials[mat];
    if (!def) return { placed: 0, spent: 0 };
    const fromStockpile = this.isStockpileMaterial(mat);
    const unitCost = fromStockpile ? 0 : (def.buyCost ?? 0);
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
        const blocked =
          def.behavior === 'gas' || def.behavior === 'liquid'
            ? this.isBlockedForFluid(idx)
            : this.isBlockedWall(idx);
        if (blocked || this.cells[idx] !== 0) continue;

        if (fromStockpile) {
          if (this.stockpile[mat] === 0) {
            return { placed, spent };
          }
          this.stockpile[mat]--;
        } else if (unitCost > 0 && spent + unitCost > availableFunds) {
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
    mat: CellMaterialId,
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
   * Paints permanent Stone Wall ($100k/cell) or Magic Wall (✦100/cell) hardware cells.
   * Stone Walls displace and refund loose material; Magic Walls overlay without destroying loose material.
   * Replacing an existing wall of a different type refunds its exact cost first.
   */
  paintWallDisc(
    cx: number,
    cy: number,
    radius: number,
    availableFunds: number,
    wallType: WallType = WallType.STONE
  ): WallPaintResult {
    if (wallType === WallType.NONE) {
      return { placed: 0, spent: 0, refunded: 0 };
    }
    if (wallType === WallType.STONE && !this.world.supportsStoneWalls) {
      return { placed: 0, spent: 0, refunded: 0 };
    }
    if (wallType === WallType.GRATE && !this.world.supportsGrates) {
      return { placed: 0, spent: 0, refunded: 0 };
    }
    if (wallType === WallType.TIMBER && !this.world.supportsTimberWalls) {
      return { placed: 0, spent: 0, refunded: 0 };
    }
    if (wallType === WallType.GLASS && !this.world.supportsGlassWalls) {
      return { placed: 0, spent: 0, refunded: 0 };
    }
    if (
      (wallType === WallType.MAGIC_RED ||
        wallType === WallType.MAGIC_BLUE ||
        wallType === WallType.MAGIC_GOLD) &&
      !this.world.supportsMagicWalls
    ) {
      return { placed: 0, spent: 0, refunded: 0 };
    }
    const unitCost = getWallCellCost(wallType);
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
        const prevWall = this.walls[idx];
        if (prevWall === wallType) continue;

        const prevWallRefund = getWallCellCost(prevWall);
        const existingMat = this.cells[idx];
        const existingBehavior =
          existingMat !== 0 ? this.world.materials[existingMat]?.behavior : undefined;
        const displaceLoose =
          existingMat !== 0 &&
          (isDisplacingWall(wallType) ||
            (wallType === WallType.GRATE &&
              existingBehavior !== 'gas' &&
              existingBehavior !== 'liquid'));
        const displaceRefund = displaceLoose
          ? this.world.materials[existingMat].sellValue
          : 0;

        if (
          spent + unitCost >
          availableFunds + refunded + prevWallRefund + displaceRefund
        ) {
          return { placed, spent, refunded };
        }

        if (displaceLoose) {
          this.setCell(idx, 0);
          this.flash[idx] = 0;
          refunded += displaceRefund;
        }
        if (prevWallRefund > 0) {
          refunded += prevWallRefund;
        }

        this.setWallCell(idx, wallType);
        placed++;
        spent += unitCost;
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
    availableFunds: number,
    wallType: WallType = WallType.STONE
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
        availableFunds + totalRefunded - totalSpent,
        wallType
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
   * Erases loose material cells in a disc matching `filter` (or exact `materialFilter` when set)
   * and returns their exact sell value. Never touches hardware (Walls, Drains, Spouts).
   */
  eraseDisc(
    cx: number,
    cy: number,
    radius: number,
    filter?: EraserFilter,
    materialFilter?: CellMaterialId[]
  ): EraseResult {
    let removed = 0;
    let refunded = 0;

    if (materialFilter !== undefined && materialFilter.length === 0) {
      return { removed, refunded };
    }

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
        const mat = this.cells[idx];
        if (mat === 0) continue;

        const def = this.world.materials[mat];
        if (!def) continue;
        if (materialFilter !== undefined) {
          if (!materialFilter.includes(mat)) continue;
        } else if (filter && !filter[def.category]) {
          continue;
        }

        refunded += def.sellValue;
        this.setCell(idx, 0);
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
    filter?: EraserFilter,
    materialFilter?: CellMaterialId[]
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
      const res = this.eraseDisc(cx, cy, radius, filter, materialFilter);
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
   * Hardware Eraser: removes Walls, Drains, Spouts, and Rifts in a disc matching `filter`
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
    let removedRifts = 0;
    let refunded = 0;

    const allowWall = filter ? filter.wall : true;
    const allowDrain = filter ? filter.drain : true;
    const allowSpout = filter ? filter.spout : true;
    const allowRift = filter ? filter.rift : true;
    if (!allowWall && !allowDrain && !allowSpout && !allowRift) {
      return { removedWalls, removedDrains, removedSpouts, removedRifts, refunded };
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
          const wt = this.walls[idx];
          if (wt !== WallType.NONE) {
            refunded += getWallCellCost(wt);
            this.setWallCell(idx, WallType.NONE);
            removedWalls++;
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

    if (allowRift) {
      for (let i = this.rifts.length - 1; i >= 0; i--) {
        const rf = this.rifts[i];
        const dInSq = (rf.inX - cx) * (rf.inX - cx) + (rf.inY - cy) * (rf.inY - cy);
        const dOutSq = (rf.outX - cx) * (rf.outX - cx) + (rf.outY - cy) * (rf.outY - cy);
        if (dInSq <= nodeRSq || dOutSq <= nodeRSq) {
          refunded += rf.investedCost;
          this.rifts.splice(i, 1);
          removedRifts++;
        }
      }
    }

    return { removedWalls, removedDrains, removedSpouts, removedRifts, refunded };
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
    let removedRifts = 0;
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
      removedRifts += res.removedRifts;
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

    return { removedWalls, removedDrains, removedSpouts, removedRifts, refunded };
  }

  private hasNodeNear(
    x: number,
    y: number,
    minDist = 2,
    excludeKind?: 'drain' | 'spout' | 'rift',
    excludeId?: number,
    excludeEnd?: 'in' | 'out'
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
    for (const rf of this.rifts) {
      if (!(excludeKind === 'rift' && rf.id === excludeId && excludeEnd === 'in')) {
        const dx = rf.inX - x;
        const dy = rf.inY - y;
        if (dx * dx + dy * dy <= minSq) return true;
      }
      if (!(excludeKind === 'rift' && rf.id === excludeId && excludeEnd === 'out')) {
        const dx = rf.outX - x;
        const dy = rf.outY - y;
        if (dx * dx + dy * dy <= minSq) return true;
      }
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

  moveRiftEnd(id: number, end: 'in' | 'out', x: number, y: number): boolean {
    if (!this.inBounds(x, y)) return false;
    const rift = this.rifts.find((r) => r.id === id);
    if (!rift) return false;
    const curX = end === 'in' ? rift.inX : rift.outX;
    const curY = end === 'in' ? rift.inY : rift.outY;
    if (curX === x && curY === y) return false;
    if (this.hasNodeNear(x, y, 2, 'rift', id, end)) return false;
    if (end === 'in') {
      rift.inX = x;
      rift.inY = y;
    } else {
      rift.outX = x;
      rift.outY = y;
    }
    return true;
  }

  nudgeHardware(
    kind: 'drain' | 'spout' | 'rift',
    id: number,
    dx: number,
    dy: number,
    end: 'in' | 'out' = 'in'
  ): boolean {
    if (kind === 'drain') {
      const d = this.drains.find((item) => item.id === id);
      if (!d) return false;
      return this.moveDrain(id, d.x + dx, d.y + dy);
    }
    if (kind === 'spout') {
      const s = this.spouts.find((item) => item.id === id);
      if (!s) return false;
      return this.moveSpout(id, s.x + dx, s.y + dy);
    }
    const rf = this.rifts.find((item) => item.id === id);
    if (!rf) return false;
    const cx = end === 'in' ? rf.inX : rf.outX;
    const cy = end === 'in' ? rf.inY : rf.outY;
    return this.moveRiftEnd(id, end, cx + dx, cy + dy);
  }

  toggleSpoutPaused(id: number): boolean | null {
    const spout = this.spouts.find((s) => s.id === id);
    if (!spout) return null;
    spout.paused = !spout.paused;
    return spout.paused;
  }

  toggleRiftPaused(id: number): boolean | null {
    const rift = this.rifts.find((r) => r.id === id);
    if (!rift) return null;
    rift.paused = !rift.paused;
    return rift.paused;
  }

  placeRift(
    inX: number,
    inY: number,
    outX: number,
    outY: number,
    filter: HardwareFilter,
    availableFunds: number,
    materialFilter?: CellMaterialId[]
  ): { node: RiftNode; spent: number } | null {
    if (!this.world.supportsRifts) return null;
    if (!this.inBounds(inX, inY) || !this.inBounds(outX, outY)) return null;
    if (availableFunds < RIFT_BASE_COST) return null;
    const pairDx = outX - inX;
    const pairDy = outY - inY;
    if (pairDx * pairDx + pairDy * pairDy <= 4) return null;
    if (this.hasNodeNear(inX, inY, 2) || this.hasNodeNear(outX, outY, 2)) return null;

    const node: RiftNode = {
      id: this.getLowestAvailableId(this.rifts),
      inX,
      inY,
      outX,
      outY,
      sizeLevel: 0,
      filter: { ...filter },
      materialFilter: materialFilter ? Array.from(new Set(materialFilter)) : undefined,
      investedCost: RIFT_BASE_COST,
      paused: false,
    };
    this.rifts.push(node);
    return { node, spent: RIFT_BASE_COST };
  }

  upgradeRiftSize(
    id: number,
    availableFunds: number
  ): { node: RiftNode; spent: number } | null {
    const rift = this.rifts.find((r) => r.id === id);
    if (!rift) return null;
    const nextTier = RIFT_SIZE_TIERS[rift.sizeLevel + 1];
    if (!nextTier || availableFunds < nextTier.upgradeCost) return null;

    rift.sizeLevel = nextTier.level;
    rift.investedCost += nextTier.upgradeCost;
    return { node: rift, spent: nextTier.upgradeCost };
  }

  downgradeRiftSize(id: number): { node: RiftNode; refunded: number } | null {
    const rift = this.rifts.find((r) => r.id === id);
    if (!rift || rift.sizeLevel <= 0) return null;
    const currentTier = RIFT_SIZE_TIERS[rift.sizeLevel];
    const refund = currentTier?.upgradeCost ?? 0;

    rift.sizeLevel -= 1;
    rift.investedCost = Math.max(RIFT_BASE_COST, rift.investedCost - refund);
    return { node: rift, refunded: refund };
  }

  setRiftFilter(id: number, filter: HardwareFilter): boolean {
    const rift = this.rifts.find((r) => r.id === id);
    if (!rift) return false;
    rift.filter = { ...filter };
    return true;
  }

  setRiftMaterialFilter(
    id: number,
    materialFilter: CellMaterialId[] | undefined
  ): boolean {
    const rift = this.rifts.find((r) => r.id === id);
    if (!rift) return false;
    rift.materialFilter = materialFilter ? Array.from(new Set(materialFilter)) : undefined;
    return true;
  }

  removeRift(id: number): number {
    const idx = this.rifts.findIndex((r) => r.id === id);
    if (idx === -1) return 0;
    const [removed] = this.rifts.splice(idx, 1);
    return removed.investedCost;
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
    materialId: CellMaterialId,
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
    materialFilter: CellMaterialId[] | undefined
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

  upgradeAllSpoutsThroughput(
    availableFunds: number
  ): { upgraded: number; spent: number } | null {
    const targets: Array<{ spout: SpoutNode; cost: number; nextLevel: number }> = [];
    let totalCost = 0;
    for (const spout of this.spouts) {
      const nextTier = SPOUT_THROUGHPUT_TIERS[spout.throughputLevel + 1];
      if (!nextTier) continue;
      targets.push({
        spout,
        cost: nextTier.upgradeCost,
        nextLevel: nextTier.level,
      });
      totalCost += nextTier.upgradeCost;
    }
    if (targets.length === 0 || availableFunds < totalCost) return null;

    for (const t of targets) {
      t.spout.throughputLevel = t.nextLevel;
      t.spout.investedCost += t.cost;
    }
    return { upgraded: targets.length, spent: totalCost };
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

  setSpoutMaterial(id: number, materialId: CellMaterialId): boolean {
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
  ): HardwarePickResult | null {
    let best: HardwarePickResult | null = null;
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

    for (const rf of this.rifts) {
      const dxIn = rf.inX - x;
      const dyIn = rf.inY - y;
      const dInSq = dxIn * dxIn + dyIn * dyIn;
      if (dInSq <= bestDistSq) {
        bestDistSq = dInSq;
        best = { kind: 'rift', id: rf.id, end: 'in' };
      }
      const dxOut = rf.outX - x;
      const dyOut = rf.outY - y;
      const dOutSq = dxOut * dxOut + dyOut * dyOut;
      if (dOutSq <= bestDistSq) {
        bestDistSq = dOutSq;
        best = { kind: 'rift', id: rf.id, end: 'out' };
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
    let removedRifts = 0;
    let refunded = 0;

    if (filter.wall && this.wallCount > 0) {
      this.pushWallHistory();
      removedWalls = this.wallCount;
      refunded += this.wallValue;
      this.walls.fill(0);
      this.wallCount = 0;
      this.wallValue = 0;
      this.wallVersion++;
      this._renderVersion++;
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

    if (filter.rift && this.rifts.length > 0) {
      for (const rf of this.rifts) {
        refunded += rf.investedCost;
        removedRifts++;
      }
      this.rifts = [];
    }

    return { removedWalls, removedDrains, removedSpouts, removedRifts, refunded };
  }

  /**
   * Clears only placed Drains, Spouts & Rifts (leaves Walls intact) and returns exact invested refund.
   */
  clearDevices(): number {
    let refunded = 0;
    for (const d of this.drains) {
      refunded += d.investedCost;
    }
    for (const s of this.spouts) {
      refunded += s.investedCost;
    }
    for (const rf of this.rifts) {
      refunded += rf.investedCost;
    }

    this.drains = [];
    this.spouts = [];
    this.rifts = [];
    return refunded;
  }

  clearHardware(): number {
    let refunded = this.wallValue;
    for (const d of this.drains) {
      refunded += d.investedCost;
    }
    for (const s of this.spouts) {
      refunded += s.investedCost;
    }
    for (const rf of this.rifts) {
      refunded += rf.investedCost;
    }

    this.walls.fill(0);
    this.wallCount = 0;
    this.wallValue = 0;
    this.wallVersion++;
    this._renderVersion++;
    this.wallUndoStack = [];
    this.wallRedoStack = [];
    this.drains = [];
    this.spouts = [];
    this.rifts = [];
    return refunded;
  }

  /**
   * Advances the cellular automata simulation + hardware by 1 tick.
   */
  step(availableFunds = Infinity): StepResult {
    this.tickCount++;
    this._renderVersion++;
    this.refreshWallSolid();
    if (this.world.supportsSunlight) {
      this.recomputeSunlight();
    }
    const stamp = (this.tickCount % 255) + 1;
    if (stamp === 1) {
      this.updated.fill(0);
      this.displaced.fill(0);
      this.teleported.fill(0);
    }

    const w = this.width;
    const h = this.height;
    const leftToRight = (this.tickCount & 1) === 0;
    const materials = this.world.materials;

    let reactionsCount = 0;
    this.soundMask = 0;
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

    // Pass 1: bottom-to-top for falling materials (powder, liquid, solid reactions & auras)
    for (let y = h - 1; y >= 0; y--) {
      const rowOffset = y * w;
      for (let i = 0; i < w; i++) {
        const x = leftToRight ? i : w - 1 - i;
        const idx = rowOffset + x;
        if (this.updated[idx] === stamp) continue;
        // Particles trapped inside a closed Magic Wall or Stone Wall remain in lossless stasis
        if (this.isBlockedForFluid(idx)) continue;

        const mat = this.cells[idx];
        if (mat === 0) continue;

        const def = materials[mat];
        if (!def || def.behavior === 'gas') continue;
        // Grates block powders/solids while letting liquids & gases pass through
        if (this.walls[idx] === WallType.GRATE && def.behavior !== 'liquid') continue;

        // 1) Catalytic aura transmutation (e.g. Ley Rune attuning nearby Elixir)
        if (def.auraTransmute) {
          if (this.tryAuraTransmute(x, y, def.auraTransmute, stamp)) {
            reactionsCount++;
          }
        }

        // 1.25) Living plant capillary growth & fruit blossoming (World 3)
        if (def.plantGrowth) {
          if (this.tryPlantGrowth(x, y, idx, def.plantGrowth, stamp)) {
            reactionsCount++;
          }
        }

        // 1.5) Sunlight/shade 1-input germination (e.g. Wild Seed -> Sprout in Sunlight)
        if (def.sunlightTransform && this.world.supportsSunlight) {
          if (this.trySunlightTransform(x, y, idx, def.sunlightTransform, stamp)) {
            reactionsCount++;
            continue;
          }
        }

        // 2) Check pairwise chemical/thermal reactions with neighbors
        if (this.tryReact(x, y, idx, mat, stamp)) {
          reactionsCount++;
          continue;
        }

        // 3) Physics movement
        if (def.behavior === 'powder') {
          this.stepPowder(x, y, idx, def, stamp);
        } else if (def.behavior === 'liquid') {
          this.stepLiquid(x, y, idx, def.density, def.dispersion, stamp);
        } else {
          this.updated[idx] = stamp;
        }
      }
    }

    // Pass 2: top-to-bottom for buoyant & leyline-drifting gases
    for (let y = 0; y < h; y++) {
      const rowOffset = y * w;
      for (let i = 0; i < w; i++) {
        const x = leftToRight ? w - 1 - i : i;
        const idx = rowOffset + x;
        if (this.updated[idx] === stamp) continue;
        if (this.isBlockedForFluid(idx)) continue;

        const mat = this.cells[idx];
        if (mat === 0) continue;

        const def = materials[mat];
        if (!def || def.behavior !== 'gas') continue;

        if (this.tryReact(x, y, idx, mat, stamp)) {
          reactionsCount++;
          continue;
        }

        this.stepGas(x, y, idx, def, stamp);
      }
    }

    // Pass 3: Filtered Drains (instant collection every tick: Stockpile Layer-1 crops, Sell everything else)
    let autoSoldValue = 0;
    let autoSoldParticles = 0;
    let autoStockpiledParticles = 0;
    const drains = this.drains;
    const supportsStockpile = this.world.supportsStockpile;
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
          const mat = this.cells[idx];
          if (mat === 0) continue;

          const def = materials[mat];
          if (!def) continue;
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

          if (supportsStockpile && this.isStockpileMaterial(mat)) {
            this.stockpile[mat]++;
            autoStockpiledParticles++;
          } else {
            autoSoldValue += def.sellValue;
            autoSoldParticles++;
          }
          this.setCell(idx, 0);
          this.flash[idx] = 180;
        }
      }
    }

    // Pass 3.5: Arcane Rifts (filtered In -> Out teleporters preserving dropDist)
    const rifts = this.rifts;
    for (let rIdx = 0; rIdx < rifts.length; rIdx++) {
      const rift = rifts[rIdx];
      if (rift.paused) continue;
      if (rift.inX === rift.outX && rift.inY === rift.outY) continue;

      const tier = RIFT_SIZE_TIERS[rift.sizeLevel] ?? RIFT_SIZE_TIERS[0];
      const r = tier.radius;
      const rSq = (r + 0.35) * (r + 0.35);
      const mf = rift.materialFilter;
      const span = r * 2 + 1;
      const totalOutSlots = span * span;
      let fallbackSlot = 0;

      for (let dy = -r; dy <= r; dy++) {
        const sy = rift.inY + dy;
        if (sy < 0 || sy >= h) continue;
        const dySq = dy * dy;
        const sRow = sy * w;
        for (let stepX = 0; stepX < span; stepX++) {
          const dx = leftToRight ? stepX - r : r - stepX;
          if (dx * dx + dySq > rSq) continue;
          const sx = rift.inX + dx;
          if (sx < 0 || sx >= w) continue;

          const sIdx = sRow + sx;
          if (this.isBlockedWall(sIdx) || this.teleported[sIdx] === stamp) continue;
          const mat = this.cells[sIdx];
          if (mat === 0) continue;

          const def = materials[mat];
          if (!def) continue;
          if (mf !== undefined) {
            let matched = false;
            for (let k = 0; k < mf.length; k++) {
              if (mf[k] === mat) {
                matched = true;
                break;
              }
            }
            if (!matched) continue;
          } else if (!rift.filter[def.category]) {
            continue;
          }

          // Primary target: exact matching offset inside Out disc
          let tIdx = -1;
          const ptx = rift.outX + dx;
          const pty = rift.outY + dy;
          if (ptx >= 0 && ptx < w && pty >= 0 && pty < h) {
            const relInDx = ptx - rift.inX;
            const relInDy = pty - rift.inY;
            if (relInDx * relInDx + relInDy * relInDy > rSq) {
              const cand = pty * w + ptx;
              if (!this.isBlockedWall(cand) && this.cells[cand] === 0) {
                tIdx = cand;
              }
            }
          }

          // Fallback: advance cursor across Out disc (O(r^2) total per rift per tick)
          if (tIdx === -1) {
            while (fallbackSlot < totalOutSlots) {
              const oy = ((fallbackSlot / span) | 0) - r;
              const ox = (fallbackSlot % span) - r;
              fallbackSlot++;
              if (ox * ox + oy * oy > rSq) continue;
              const ftx = rift.outX + ox;
              const fty = rift.outY + oy;
              if (ftx < 0 || ftx >= w || fty < 0 || fty >= h) continue;
              const relInDx = ftx - rift.inX;
              const relInDy = fty - rift.inY;
              if (relInDx * relInDx + relInDy * relInDy <= rSq) continue;
              const cand = fty * w + ftx;
              if (!this.isBlockedWall(cand) && this.cells[cand] === 0) {
                tIdx = cand;
                break;
              }
            }
          }

          if (tIdx === -1) continue;

          // swapCells atomically transfers mat, colorVar, flash, AND dropDist while keeping counts exact
          this.swapCells(sIdx, tIdx);
          this.flash[sIdx] = 150;
          this.flash[tIdx] = 200;
          this.updated[tIdx] = stamp;
          this.teleported[tIdx] = stamp;
          this.soundMask |= SoundBits.RIFT_TELEPORT;
          this._renderVersion++;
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

      const matDef = materials[spout.materialId];
      if (!matDef) continue;
      const fromStockpile = this.isStockpileMaterial(spout.materialId);
      const unitCost = fromStockpile ? 0 : (matDef.buyCost ?? 0);
      let emitted = 0;

      for (let k = 0; k < SPOUT_DX.length && emitted < tier.cellsPerBurst; k++) {
        if (fromStockpile) {
          if (this.stockpile[spout.materialId] === 0) break;
        } else if (unitCost > 0 && remainingFunds < unitCost) {
          break;
        }

        const nx = spout.x + SPOUT_DX[k];
        const ny = spout.y + SPOUT_DY[k];
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;

        const nIdx = ny * w + nx;
        if (this.isBlockedWall(nIdx) || this.cells[nIdx] !== 0) continue;

        if (fromStockpile) {
          this.stockpile[spout.materialId]--;
        } else {
          remainingFunds -= unitCost;
          autoSpentValue += unitCost;
        }
        this.setCell(nIdx, spout.materialId);
        this.flash[nIdx] = 140;
        emitted++;
      }
    }

    const out = this.stepResult;
    out.reactionsCount = reactionsCount;
    out.formedMaterials = this.formedMaterialsBuf;
    out.triggeredRecipes = this.triggeredRecipesBuf;
    out.autoSoldValue = autoSoldValue;
    out.autoSoldParticles = autoSoldParticles;
    out.autoStockpiledParticles = autoStockpiledParticles;
    out.autoSpentValue = autoSpentValue;
    out.soundMask = this.soundMask;
    return out;
  }

  private trySunlightTransform(
    x: number,
    y: number,
    idx: number,
    rule: NonNullable<WorldMaterialDef['sunlightTransform']>,
    stamp: number
  ): boolean {
    if (!this.matchesLight(idx, rule.requires)) return false;
    if (rule.requireSupported) {
      if (this.dropDist[idx] > 0) return false;
      if (y < this.height - 1) {
        const belowIdx = (y + 1) * this.width + x;
        const belowMat = this.cells[belowIdx];
        const belowDef = belowMat !== 0 ? this.world.materials[belowMat] : undefined;
        let belowSamePlant = belowMat === rule.into;
        if (!belowSamePlant && belowDef?.plantGrowth) {
          const rules = belowDef.plantGrowth;
          for (let r = 0; r < rules.length && !belowSamePlant; r++) {
            const fam = rules[r].plantFamilyIds;
            for (let f = 0; f < fam.length; f++) {
              if (fam[f] === rule.into) {
                belowSamePlant = true;
                break;
              }
            }
          }
        }
        const belowSolid =
          this.isBlockedWall(belowIdx) ||
          (belowDef?.behavior === 'solid' && !belowSamePlant);
        if (!belowSolid) {
          return false;
        }
      }
    }
    if (Math.random() >= rule.chance) return false;
    this.setCell(idx, rule.into);
    this.flash[idx] = 240;
    this.updated[idx] = stamp;
    const targetDef = this.world.materials[rule.into];
    this.soundMask |=
      targetDef?.behavior === 'solid'
        ? SoundBits.PLANT_GROW
        : SoundBits.REACT_TO_LIQUID;
    this.recordFormed(rule.into, rule.recipeId);
    return true;
  }

  private tryPlantGrowth(
    x: number,
    y: number,
    idx: number,
    rules: PlantGrowthRule[],
    stamp: number
  ): boolean {
    const w = this.width;
    const h = this.height;
    const cells = this.cells;
    const startOffset = (Math.random() * 8) | 0;

    for (let k = 0; k < 8; k++) {
      const dir = (startOffset + k) & 7;
      const dx = DX[dir];
      const dy = DY[dir];
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const nIdx = ny * w + nx;
      const nMat = cells[nIdx];
      if (nMat === 0) continue;

      let matchedRule: PlantGrowthRule | null = null;
      for (let r = 0; r < rules.length; r++) {
        if (rules[r].nutrientId === nMat) {
          matchedRule = rules[r];
          break;
        }
      }
      if (!matchedRule) continue;

      // Diagonal solid corner check (never absorb nutrients through sealed diagonal walls)
      if (dx !== 0 && dy !== 0) {
        if (this.isSolidCell(y * w + nx, true) && this.isSolidCell(ny * w + x, true)) {
          continue;
        }
      }

      if (Math.random() >= matchedRule.chance) continue;

      // Bounded zero-allocation BFS over connected plant cells in `matchedRule.plantFamilyIds`
      const famMask = this.plantFamilyMask;
      famMask.fill(0);
      for (let f = 0; f < matchedRule.plantFamilyIds.length; f++) {
        famMask[matchedRule.plantFamilyIds[f]] = 1;
      }

      this.bfsStamp++;
      if (this.bfsStamp === 0xffffffff) {
        this.bfsVisited.fill(0);
        this.bfsStamp = 1;
      }
      const bStamp = this.bfsStamp;
      const queue = this.bfsQueue;
      const visited = this.bfsVisited;
      let qHead = 0;
      let qTail = 0;
      queue[qTail++] = idx;
      visited[idx] = bStamp;

      let minY = y;
      let maxY = y;
      let hasRequiredMat = matchedRule.requireMaterialInFamily === undefined;
      const reqMat = matchedRule.requireMaterialInFamily ?? -1;
      const heightMat = matchedRule.requireMaterialInFamily ?? matchedRule.stemId ?? -1;
      let matMinY = h;
      let matMaxY = -1;
      const MAX_PLANT_TRACE = this.bfsQueue.length;

      const needsSun = matchedRule.requiresLight === 'sun';
      const sun = this.sunlight;

      while (qHead < qTail) {
        const cur = queue[qHead++];
        const curMat = cells[cur];
        if (!hasRequiredMat && curMat === reqMat) {
          hasRequiredMat = true;
        }
        const cy = (cur / w) | 0;
        const cx = cur - cy * w;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        if (heightMat !== -1 && curMat === heightMat) {
          if (cy < matMinY) matMinY = cy;
          if (cy > matMaxY) matMaxY = cy;
        }

        if (qTail >= MAX_PLANT_TRACE) continue;
        for (let d = 0; d < 8 && qTail < MAX_PLANT_TRACE; d++) {
          const tx = cx + DX[d];
          const ty = cy + DY[d];
          if (tx < 0 || tx >= w || ty < 0 || ty >= h) continue;
          const tIdx = ty * w + tx;
          if (visited[tIdx] === bStamp) continue;
          const tMat = cells[tIdx];
          if (tMat === 0 || famMask[tMat] === 0) continue;
          // Scope floor Sprout carpets to a local column so adjacent Sprouts still grow
          // independent vines, while always tracing connected stem cells (e.g. Sun Vines)
          // fully so leaning/branching stalks never misreport height < maxStemHeight.
          if (needsSun && tMat !== heightMat && Math.abs(tx - x) > 3) continue;
          visited[tIdx] = bStamp;
          queue[qTail++] = tIdx;
        }
      }

      const height =
        heightMat !== -1
          ? matMinY <= matMaxY
            ? matMaxY - matMinY + 1
            : 0
          : maxY - minY + 1;

      // Decide whether to attempt stem growth or fruit blossoming.
      // Below maxStemHeight, prioritize stem growth directly; at/above maxStemHeight,
      // slow overgrowth only rolls when the plant is actively fruiting (so blocked or
      // submerged vines never get free re-rolls every tick).
      const underMaxStem =
        matchedRule.maxStemHeight === undefined ||
        height < matchedRule.maxStemHeight;
      const canGrowUnderMax =
        matchedRule.stemId !== undefined &&
        underMaxStem &&
        (height < matchedRule.minHeightForFruit ||
          matchedRule.fruitId === undefined ||
          Math.random() < (matchedRule.stemChanceBetween ?? 0.45));

      if (canGrowUnderMax && matchedRule.stemId !== undefined) {
        const bestStemSpot = this.findBestPlantStemSpot(
          qTail,
          minY,
          needsSun,
          matchedRule.nutrientId,
          true
        );
        if (bestStemSpot !== -1) {
          if (cells[bestStemSpot] !== matchedRule.nutrientId) {
            this.setCell(nIdx, 0);
            this.flash[nIdx] = 120;
            this.updated[nIdx] = stamp;
          }
          this.setCell(bestStemSpot, matchedRule.stemId);
          this.flash[bestStemSpot] = 240;
          this.updated[bestStemSpot] = stamp;
          this.soundMask |= SoundBits.PLANT_GROW;
          if (matchedRule.stemRecipeId) {
            this.recordFormed(matchedRule.stemId, matchedRule.stemRecipeId);
          }
          return true;
        }
      }

      // Attempt fruit blossoming if plant is mature
      if (
        matchedRule.fruitId !== undefined &&
        height >= matchedRule.minHeightForFruit &&
        hasRequiredMat
      ) {
        let bestFruitSpot = -1;
        let bestFruitPri = -1;
        let fruitTies = 0;

        for (let q = 0; q < qTail; q++) {
          const pIdx = queue[q];
          const py = (pIdx / w) | 0;
          if (needsSun && py > minY + 2) continue;
          const px = pIdx - py * w;
          const pLit = (sun[pIdx] & SunlightBits.LIT) !== 0;
          if (!needsSun && pLit) continue;

          for (let d = 0; d < 8; d++) {
            const fdx = DX[d];
            const fdy = DY[d];
            const fx = px + fdx;
            const fy = py + fdy;
            if (fx < 0 || fx >= w || fy < 0 || fy >= h) continue;
            const fIdx = fy * w + fx;
            if (cells[fIdx] !== 0 || this.isBlockedWall(fIdx)) continue;
            const fLit = (sun[fIdx] & SunlightBits.LIT) !== 0;
            if (needsSun ? !pLit && !fLit : fLit) continue;

            // Block fruiting inside temporary air pockets submerged under liquid
            // (e.g. right after Sell or a Drain removes berries underwater), looking
            // past same-plant overhangs and light-permeable powders until sky or wall.
            if (needsSun) {
              let submerged = false;
              const materials = this.world.materials;
              for (let uy = fy - 1; uy >= 0; uy--) {
                const uIdx = uy * w + fx;
                if (this.isBlockedWall(uIdx)) break;
                const uMat = cells[uIdx];
                if (uMat === 0) continue;
                if (famMask[uMat] !== 0) continue;
                const uBehavior = materials[uMat]?.behavior;
                if (uBehavior === 'powder') continue;
                if (uBehavior === 'liquid') {
                  submerged = true;
                }
                break;
              }
              if (submerged) continue;
            }

            // Sunlit fruits prefer side/hanging underside cells so ripe berries tumble off cleanly;
            // Shaded mushrooms prefer upper/side cells above the mycelium mat.
            let pri = 1;
            if (needsSun) {
              if (fdy === 0 || (fdy === 1 && fdx !== 0)) pri = 3;
              else if (fdy === 1 || (fdy === -1 && fdx !== 0)) pri = 2;
            } else {
              if (fdy === -1) pri = 3;
              else if (fdy === 0) pri = 2;
            }

            if (pri > bestFruitPri) {
              bestFruitPri = pri;
              bestFruitSpot = fIdx;
              fruitTies = 1;
            } else if (pri === bestFruitPri) {
              fruitTies++;
              if (Math.random() * fruitTies < 1) {
                bestFruitSpot = fIdx;
              }
            }
          }
        }

        if (bestFruitSpot !== -1) {
          // Only roll slow overgrowth above maxStemHeight when water is actually absorbed
          // into a fruiting canopy (exact 1:199 vine-to-fruit ratio, zero free re-rolls when blocked).
          if (
            !underMaxStem &&
            matchedRule.stemId !== undefined &&
            matchedRule.stemChanceAboveMax !== undefined &&
            Math.random() < matchedRule.stemChanceAboveMax
          ) {
            const overgrowthSpot = this.findBestPlantStemSpot(
              qTail,
              minY,
              needsSun,
              matchedRule.nutrientId,
              false
            );
            if (overgrowthSpot !== -1) {
              this.setCell(nIdx, 0);
              this.flash[nIdx] = 120;
              this.updated[nIdx] = stamp;
              this.setCell(overgrowthSpot, matchedRule.stemId);
              this.flash[overgrowthSpot] = 240;
              this.updated[overgrowthSpot] = stamp;
              this.soundMask |= SoundBits.PLANT_GROW;
              if (matchedRule.stemRecipeId) {
                this.recordFormed(matchedRule.stemId, matchedRule.stemRecipeId);
              }
              return true;
            }
          }

          this.setCell(nIdx, 0);
          this.flash[nIdx] = 120;
          this.updated[nIdx] = stamp;
          this.setCell(bestFruitSpot, matchedRule.fruitId);
          this.flash[bestFruitSpot] = 255;
          this.updated[bestFruitSpot] = stamp;
          this.soundMask |= SoundBits.PLANT_GROW;
          if (matchedRule.fruitRecipeId) {
            this.recordFormed(matchedRule.fruitId, matchedRule.fruitRecipeId);
          }
          return true;
        }

        // In-place fallback (e.g., shaded Mycelium erupting Mooncaps inside buried Humus beds)
        if (
          matchedRule.inPlaceFallback &&
          this.matchesLight(nIdx, matchedRule.requiresLight)
        ) {
          this.setCell(nIdx, matchedRule.fruitId);
          this.flash[nIdx] = 255;
          this.updated[nIdx] = stamp;
          this.soundMask |= SoundBits.PLANT_GROW;
          if (matchedRule.fruitRecipeId) {
            this.recordFormed(matchedRule.fruitId, matchedRule.fruitRecipeId);
          }
          return true;
        }
      }
    }

    return false;
  }

  private findBestPlantStemSpot(
    qTail: number,
    minY: number,
    needsSun: boolean,
    nutrientId: number,
    allowNutrientCell: boolean
  ): number {
    const w = this.width;
    const cells = this.cells;
    const sun = this.sunlight;
    const queue = this.bfsQueue;
    let bestSpot = -1;
    let bestPri = -1;
    let ties = 0;
    const branchBias = Math.random() < 0.28;

    for (let q = 0; q < qTail; q++) {
      const pIdx = queue[q];
      const py = (pIdx / w) | 0;
      if (py > minY + 1) continue;
      const px = pIdx - py * w;
      const pLit = (sun[pIdx] & SunlightBits.LIT) !== 0;

      for (let s = 0; s < 3; s++) {
        const sdx = s === 0 ? 0 : s === 1 ? -1 : 1;
        const sx = px + sdx;
        const sy = py - 1;
        if (sx < 0 || sx >= w || sy < 0) continue;
        const sIdx = sy * w + sx;
        const sMat = cells[sIdx];
        if (
          (sMat !== 0 && (!allowNutrientCell || sMat !== nutrientId)) ||
          this.isBlockedWall(sIdx)
        ) {
          continue;
        }
        const sLit = (sun[sIdx] & SunlightBits.LIT) !== 0;
        if (needsSun ? !pLit && !sLit : pLit || sLit) continue;

        const airBonus = sMat === 0 ? 4 : 0;
        const topBonus = py === minY ? 4 : 0;
        const dirBonus = sdx === 0 ? (branchBias ? 1 : 2) : branchBias ? 2 : 1;
        const pri = airBonus + topBonus + dirBonus;
        if (pri > bestPri) {
          bestPri = pri;
          bestSpot = sIdx;
          ties = 1;
        } else if (pri === bestPri) {
          ties++;
          if (Math.random() * ties < 1) {
            bestSpot = sIdx;
          }
        }
      }
    }
    return bestSpot;
  }

  private tryAuraTransmute(
    x: number,
    y: number,
    aura: NonNullable<WorldMaterialDef['auraTransmute']>,
    stamp: number
  ): boolean {
    const r = aura.radius;
    const rSq = r * r;
    const span = r * 2 + 1;
    // O(1) zero-allocation stochastic sampling within aura disc
    for (let attempt = 0; attempt < 3; attempt++) {
      const dx = ((Math.random() * span) | 0) - r;
      const dy = ((Math.random() * span) | 0) - r;
      if ((dx === 0 && dy === 0) || dx * dx + dy * dy > rSq) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= this.width || ny < 0 || ny >= this.height) continue;

      const tIdx = ny * this.width + nx;
      if (this.isBlockedWall(tIdx)) continue;
      if (this.cells[tIdx] !== aura.from) continue;
      if (
        aura.requiresLight &&
        this.world.supportsSunlight &&
        !this.matchesLight(tIdx, aura.requiresLight)
      ) {
        continue;
      }

      if (Math.random() < aura.chance) {
        this.setCell(tIdx, aura.to);
        this.flash[tIdx] = 255;
        this.updated[tIdx] = stamp;
        this.soundMask |= SoundBits.AURA_TRANSMUTE;
        this.recordFormed(aura.to, aura.recipeId);
        return true;
      }
    }
    return false;
  }

  private tryReact(
    x: number,
    y: number,
    idx: number,
    mat: CellMaterialId,
    stamp: number
  ): boolean {
    const lookup = this.world.reactionIndexLookup;
    const matCount = this.world.materialCount;
    const reactions = this.world.reactions;
    const materials = this.world.materials;
    const matBehavior = materials[mat]?.behavior;
    const matIsFluid = matBehavior === 'gas' || matBehavior === 'liquid';
    const startOffset = (Math.random() * 8) | 0;
    const w = this.width;
    const h = this.height;
    for (let k = 0; k < 8; k++) {
      const dir = (startOffset + k) & 7;
      const dx = DX[dir];
      const dy = DY[dir];
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;

      const nIdx = ny * w + nx;
      const nMat = this.cells[nIdx];
      if (nMat === 0 || nMat === mat) continue;

      const nBehavior = materials[nMat]?.behavior;
      const nIsFluid = nBehavior === 'gas' || nBehavior === 'liquid';
      if (nIsFluid ? this.isBlockedForFluid(nIdx) : this.isBlockedWall(nIdx)) {
        continue;
      }

      // Do not react across a sealed 1px diagonal solid barrier (fluids can still react across Grates)
      if (dx !== 0 && dy !== 0) {
        const fluidCorner = matIsFluid || nIsFluid;
        if (
          this.isSolidCell(y * w + nx, fluidCorner) &&
          this.isSolidCell(ny * w + x, fluidCorner)
        ) {
          continue;
        }
      }

      const ruleIdx = lookup[mat * matCount + nMat];
      if (ruleIdx < 0) continue;
      const rule = reactions[ruleIdx];

      if (rule.requiresLight && this.world.supportsSunlight) {
        if (rule.requiresLight === 'sun') {
          if (!this.isLit(idx) && !this.isLit(nIdx)) continue;
        } else if (rule.requiresLight === 'roof-shade') {
          if (!this.isRoofShaded(idx) || !this.isRoofShaded(nIdx)) continue;
        } else {
          if (this.isLit(idx) || this.isLit(nIdx)) continue;
        }
      }

      if (Math.random() < rule.chance) {
        let product: CellMaterialId;
        if (rule.transformOnly) {
          const { from, to } = rule.transformOnly;
          const targetIdx = mat === from ? idx : nIdx;
          this.setCell(targetIdx, to);
          this.flash[targetIdx] = 255;
          this.updated[idx] = stamp;
          this.updated[nIdx] = stamp;
          product = to;
        } else {
          // Keep non-fluid reaction products (powders & solids) out of Grate cells so Grates stay clear
          const prodBehavior = materials[rule.product]?.behavior;
          const prodIsFluid = prodBehavior === 'gas' || prodBehavior === 'liquid';
          const spawnInNeighbor =
            !prodIsFluid &&
            this.walls[idx] === WallType.GRATE &&
            this.walls[nIdx] !== WallType.GRATE;
          const prodIdx = spawnInNeighbor ? nIdx : idx;
          const clearIdx = spawnInNeighbor ? idx : nIdx;
          this.setCell(prodIdx, rule.product);
          this.setCell(clearIdx, 0);
          this.flash[prodIdx] = 255;
          this.flash[clearIdx] = 140;
          this.updated[idx] = stamp;
          this.updated[nIdx] = stamp;
          product = rule.product;
        }

        const prodBeh = materials[product]?.behavior;
        if (prodBeh === 'gas') {
          if (matBehavior === 'liquid' && nBehavior === 'liquid') {
            this.soundMask |= SoundBits.REACT_LIQ_LIQ_GAS;
          } else {
            this.soundMask |= SoundBits.REACT_GAS_GAS;
          }
        } else if (prodBeh === 'liquid') {
          this.soundMask |= SoundBits.REACT_TO_LIQUID;
        } else if (prodBeh === 'powder') {
          this.soundMask |= SoundBits.REACT_TO_POWDER;
        } else if (prodBeh === 'solid') {
          this.soundMask |= SoundBits.REACT_TO_SOLID;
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

  private canDisplace(
    targetIdx: number,
    moverDensity: number,
    stamp: number,
    forFluid = false
  ): boolean {
    if (forFluid ? this.isBlockedForFluid(targetIdx) : this.isBlockedWall(targetIdx)) {
      return false;
    }
    const targetMat = this.cells[targetIdx];
    if (targetMat === 0) return true;
    if (this.displaced[targetIdx] === stamp) return false;
    const targetDef = this.world.materials[targetMat];
    if (!targetDef || targetDef.behavior === 'solid') return false;
    return moverDensity > targetDef.density;
  }

  private canDisplaceFluidOrEmpty(
    targetIdx: number,
    moverDensity: number,
    stamp: number
  ): boolean {
    if (this.isBlockedWall(targetIdx)) return false;
    const targetMat = this.cells[targetIdx];
    if (targetMat === 0) return true;
    if (this.displaced[targetIdx] === stamp) return false;
    const targetDef = this.world.materials[targetMat];
    if (!targetDef || targetDef.behavior === 'solid' || targetDef.behavior === 'powder') {
      return false;
    }
    return moverDensity > targetDef.density;
  }

  private canDisplacePowder(targetIdx: number, moverDensity: number, stamp: number): boolean {
    if (this.isBlockedWall(targetIdx)) return false;
    const targetMat = this.cells[targetIdx];
    if (targetMat === 0) return false;
    if (this.displaced[targetIdx] === stamp) return false;
    const targetDef = this.world.materials[targetMat];
    if (!targetDef || targetDef.behavior !== 'powder') return false;
    return moverDensity > targetDef.density;
  }

  private emitPowderLanding(belowIdx: number): void {
    if (this.isBlockedWall(belowIdx)) {
      this.soundMask |= SoundBits.POWDER_LAND_SOLID;
      return;
    }
    const belowMat = this.cells[belowIdx];
    if (belowMat === 0) return;
    const b = this.world.materials[belowMat]?.behavior;
    if (b === 'solid') {
      this.soundMask |= SoundBits.POWDER_LAND_SOLID;
    } else if (b === 'powder') {
      this.soundMask |= SoundBits.POWDER_LAND_POWDER;
    } else if (b === 'liquid') {
      this.soundMask |= SoundBits.POWDER_LAND_LIQUID;
    }
  }

  private stepPowder(
    x: number,
    y: number,
    idx: number,
    def: WorldMaterialDef,
    stamp: number
  ): void {
    const w = this.width;
    const h = this.height;
    const density = def.density;
    const wasFalling = this.dropDist[idx] > 0;
    if (y >= h - 1) {
      if (wasFalling) this.soundMask |= SoundBits.POWDER_LAND_SOLID;
      this.dropDist[idx] = 0;
      this.updated[idx] = stamp;
      return;
    }

    const belowIdx = idx + w;
    // 1) Fall straight down into empty air, gas, or lighter liquid
    if (this.canDisplaceFluidOrEmpty(belowIdx, density, stamp)) {
      const belowMat = this.cells[belowIdx];
      const belowEmpty = belowMat === 0;
      const belowIsLiquid =
        !belowEmpty && this.world.materials[belowMat]?.behavior === 'liquid';
      this.swapCells(idx, belowIdx);
      this.updated[belowIdx] = stamp;
      this.updated[idx] = stamp;

      if (belowEmpty) {
        const nextDrop = this.dropDist[belowIdx] < 255 ? this.dropDist[belowIdx] + 1 : 255;
        this.dropDist[belowIdx] = nextDrop;
        this.dropDist[idx] = 0;
        this.soundMask |= SoundBits.POWDER_FALL;
        if (def.dropCharge && nextDrop >= def.dropCharge.minDrop) {
          const into = def.dropCharge.into;
          this.setCell(belowIdx, into);
          this.flash[belowIdx] = 255;
          this.soundMask |= SoundBits.DROP_CHARGE;
          this.recordFormed(into, def.dropCharge.recipeId);
        }
      } else {
        if (wasFalling && belowIsLiquid) {
          this.soundMask |= SoundBits.POWDER_LAND_LIQUID;
        }
        this.displaced[idx] = stamp;
        this.dropDist[belowIdx] = 0;
        this.dropDist[idx] = 0;
      }
      return;
    }

    // 2) Roll diagonally down into empty air, gas, or lighter liquid before burrowing into powder
    const dir = Math.random() < 0.5 ? -1 : 1;
    const x1 = x + dir;
    const canDiag1 =
      x1 >= 0 && x1 < w && !(this.isSolidCell(belowIdx) && this.isSolidCell(idx + dir));
    if (canDiag1) {
      const diag1 = belowIdx + dir;
      if (this.canDisplaceFluidOrEmpty(diag1, density, stamp)) {
        const diagMat = this.cells[diag1];
        const diagNonEmpty = diagMat !== 0;
        if (wasFalling) this.emitPowderLanding(belowIdx);
        if (diagNonEmpty && this.world.materials[diagMat]?.behavior === 'liquid') {
          this.soundMask |= SoundBits.POWDER_LAND_LIQUID;
        }
        this.swapCells(idx, diag1);
        if (diagNonEmpty) this.displaced[idx] = stamp;
        this.dropDist[diag1] = 0;
        this.dropDist[idx] = 0;
        this.updated[diag1] = stamp;
        this.updated[idx] = stamp;
        return;
      }
    }

    const x2 = x - dir;
    const canDiag2 =
      x2 >= 0 && x2 < w && !(this.isSolidCell(belowIdx) && this.isSolidCell(idx - dir));
    if (canDiag2) {
      const diag2 = belowIdx - dir;
      if (this.canDisplaceFluidOrEmpty(diag2, density, stamp)) {
        const diagMat = this.cells[diag2];
        const diagNonEmpty = diagMat !== 0;
        if (wasFalling) this.emitPowderLanding(belowIdx);
        if (diagNonEmpty && this.world.materials[diagMat]?.behavior === 'liquid') {
          this.soundMask |= SoundBits.POWDER_LAND_LIQUID;
        }
        this.swapCells(idx, diag2);
        if (diagNonEmpty) this.displaced[idx] = stamp;
        this.dropDist[diag2] = 0;
        this.dropDist[idx] = 0;
        this.updated[diag2] = stamp;
        this.updated[idx] = stamp;
        return;
      }
    }

    // 3) Lateral granular push (zero vertical displacement): if lighter powder below has
    // open/fluid space beside it at the same level, push it sideways and sink in.
    if (this.canDisplacePowder(belowIdx, density, stamp)) {
      const belowDef = this.world.materials[this.cells[belowIdx]];
      const belowDensity = belowDef ? belowDef.density : 0;
      if (x1 >= 0 && x1 < w && this.canDisplaceFluidOrEmpty(belowIdx + dir, belowDensity, stamp)) {
        const sideBelow = belowIdx + dir;
        const sideNonEmpty = this.cells[sideBelow] !== 0;
        if (wasFalling) this.soundMask |= SoundBits.POWDER_LAND_POWDER;
        this.soundMask |= SoundBits.POWDER_SIFT_POWDER;
        this.swapCells(belowIdx, sideBelow);
        this.swapCells(idx, belowIdx);
        if (sideNonEmpty) this.displaced[idx] = stamp;
        this.dropDist[sideBelow] = 0;
        this.dropDist[belowIdx] = 0;
        this.dropDist[idx] = 0;
        this.updated[sideBelow] = stamp;
        this.updated[belowIdx] = stamp;
        this.updated[idx] = stamp;
        return;
      }
      if (x2 >= 0 && x2 < w && this.canDisplaceFluidOrEmpty(belowIdx - dir, belowDensity, stamp)) {
        const sideBelow = belowIdx - dir;
        const sideNonEmpty = this.cells[sideBelow] !== 0;
        if (wasFalling) this.soundMask |= SoundBits.POWDER_LAND_POWDER;
        this.soundMask |= SoundBits.POWDER_SIFT_POWDER;
        this.swapCells(belowIdx, sideBelow);
        this.swapCells(idx, belowIdx);
        if (sideNonEmpty) this.displaced[idx] = stamp;
        this.dropDist[sideBelow] = 0;
        this.dropDist[belowIdx] = 0;
        this.dropDist[idx] = 0;
        this.updated[sideBelow] = stamp;
        this.updated[belowIdx] = stamp;
        this.updated[idx] = stamp;
        return;
      }
    }

    // 4) Continuous granular sifting: settled heavy powder sifts down through lighter
    // powder into density layers, preferring diagonal zig-zag swaps over straight-vertical
    // swaps so plunging streams decelerate on impact instead of rocketing light powder upward.
    if (this.dropDist[idx] === 0) {
      if (canDiag1 && this.canDisplacePowder(belowIdx + dir, density, stamp) && Math.random() < 0.16) {
        const diag1 = belowIdx + dir;
        this.soundMask |= SoundBits.POWDER_SIFT_POWDER;
        this.swapCells(idx, diag1);
        this.displaced[idx] = stamp;
        this.dropDist[diag1] = 0;
        this.dropDist[idx] = 0;
        this.updated[diag1] = stamp;
        this.updated[idx] = stamp;
        return;
      }
      if (canDiag2 && this.canDisplacePowder(belowIdx - dir, density, stamp) && Math.random() < 0.16) {
        const diag2 = belowIdx - dir;
        this.soundMask |= SoundBits.POWDER_SIFT_POWDER;
        this.swapCells(idx, diag2);
        this.displaced[idx] = stamp;
        this.dropDist[diag2] = 0;
        this.dropDist[idx] = 0;
        this.updated[diag2] = stamp;
        this.updated[idx] = stamp;
        return;
      }
      if (this.canDisplacePowder(belowIdx, density, stamp) && Math.random() < 0.06) {
        this.soundMask |= SoundBits.POWDER_SIFT_POWDER;
        this.swapCells(idx, belowIdx);
        this.displaced[idx] = stamp;
        this.dropDist[belowIdx] = 0;
        this.dropDist[idx] = 0;
        this.updated[belowIdx] = stamp;
        this.updated[idx] = stamp;
        return;
      }
    }

    if (wasFalling) this.emitPowderLanding(belowIdx);
    this.dropDist[idx] = 0;
    this.updated[idx] = stamp;
  }

  private emitLiquidLanding(belowIdx: number): void {
    if (this.isBlockedForFluid(belowIdx)) {
      this.soundMask |= SoundBits.LIQUID_LAND_SOLID;
      return;
    }
    const belowMat = this.cells[belowIdx];
    if (belowMat === 0) return;
    const b = this.world.materials[belowMat]?.behavior;
    if (b === 'solid') {
      this.soundMask |= SoundBits.LIQUID_LAND_SOLID;
    } else if (b === 'liquid') {
      this.soundMask |= SoundBits.LIQUID_LAND_LIQUID;
    } else if (b === 'powder') {
      this.soundMask |= SoundBits.LIQUID_LAND_POWDER;
    }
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
    const materials = this.world.materials;
    const wasFalling = this.dropDist[idx] > 0;

    if (y < h - 1) {
      const belowIdx = idx + w;
      if (this.canDisplace(belowIdx, density, stamp, true)) {
        const belowMat = this.cells[belowIdx];
        const belowEmpty = belowMat === 0;
        if (wasFalling && !belowEmpty) {
          this.emitLiquidLanding(belowIdx);
        }
        this.swapCells(idx, belowIdx);
        if (belowEmpty) {
          const nextDrop = this.dropDist[belowIdx] < 255 ? this.dropDist[belowIdx] + 1 : 255;
          this.dropDist[belowIdx] = nextDrop;
          this.dropDist[idx] = 0;
          this.soundMask |= SoundBits.LIQUID_FALL;
        } else {
          this.displaced[idx] = stamp;
          this.dropDist[belowIdx] = 0;
          this.dropDist[idx] = 0;
        }
        this.updated[belowIdx] = stamp;
        this.updated[idx] = stamp;
        return;
      }

      if (wasFalling) {
        this.emitLiquidLanding(belowIdx);
        this.dropDist[idx] = 0;
      }

      const dir = Math.random() < 0.5 ? -1 : 1;
      for (let s = 0; s < 2; s++) {
        const d = s === 0 ? dir : -dir;
        const nx = x + d;
        if (nx >= 0 && nx < w) {
          // Do not squeeze through a sealed 1px diagonal wall corner (Grates remain permeable)
          if (this.isSolidCell(belowIdx, true) && this.isSolidCell(idx + d, true)) {
            continue;
          }
          const diagIdx = belowIdx + d;
          if (this.canDisplace(diagIdx, density, stamp, true)) {
            const diagNonEmpty = this.cells[diagIdx] !== 0;
            this.swapCells(idx, diagIdx);
            if (diagNonEmpty) this.displaced[idx] = stamp;
            this.dropDist[diagIdx] = 0;
            this.dropDist[idx] = 0;
            this.updated[diagIdx] = stamp;
            this.updated[idx] = stamp;
            return;
          }
        }
      }
    } else if (wasFalling) {
      this.soundMask |= SoundBits.LIQUID_LAND_SOLID;
      this.dropDist[idx] = 0;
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
        if (this.isBlockedForFluid(sideIdx)) break;
        const sideMat = this.cells[sideIdx];
        if (sideMat === 0) {
          bestIdx = sideIdx;
        } else if (
          materials[sideMat].behavior === 'gas' ||
          (materials[sideMat].behavior === 'liquid' &&
            density > materials[sideMat].density &&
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
    def: WorldMaterialDef,
    stamp: number
  ): void {
    const w = this.width;
    const density = def.density;
    const dispersion = def.dispersion;
    const materials = this.world.materials;

    // Directional Leyline Current (World 2: Zephyr →, Astral Wind ←)
    if (def.leylineDrift) {
      const { dir, strength, riseChance } = def.leylineDrift;

      // Diagonal rise in leyline direction first for organic sweeping currents
      if (y > 0 && Math.random() < riseChance) {
        const aboveIdx = idx - w;
        const nx = x + dir;
        if (nx >= 0 && nx < w && !(this.isSolidCell(aboveIdx) && this.isSolidCell(idx + dir))) {
          const diagUp = aboveIdx + dir;
          if (!this.isBlockedWall(diagUp) && this.cells[diagUp] === 0) {
            this.swapCells(idx, diagUp);
            this.updated[diagUp] = stamp;
            this.updated[idx] = stamp;
            return;
          }
        }
        if (!this.isBlockedWall(aboveIdx)) {
          const aboveMat = this.cells[aboveIdx];
          if (
            aboveMat === 0 ||
            (materials[aboveMat].behavior === 'gas' &&
              density < materials[aboveMat].density)
          ) {
            this.swapCells(idx, aboveIdx);
            this.updated[aboveIdx] = stamp;
            this.updated[idx] = stamp;
            return;
          }
        }
      }

      // Strong directional horizontal sweep along `dir`
      const maxStep = 1 + ((Math.random() * strength) | 0);
      let bestIdx = -1;
      for (let dist = 1; dist <= maxStep; dist++) {
        const nx = x + dir * dist;
        if (nx < 0 || nx >= w) break;
        const sideIdx = y * w + nx;
        if (this.isBlockedWall(sideIdx)) break;
        const sideMat = this.cells[sideIdx];
        if (sideMat === 0) {
          bestIdx = sideIdx;
        } else if (
          dist === 1 &&
          materials[sideMat].behavior === 'gas' &&
          sideMat !== def.id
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

      // Fallback when blocked horizontally: rise straight up if possible
      if (y > 0) {
        const aboveIdx = idx - w;
        if (!this.isBlockedWall(aboveIdx) && this.cells[aboveIdx] === 0) {
          this.swapCells(idx, aboveIdx);
          this.updated[aboveIdx] = stamp;
          this.updated[idx] = stamp;
          return;
        }
      }

      this.updated[idx] = stamp;
      return;
    }

    // Standard buoyant gas (World 1: Steam, Ion Mist)
    if (y > 0 && Math.random() < 0.85) {
      const aboveIdx = idx - w;
      if (!this.isBlockedForFluid(aboveIdx)) {
        const aboveMat = this.cells[aboveIdx];
        if (
          aboveMat === 0 ||
          (materials[aboveMat].behavior === 'gas' &&
            density < materials[aboveMat].density)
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
        if (
          nx >= 0 &&
          nx < w &&
          !(this.isSolidCell(aboveIdx, true) && this.isSolidCell(idx + d, true))
        ) {
          const diagUp = aboveIdx + d;
          if (!this.isBlockedForFluid(diagUp)) {
            const diagMat = this.cells[diagUp];
            if (
              diagMat === 0 ||
              (materials[diagMat].behavior === 'gas' &&
                density < materials[diagMat].density)
            ) {
              this.swapCells(idx, diagUp);
              this.updated[diagUp] = stamp;
              this.updated[idx] = stamp;
              return;
            }
          }
        }
      }
    }

    // Horizontal drift across the ceiling (with 1-cell gas-on-gas diffusion so a 1px gas film never walls off reactants)
    const dir = Math.random() < 0.5 ? -1 : 1;
    const maxStep = 1 + ((Math.random() * dispersion) | 0);
    for (let s = 0; s < 2; s++) {
      const d = s === 0 ? dir : -dir;
      let bestIdx = -1;
      for (let dist = 1; dist <= maxStep; dist++) {
        const nx = x + d * dist;
        if (nx < 0 || nx >= w) break;
        const sideIdx = y * w + nx;
        if (this.isBlockedForFluid(sideIdx)) break;
        const sideMat = this.cells[sideIdx];
        if (sideMat === 0) {
          bestIdx = sideIdx;
        } else if (
          dist === 1 &&
          materials[sideMat].behavior === 'gas' &&
          sideMat !== def.id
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

  getSummary(): WorkspaceSummary {
    let totalParticles = 0;
    let totalValue = 0;
    const counts = {} as Record<number, number>;
    const matCount = this.world.materialCount;
    const materials = this.world.materials;

    for (let id = 0; id < matCount; id++) {
      const matId = id;
      const count = this.counts[id];
      counts[matId] = count;
      if (id !== 0 && count > 0) {
        totalParticles += count;
        totalValue += count * materials[id].sellValue;
      }
    }

    return {
      totalParticles,
      capacity: Math.max(1, this.capacity - this.wallCount),
      totalValue,
      counts,
      wallCount: this.wallCount,
      wallValue: this.wallValue,
      drainCount: this.drains.length,
      spoutCount: this.spouts.length,
      riftCount: this.rifts.length,
    };
  }

  /**
   * Sells loose materials matching `filter` (or exact `materialFilter` when set) while leaving
   * placed hardware intact. When `options.harvestStockpileCrops` is true in a Stockpile world,
   * matching Layer-1 Stockpile crops are routed into the Stockpile instead of sold for cash.
   */
  sellAll(
    filter?: EraserFilter,
    materialFilter?: CellMaterialId[],
    options?: { harvestStockpileCrops?: boolean }
  ): SellResult {
    const harvestCrops =
      Boolean(options?.harvestStockpileCrops) && this.world.supportsStockpile;
    const sellAllCategories =
      materialFilter === undefined &&
      (!filter || (filter.base && filter.intermediate && filter.keystone));
    const matCount = this.world.materialCount;
    const materials = this.world.materials;

    let totalValue = 0;
    let particlesSold = 0;
    let harvestedCrops = 0;
    const breakdown: SellResult['breakdown'] = [];

    if (materialFilter !== undefined && materialFilter.length === 0) {
      return harvestCrops
        ? { totalValue, particlesSold, harvestedCrops, breakdown }
        : { totalValue, particlesSold, breakdown };
    }

    if (sellAllCategories) {
      for (let id = 1; id < matCount; id++) {
        const matId = id;
        const count = this.counts[id];
        if (count > 0) {
          if (harvestCrops && this.isStockpileMaterial(matId)) {
            this.stockpile[matId] += count;
            harvestedCrops += count;
          } else {
            const value = count * materials[id].sellValue;
            totalValue += value;
            particlesSold += count;
            breakdown.push({ materialId: matId, count, value });
          }
        }
      }

      this.cells.fill(0);
      this.colorVar.fill(0);
      this.flash.fill(0);
      this.dropDist.fill(0);
      this.updated.fill(0);
      this.displaced.fill(0);
      this.teleported.fill(0);
      this.counts.fill(0);
      this.counts[0] = this.capacity;
      if (particlesSold > 0 || harvestedCrops > 0) {
        this.sunlightDirty = true;
        this._renderVersion++;
      }
    } else {
      const soldByMat = new Uint32Array(matCount);
      for (let i = 0; i < this.cells.length; i++) {
        const matId = this.cells[i];
        if (matId === 0) continue;
        const def = materials[matId];
        if (!def) continue;
        if (materialFilter !== undefined) {
          if (!materialFilter.includes(matId)) continue;
        } else if (filter && !filter[def.category]) {
          continue;
        }

        this.setCell(i, 0);
        this.flash[i] = 0;
        if (harvestCrops && this.isStockpileMaterial(matId)) {
          this.stockpile[matId]++;
          harvestedCrops++;
        } else {
          soldByMat[matId]++;
          particlesSold++;
          totalValue += def.sellValue;
        }
      }

      for (let id = 1; id < matCount; id++) {
        const count = soldByMat[id];
        if (count > 0) {
          const matId = id;
          breakdown.push({
            materialId: matId,
            count,
            value: count * materials[id].sellValue,
          });
        }
      }
    }

    breakdown.sort((a, b) => b.value - a.value);
    return harvestCrops
      ? { totalValue, particlesSold, harvestedCrops, breakdown }
      : { totalValue, particlesSold, breakdown };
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
    this.sunlight = new Uint8Array(newLen);
    this.bfsVisited = new Uint32Array(newLen);
    this.bfsStamp = 0;
    this.sunlightDirty = true;
    this.wallCount = 0;
    this.wallValue = 0;
    this.wallVersion++;
    this._renderVersion++;
    this.wallUndoStack = [];
    this.wallRedoStack = [];
    this.colorVar = new Uint8Array(newLen);
    this.flash = new Uint8Array(newLen);
    this.dropDist = new Uint8Array(newLen);
    this.updated = new Uint8Array(newLen);
    this.displaced = new Uint8Array(newLen);
    this.teleported = new Uint8Array(newLen);
    this.counts = new Uint32Array(this.world.materialCount);
    this.counts[0] = newLen;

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
        const wt = oldWalls[oldIdx];
        if (wt !== WallType.NONE) {
          this.setWallCell(newIdx, wt);
        }
        if (!isDisplacingWall(wt)) {
          const mat = oldCells[oldIdx];
          if (mat !== 0) {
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
    for (const rf of this.rifts) {
      rf.inX = Math.max(0, Math.min(newWidth - 1, rf.inX + xOffset));
      rf.inY = Math.max(0, Math.min(newHeight - 1, rf.inY + yOffset));
      rf.outX = Math.max(0, Math.min(newWidth - 1, rf.outX + xOffset));
      rf.outY = Math.max(0, Math.min(newHeight - 1, rf.outY + yOffset));
    }

    const shiftedEndpoints: Array<{ x: number; y: number }> = [];
    for (const ep of this.lineEndpoints) {
      const nx = ep.x + xOffset;
      const ny = ep.y + yOffset;
      if (nx >= 0 && nx < newWidth && ny >= 0 && ny < newHeight) {
        shiftedEndpoints.push({ x: nx, y: ny });
      }
    }
    this.lineEndpoints = shiftedEndpoints;
  }

  loadCells(width: number, height: number, rawCells: Uint8Array): void {
    const len = width * height;
    this.width = width;
    this.height = height;
    this.cells = new Uint8Array(len);
    this.walls = new Uint8Array(len);
    this.sunlight = new Uint8Array(len);
    this.bfsVisited = new Uint32Array(len);
    this.bfsStamp = 0;
    this.sunlightDirty = true;
    this.wallCount = 0;
    this.wallValue = 0;
    this.wallVersion++;
    this._renderVersion++;
    this.lineEndpoints = [];
    this.wallUndoStack = [];
    this.wallRedoStack = [];
    this.drains = [];
    this.spouts = [];
    this.rifts = [];
    this.colorVar = new Uint8Array(len);
    this.flash = new Uint8Array(len);
    this.dropDist = new Uint8Array(len);
    this.updated = new Uint8Array(len);
    this.displaced = new Uint8Array(len);
    this.teleported = new Uint8Array(len);
    this.teleported = new Uint8Array(len);
    this.counts = new Uint32Array(this.world.materialCount);
    this.counts[0] = len;

    const copyLen = Math.min(len, rawCells.length);
    const matCount = this.world.materialCount;
    for (let i = 0; i < copyLen; i++) {
      const mat = rawCells[i];
      if (mat > 0 && mat < matCount) {
        this.setCell(i, mat);
      }
    }
  }

  loadHardware(
    rawWalls: Uint8Array | null,
    drains: DrainNode[],
    spouts: SpoutNode[],
    magicGates?: [MagicGateConfig, MagicGateConfig, MagicGateConfig],
    rifts?: RiftNode[]
  ): void {
    const len = this.width * this.height;
    this.walls = new Uint8Array(len);
    this.wallCount = 0;
    this.wallValue = 0;
    this.wallVersion++;
    this._renderVersion++;
    this.lineEndpoints = [];

    if (magicGates) {
      this.setAllMagicGates(magicGates);
    }

    if (rawWalls) {
      const copyLen = Math.min(len, rawWalls.length);
      for (let i = 0; i < copyLen; i++) {
        const rawW = rawWalls[i];
        if (rawW === 0) continue;
        const isMagic =
          this.world.supportsMagicWalls &&
          (rawW === WallType.MAGIC_RED ||
            rawW === WallType.MAGIC_BLUE ||
            rawW === WallType.MAGIC_GOLD);
        const isGrate = this.world.supportsGrates && rawW === WallType.GRATE;
        const isTimber = this.world.supportsTimberWalls && rawW === WallType.TIMBER;
        const isGlass = this.world.supportsGlassWalls && rawW === WallType.GLASS;
        if (isMagic) {
          this.setWallCell(i, rawW);
        } else if (isGrate) {
          this.setWallCell(i, WallType.GRATE);
          const existingMat = this.cells[i];
          const existingBehavior =
            existingMat !== 0 ? this.world.materials[existingMat]?.behavior : undefined;
          if (
            existingMat !== 0 &&
            existingBehavior !== 'gas' &&
            existingBehavior !== 'liquid'
          ) {
            this.setCell(i, 0);
          }
        } else if (isTimber) {
          this.setWallCell(i, WallType.TIMBER);
          if (this.cells[i] !== 0) {
            this.setCell(i, 0);
          }
        } else if (isGlass) {
          this.setWallCell(i, WallType.GLASS);
          if (this.cells[i] !== 0) {
            this.setCell(i, 0);
          }
        } else if (this.world.supportsStoneWalls) {
          this.setWallCell(i, WallType.STONE);
          if (this.cells[i] !== 0) {
            this.setCell(i, 0);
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

    this.rifts = this.world.supportsRifts && Array.isArray(rifts)
      ? rifts
          .filter((rf) => this.inBounds(rf.inX, rf.inY) && this.inBounds(rf.outX, rf.outY))
          .map((rf) => ({
            ...rf,
            sizeLevel: Math.max(0, Math.min(RIFT_SIZE_TIERS.length - 1, rf.sizeLevel)),
            filter: { ...rf.filter },
            materialFilter: rf.materialFilter ? [...rf.materialFilter] : undefined,
            paused: Boolean(rf.paused),
          }))
      : [];
  }

  /**
   * Renders the current simulation grid into an RGBA ImageData buffer (little-endian ABGR Uint32Array).
   */
  renderToImageData(imageData: ImageData, showGrid = true): void {
    if (this.world.supportsSunlight && this.sunlightDirty) {
      this.recomputeSunlight();
    }
    if (this.lastImageData !== imageData || !this.lastPixelView) {
      this.lastImageData = imageData;
      this.lastPixelView = new Uint32Array(imageData.data.buffer);
    }
    const pixels = this.lastPixelView;
    const w = this.width;
    const h = this.height;
    const cells = this.cells;
    const walls = this.walls;
    const sun = this.sunlight;
    const hasSunlight = this.world.supportsSunlight;
    const wallSolid = this.wallSolid;
    const colorVar = this.colorVar;
    const flash = this.flash;
    const dropDist = this.dropDist;
    const phase = this.tickCount * 0.14;
    const materials = this.world.materials;
    const bgEven = this.world.canvasBg.even;
    const bgOdd = this.world.canvasBg.odd;
    const dotR = bgOdd[0] + Math.round((bgEven[0] - bgOdd[0]) * 0.3);
    const dotG = bgOdd[1] + Math.round((bgEven[1] - bgOdd[1]) * 0.3);
    const dotB = bgOdd[2] + Math.round((bgEven[2] - bgOdd[2]) * 0.3);

    for (let y = 0; y < h; y++) {
      const rowOffset = y * w;
      const yMod = y % 10;
      const onGridY = yMod === 0;
      const midGridY = yMod === 5;
      for (let x = 0; x < w; x++) {
        const idx = rowOffset + x;
        const wt = walls[idx];

        // Permanent Stone Wall
        if (wt === WallType.STONE) {
          const brick = ((x + (y & 2)) & 3) === 0 || (y & 1) === 0;
          const r = brick ? 96 : 74;
          const g = brick ? 112 : 88;
          const b = brick ? 136 : 110;
          pixels[idx] = (255 << 24) | (b << 16) | (g << 8) | r;
          continue;
        }

        // Opaque Timber Wall (casts Shade below in World 3)
        if (wt === WallType.TIMBER) {
          const grain = ((x + (y * 3)) & 3) === 0;
          const plank = (y & 3) === 0;
          const r = plank ? 114 : grain ? 148 : 132;
          const g = plank ? 76 : grain ? 102 : 88;
          const b = plank ? 46 : grain ? 64 : 52;
          pixels[idx] = (255 << 24) | (b << 16) | (g << 8) | r;
          continue;
        }

        // Sunlight-transparent Greenhouse Glass (solid to particles, lets Sunlight straight through)
        if (wt === WallType.GLASS) {
          const pane = ((x + y) & 3) === 0;
          const litBoost = hasSunlight && (sun[idx] & SunlightBits.LIT) !== 0 ? 22 : 0;
          const r = Math.min(255, (pane ? 158 : 108) + litBoost);
          const g = Math.min(255, (pane ? 226 : 186) + litBoost);
          const b = Math.min(255, (pane ? 236 : 206) + (litBoost >> 1));
          pixels[idx] = (255 << 24) | (b << 16) | (g << 8) | r;
          continue;
        }

        // Fluid-permeable Industrial Grate (metallic mesh bars; open pores show liquids & gases passing through)
        if (wt === WallType.GRATE) {
          const isBar = ((x + y) & 1) === 0;
          if (isBar) {
            const hi = ((x & 2) === 0) ? 14 : 0;
            const r = 126 + hi;
            const g = 160 + hi;
            const b = 176 + hi;
            pixels[idx] = (255 << 24) | (b << 16) | (g << 8) | r;
            continue;
          }
          // Open pore pixel: fall through to render gas or dark pore background with subtle mesh tint
        }

        // Closed Magic Wall (glowing colored barrier; bright core if particle in stasis)
        if (wt >= WallType.MAGIC_RED && wt <= WallType.MAGIC_GOLD && wallSolid[wt] !== 0) {
          const rgb = MAGIC_WALL_META[wt - 2].rgb;
          const brick = ((x + (y & 2)) & 3) === 0 || (y & 1) === 0;
          const pulse = Math.sin(phase * 0.8 + (x + y) * 0.25) * 14;
          const hasStasis = cells[idx] !== 0 ? 38 : 0;
          const shade = brick ? 0.88 : 0.65;
          const r = Math.max(0, Math.min(255, (rgb[0] * shade + pulse + hasStasis) | 0));
          const g = Math.max(0, Math.min(255, (rgb[1] * shade + pulse + hasStasis) | 0));
          const b = Math.max(0, Math.min(255, (rgb[2] * shade + pulse + hasStasis) | 0));
          pixels[idx] = (255 << 24) | (b << 16) | (g << 8) | r;
          continue;
        }

        const mat = cells[idx];

        if (mat === 0) {
          // 10-cell pitch grid (9x9 interior + 1-cell shared border at multiples of 10),
          // with a barely visible center dot at (+5, +5).
          const xMod = x % 10;
          const isGridLine = onGridY || xMod === 0;
          const isCenterDot = !isGridLine && midGridY && xMod === 5;
          let r: number;
          let g: number;
          let b: number;
          if (showGrid && isGridLine) {
            r = bgEven[0];
            g = bgEven[1];
            b = bgEven[2];
          } else if (showGrid && isCenterDot) {
            r = dotR;
            g = dotG;
            b = dotB;
          } else {
            r = bgOdd[0];
            g = bgOdd[1];
            b = bgOdd[2];
          }

          // Subtle warm top-down Sunlight beam tint on sunlit empty cells & cooler cellar tint under Timber roofs
          if (hasSunlight) {
            const sBits = sun[idx];
            if ((sBits & SunlightBits.LIT) !== 0) {
              const rayShimmer = ((x + (y >> 2)) & 3) === 0 ? 4 : 0;
              r = Math.min(255, r + 15 + rayShimmer);
              g = Math.min(255, g + 16 + rayShimmer);
              b = Math.min(255, b + 5);
            } else if ((sBits & SunlightBits.ROOF_SHADE) !== 0) {
              r = Math.max(0, r - 3);
              g = Math.max(0, g - 3);
              b = Math.min(255, b + 2);
            }
          }

          // Open Magic Wall: faint translucent dashed tint so gate layout stays visible
          if (wt >= WallType.MAGIC_RED && wt <= WallType.MAGIC_GOLD) {
            const rgb = MAGIC_WALL_META[wt - 2].rgb;
            const dash = ((x + y) & 1) === 0;
            const alpha = dash ? 0.26 : 0.1;
            r = Math.min(255, (r + rgb[0] * alpha) | 0);
            g = Math.min(255, (g + rgb[1] * alpha) | 0);
            b = Math.min(255, (b + rgb[2] * alpha) | 0);
          } else if (wt === WallType.GRATE) {
            // Subtle dark steel pore tint so 1px horizontal/vertical grates stay visually continuous
            r = Math.min(255, r + 26);
            g = Math.min(255, g + 36);
            b = Math.min(255, b + 42);
          }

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

        const def = materials[mat];
        const v = (colorVar[idx] / 255 - 0.5) * 2 * def.colorJitter;
        let shimmerDelta = 0;
        if (def.shimmer) {
          shimmerDelta = Math.sin(phase + colorVar[idx] * 0.17) * 14;
        }
        const f = flash[idx];
        const flashBoost = f > 0 ? f * 0.45 : 0;

        let r = def.color[0] + v + shimmerDelta + flashBoost;
        let g = def.color[1] + v + shimmerDelta + flashBoost;
        let b = def.color[2] + v + shimmerDelta + flashBoost;

        // Kinetic drop-charge glow: blend toward charged color & brighten as particle falls
        if (def.dropCharge) {
          const dd = dropDist[idx];
          if (dd > 0) {
            const charge = dd >= def.dropCharge.minDrop ? 1 : dd / def.dropCharge.minDrop;
            const targetColor = materials[def.dropCharge.into]?.color;
            const blend = charge * 0.45;
            const glow = charge * 65;
            if (targetColor) {
              r = r * (1 - blend) + targetColor[0] * blend + glow;
              g = g * (1 - blend) + targetColor[1] * blend + glow;
              b = b * (1 - blend) + targetColor[2] * blend + glow;
            } else {
              r += glow;
              g += glow;
              b += glow;
            }
          }
        }

        r = Math.max(0, Math.min(255, r | 0));
        g = Math.max(0, Math.min(255, g | 0));
        b = Math.max(0, Math.min(255, b | 0));

        // Subtle tint on alternate pixels when passing through an open Magic Wall
        if (wt >= WallType.MAGIC_RED && wt <= WallType.MAGIC_GOLD && ((x + y) & 1) === 0) {
          const rgb = MAGIC_WALL_META[wt - 2].rgb;
          r = ((r * 0.85 + rgb[0] * 0.15) | 0);
          g = ((g * 0.85 + rgb[1] * 0.15) | 0);
          b = ((b * 0.85 + rgb[2] * 0.15) | 0);
        }

        pixels[idx] = (255 << 24) | (b << 16) | (g << 8) | r;
      }
    }
  }
}
