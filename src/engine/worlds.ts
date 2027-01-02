import { MaterialCategory, MaterialDef, MaterialId } from './materials';
import { ReactionDef } from './reactions';
import { BrushTier, PhaseTier, WorkspaceTier } from './upgrades';

export type WorldId = 'world1' | 'world2' | 'world3';
/** World-agnostic flat grid cell material ID (0 = empty, 1..N = world materials) */
export type CellMaterialId = number;

export const WORLD_2_PORTAL_COST = 1_000_000_000_000;
export const WORLD_3_PORTAL_COST = 1_000_000_000_000;

export interface WorldPortalDef {
  targetWorldId: WorldId;
  cost: number;
  requiredPhase: number;
  previewPhase: number;
  title: string;
  badge: string;
}

export interface WorldCanvasBg {
  even: [number, number, number];
  odd: [number, number, number];
}

export type LightCondition = 'sun' | 'shade' | 'roof-shade';

/** Bitmask values stored inside flat `sunlight: Uint8Array` (zero extra buffers). */
export const SunlightBits = {
  SHADE: 0,
  /** Cell receives open top-down Sunlight (unblocked by walls or opaque particles). */
  LIT: 1,
  /** Cell sits under an opaque structural wall (e.g. Timber Wall). */
  ROOF_SHADE: 2,
} as const;

export interface PlantGrowthRule {
  /** Nutrient material absorbed by this living plant */
  nutrientId: number;
  /** Light condition required at the growing/fruiting tip */
  requiresLight: LightCondition;
  /** Optional stem material to grow upward until minHeightForFruit is reached */
  stemId?: number;
  /** Minimum connected plant height (in cells) required before fruiting */
  minHeightForFruit: number;
  /** Maximum stem height before stem growth stops and fruiting takes over */
  maxStemHeight?: number;
  /** Probability (0..1) of growing stem instead of fruiting between minHeightForFruit and maxStemHeight */
  stemChanceBetween?: number;
  /** Optional probability (0..1) of slowly growing another stem cell even at or above maxStemHeight */
  stemChanceAboveMax?: number;
  /** Optional fruit material produced when mature */
  fruitId?: number;
  /** Material IDs belonging to the same connected plant structure (for capillary tracing) */
  plantFamilyIds: number[];
  /** Optional material ID that must be present in the connected plant before fruiting */
  requireMaterialInFamily?: number;
  /** Probability per tick check when nutrient touches the plant (0..1) */
  chance: number;
  /** When true and no adjacent empty air cell is open, converts the consumed nutrient cell in-place */
  inPlaceFallback?: boolean;
  /** Recipe ID recorded when growing stem */
  stemRecipeId?: string;
  /** Recipe ID recorded when blossoming fruit */
  fruitRecipeId?: string;
}

/**
 * Extended material definition supporting World 2+ cellular automata primitives
 * (kinetic drop-charging, directional leyline currents, catalytic rune auras,
 * sunlight germination, and capillary plant growth).
 */
export interface WorldMaterialDef extends Omit<MaterialDef, 'id'> {
  id: number;
  /** Falling >= minDrop consecutive cells through open air transforms this particle */
  dropCharge?: {
    minDrop: number;
    into: number;
    recipeId: string;
  };
  /** Directional horizontal wind drift (-1 = left, +1 = right) for arcane currents */
  leylineDrift?: {
    dir: -1 | 1;
    strength: number; // horizontal reach per tick
    riseChance: number; // 0..1 vertical buoyancy probability
  };
  /** Solid catalytic aura: transmutes nearby particles within radius without being consumed */
  auraTransmute?: {
    radius: number;
    from: number;
    to: number;
    chance: number;
    recipeId: string;
    /** Optional light condition required at the transmuted particle */
    requiresLight?: LightCondition;
  };
  /** Whether top-down sunlight passes through this material without being blocked */
  sunlightTransparent?: boolean;
  /** 1-input light-driven transform (e.g., Wild Seed resting in Sunlight -> Sprout) */
  sunlightTransform?: {
    requires: LightCondition;
    into: number;
    chance: number;
    recipeId: string;
    requireSupported?: boolean;
  };
  /** Capillary growth & fruiting rules when a nutrient contacts this living plant */
  plantGrowth?: PlantGrowthRule[];
  /** Whether this material is a curated Layer-1 crop eligible for the Stockpile */
  stockpileCrop?: boolean;
}

