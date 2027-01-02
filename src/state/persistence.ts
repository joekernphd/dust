import {
  BLUEPRINT_SLOT_COUNT,
  ReactorBlueprint,
  computeBlueprintCost,
  computeDrainInvestedCost,
  computeRiftInvestedCost,
  computeSpoutInvestedCost,
  decodeUint8Base64,
  encodeUint8Base64,
  inspectCellMask,
  inspectWallMask,
} from '../engine/blueprints';
import {
  DRAIN_SIZE_TIERS,
  DrainNode,
  MagicGateConfig,
  MagicGateMode,
  RIFT_SIZE_TIERS,
  RiftNode,
  SPOUT_THROUGHPUT_TIERS,
  SpoutNode,
  WALL_COST,
  WallType,
  createDefaultMagicGates,
} from '../engine/hardware';
import { MaterialId } from '../engine/materials';
import { WORLD_1_DEF } from '../engine/world1';
import { DEFAULT_WORLD_ID, WORLDS, WORLD_ORDER, isWorldId } from '../engine/worldRegistry';
import {
  CellMaterialId,
  WorldDef,
  WorldId,
  getWorldUnlockedMaterialsForPhase,
  getWorldValidSpoutMaterials,
} from '../engine/worlds';

const STORAGE_KEY_V1 = 'dust_game_save_v1';
const STORAGE_KEY_V2 = 'dust_game_save_v2';
const LEGACY_W1_ICE_ID = 17;
const LEGACY_W1_ICE_REFUND = 30;

export interface SavedWorldState {
  /** Per-world material schema version for lossless backwards-compatible migrations */
  schemaVersion?: number;
  money: number;
  lifetimeEarned: number;
  totalSoldParticles: number;
  phase: number;
  workspaceLevel: number;
  maxWorkspaceLevel: number;
  brushLevel: number;
  unlockedMaterials: CellMaterialId[];
  discoveredMaterials: CellMaterialId[];
  discoveredRecipes: string[];
  pinnedRecipes: string[];
  sellFilter: { base: boolean; intermediate: boolean; keystone: boolean };
  sellMaterialFilter?: CellMaterialId[];
  sellHardwareFilter: { drain: boolean; spout: boolean; wall: boolean; rift: boolean };
  gridWidth: number;
  gridHeight: number;
  gridBase64: string;
  wallsBase64: string;
  drains: DrainNode[];
  spouts: SpoutNode[];
  rifts?: RiftNode[];
  magicGates: [MagicGateConfig, MagicGateConfig, MagicGateConfig];
  /** Harvested Layer-1 crop stockpile counts (World 3; safe empty default for legacy saves) */
  stockpile?: Record<number, number>;
  blueprints: Array<ReactorBlueprint | null>;
}

/** Legacy v1 save shape kept for backwards-compatible loading and tests */
export interface SavedGameState extends SavedWorldState {
  version: 1;
  wideMode: boolean;
}

export interface SavedAppState {
  version: 2;
  activeWorld: WorldId;
  unlockedWorlds: WorldId[];
  wideMode: boolean;
  showGrid?: boolean;
  snappingEnabled?: boolean;
  leftyMode?: boolean;
  soundEnabled?: boolean;
  soundVolume?: number;
  worlds: Record<WorldId, SavedWorldState>;
}

export function encodeGrid(cells: Uint8Array): string {
  return encodeUint8Base64(cells);
}

export function decodeGrid(base64: string): Uint8Array {
  return decodeUint8Base64(base64);
}

