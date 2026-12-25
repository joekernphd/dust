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
    cost: 60,
    tagline: 'Room for pools & layering (3,136 cells)',
  },
  {
    level: 2,
    name: 'Lab Vessel',
    size: 84,
    cost: 250,
    tagline: 'Vertical headroom for rising Steam (7,056 cells)',
  },
  {
    level: 3,
    name: 'Reaction Chamber',
    size: 120,
    cost: 850,
    tagline: 'Dual-branch synthesis & Geodes (14,400 cells)',
  },
  {
    level: 4,
    name: 'Industrial Vat',
    size: 168,
    cost: 2800,
    tagline: 'High-volume multi-stage setups (28,224 cells)',
  },
  {
    level: 5,
    name: 'Synthesis Vault',
    size: 224,
    cost: 8500,
    tagline: 'Massive chamber for Diamond runs (50,176 cells)',
  },
];

export interface MaterialUnlockDef {
  materialId: MaterialId;
  unlockCost: number;
  tagline: string;
}

export const MATERIAL_UNLOCKS: MaterialUnlockDef[] = [
  {
    materialId: MaterialId.WATER,
    unlockCost: 35,
    tagline: 'Unlocks flowing Water & Clay reactions (1.5×)',
  },
  {
    materialId: MaterialId.MAGMA,
    unlockCost: 180,
    tagline: 'Unlocks thermal synthesis: Slag, Steam & Obsidian (2×)',
  },
  {
    materialId: MaterialId.SALT,
    unlockCost: 550,
    tagline: 'Unlocks Brine, Ion Mist, Quartz (2.5×) & Geodes (3.5×)',
  },
  {
    materialId: MaterialId.CARBON,
    unlockCost: 2000,
    tagline: 'Unlocks Graphite, Catalyst & Diamond (5×)',
  },
];
