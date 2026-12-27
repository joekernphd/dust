import {
  DRAIN_BASE_COST,
  DRAIN_SIZE_TIERS,
  DRAIN_UNLOCK_PHASE,
  DrainNode,
  SPOUT_BASE_COST,
  SPOUT_THROUGHPUT_TIERS,
  SPOUT_UNLOCK_PHASE,
  SpoutNode,
  WALL_COST,
  WALL_UNLOCK_PHASE,
} from './hardware';
import { MATERIALS, MaterialId } from './materials';
import { DustSimulation } from './simulation';
import { WORKSPACE_TIERS, getUnlockedMaterialsForPhase } from './upgrades';

export const BLUEPRINT_SLOT_COUNT = 3;

export interface ReactorBlueprint {
  slotIndex: number;
  name: string;
  workspaceLevel: number;
  size: number;
  wallsBase64: string;
  iceBase64: string;
  wallCount: number;
  iceCount: number;
  drains: DrainNode[];
  spouts: SpoutNode[];
  totalCost: number;
  savedAt: number;
}

export function encodeUint8Base64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function decodeUint8Base64(base64: string): Uint8Array {
  if (!base64) return new Uint8Array(0);
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return new Uint8Array(0);
  }
}

export function computeDrainInvestedCost(sizeLevel: number): number {
  let total = DRAIN_BASE_COST;
  const clamped = Math.max(0, Math.min(DRAIN_SIZE_TIERS.length - 1, sizeLevel));
  for (let i = 1; i <= clamped; i++) {
    total += DRAIN_SIZE_TIERS[i].upgradeCost;
  }
  return total;
}

export function computeSpoutInvestedCost(throughputLevel: number): number {
  let total = SPOUT_BASE_COST;
  const clamped = Math.max(
    0,
    Math.min(SPOUT_THROUGHPUT_TIERS.length - 1, throughputLevel)
  );
  for (let i = 1; i <= clamped; i++) {
    total += SPOUT_THROUGHPUT_TIERS[i].upgradeCost;
  }
  return total;
}

export function computeHardwareRefundValue(sim: DustSimulation): number {
  let total = sim.getWallCount() * WALL_COST;
  for (const d of sim.drains) {
    total += d.investedCost;
  }
  for (const s of sim.spouts) {
    total += s.investedCost;
  }
  return total;
}

export function computeBlueprintCost(
  wallCount: number,
  iceCount: number,
  drains: DrainNode[],
  spouts: SpoutNode[]
): number {
  const iceUnitCost = MATERIALS[MaterialId.ICE].buyCost ?? 0;
  let total = wallCount * WALL_COST + iceCount * iceUnitCost;
  for (const d of drains) {
    total += computeDrainInvestedCost(d.sizeLevel);
  }
  for (const s of spouts) {
    total += computeSpoutInvestedCost(s.throughputLevel);
  }
  return total;
}

/**
 * Captures placed hardware (Walls, Drains, Spouts) plus solid Ice dividers.
 * Loose materials and reaction products are intentionally excluded so blueprints
 * can never duplicate value for free.
 */
export function captureBlueprint(
  sim: DustSimulation,
  workspaceLevel: number,
  slotIndex: number,
  name: string
): ReactorBlueprint {
  const len = sim.width * sim.height;
  const iceMask = new Uint8Array(len);
  let iceCount = 0;

  for (let i = 0; i < len; i++) {
    if (sim.cells[i] === MaterialId.ICE && sim.walls[i] === 0) {
      iceMask[i] = 1;
      iceCount++;
    }
  }

  const drains: DrainNode[] = sim.drains.map((d) => ({
    ...d,
    filter: { ...d.filter },
    materialFilter: d.materialFilter ? [...d.materialFilter] : undefined,
    investedCost: computeDrainInvestedCost(d.sizeLevel),
  }));
  const spouts: SpoutNode[] = sim.spouts.map((s) => ({
    ...s,
    cooldown: 0,
    paused: Boolean(s.paused),
    investedCost: computeSpoutInvestedCost(s.throughputLevel),
  }));

  const wallCount = sim.getWallCount();
  const totalCost = computeBlueprintCost(wallCount, iceCount, drains, spouts);

  return {
    slotIndex,
    name: name.trim() || `Blueprint ${slotIndex + 1}`,
    workspaceLevel,
    size: sim.width,
    wallsBase64: wallCount > 0 ? encodeUint8Base64(sim.walls) : '',
    iceBase64: iceCount > 0 ? encodeUint8Base64(iceMask) : '',
    wallCount,
    iceCount,
    drains,
    spouts,
    totalCost,
    savedAt: Date.now(),
  };
}

