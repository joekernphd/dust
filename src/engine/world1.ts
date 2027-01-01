import { MAGIC_WALL_UNLOCK_PHASE } from './hardware';
import {
  ALL_NON_EMPTY_MATERIALS,
  BASE_MATERIAL_IDS,
  MATERIAL_COUNT,
  MATERIALS,
  MaterialId,
} from './materials';
import { REACTIONS } from './reactions';
import {
  BRUSH_TIERS,
  HARDWARE_UNLOCK_PHASE,
  PHASE_TIERS,
  WORKSPACE_TIERS,
} from './upgrades';
import {
  WORLD_2_PORTAL_COST,
  WorldDef,
  WorldMaterialDef,
  WorldReactionDef,
  buildReactionIndexLookup,
} from './worlds';

const world1Materials: Record<number, WorldMaterialDef> = {};
for (const key of Object.keys(MATERIALS)) {
  const id = Number(key) as MaterialId;
  world1Materials[id] = { ...MATERIALS[id] };
}

const world1Reactions: WorldReactionDef[] = REACTIONS.map((r) => ({
  ...r,
  kind: r.transformOnly ? 'cascade' : 'reaction',
}));

export const WORLD_1_DEF: WorldDef = {
  id: 'world1',
  name: 'World 1 — Alchemy Lab',
  shortName: 'World 1',
  badgeLabel: 'W1',
  subtitle: 'Real-world physics & thermal synthesis',
  themeClass: 'world-1',
  accentColor: '#38bdf8',
  currencySymbol: '$',
  currencyName: 'Dollars',
  currencyIcon: 'coins',
  canvasBg: {
    even: [17, 23, 34],
    odd: [13, 18, 28],
  },
  portalTo: {
    targetWorldId: 'world2',
    cost: WORLD_2_PORTAL_COST,
    requiredPhase: 4,
    previewPhase: 3,
    title: 'Arcane Spire',
    badge: 'World 2',
  },
  starterMaterialId: MaterialId.DUST,
  materialCount: MATERIAL_COUNT,
  materials: world1Materials,
  baseMaterialIds: [...BASE_MATERIAL_IDS],
  stockpileMaterialIds: [],
  spoutExcludedMaterialIds: [],
  blueprintDividerMaterialId: null,
  allNonEmptyMaterials: ALL_NON_EMPTY_MATERIALS.map((m) => world1Materials[m.id]),
  reactions: world1Reactions,
  reactionIndexLookup: buildReactionIndexLookup(MATERIAL_COUNT, world1Reactions),
  phases: PHASE_TIERS.map((p) => ({
    ...p,
    unlocksMaterials: [...p.unlocksMaterials],
  })),
  workspaceTiers: WORKSPACE_TIERS,
  brushTiers: BRUSH_TIERS,
  hardwareUnlockPhase: HARDWARE_UNLOCK_PHASE,
  supportsStoneWalls: true,
  supportsGrates: true,
  supportsMagicWalls: false,
  supportsRifts: false,
  supportsSunlight: false,
  supportsTimberWalls: false,
  supportsGlassWalls: false,
  supportsStockpile: false,
  magicWallUnlockPhase: MAGIC_WALL_UNLOCK_PHASE,
  tierLabels: {
    1: 'Phase 1 — Starter Reaction',
    2: 'Phase 2 — Thermal Synthesis',
    3: 'Phase 3 — Salt & Vertical Vapor',
    4: 'Phase 4 — Grand Synthesis',
  },
};
