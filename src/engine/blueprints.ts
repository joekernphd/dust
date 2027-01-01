import {
  DRAIN_BASE_COST,
  DRAIN_SIZE_TIERS,
  DRAIN_UNLOCK_PHASE,
  DrainNode,
  GLASS_UNLOCK_PHASE,
  GRATE_UNLOCK_PHASE,
  MAGIC_WALL_META,
  MAGIC_WALL_UNLOCK_PHASE,
  MagicGateConfig,
  RIFT_BASE_COST,
  RIFT_SIZE_TIERS,
  RIFT_UNLOCK_PHASE,
  RiftNode,
  SPOUT_BASE_COST,
  SPOUT_THROUGHPUT_TIERS,
  SPOUT_UNLOCK_PHASE,
  SpoutNode,
  TIMBER_UNLOCK_PHASE,
  WALL_COST,
  WALL_UNLOCK_PHASE,
  WallType,
  getWallCellCost,
} from './hardware';
import { DustSimulation } from './simulation';
import { WORKSPACE_TIERS } from './upgrades';
import { WorldDef, getWorldUnlockedMaterialsForPhase } from './worlds';
import { WORLD_1_DEF } from './world1';

export const BLUEPRINT_SLOT_COUNT = 3;

export interface ReactorBlueprint {
  slotIndex: number;
  name: string;
  workspaceLevel: number;
  size: number;
  wallsBase64: string;
  /** Full saved cell grid (optional for backwards compatibility with legacy ice-only blueprints) */
  gridBase64?: string;
  cellCount?: number;
  cellValue?: number;
  iceBase64: string;
  wallCount: number;
  stoneWallCount?: number;
  grateWallCount?: number;
  magicWallCount?: number;
  timberWallCount?: number;
  glassWallCount?: number;
  wallValue?: number;
  iceCount: number;
  drains: DrainNode[];
  spouts: SpoutNode[];
  rifts?: RiftNode[];
  magicGates?: [MagicGateConfig, MagicGateConfig, MagicGateConfig];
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

export function computeRiftInvestedCost(sizeLevel: number): number {
  let total = RIFT_BASE_COST;
  const clamped = Math.max(0, Math.min(RIFT_SIZE_TIERS.length - 1, sizeLevel));
  for (let i = 1; i <= clamped; i++) {
    total += RIFT_SIZE_TIERS[i].upgradeCost;
  }
  return total;
}

export function computeHardwareRefundValue(sim: DustSimulation): number {
  let total = sim.getWallValue();
  for (const d of sim.drains) {
    total += d.investedCost;
  }
  for (const s of sim.spouts) {
    total += s.investedCost;
  }
  for (const r of sim.rifts) {
    total += r.investedCost;
  }
  return total;
}

export function inspectWallMask(
  rawWalls: Uint8Array | null,
  maxLen: number,
  supportsMagicWalls: boolean,
  supportsStoneWalls = true,
  supportsGrates = false,
  supportsTimberWalls = false,
  supportsGlassWalls = false
): {
  wallCount: number;
  stoneWallCount: number;
  grateWallCount: number;
  magicWallCount: number;
  timberWallCount: number;
  glassWallCount: number;
  wallValue: number;
} {
  let wallCount = 0;
  let stoneWallCount = 0;
  let grateWallCount = 0;
  let magicWallCount = 0;
  let timberWallCount = 0;
  let glassWallCount = 0;
  let wallValue = 0;
  if (!rawWalls) {
    return {
      wallCount,
      stoneWallCount,
      grateWallCount,
      magicWallCount,
      timberWallCount,
      glassWallCount,
      wallValue,
    };
  }
  const len = Math.min(maxLen, rawWalls.length);
  for (let i = 0; i < len; i++) {
    const rawW = rawWalls[i];
    if (rawW === 0) continue;
    const isMagic =
      supportsMagicWalls &&
      (rawW === WallType.MAGIC_RED ||
        rawW === WallType.MAGIC_BLUE ||
        rawW === WallType.MAGIC_GOLD);
    const isGrate = supportsGrates && rawW === WallType.GRATE;
    const isTimber = supportsTimberWalls && rawW === WallType.TIMBER;
    const isGlass = supportsGlassWalls && rawW === WallType.GLASS;
    if (isMagic) {
      wallCount++;
      magicWallCount++;
      wallValue += getWallCellCost(rawW);
    } else if (isGrate) {
      wallCount++;
      grateWallCount++;
      wallValue += getWallCellCost(WallType.GRATE);
    } else if (isTimber) {
      wallCount++;
      timberWallCount++;
      wallValue += getWallCellCost(WallType.TIMBER);
    } else if (isGlass) {
      wallCount++;
      glassWallCount++;
      wallValue += getWallCellCost(WallType.GLASS);
    } else if (supportsStoneWalls) {
      wallCount++;
      stoneWallCount++;
      wallValue += getWallCellCost(WallType.STONE);
    }
  }
  return {
    wallCount,
    stoneWallCount,
    grateWallCount,
    magicWallCount,
    timberWallCount,
    glassWallCount,
    wallValue,
  };
}

export function inspectCellMask(
  rawCells: Uint8Array | null,
  rawWalls: Uint8Array | null,
  maxLen: number,
  world: WorldDef
): {
  cellCount: number;
  cellValue: number;
} {
  let cellCount = 0;
  let cellValue = 0;
  if (!rawCells) {
    return { cellCount, cellValue };
  }
  const len = Math.min(maxLen, rawCells.length);
  const matCount = world.materialCount;
  const materials = world.materials;
  for (let i = 0; i < len; i++) {
    const mat = rawCells[i];
    if (mat === 0 || mat >= matCount) continue;
    if (
      rawWalls !== null &&
      i < rawWalls.length &&
      (rawWalls[i] === WallType.STONE ||
        rawWalls[i] === WallType.TIMBER ||
        rawWalls[i] === WallType.GLASS)
    ) {
      continue;
    }
    const def = materials[mat];
    if (!def) continue;
    cellCount++;
    cellValue += def.sellValue;
  }
  return { cellCount, cellValue };
}

export function computeBlueprintCost(
  wallCountOrValue: number,
  iceCount: number,
  drains: DrainNode[],
  spouts: SpoutNode[],
  world: WorldDef = WORLD_1_DEF,
  explicitWallValue?: number,
  rifts: RiftNode[] = [],
  explicitCellValue?: number
): number {
  const dividerId = world.blueprintDividerMaterialId;
  const dividerUnitCost =
    dividerId !== null ? (world.materials[dividerId]?.buyCost ?? 0) : 0;
  const wallTotal =
    explicitWallValue !== undefined
      ? explicitWallValue
      : wallCountOrValue * WALL_COST;
  const cellTotal =
    explicitCellValue !== undefined
      ? explicitCellValue
      : iceCount * dividerUnitCost;
  let total = wallTotal + cellTotal;
  for (const d of drains) {
    total += computeDrainInvestedCost(d.sizeLevel);
  }
  for (const s of spouts) {
    total += computeSpoutInvestedCost(s.throughputLevel);
  }
  for (const rf of rifts) {
    total += computeRiftInvestedCost(rf.sizeLevel);
  }
  return total;
}

/**
 * Captures the entire grid (all cells, Stone/Magic Walls, Drains, Spouts, Rifts,
 * and Magic Gate configs). Cell values are priced at exact sellValue so loading
 * strictly conserves net worth (zero dollars created or destroyed).
 */
export function captureBlueprint(
  sim: DustSimulation,
  workspaceLevel: number,
  slotIndex: number,
  name: string
): ReactorBlueprint {
  const world = sim.world;
  const len = sim.width * sim.height;

  const wallStats = inspectWallMask(
    sim.walls,
    len,
    world.supportsMagicWalls,
    world.supportsStoneWalls,
    world.supportsGrates,
    world.supportsTimberWalls,
    world.supportsGlassWalls
  );
  const cellStats = inspectCellMask(sim.cells, sim.walls, len, world);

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
  const rifts: RiftNode[] = sim.rifts.map((rf) => ({
    ...rf,
    filter: { ...rf.filter },
    materialFilter: rf.materialFilter ? [...rf.materialFilter] : undefined,
    paused: Boolean(rf.paused),
    investedCost: computeRiftInvestedCost(rf.sizeLevel),
  }));

  const totalCost = computeBlueprintCost(
    wallStats.wallCount,
    0,
    drains,
    spouts,
    world,
    wallStats.wallValue,
    rifts,
    cellStats.cellValue
  );

  return {
    slotIndex,
    name: name.trim() || `Blueprint ${slotIndex + 1}`,
    workspaceLevel,
    size: sim.width,
    wallsBase64: wallStats.wallCount > 0 ? encodeUint8Base64(sim.walls) : '',
    gridBase64: cellStats.cellCount > 0 ? encodeUint8Base64(sim.cells) : '',
    cellCount: cellStats.cellCount,
    cellValue: cellStats.cellValue,
    iceBase64: '',
    wallCount: wallStats.wallCount,
    stoneWallCount: wallStats.stoneWallCount,
    grateWallCount: wallStats.grateWallCount,
    magicWallCount: wallStats.magicWallCount,
    timberWallCount: wallStats.timberWallCount,
    glassWallCount: wallStats.glassWallCount,
    wallValue: wallStats.wallValue,
    iceCount: 0,
    drains,
    spouts,
    rifts: rifts.length > 0 ? rifts : undefined,
    magicGates: world.supportsMagicWalls
      ? [
          { ...sim.magicGates[0] },
          { ...sim.magicGates[1] },
          { ...sim.magicGates[2] },
        ]
      : undefined,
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
  const world = sim.world;

  if (bp.workspaceLevel > maxWorkspaceLevel) {
    const reqTier = world.workspaceTiers[bp.workspaceLevel];
    return {
      ok: false,
      reason: `Requires ${reqTier?.size ?? bp.size}×${reqTier?.size ?? bp.size} workspace`,
    };
  }

  const stoneCount =
    bp.stoneWallCount ??
    (bp.magicWallCount ||
    bp.grateWallCount ||
    bp.timberWallCount ||
    bp.glassWallCount
      ? bp.wallCount -
        (bp.magicWallCount ?? 0) -
        (bp.grateWallCount ?? 0) -
        (bp.timberWallCount ?? 0) -
        (bp.glassWallCount ?? 0)
      : bp.wallCount);
  const grateCount = bp.grateWallCount ?? 0;
  const magicCount = bp.magicWallCount ?? 0;
  const timberCount = bp.timberWallCount ?? 0;
  const glassCount = bp.glassWallCount ?? 0;

  if (magicCount > 0) {
    if (phase < MAGIC_WALL_UNLOCK_PHASE) {
      return { ok: false, reason: `Requires Phase ${MAGIC_WALL_UNLOCK_PHASE} (Magic Walls)` };
    }
    if (bp.wallsBase64) {
      const rawWalls = decodeUint8Base64(bp.wallsBase64);
      for (const meta of MAGIC_WALL_META) {
        if (phase < meta.unlockPhase && rawWalls.includes(meta.wallType)) {
          return {
            ok: false,
            reason: `Requires Phase ${meta.unlockPhase} (${meta.name})`,
          };
        }
      }
    }
  }
  if (grateCount > 0 && !world.supportsGrates) {
    return { ok: false, reason: 'Grates are not available in this world' };
  }
  if (grateCount > 0 && phase < GRATE_UNLOCK_PHASE) {
    return { ok: false, reason: `Requires Phase ${GRATE_UNLOCK_PHASE} (Grates)` };
  }
  if (timberCount > 0 && !world.supportsTimberWalls) {
    return { ok: false, reason: 'Timber Walls are not available in this world' };
  }
  if (timberCount > 0 && phase < TIMBER_UNLOCK_PHASE) {
    return { ok: false, reason: `Requires Phase ${TIMBER_UNLOCK_PHASE} (Timber Walls)` };
  }
  if (glassCount > 0 && !world.supportsGlassWalls) {
    return { ok: false, reason: 'Greenhouse Glass is not available in this world' };
  }
  if (glassCount > 0 && phase < GLASS_UNLOCK_PHASE) {
    return { ok: false, reason: `Requires Phase ${GLASS_UNLOCK_PHASE} (Greenhouse Glass)` };
  }
  if (bp.drains.length > 0 && phase < DRAIN_UNLOCK_PHASE) {
    return { ok: false, reason: `Requires Phase ${DRAIN_UNLOCK_PHASE} (Drains)` };
  }
  if (stoneCount > 0 && !world.supportsStoneWalls) {
    return { ok: false, reason: 'Regular walls are not available in this world' };
  }
  if (stoneCount > 0 && phase < WALL_UNLOCK_PHASE) {
    return { ok: false, reason: `Requires Phase ${WALL_UNLOCK_PHASE} (Walls)` };
  }
  if (bp.spouts.length > 0 && phase < SPOUT_UNLOCK_PHASE) {
    return { ok: false, reason: `Requires Phase ${SPOUT_UNLOCK_PHASE} (Spouts)` };
  }
  const riftCount = bp.rifts?.length ?? 0;
  if (riftCount > 0 && !world.supportsRifts) {
    return { ok: false, reason: 'Arcane Rifts are not available in this world' };
  }
  if (riftCount > 0 && phase < RIFT_UNLOCK_PHASE) {
    return { ok: false, reason: `Requires Phase ${RIFT_UNLOCK_PHASE} (Arcane Rifts)` };
  }

  const unlockedMats = getWorldUnlockedMaterialsForPhase(world, phase);
  if (bp.iceCount > 0 && world.blueprintDividerMaterialId !== null) {
    if (!unlockedMats.has(world.blueprintDividerMaterialId)) {
      const divName = world.materials[world.blueprintDividerMaterialId]?.name ?? 'Ice';
      return { ok: false, reason: `Requires Phase 2 (${divName})` };
    }
  }
  for (const s of bp.spouts) {
    const isStockpileCrop =
      world.supportsStockpile && world.stockpileMaterialIds.includes(s.materialId);
    if (!unlockedMats.has(s.materialId) && !isStockpileCrop) {
      const matName = world.materials[s.materialId]?.name ?? 'material';
      return {
        ok: false,
        reason: `Requires ${matName} unlocked`,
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
 * 3) Restores Walls (Stone & Magic), Magic Gate configs, Drains, Spouts, and divider cells
 */
export function applyBlueprint(
  sim: DustSimulation,
  bp: ReactorBlueprint
): BlueprintApplyResult {
  const world = sim.world;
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
  const canonicalRifts: RiftNode[] = (bp.rifts ?? []).map((rf, i) => ({
    ...rf,
    id: i + 1,
    filter: { ...rf.filter },
    materialFilter: rf.materialFilter ? [...rf.materialFilter] : undefined,
    paused: Boolean(rf.paused),
    investedCost: computeRiftInvestedCost(rf.sizeLevel),
  }));

  sim.loadHardware(
    rawWalls,
    canonicalDrains,
    canonicalSpouts,
    bp.magicGates,
    canonicalRifts
  );

  let placedDivider = 0;
  let placedCellValue: number | undefined = undefined;
  const dividerId = world.blueprintDividerMaterialId;
  if (bp.gridBase64 !== undefined) {
    placedCellValue = 0;
    if (bp.gridBase64) {
      const rawCells = decodeUint8Base64(bp.gridBase64);
      const len = Math.min(sim.width * sim.height, rawCells.length);
      const matCount = world.materialCount;
      for (let i = 0; i < len; i++) {
        const mat = rawCells[i];
        if (
          mat > 0 &&
          mat < matCount &&
          sim.walls[i] !== WallType.STONE &&
          sim.walls[i] !== WallType.TIMBER &&
          sim.walls[i] !== WallType.GLASS
        ) {
          const def = world.materials[mat];
          if (!def) continue;
          sim.setCell(i, mat);
          placedCellValue += def.sellValue;
        }
      }
    }
  } else if (bp.iceBase64 && dividerId !== null) {
    const rawIce = decodeUint8Base64(bp.iceBase64);
    const len = Math.min(sim.width * sim.height, rawIce.length);
    for (let i = 0; i < len; i++) {
      if (rawIce[i] !== 0 && sim.walls[i] !== WallType.STONE) {
        sim.setCell(i, dividerId);
        placedDivider++;
      }
    }
  }

  const exactCost = computeBlueprintCost(
    sim.getWallCount(),
    placedDivider,
    sim.drains,
    sim.spouts,
    world,
    sim.getWallValue(),
    sim.rifts,
    placedCellValue
  );

  return {
    looseSoldValue: sold.totalValue,
    looseSoldParticles: sold.particlesSold,
    hardwareRefunded,
    blueprintCost: exactCost,
    netMoneyDelta: sold.totalValue + hardwareRefunded - exactCost,
  };
}