export type WorldRecipeKind =
  | 'reaction'
  | 'cascade'
  | 'drop-charge'
  | 'aura'
  | 'sunlight'
  | 'growth';

export interface WorldReactionDef extends Omit<ReactionDef, 'a' | 'b' | 'product' | 'transformOnly'> {
  a: number;
  b: number;
  product: number;
  kind?: WorldRecipeKind;
  /** Optional light requirement for pairwise reactions ('sun' or 'shade') */
  requiresLight?: LightCondition;
  /** Optional secondary label for special mechanics (e.g. "Drop 14+ cells", "Sunlight", "Shade") */
  mechanicBadge?: string;
  transformOnly?: { from: number; to: number };
}

export interface WorldPhaseTier extends Omit<PhaseTier, 'unlocksMaterials'> {
  unlocksMaterials: number[];
  unlocksMagicWalls?: boolean;
}

export interface WorldDef {
  id: WorldId;
  name: string;
  shortName: string;
  badgeLabel: string;
  subtitle: string;
  themeClass: string;
  accentColor: string;
  currencySymbol: string;
  currencyName: string;
  currencyIcon: 'coins' | 'sparkles' | 'flower';
  canvasBg: WorldCanvasBg;
  portalTo?: WorldPortalDef;
  starterMaterialId: CellMaterialId;
  materialCount: number;
  materials: Record<number, WorldMaterialDef>;
  baseMaterialIds: CellMaterialId[];
  /** Curated Layer-1 Keystone crops eligible for Collect & Replace Stockpile */
  stockpileMaterialIds: CellMaterialId[];
  /** Base materials excluded from Material Spouts (e.g. Ice in World 1) */
  spoutExcludedMaterialIds: CellMaterialId[];
  /** Solid divider material saved inside Blueprints, if any (Ice in World 1) */
  blueprintDividerMaterialId: CellMaterialId | null;
  allNonEmptyMaterials: WorldMaterialDef[];
  reactions: WorldReactionDef[];
  /** Fast O(1) symmetric lookup table of reaction index in `reactions` (-1 if none) */
  reactionIndexLookup: Int16Array;
  phases: WorldPhaseTier[];
  workspaceTiers: WorkspaceTier[];
  brushTiers: BrushTier[];
  hardwareUnlockPhase: number;
  supportsStoneWalls: boolean;
  supportsGrates: boolean;
  supportsMagicWalls: boolean;
  supportsRifts: boolean;
  supportsSunlight: boolean;
  supportsTimberWalls: boolean;
  supportsGlassWalls: boolean;
  supportsStockpile: boolean;
  magicWallUnlockPhase: number;
  tierLabels: Record<number, string>;
}

export function buildReactionIndexLookup(
  materialCount: number,
  reactions: WorldReactionDef[]
): Int16Array {
  const lookup = new Int16Array(materialCount * materialCount).fill(-1);
  for (let i = 0; i < reactions.length; i++) {
    const rule = reactions[i];
    // Drop-charge, aura, sunlight-germination, and plant-growth rules are NOT pairwise contact reactions
    if (
      rule.kind === 'drop-charge' ||
      rule.kind === 'aura' ||
      rule.kind === 'sunlight' ||
      rule.kind === 'growth'
    ) {
      continue;
    }
    lookup[rule.a * materialCount + rule.b] = i;
    lookup[rule.b * materialCount + rule.a] = i;
  }
  return lookup;
}

export function getWorldUnlockedMaterialsForPhase(
  world: WorldDef,
  phase: number
): Set<number> {
  const unlocked = new Set<number>();
  for (const tier of world.phases) {
    if (tier.phase <= phase) {
      for (const matId of tier.unlocksMaterials) {
        unlocked.add(matId);
      }
    }
  }
  return unlocked;
}

export function getWorldValidSpoutMaterials(world: WorldDef): Set<number> {
  const excluded = new Set(world.spoutExcludedMaterialIds);
  const valid = new Set(world.baseMaterialIds.filter((id) => !excluded.has(id)));
  if (world.supportsStockpile) {
    for (const cropId of world.stockpileMaterialIds) {
      valid.add(cropId);
    }
  }
  return valid;
}

export type WorldCategoryFilter = Record<MaterialCategory, boolean>;
export type { MaterialId };
