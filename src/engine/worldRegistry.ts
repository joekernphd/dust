import { WORLD_1_DEF } from './world1';
import { WORLD_2_DEF } from './world2';
import { WORLD_3_DEF } from './world3';
import { WorldDef, WorldId } from './worlds';

export const WORLDS: Record<WorldId, WorldDef> = {
  world1: WORLD_1_DEF,
  world2: WORLD_2_DEF,
  world3: WORLD_3_DEF,
};

export const WORLD_ORDER: WorldId[] = ['world1', 'world2', 'world3'];
export const DEFAULT_WORLD_ID: WorldId = WORLD_ORDER[0];

export function isWorldId(id: unknown): id is WorldId {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(WORLDS, id);
}

export function getWorldDef(id: WorldId): WorldDef {
  return WORLDS[id] ?? WORLDS[DEFAULT_WORLD_ID];
}
