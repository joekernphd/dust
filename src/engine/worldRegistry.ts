import { WORLD_1_DEF } from './world1';
import { WORLD_2_DEF } from './world2';
import { WorldDef, WorldId } from './worlds';

export const WORLDS: Record<WorldId, WorldDef> = {
  world1: WORLD_1_DEF,
  world2: WORLD_2_DEF,
};

export const WORLD_ORDER: WorldId[] = ['world1', 'world2'];

export function getWorldDef(id: WorldId): WorldDef {
  return WORLDS[id] ?? WORLD_1_DEF;
}
