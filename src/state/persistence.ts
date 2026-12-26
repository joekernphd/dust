import { MaterialId } from '../engine/materials';
import { REACTIONS } from '../engine/reactions';
import { BRUSH_TIERS, WORKSPACE_TIERS } from '../engine/upgrades';

const STORAGE_KEY = 'dust_game_save_v1';

export interface SavedGameState {
  version: 1;
  money: number;
  lifetimeEarned: number;
  totalSoldParticles: number;
  workspaceLevel: number;
  brushLevel: number;
  unlockedMaterials: MaterialId[];
  discoveredMaterials: MaterialId[];
  discoveredRecipes: string[];
  pinnedRecipes: string[];
  gridWidth: number;
  gridHeight: number;
  gridBase64: string;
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
    const brushLevel = Math.max(
      0,
      Math.min(BRUSH_TIERS.length - 1, Number(parsed.brushLevel) || 0)
    );
    const expectedSize = WORKSPACE_TIERS[workspaceLevel].size;

    const discoveredMaterials = Array.isArray(parsed.discoveredMaterials)
      ? (Array.from(new Set([MaterialId.DUST, ...parsed.discoveredMaterials])) as MaterialId[])
      : [MaterialId.DUST];
    const discoveredRecipes = Array.isArray(parsed.discoveredRecipes)
      ? Array.from(
          new Set(
            parsed.discoveredRecipes.filter((id): id is string => typeof id === 'string')
          )
        )
      : REACTIONS.filter(
          (r) => !r.transformOnly && discoveredMaterials.includes(r.product)
        ).map((r) => r.id);

    return {
      version: 1,
      money: Math.max(0, Number(parsed.money) || 0),
      lifetimeEarned: Math.max(0, Number(parsed.lifetimeEarned) || 0),
      totalSoldParticles: Math.max(0, Number(parsed.totalSoldParticles) || 0),
      workspaceLevel,
      brushLevel,
      unlockedMaterials: Array.isArray(parsed.unlockedMaterials)
        ? (Array.from(new Set([MaterialId.DUST, ...parsed.unlockedMaterials])) as MaterialId[])
        : [MaterialId.DUST],
      discoveredMaterials,
      discoveredRecipes,
      pinnedRecipes: Array.isArray(parsed.pinnedRecipes)
        ? Array.from(new Set(parsed.pinnedRecipes.filter((id): id is string => typeof id === 'string')))
        : [],
      gridWidth: Number(parsed.gridWidth) || expectedSize,
      gridHeight: Number(parsed.gridHeight) || expectedSize,
      gridBase64: typeof parsed.gridBase64 === 'string' ? parsed.gridBase64 : '',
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