export interface BlueprintLoadCheck {
  ok: boolean;
  reason?: string;
  shortfall?: number;
}

export function canLoadBlueprint(
  bp: ReactorBlueprint,
  params: {
    phase: number;
    maxWorkspaceLevel: number;
    money: number;
    sim: DustSimulation;
  }
): BlueprintLoadCheck {
  const { phase, maxWorkspaceLevel, money, sim } = params;

  if (bp.workspaceLevel > maxWorkspaceLevel) {
    const reqTier = WORKSPACE_TIERS[bp.workspaceLevel];
    return {
      ok: false,
      reason: `Requires ${reqTier?.size ?? bp.size}×${reqTier?.size ?? bp.size} workspace`,
    };
  }

  if (bp.drains.length > 0 && phase < DRAIN_UNLOCK_PHASE) {
    return { ok: false, reason: `Requires Phase ${DRAIN_UNLOCK_PHASE} (Drains)` };
  }
  if (bp.wallCount > 0 && phase < WALL_UNLOCK_PHASE) {
    return { ok: false, reason: `Requires Phase ${WALL_UNLOCK_PHASE} (Walls)` };
  }
  if (bp.spouts.length > 0 && phase < SPOUT_UNLOCK_PHASE) {
    return { ok: false, reason: `Requires Phase ${SPOUT_UNLOCK_PHASE} (Spouts)` };
  }

  const unlockedMats = getUnlockedMaterialsForPhase(phase);
  if (bp.iceCount > 0 && !unlockedMats.has(MaterialId.ICE)) {
    return { ok: false, reason: 'Requires Phase 2 (Ice)' };
  }
  for (const s of bp.spouts) {
    if (!unlockedMats.has(s.materialId)) {
      return {
        ok: false,
        reason: `Requires ${MATERIALS[s.materialId].name} unlocked`,
      };
    }
  }

  const currentLooseValue = sim.getSummary().totalValue;
  const currentHardwareValue = computeHardwareRefundValue(sim);
  const projectedFunds = money + currentLooseValue + currentHardwareValue;

  if (projectedFunds < bp.totalCost) {
    return {
      ok: false,
      shortfall: bp.totalCost - projectedFunds,
      reason: 'Not enough funds to build blueprint',
    };
  }

  return { ok: true };
}

export interface BlueprintApplyResult {
  looseSoldValue: number;
  looseSoldParticles: number;
  hardwareRefunded: number;
  blueprintCost: number;
  netMoneyDelta: number;
}

/**
 * Economy-safe blueprint loader:
 * 1) Sells all current loose materials and refunds all current hardware
 * 2) Resizes workspace to blueprint size
 * 3) Restores Walls, Drains, Spouts, and Ice dividers and deducts exact build cost
 */
export function applyBlueprint(
  sim: DustSimulation,
  bp: ReactorBlueprint
): BlueprintApplyResult {
  const sold = sim.sellAll();
  const hardwareRefunded = sim.clearHardware();

  const targetSize = WORKSPACE_TIERS[bp.workspaceLevel]?.size ?? bp.size;
  sim.resize(targetSize, targetSize);

  const rawWalls = bp.wallsBase64 ? decodeUint8Base64(bp.wallsBase64) : null;
  const canonicalDrains: DrainNode[] = bp.drains.map((d, i) => ({
    ...d,
    id: i + 1,
    filter: { ...d.filter },
    materialFilter: d.materialFilter ? [...d.materialFilter] : undefined,
    investedCost: computeDrainInvestedCost(d.sizeLevel),
  }));
  const canonicalSpouts: SpoutNode[] = bp.spouts.map((s, i) => ({
    ...s,
    id: i + 1,
    cooldown: 0,
    paused: Boolean(s.paused),
    investedCost: computeSpoutInvestedCost(s.throughputLevel),
  }));

  sim.loadHardware(rawWalls, canonicalDrains, canonicalSpouts);

  let placedIce = 0;
  if (bp.iceBase64) {
    const rawIce = decodeUint8Base64(bp.iceBase64);
    const len = Math.min(sim.width * sim.height, rawIce.length);
    for (let i = 0; i < len; i++) {
      if (rawIce[i] !== 0 && sim.walls[i] === 0) {
        sim.setCell(i, MaterialId.ICE);
        placedIce++;
      }
    }
  }

  const exactCost = computeBlueprintCost(
    sim.getWallCount(),
    placedIce,
    sim.drains,
    sim.spouts
  );

  return {
    looseSoldValue: sold.totalValue,
    looseSoldParticles: sold.particlesSold,
    hardwareRefunded,
    blueprintCost: exactCost,
    netMoneyDelta: sold.totalValue + hardwareRefunded - exactCost,
  };
}
