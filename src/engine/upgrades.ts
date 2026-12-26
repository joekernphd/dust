import { MaterialId } from './materials';

export interface WorkspaceTier {
  level: number;
  name: string;
  size: number; // width & height (square workspace)
  cost: number;
  tagline: string;
}

export const WORKSPACE_TIERS: WorkspaceTier[] = [
  {
    level: 0,
    name: 'Dust Tray',
    size: 36,
    cost: 0,
    tagline: 'Cozy starter basin (1,296 cells)',
  },
  {
    level: 1,
    name: 'Bench Basin',
    size: 56,
    cost: 30_000,
    tagline: 'Room for pools & layering (3,136 cells)',
  },
  {
    level: 2,
    name: 'Lab Vessel',
    size: 84,
    cost: 1_250_000,
    tagline: 'Vertical headroom for rising Steam (7,056 cells)',
  },
  {
    level: 3,
    name: 'Reaction Chamber',
    size: 120,
    cost: 42_500_000,
    tagline: 'Dual-branch synthesis & Geodes (14,400 cells)',
  },
  {
    level: 4,
    name: 'Industrial Vat',
    size: 168,
    cost: 1_400_000_000,
    tagline: 'High-volume multi-stage setups (28,224 cells)',
  },
  {
    level: 5,
    name: 'Synthesis Vault',
    size: 224,
    cost: 42_500_000_000,
    tagline: 'Massive chamber for Diamond runs (50,176 cells)',
  },
];

export interface BrushTier {
  level: number;
  label: string;
  name: string;
  radius: number;
  cost: number;
  tagline: string;
}

export const BRUSH_TIERS: BrushTier[] = [
  {
    level: 0,
    label: '1px',
    name: 'Pinpoint',
    radius: 0,
    cost: 0,
    tagline: 'Places 1 pixel per tick',
  },
  {
    level: 1,
    label: 'S',
    name: 'Fine Tip',
    radius: 1,
    cost: 30_000,
    tagline: 'Small cluster (~5 pixels per tick)',
  },
  {
    level: 2,
    label: 'M',
    name: 'Wide Nozzle',
    radius: 2,
    cost: 1_250_000,
    tagline: 'Medium pour (~13 pixels per tick)',
  },
  {
    level: 3,
    label: 'L',
    name: 'Broad Pour',
    radius: 4,
    cost: 42_500_000,
    tagline: 'Large pour (~50 pixels per tick)',
  },
  {
    level: 4,
    label: 'XL',
    name: 'Flood Gate',
    radius: 7,
    cost: 1_400_000_000,
    tagline: 'Massive pour (~150 pixels per tick)',
  },
];

export interface MaterialUnlockDef {
  materialId: MaterialId;
  unlockCost: number;
  requiresMaterial?: MaterialId;
  tagline: string;
}

export const MATERIAL_UNLOCKS: MaterialUnlockDef[] = [
  {
    materialId: MaterialId.WATER,
    unlockCost: 3_500,
    tagline: 'Unlocks flowing Water & Clay reactions (1.5×)',
  },
  {
    materialId: MaterialId.MAGMA,
    unlockCost: 180_000,
    tagline: 'Unlocks thermal synthesis: Slag, Steam & Obsidian (4×)',
  },
  {
    materialId: MaterialId.SALT,
    unlockCost: 5_500_000,
    tagline: 'Unlocks Brine, Ion Mist, Quartz (8×) & Geodes (15×)',
  },
  {
    materialId: MaterialId.ICE,
    unlockCost: 1_000_000,
    requiresMaterial: MaterialId.SALT,
    tagline: 'Solid divider walls. Salt & Magma melt Ice into Water to trigger cascades',
  },
  {
    materialId: MaterialId.CARBON,
    unlockCost: 200_000_000,
    tagline: 'Unlocks Graphite, Catalyst & Diamond (35×)',
  },
];