export function saveGame(state: SavedGameState): void {
  try {
    localStorage.setItem(STORAGE_KEY_V1, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function saveMultiWorldGame(state: SavedAppState): void {
  try {
    localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function inferLegacyPhase(
  unlockedMaterials: CellMaterialId[],
  workspaceLevel: number,
  brushLevel: number
): number {
  let inferred = 0;
  if (
    unlockedMaterials.includes(MaterialId.WATER) ||
    workspaceLevel >= 1 ||
    brushLevel >= 1
  ) {
    inferred = Math.max(inferred, 1);
  }
  if (
    unlockedMaterials.includes(MaterialId.MAGMA) ||
    unlockedMaterials.includes(LEGACY_W1_ICE_ID) ||
    workspaceLevel >= 2 ||
    brushLevel >= 2
  ) {
    inferred = Math.max(inferred, 2);
  }
  if (
    unlockedMaterials.includes(MaterialId.SALT) ||
    workspaceLevel >= 3 ||
    brushLevel >= 3
  ) {
    inferred = Math.max(inferred, 3);
  }
  if (
    unlockedMaterials.includes(MaterialId.CARBON) ||
    workspaceLevel >= 4 ||
    brushLevel >= 4
  ) {
    inferred = Math.max(inferred, 4);
  }
  return inferred;
}

function sanitizeMagicGates(
  raw: unknown
): [MagicGateConfig, MagicGateConfig, MagicGateConfig] {
  const defaults = createDefaultMagicGates();
  if (!Array.isArray(raw)) return defaults;
  return [0, 1, 2].map((i) => {
    const item = raw[i];
    if (!item || typeof item !== 'object') return defaults[i];
    const obj = item as Partial<MagicGateConfig>;
    const mode: MagicGateMode = obj.mode === 'open' ? 'open' : 'closed';
    return { mode };
  }) as [MagicGateConfig, MagicGateConfig, MagicGateConfig];
}

function sanitizeRifts(raw: unknown, world: WorldDef): RiftNode[] {
  if (!world.supportsRifts || !Array.isArray(raw)) return [];
  return raw
    .filter(
      (rf): rf is RiftNode =>
        typeof rf === 'object' &&
        rf !== null &&
        typeof rf.inX === 'number' &&
        typeof rf.inY === 'number' &&
        typeof rf.outX === 'number' &&
        typeof rf.outY === 'number'
    )
    .map((rf, idx) => {
      const sizeLevel = Math.max(
        0,
        Math.min(RIFT_SIZE_TIERS.length - 1, Number(rf.sizeLevel) || 0)
      );
      return {
        id: Number(rf.id) || idx + 1,
        inX: Math.floor(rf.inX),
        inY: Math.floor(rf.inY),
        outX: Math.floor(rf.outX),
        outY: Math.floor(rf.outY),
        sizeLevel,
        filter: {
          base: rf.filter ? Boolean(rf.filter.base) : true,
          intermediate: rf.filter ? Boolean(rf.filter.intermediate) : true,
          keystone: rf.filter ? Boolean(rf.filter.keystone) : true,
        },
        materialFilter: Array.isArray(rf.materialFilter)
          ? Array.from(
              new Set(
                rf.materialFilter.filter(
                  (id): id is CellMaterialId =>
                    typeof id === 'number' && id > 0 && id < world.materialCount
                )
              )
            )
          : undefined,
        paused: Boolean(rf.paused),
        investedCost: computeRiftInvestedCost(sizeLevel),
      };
    });
}

export function getWorldSchemaVersion(world: WorldDef): number {
  return world.id === 'world3' ? 2 : 1;
}

/** Remaps legacy World 3 v1 material IDs (which had ANCIENT_SAP = 10) to v2 IDs */
function remapLegacyW3MaterialId(id: number): number {
  if (id === 10) return 10; // retired ANCIENT_SAP -> VITAL_SAP
  if (id >= 11 && id <= 18) return id - 1;
  return id;
}

export function createEmptyWorldState(world: WorldDef): SavedWorldState {
  const starterSize = world.workspaceTiers[0].size;
  const starterMat = world.starterMaterialId;
  return {
    schemaVersion: getWorldSchemaVersion(world),
    money: 0,
    lifetimeEarned: 0,
    totalSoldParticles: 0,
    phase: 0,
    workspaceLevel: 0,
    maxWorkspaceLevel: 0,
    brushLevel: 0,
    unlockedMaterials: [starterMat],
    discoveredMaterials: [starterMat],
    discoveredRecipes: [],
    pinnedRecipes: [],
    sellFilter: { base: true, intermediate: true, keystone: true },
    sellHardwareFilter: { drain: false, spout: false, wall: false, rift: false },
    gridWidth: starterSize,
    gridHeight: starterSize,
    gridBase64: '',
    wallsBase64: '',
    drains: [],
    spouts: [],
    rifts: [],
    magicGates: createDefaultMagicGates(),
    stockpile: {},
    blueprints: Array.from({ length: BLUEPRINT_SLOT_COUNT }, () => null),
  };
}

export function createAllEmptyWorldStates(): Record<WorldId, SavedWorldState> {
  const out = {} as Record<WorldId, SavedWorldState>;
  for (const id of WORLD_ORDER) {
    out[id] = createEmptyWorldState(WORLDS[id]);
  }
  return out;
}

export function sanitizeWorldState(
  parsed: Partial<SavedWorldState> | null | undefined,
  world: WorldDef
): SavedWorldState {
  if (!parsed || typeof parsed !== 'object') {
    return createEmptyWorldState(world);
  }

  const currentSchemaVersion = getWorldSchemaVersion(world);
  const needsLegacyW3Remap =
    world.id === 'world3' && (Number(parsed.schemaVersion) || 1) < 2;
  const mapMatId = (id: number): number =>
    needsLegacyW3Remap ? remapLegacyW3MaterialId(id) : id;

  const validSpoutMats = getWorldValidSpoutMaterials(world);
  const starterMat = world.starterMaterialId;
  const sanitizeSpoutMat = (matId: unknown): CellMaterialId => {
    if (typeof matId !== 'number') return starterMat;
    const mapped = mapMatId(matId);
    return validSpoutMats.has(mapped) ? mapped : starterMat;
  };

  const workspaceLevel = Math.max(
    0,
    Math.min(world.workspaceTiers.length - 1, Number(parsed.workspaceLevel) || 0)
  );
  const maxWorkspaceLevel = Math.max(
    workspaceLevel,
    Math.min(
      world.workspaceTiers.length - 1,
      typeof parsed.maxWorkspaceLevel === 'number'
        ? Math.floor(parsed.maxWorkspaceLevel)
        : workspaceLevel
    )
  );
  const brushLevel = Math.max(
    0,
    Math.min(world.brushTiers.length - 1, Number(parsed.brushLevel) || 0)
  );

  const legacyUnlocked = Array.isArray(parsed.unlockedMaterials)
    ? Array.from(new Set([starterMat, ...parsed.unlockedMaterials]))
    : [starterMat];

  const phase =
    typeof parsed.phase === 'number' && Number.isFinite(parsed.phase)
      ? Math.max(0, Math.min(world.phases.length - 1, Math.floor(parsed.phase)))
      : world.id === 'world1'
        ? inferLegacyPhase(legacyUnlocked, workspaceLevel, brushLevel)
        : 0;

  const unlockedMaterials = Array.from(
    getWorldUnlockedMaterialsForPhase(world, phase)
  );
  const expectedSize = world.workspaceTiers[workspaceLevel].size;

  const discoveredMaterials = Array.isArray(parsed.discoveredMaterials)
    ? Array.from(
        new Set([
          starterMat,
          ...unlockedMaterials,
          ...parsed.discoveredMaterials
            .filter((id): id is CellMaterialId => typeof id === 'number')
            .map(mapMatId)
            .filter((id) => id > 0 && id < world.materialCount),
        ])
      )
    : [...unlockedMaterials];

  const validRecipeIds = new Set(world.reactions.map((r) => r.id));
  const discoveredRecipes = Array.isArray(parsed.discoveredRecipes)
    ? Array.from(
        new Set(
          parsed.discoveredRecipes.filter(
            (id): id is string => typeof id === 'string' && validRecipeIds.has(id)
          )
        )
      )
    : world.reactions
        .filter(
          (r) =>
            !r.transformOnly &&
            r.kind !== 'drop-charge' &&
            r.kind !== 'aura' &&
            discoveredMaterials.includes(r.product)
        )
        .map((r) => r.id);

  const drains: DrainNode[] = Array.isArray(parsed.drains)
    ? parsed.drains
        .filter(
          (d): d is DrainNode =>
            typeof d === 'object' &&
            d !== null &&
            typeof d.id === 'number' &&
            typeof d.x === 'number' &&
            typeof d.y === 'number'
        )
        .map((d) => {
          const sizeLevel = Math.max(
            0,
            Math.min(DRAIN_SIZE_TIERS.length - 1, Number(d.sizeLevel) || 0)
          );
          return {
            id: d.id,
            x: Math.floor(d.x),
            y: Math.floor(d.y),
            sizeLevel,
            filter: {
              base: Boolean(d.filter?.base),
              intermediate: Boolean(d.filter?.intermediate),
              keystone: Boolean(d.filter?.keystone),
            },
            materialFilter: Array.isArray(d.materialFilter)
              ? Array.from(
                  new Set(
                    d.materialFilter
                      .filter((id): id is CellMaterialId => typeof id === 'number')
                      .map(mapMatId)
                      .filter((id) => id > 0 && id < world.materialCount)
                  )
                )
              : undefined,
            investedCost: computeDrainInvestedCost(sizeLevel),
          };
        })
    : [];

  const spouts: SpoutNode[] = Array.isArray(parsed.spouts)
    ? parsed.spouts
        .filter(
          (s): s is SpoutNode =>
            typeof s === 'object' &&
            s !== null &&
            typeof s.id === 'number' &&
            typeof s.x === 'number' &&
            typeof s.y === 'number'
        )
        .map((s) => {
          const throughputLevel = Math.max(
            0,
            Math.min(
              SPOUT_THROUGHPUT_TIERS.length - 1,
              Number(s.throughputLevel) || 0
            )
          );
          return {
            id: s.id,
            x: Math.floor(s.x),
            y: Math.floor(s.y),
            materialId: sanitizeSpoutMat(s.materialId),
            throughputLevel,
            cooldown: 0,
            paused: Boolean(s.paused),
            investedCost: computeSpoutInvestedCost(throughputLevel),
          };
        })
    : [];

  const rifts: RiftNode[] = sanitizeRifts(parsed.rifts, world);

  const blueprints: Array<ReactorBlueprint | null> = Array.from(
    { length: BLUEPRINT_SLOT_COUNT },
    (_, idx) => {
      const rawBp = Array.isArray(parsed.blueprints) ? parsed.blueprints[idx] : null;
      if (!rawBp || typeof rawBp !== 'object') return null;
      const bpWsLevel = Math.max(
        0,
        Math.min(world.workspaceTiers.length - 1, Number(rawBp.workspaceLevel) || 0)
      );
      const bpDrains: DrainNode[] = Array.isArray(rawBp.drains)
        ? rawBp.drains
            .filter(
              (d): d is DrainNode =>
                typeof d === 'object' &&
                d !== null &&
                typeof d.x === 'number' &&
                typeof d.y === 'number'
            )
            .map((d, i) => {
              const sizeLevel = Math.max(
                0,
                Math.min(DRAIN_SIZE_TIERS.length - 1, Number(d.sizeLevel) || 0)
              );
              return {
                id: Number(d.id) || i + 1,
                x: Math.floor(d.x),
                y: Math.floor(d.y),
                sizeLevel,
                filter: {
                  base: Boolean(d.filter?.base),
                  intermediate: Boolean(d.filter?.intermediate),
                  keystone: Boolean(d.filter?.keystone),
                },
                materialFilter: Array.isArray(d.materialFilter)
                  ? Array.from(
                      new Set(
                        d.materialFilter
                          .filter((id): id is CellMaterialId => typeof id === 'number')
                          .map(mapMatId)
                          .filter((id) => id > 0 && id < world.materialCount)
                      )
                    )
                  : undefined,
                investedCost: computeDrainInvestedCost(sizeLevel),
              };
            })
        : [];
      const bpSpouts: SpoutNode[] = Array.isArray(rawBp.spouts)
        ? rawBp.spouts
            .filter(
              (s): s is SpoutNode =>
                typeof s === 'object' &&
                s !== null &&
                typeof s.x === 'number' &&
                typeof s.y === 'number'
            )
            .map((s, i) => {
              const throughputLevel = Math.max(
                0,
                Math.min(
                  SPOUT_THROUGHPUT_TIERS.length - 1,
                  Number(s.throughputLevel) || 0
                )
              );
              return {
                id: Number(s.id) || i + 1,
                x: Math.floor(s.x),
                y: Math.floor(s.y),
                materialId: sanitizeSpoutMat(s.materialId),
                throughputLevel,
                cooldown: 0,
                paused: Boolean(s.paused),
                investedCost: computeSpoutInvestedCost(throughputLevel),
              };
            })
        : [];

      const bpSize = world.workspaceTiers[bpWsLevel].size;
      const bpLen = bpSize * bpSize;
      let wallsBase64 = typeof rawBp.wallsBase64 === 'string' ? rawBp.wallsBase64 : '';
      const iceBase64 = typeof rawBp.iceBase64 === 'string' ? rawBp.iceBase64 : '';

      const rawWalls = wallsBase64 ? decodeUint8Base64(wallsBase64) : null;
      if (rawWalls) {
        let stripped = false;
        const wLen = Math.min(bpLen, rawWalls.length);
        for (let i = 0; i < wLen; i++) {
          const rw = rawWalls[i];
          if (rw === 0) continue;
          const keepMagic =
            world.supportsMagicWalls &&
            (rw === WallType.MAGIC_RED ||
              rw === WallType.MAGIC_BLUE ||
              rw === WallType.MAGIC_GOLD);
          const keepGrate = world.supportsGrates && rw === WallType.GRATE;
          const keepStone = world.supportsStoneWalls && rw === WallType.STONE;
          const keepTimber = world.supportsTimberWalls && rw === WallType.TIMBER;
          const keepGlass = world.supportsGlassWalls && rw === WallType.GLASS;
          if (!keepMagic && !keepGrate && !keepStone && !keepTimber && !keepGlass) {
            rawWalls[i] = 0;
            stripped = true;
          }
        }
        if (stripped) {
          wallsBase64 = encodeUint8Base64(rawWalls);
        }
      }
      const wallStats = inspectWallMask(
        rawWalls,
        bpLen,
        world.supportsMagicWalls,
        world.supportsStoneWalls,
        world.supportsGrates,
        world.supportsTimberWalls,
        world.supportsGlassWalls
      );

      const hasGridField = typeof rawBp.gridBase64 === 'string';
      let gridBase64 = hasGridField ? rawBp.gridBase64! : undefined;
      const rawCells = gridBase64 ? decodeUint8Base64(gridBase64) : null;
      if (rawCells && needsLegacyW3Remap) {
        let remapped = false;
        const cLen = Math.min(bpLen, rawCells.length);
        for (let i = 0; i < cLen; i++) {
          const v = rawCells[i];
          if (v === 0) continue;
          const next = remapLegacyW3MaterialId(v);
          if (next !== v) {
            rawCells[i] = next;
            remapped = true;
          }
        }
        if (remapped) {
          gridBase64 = encodeUint8Base64(rawCells);
        }
      }
      const cellStats = hasGridField
        ? inspectCellMask(rawCells, rawWalls, bpLen, world)
        : null;

      const rawIce = !hasGridField && iceBase64 ? decodeUint8Base64(iceBase64) : null;
      let iceCount = 0;
      if (rawIce && world.blueprintDividerMaterialId !== null) {
        const iLen = Math.min(bpLen, rawIce.length);
        for (let i = 0; i < iLen; i++) {
          const isStoneWall =
            rawWalls !== null &&
            i < rawWalls.length &&
            rawWalls[i] === WallType.STONE;
          if (rawIce[i] !== 0 && !isStoneWall) iceCount++;
        }
      }

      const bpRifts: RiftNode[] = sanitizeRifts(rawBp.rifts, world);

      return {
        slotIndex: idx,
        name:
          typeof rawBp.name === 'string' && rawBp.name.trim()
            ? rawBp.name.trim()
            : `Blueprint ${idx + 1}`,
        workspaceLevel: bpWsLevel,
        size: bpSize,
        wallsBase64: wallStats.wallCount > 0 ? wallsBase64 : '',
        ...(hasGridField
          ? {
              gridBase64: cellStats!.cellCount > 0 ? gridBase64 : '',
              cellCount: cellStats!.cellCount,
              cellValue: cellStats!.cellValue,
            }
          : {}),
        iceBase64: !hasGridField && iceCount > 0 ? iceBase64 : '',
        wallCount: wallStats.wallCount,
        stoneWallCount: wallStats.stoneWallCount,
        grateWallCount: wallStats.grateWallCount,
        magicWallCount: wallStats.magicWallCount,
        timberWallCount: wallStats.timberWallCount,
        glassWallCount: wallStats.glassWallCount,
        wallValue: wallStats.wallValue,
        iceCount: hasGridField ? 0 : iceCount,
        drains: bpDrains,
        spouts: bpSpouts,
        rifts: bpRifts.length > 0 ? bpRifts : undefined,
        magicGates: world.supportsMagicWalls
          ? sanitizeMagicGates(rawBp.magicGates)
          : undefined,
        totalCost: computeBlueprintCost(
          wallStats.wallCount,
          hasGridField ? 0 : iceCount,
          bpDrains,
          bpSpouts,
          world,
          wallStats.wallValue,
          bpRifts,
          hasGridField ? cellStats!.cellValue : undefined
        ),
        savedAt: Number(rawBp.savedAt) || Date.now(),
      };
    }
  );

  let sanitizedWallsBase64 =
    typeof parsed.wallsBase64 === 'string' ? parsed.wallsBase64 : '';
  let refundedLegacyHardware = 0;
  if (sanitizedWallsBase64) {
    const decodedWalls = decodeUint8Base64(sanitizedWallsBase64);
    let stripped = false;
    for (let i = 0; i < decodedWalls.length; i++) {
      const rw = decodedWalls[i];
      if (rw === 0) continue;
      const keepMagic =
        world.supportsMagicWalls &&
        (rw === WallType.MAGIC_RED ||
          rw === WallType.MAGIC_BLUE ||
          rw === WallType.MAGIC_GOLD);
      const keepGrate = world.supportsGrates && rw === WallType.GRATE;
      const keepStone = world.supportsStoneWalls && rw === WallType.STONE;
      const keepTimber = world.supportsTimberWalls && rw === WallType.TIMBER;
      const keepGlass = world.supportsGlassWalls && rw === WallType.GLASS;
      if (!keepMagic && !keepGrate && !keepStone && !keepTimber && !keepGlass) {
        decodedWalls[i] = 0;
        refundedLegacyHardware += WALL_COST;
        stripped = true;
      }
    }
    if (stripped) {
      sanitizedWallsBase64 = encodeUint8Base64(decodedWalls);
    }
  }

  const stockpile: Record<number, number> = {};
  if (
    world.supportsStockpile &&
    parsed.stockpile &&
    typeof parsed.stockpile === 'object'
  ) {
    const rawSp = parsed.stockpile as Record<string, unknown>;
    if (needsLegacyW3Remap) {
      for (const [k, rawVal] of Object.entries(rawSp)) {
        const mappedId = remapLegacyW3MaterialId(Number(k));
        if (!world.stockpileMaterialIds.includes(mappedId)) continue;
        const val = Math.floor(Number(rawVal) || 0);
        if (val > 0) {
          stockpile[mappedId] = (stockpile[mappedId] ?? 0) + val;
        }
      }
    } else {
      for (const cropId of world.stockpileMaterialIds) {
        const val = Math.floor(Number(rawSp[cropId] ?? rawSp[String(cropId)]) || 0);
        if (val > 0) {
          stockpile[cropId] = val;
        }
      }
    }
  }

  let sanitizedGridBase64 =
    typeof parsed.gridBase64 === 'string' ? parsed.gridBase64 : '';
  let refundedLegacyIce = 0;
  if (sanitizedGridBase64 && world.id === 'world1') {
    const decodedGrid = decodeUint8Base64(sanitizedGridBase64);
    let strippedIce = false;
    for (let i = 0; i < decodedGrid.length; i++) {
      if (decodedGrid[i] === LEGACY_W1_ICE_ID) {
        decodedGrid[i] = 0;
        refundedLegacyIce += LEGACY_W1_ICE_REFUND;
        strippedIce = true;
      }
    }
    if (strippedIce) {
      sanitizedGridBase64 = encodeUint8Base64(decodedGrid);
    }
  } else if (sanitizedGridBase64 && needsLegacyW3Remap) {
    const decodedGrid = decodeUint8Base64(sanitizedGridBase64);
    let remapped = false;
    for (let i = 0; i < decodedGrid.length; i++) {
      const v = decodedGrid[i];
      if (v === 0) continue;
      const next = remapLegacyW3MaterialId(v);
      if (next !== v) {
        decodedGrid[i] = next;
        remapped = true;
      }
    }
    if (remapped) {
      sanitizedGridBase64 = encodeUint8Base64(decodedGrid);
    }
  }

  return {
    schemaVersion: currentSchemaVersion,
    money:
      Math.max(0, Number(parsed.money) || 0) +
      refundedLegacyHardware +
      refundedLegacyIce,
    lifetimeEarned: Math.max(0, Number(parsed.lifetimeEarned) || 0),
    totalSoldParticles: Math.max(0, Number(parsed.totalSoldParticles) || 0),
    phase,
    workspaceLevel,
    maxWorkspaceLevel,
    brushLevel,
    unlockedMaterials,
    discoveredMaterials,
    discoveredRecipes,
    pinnedRecipes: Array.isArray(parsed.pinnedRecipes)
      ? Array.from(
          new Set(
            parsed.pinnedRecipes.filter(
              (id): id is string => typeof id === 'string' && validRecipeIds.has(id)
            )
          )
        )
      : [],
    sellFilter:
      parsed.sellFilter && typeof parsed.sellFilter === 'object'
        ? {
            base: Boolean(parsed.sellFilter.base),
            intermediate: Boolean(parsed.sellFilter.intermediate),
            keystone: Boolean(parsed.sellFilter.keystone),
          }
        : { base: true, intermediate: true, keystone: true },
    sellMaterialFilter: Array.isArray(parsed.sellMaterialFilter)
      ? Array.from(
          new Set(
            parsed.sellMaterialFilter
              .filter((id): id is number => typeof id === 'number')
              .map(mapMatId)
              .filter(
                (id) =>
                  id > 0 &&
                  id < world.materialCount &&
                  Boolean(world.materials[id])
              )
          )
        )
      : undefined,
    sellHardwareFilter:
      parsed.sellHardwareFilter && typeof parsed.sellHardwareFilter === 'object'
        ? {
            drain: Boolean(parsed.sellHardwareFilter.drain),
            spout: Boolean(parsed.sellHardwareFilter.spout),
            wall: Boolean(parsed.sellHardwareFilter.wall),
            rift: Boolean(parsed.sellHardwareFilter.rift),
          }
        : { drain: false, spout: false, wall: false, rift: false },
    gridWidth: Number(parsed.gridWidth) || expectedSize,
    gridHeight: Number(parsed.gridHeight) || expectedSize,
    gridBase64: sanitizedGridBase64,
    wallsBase64: sanitizedWallsBase64,
    drains,
    spouts,
    rifts,
    magicGates: sanitizeMagicGates(parsed.magicGates),
    stockpile,
    blueprints,
  };
}

/** Legacy v1 loader (also used for migrating older saves and unit tests) */
export function loadGame(): SavedGameState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_V1);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedGameState>;
    if (parsed.version !== 1) return null;
    const world1 = sanitizeWorldState(parsed, WORLD_1_DEF);
    return {
      version: 1,
      wideMode: typeof parsed.wideMode === 'boolean' ? parsed.wideMode : true,
      ...world1,
    };
  } catch {
    return null;
  }
}

/**
 * Parses and sanitizes an exported or stored save JSON string.
 * Supports both v2 multi-world saves and legacy v1 single-world saves.
 * Returns null if the JSON is malformed or unrecognized.
 */
export function parseSavedAppStateJson(raw: string): SavedAppState | null {
  try {
    const parsed = JSON.parse(raw) as Partial<SavedAppState> & Partial<SavedGameState>;
    if (!parsed || typeof parsed !== 'object') return null;

    if (parsed.version === 2 && parsed.worlds && typeof parsed.worlds === 'object') {
      const unlockedSet = new Set<WorldId>([DEFAULT_WORLD_ID]);
      if (Array.isArray(parsed.unlockedWorlds)) {
        for (const id of parsed.unlockedWorlds) {
          if (isWorldId(id)) {
            unlockedSet.add(id);
          }
        }
      }
      const unlockedWorlds = Array.from(unlockedSet);
      const activeWorld: WorldId =
        isWorldId(parsed.activeWorld) && unlockedSet.has(parsed.activeWorld)
          ? parsed.activeWorld
          : DEFAULT_WORLD_ID;
      const worlds = {} as Record<WorldId, SavedWorldState>;
      for (const id of WORLD_ORDER) {
        worlds[id] = sanitizeWorldState(parsed.worlds[id], WORLDS[id]);
      }
      return {
        version: 2,
        activeWorld,
        unlockedWorlds,
        wideMode: typeof parsed.wideMode === 'boolean' ? parsed.wideMode : true,
        showGrid: typeof parsed.showGrid === 'boolean' ? parsed.showGrid : true,
        snappingEnabled:
          typeof parsed.snappingEnabled === 'boolean' ? parsed.snappingEnabled : true,
        leftyMode:
          typeof parsed.leftyMode === 'boolean' ? parsed.leftyMode : false,
        soundEnabled:
          typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
        soundVolume:
          typeof parsed.soundVolume === 'number' && Number.isFinite(parsed.soundVolume)
            ? Math.max(0, Math.min(1, parsed.soundVolume))
            : 0.7,
        worlds,
      };
    }

    if (parsed.version === 1) {
      const world1 = sanitizeWorldState(parsed, WORLD_1_DEF);
      const worlds = createAllEmptyWorldStates();
      worlds[DEFAULT_WORLD_ID] = world1;
      return {
        version: 2,
        activeWorld: DEFAULT_WORLD_ID,
        unlockedWorlds: [DEFAULT_WORLD_ID],
        wideMode: typeof parsed.wideMode === 'boolean' ? parsed.wideMode : true,
        showGrid: true,
        snappingEnabled: true,
        leftyMode: false,
        soundEnabled: true,
        soundVolume: 0.7,
        worlds,
      };
    }

    return null;
  } catch {
    return null;
  }
}

export function exportSavedGameJson(state: SavedAppState): string {
  return JSON.stringify(state);
}

/** Multi-world v2 loader with seamless automatic migration from v1 saves */
export function loadMultiWorldGame(): SavedAppState | null {
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsed = parseSavedAppStateJson(rawV2);
      if (parsed) return parsed;
    }
  } catch {
    // Fall through to legacy v1 migration
  }

  const legacy = loadGame();
  if (!legacy) return null;
  const { version: _v, wideMode, ...world1State } = legacy;
  const worlds = createAllEmptyWorldStates();
  worlds[DEFAULT_WORLD_ID] = world1State;
  return {
    version: 2,
    activeWorld: DEFAULT_WORLD_ID,
    unlockedWorlds: [DEFAULT_WORLD_ID],
    wideMode,
    worlds,
  };
}

export function clearSavedGame(): void {
  try {
    localStorage.removeItem(STORAGE_KEY_V1);
    localStorage.removeItem(STORAGE_KEY_V2);
  } catch {
    // Ignore
  }
}
