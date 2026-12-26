import { MATERIAL_COUNT, MATERIALS, MaterialCategory, MaterialId } from './materials';
import { getReaction } from './reactions';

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
}

export interface StepResult {
  reactionsCount: number;
  formedMaterials: MaterialId[];
  triggeredRecipes: string[];
}

export interface PaintResult {
  placed: number;
  spent: number;
}

export interface EraseResult {
  removed: number;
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

export class DustSimulation {
  width: number;
  height: number;
  cells: Uint8Array;
  colorVar: Uint8Array;
  flash: Uint8Array;
  private updated: Uint8Array;
  private counts: Uint32Array;
  tickCount = 0;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    const len = width * height;
    this.cells = new Uint8Array(len);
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
   * Paints a circular brush of `mat` into EMPTY cells only.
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
        if (this.cells[idx] !== MaterialId.EMPTY) continue;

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
   * Erases cells in a disc matching `filter` and returns their exact sell value as a full refund.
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
   * Advances the cellular automata simulation by 1 tick.
   */
  step(): StepResult {
    this.tickCount++;
    const stamp = (this.tickCount % 255) + 1;
    if (stamp === 1) {
      this.updated.fill(0);
    }

    const w = this.width;
    const h = this.height;
    const leftToRight = (this.tickCount & 1) === 0;

    let reactionsCount = 0;
    const formedSet = new Set<MaterialId>();
    const triggeredSet = new Set<string>();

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
        const reacted = this.tryReact(x, y, idx, mat, stamp);
        if (reacted !== null) {
          reactionsCount++;
          formedSet.add(reacted.product);
          triggeredSet.add(reacted.recipeId);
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

        const reacted = this.tryReact(x, y, idx, mat, stamp);
        if (reacted !== null) {
          reactionsCount++;
          formedSet.add(reacted.product);
          triggeredSet.add(reacted.recipeId);
          continue;
        }

        this.stepGas(x, y, idx, def.density, def.dispersion, stamp);
      }
    }

    return {
      reactionsCount,
      formedMaterials: Array.from(formedSet),
      triggeredRecipes: Array.from(triggeredSet),
    };
  }

  private tryReact(
    x: number,
    y: number,
    idx: number,
    mat: MaterialId,
    stamp: number
  ): { product: MaterialId; recipeId: string } | null {
    const startOffset = (Math.random() * 8) | 0;
    for (let k = 0; k < 8; k++) {
      const dir = (startOffset + k) & 7;
      const nx = x + DX[dir];
      const ny = y + DY[dir];
      if (nx < 0 || nx >= this.width || ny < 0 || ny >= this.height) continue;

      const nIdx = ny * this.width + nx;
      const nMat = this.cells[nIdx] as MaterialId;
      if (nMat === MaterialId.EMPTY || nMat === mat) continue;

      const rule = getReaction(mat, nMat);
      if (!rule) continue;

      if (Math.random() < rule.chance) {
        if (rule.transformOnly) {
          const { from, to } = rule.transformOnly;
          const targetIdx = mat === from ? idx : nIdx;
          this.setCell(targetIdx, to);
          this.flash[targetIdx] = 255;
          this.updated[idx] = stamp;
          this.updated[nIdx] = stamp;
          return { product: to, recipeId: rule.id };
        }

        this.setCell(idx, rule.product);
        this.setCell(nIdx, MaterialId.EMPTY);
        this.flash[idx] = 255;
        this.flash[nIdx] = 140;
        this.updated[idx] = stamp;
        this.updated[nIdx] = stamp;
        return { product: rule.product, recipeId: rule.id };
      }
    }
    return null;
  }

  private canDisplace(targetIdx: number, moverDensity: number): boolean {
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

      const dir = Math.random() < 0.5 ? -1 : 1;
      for (let s = 0; s < 2; s++) {
        const d = s === 0 ? dir : -dir;
        const nx = x + d;
        if (nx >= 0 && nx < w) {
          const diagUp = aboveIdx + d;
          if (this.cells[diagUp] === MaterialId.EMPTY) {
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
        if (this.cells[sideIdx] === MaterialId.EMPTY) {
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
      capacity: this.capacity,
      totalValue,
      counts,
    };
  }

  sellAll(): SellResult {
    let totalValue = 0;
    let particlesSold = 0;
    const breakdown: SellResult['breakdown'] = [];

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

    breakdown.sort((a, b) => b.value - a.value);

    this.cells.fill(MaterialId.EMPTY);
    this.colorVar.fill(0);
    this.flash.fill(0);
    this.updated.fill(0);
    this.counts.fill(0);
    this.counts[MaterialId.EMPTY] = this.capacity;

    return { totalValue, particlesSold, breakdown };
  }

  /**
   * Resizes the workspace while preserving existing particles anchored at the bottom-center.
   */
  resize(newWidth: number, newHeight: number): void {
    if (newWidth === this.width && newHeight === this.height) return;

    const oldWidth = this.width;
    const oldHeight = this.height;
    const oldCells = this.cells;
    const oldVar = this.colorVar;

    const newLen = newWidth * newHeight;
    this.width = newWidth;
    this.height = newHeight;
    this.cells = new Uint8Array(newLen);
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
        const mat = oldCells[oldIdx] as MaterialId;
        if (mat !== MaterialId.EMPTY) {
          this.setCell(ny * newWidth + nx, mat, oldVar[oldIdx]);
        }
      }
    }
  }

  loadCells(width: number, height: number, rawCells: Uint8Array): void {
    const len = width * height;
    this.width = width;
    this.height = height;
    this.cells = new Uint8Array(len);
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

  /**
   * Renders the current simulation grid into an RGBA ImageData buffer (little-endian ABGR Uint32Array).
   */
  renderToImageData(imageData: ImageData): void {
    const pixels = new Uint32Array(imageData.data.buffer);
    const w = this.width;
    const h = this.height;
    const cells = this.cells;
    const colorVar = this.colorVar;
    const flash = this.flash;
    const phase = this.tickCount * 0.14;

    for (let y = 0; y < h; y++) {
      const rowOffset = y * w;
      const tileY = (y >> 3) & 1;
      for (let x = 0; x < w; x++) {
        const idx = rowOffset + x;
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
