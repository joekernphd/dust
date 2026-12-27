import {
  BLUEPRINT_SLOT_COUNT,
  ReactorBlueprint,
  computeBlueprintCost,
  computeDrainInvestedCost,
  computeSpoutInvestedCost,
} from '../engine/blueprints';
import {
  DRAIN_BASE_COST,
  DRAIN_SIZE_TIERS,
  DrainNode,
  SPOUT_BASE_COST,
  SPOUT_THROUGHPUT_TIERS,
  SpoutNode,
} from '../engine/hardware';
import { MATERIAL_COUNT, MaterialId } from '../engine/materials';
import { REACTIONS } from '../engine/reactions';
import {
  BRUSH_TIERS,
  PHASE_TIERS,
  WORKSPACE_TIERS,
  getUnlockedMaterialsForPhase,
} from '../engine/upgrades';

const STORAGE_KEY = 'dust_game_save_v1';

export interface SavedGameState {
  version: 1;
  money: number;
  lifetimeEarned: number;
  totalSoldParticles: number;
  phase: number;
  workspaceLevel: number;
  maxWorkspaceLevel: number;
  brushLevel: number;
  unlockedMaterials: MaterialId[];
  discoveredMaterials: MaterialId[];
  discoveredRecipes: string[];
  pinnedRecipes: string[];
  sellFilter: { base: boolean; intermediate: boolean; keystone: boolean };
  sellHardwareFilter: { drain: boolean; spout: boolean; wall: boolean };
  wideMode: boolean;
  gridWidth: number;
  gridHeight: number;
  gridBase64: string;
  wallsBase64: string;
  drains: DrainNode[];
  spouts: SpoutNode[];
  blueprints: Array<ReactorBlueprint | null>;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeGrid(cells: Uint8Array): string {
  return uint8ToBase64(cells);
}

export function decodeGrid(base64: string): Uint8Array {
  return base64ToUint8(base64);
}

export function saveGame(state: SavedGameState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function inferLegacyPhase(
  unlockedMaterials: MaterialId[],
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
    unlockedMaterials.includes(MaterialId.ICE) ||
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

export function loadGame(): SavedGameState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedGameState>;
    if (parsed.version !== 1) return null;

    const workspaceLevel = Math.max(
      0,
      Math.min(WORKSPACE_TIERS.length - 1, Number(parsed.workspaceLevel) || 0)
    );
    const maxWorkspaceLevel = Math.max(
      workspaceLevel,
      Math.min(
        WORKSPACE_TIERS.length - 1,
        typeof parsed.maxWorkspaceLevel === 'number'
          ? Math.floor(parsed.maxWorkspaceLevel)
          : workspaceLevel
      )
    );
    const brushLevel = Math.max(
      0,
      Math.min(BRUSH_TIERS.length - 1, Number(parsed.brushLevel) || 0)
    );
    const legacyUnlocked = Array.isArray(parsed.unlockedMaterials)
      ? (Array.from(new Set([MaterialId.DUST, ...parsed.unlockedMaterials])) as MaterialId[])
      : [MaterialId.DUST];

    const phase =
      typeof parsed.phase === 'number' && Number.isFinite(parsed.phase)
        ? Math.max(0, Math.min(PHASE_TIERS.length - 1, Math.floor(parsed.phase)))
        : inferLegacyPhase(legacyUnlocked, workspaceLevel, brushLevel);

    const unlockedMaterials = Array.from(getUnlockedMaterialsForPhase(phase));
    const expectedSize = WORKSPACE_TIERS[workspaceLevel].size;

    const discoveredMaterials = Array.isArray(parsed.discoveredMaterials)
      ? (Array.from(
          new Set([MaterialId.DUST, ...unlockedMaterials, ...parsed.discoveredMaterials])
        ) as MaterialId[])
      : [...unlockedMaterials];
    const discoveredRecipes = Array.isArray(parsed.discoveredRecipes)
      ? Array.from(
          new Set(
            parsed.discoveredRecipes.filter((id): id is string => typeof id === 'string')
          )
        )
      : REACTIONS.filter(
          (r) => !r.transformOnly && discoveredMaterials.includes(r.product)
        ).map((r) => r.id);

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
          .map((d) => ({
            id: d.id,
            x: Math.floor(d.x),
            y: Math.floor(d.y),
            sizeLevel: Math.max(
              0,
              Math.min(DRAIN_SIZE_TIERS.length - 1, Number(d.sizeLevel) || 0)
            ),
            filter: {
              base: Boolean(d.filter?.base),
              intermediate: Boolean(d.filter?.intermediate),
              keystone: Boolean(d.filter?.keystone),
            },
            materialFilter: Array.isArray(d.materialFilter)
              ? (Array.from(
                  new Set(
                    d.materialFilter.filter(
                      (id): id is MaterialId =>
                        typeof id === 'number' && id > 0 && id < MATERIAL_COUNT
                    )
                  )
                ) as MaterialId[])
              : undefined,
            investedCost: Math.max(DRAIN_BASE_COST, Number(d.investedCost) || DRAIN_BASE_COST),
          }))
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
          .map((s) => ({
            id: s.id,
            x: Math.floor(s.x),
            y: Math.floor(s.y),
            materialId:
              typeof s.materialId === 'number' &&
              s.materialId > 0 &&
              s.materialId < MATERIAL_COUNT
                ? (s.materialId as MaterialId)
                : MaterialId.DUST,
            throughputLevel: Math.max(
              0,
              Math.min(
                SPOUT_THROUGHPUT_TIERS.length - 1,
                Number(s.throughputLevel) || 0
              )
            ),
            cooldown: 0,
            paused: Boolean(s.paused),
            investedCost: Math.max(SPOUT_BASE_COST, Number(s.investedCost) || SPOUT_BASE_COST),
          }))
      : [];

    const blueprints: Array<ReactorBlueprint | null> = Array.from(
      { length: BLUEPRINT_SLOT_COUNT },
      (_, idx) => {
        const rawBp = Array.isArray(parsed.blueprints) ? parsed.blueprints[idx] : null;
        if (!rawBp || typeof rawBp !== 'object') return null;
        const bpWsLevel = Math.max(
          0,
          Math.min(WORKSPACE_TIERS.length - 1, Number(rawBp.workspaceLevel) || 0)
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
                    ? (Array.from(
                        new Set(
                          d.materialFilter.filter(
                            (id): id is MaterialId =>
                              typeof id === 'number' && id > 0 && id < MATERIAL_COUNT
                          )
                        )
                      ) as MaterialId[])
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
                  materialId:
                    typeof s.materialId === 'number' &&
                    s.materialId > 0 &&
                    s.materialId < MATERIAL_COUNT
                      ? (s.materialId as MaterialId)
                      : MaterialId.DUST,
                  throughputLevel,
                  cooldown: 0,
                  paused: Boolean(s.paused),
                  investedCost: computeSpoutInvestedCost(throughputLevel),
                };
              })
          : [];
        const wallCount = Math.max(0, Math.floor(Number(rawBp.wallCount) || 0));
        const iceCount = Math.max(0, Math.floor(Number(rawBp.iceCount) || 0));
        return {
          slotIndex: idx,
          name:
            typeof rawBp.name === 'string' && rawBp.name.trim()
              ? rawBp.name.trim()
              : `Blueprint ${idx + 1}`,
          workspaceLevel: bpWsLevel,
          size: WORKSPACE_TIERS[bpWsLevel].size,
          wallsBase64: typeof rawBp.wallsBase64 === 'string' ? rawBp.wallsBase64 : '',
          iceBase64: typeof rawBp.iceBase64 === 'string' ? rawBp.iceBase64 : '',
          wallCount,
          iceCount,
          drains: bpDrains,
          spouts: bpSpouts,
          totalCost: computeBlueprintCost(wallCount, iceCount, bpDrains, bpSpouts),
          savedAt: Number(rawBp.savedAt) || Date.now(),
        };
      }
    );

    return {
      version: 1,
      money: Math.max(0, Number(parsed.money) || 0),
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
            new Set(parsed.pinnedRecipes.filter((id): id is string => typeof id === 'string'))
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
      sellHardwareFilter:
        parsed.sellHardwareFilter && typeof parsed.sellHardwareFilter === 'object'
          ? {
              drain: Boolean(parsed.sellHardwareFilter.drain),
              spout: Boolean(parsed.sellHardwareFilter.spout),
              wall: Boolean(parsed.sellHardwareFilter.wall),
            }
          : { drain: false, spout: false, wall: false },
      wideMode:
        typeof parsed.wideMode === 'boolean' ? parsed.wideMode : true,
      gridWidth: Number(parsed.gridWidth) || expectedSize,
      gridHeight: Number(parsed.gridHeight) || expectedSize,
      gridBase64: typeof parsed.gridBase64 === 'string' ? parsed.gridBase64 : '',
      wallsBase64: typeof parsed.wallsBase64 === 'string' ? parsed.wallsBase64 : '',
      drains,
      spouts,
      blueprints,
    };
  } catch {
    return null;
  }
}

export function clearSavedGame(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
