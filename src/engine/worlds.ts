import { MaterialCategory, MaterialDef, MaterialId } from './materials';
import { ReactionDef } from './reactions';
import { BrushTier, PhaseTier, WorkspaceTier } from './upgrades';

export type WorldId = 'world1' | 'world2';
/** World-agnostic flat grid cell material ID (0 = empty, 1..N = world materials) */
export type CellMaterialId = number;

export const WORLD_2_PORTAL_COST = 1_000_000_000_000;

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

/**
 * Extended material definition supporting World 2+ cellular automata primitives
 * (kinetic drop-charging, directional leyline currents, and catalytic rune auras).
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
  };
}

export type WorldRecipeKind = 'reaction' | 'cascade' | 'drop-charge' | 'aura';

export interface WorldReactionDef extends Omit<ReactionDef, 'a' | 'b' | 'product' | 'transformOnly'> {
  a: number;
  b: number;
  product: number;
  kind?: WorldRecipeKind;
  /** Optional secondary label for special 1-input/aura mechanics (e.g. "Drop 14+ cells", "Near Ley Rune") */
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
  currencyIcon: 'coins' | 'sparkles';
  canvasBg: WorldCanvasBg;
  portalTo?: WorldPortalDef;
  starterMaterialId: CellMaterialId;
  materialCount: number;
  materials: Record<number, WorldMaterialDef>;
  baseMaterialIds: CellMaterialId[];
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
    // Drop-charge and aura-transmute rules are NOT pairwise contact reactions
    if (rule.kind === 'drop-charge' || rule.kind === 'aura') continue;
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
  return new Set(world.baseMaterialIds.filter((id) => !excluded.has(id)));
}

export type WorldCategoryFilter = Record<MaterialCategory, boolean>;
export type { MaterialId };
